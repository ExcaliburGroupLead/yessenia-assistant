import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { RecoveryGate } from "./durability";
import type mysql from "mysql2/promise";

export type Incoming = {
  sid: string;
  from: string;
  body: string;
  optOut: boolean;
};
export type Inbox = ReturnType<typeof retainedInbox>;

async function transaction<T>(
  pool: mysql.Pool,
  apply: (db: mysql.PoolConnection) => Promise<T>
) {
  const db = await pool.getConnection();
  try {
    await db.query("SET SESSION innodb_lock_wait_timeout=3");
    await db.beginTransaction();
    const result = await apply(db);
    await db.commit();
    return result;
  } catch {
    try {
      await db.rollback();
    } catch {
      db.destroy();
    }
    // Do not expose SQL or values to the request logger.
    throw Error("Inbox transaction unavailable");
  } finally {
    db.release();
  }
}

async function insert(db: mysql.PoolConnection, sql: string, values: Buffer[]) {
  try {
    await db.execute(sql, values);
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") return false;
    throw error;
  }
}

// The only linkage is the business line + exact E.164 sender. Never join a
// trial profile, infer identity from a shared handset, or store client IDs.
export function retainedInbox(
  { rx, review }: { rx: mysql.Pool; review: mysql.Pool },
  master: Buffer,
  line: string,
  recovery: RecoveryGate
) {
  const key = Buffer.from(
    hkdfSync("sha256", master, line, "inbox-content-v1", 32)
  );
  const digest = (kind: string, ...fields: string[]) =>
    createHmac("sha256", master)
      .update(JSON.stringify(["inbox-v1", line, kind, ...fields]))
      .digest();
  const sender = (from: string) => digest("sender", from);
  function seal(from: string, body: string, aad: Buffer) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad);
    const data = Buffer.concat([
      cipher.update(JSON.stringify({ from, body }), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]);
  }
  function unseal(bytes: Buffer, aad: Buffer) {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      bytes.subarray(0, 12)
    );
    decipher.setAAD(aad);
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([
        decipher.update(bytes.subarray(28)),
        decipher.final(),
      ]).toString("utf8")
    ) as { from: string; body: string };
  }
  return {
    async receive({ sid, from, body, optOut }: Incoming) {
      const message = digest("sid", sid.toLowerCase());
      const phone = sender(from);
      const proof = digest(
        "content",
        sid.toLowerCase(),
        from,
        body,
        String(optOut)
      );
      return recovery.write(
        {
          kind: optOut ? "stop" : "text",
          ref: message.toString("hex"),
          sender: phone.toString("hex"),
          proof: proof.toString("hex"),
        },
        () =>
          transaction<"accepted" | "conflict">(rx, async db => {
            // Unique insertion serializes simultaneous retries before either
            // side effect. A retry after deletion never recreates the content.
            if (
              !(await insert(
                db,
                "INSERT INTO sms_receipts (messageKey,proof) VALUES (?,?)",
                [message, proof]
              ))
            ) {
              const [seen] = await db.execute<mysql.RowDataPacket[]>(
                "SELECT proof FROM sms_receipts WHERE messageKey=?",
                [message]
              );
              if (seen.length !== 1) throw Error();
              return proof.equals(seen[0].proof) ? "accepted" : "conflict";
            }
            if (optOut) {
              await insert(
                db,
                "INSERT INTO sms_opt_out (senderKey) VALUES (?)",
                [phone]
              );
            } else {
              const sealed = seal(from, body, Buffer.concat([message, phone]));
              await db.execute(
                "INSERT INTO sms_inquiries (messageKey,senderKey,sealed) VALUES (?,?,?)",
                [message, phone, sealed]
              );
            }
            return "accepted";
          })
      );
    },
    // Internal check for this line only. No public phone lookup or sender.
    async suppressed(from: string) {
      return recovery.read(async () => {
        if (!/^\+[1-9]\d{7,14}$/.test(from))
          throw Error("Expected canonical sender");
        const [rows] = await review.execute<mysql.RowDataPacket[]>(
          "SELECT 1 FROM sms_opt_out WHERE senderKey=?",
          [sender(from)]
        );
        return rows.length > 0;
      });
    },
    async page(before?: string) {
      return recovery.read(async () => {
        const [rows] = await review.execute<mysql.RowDataPacket[]>(
          `SELECT CAST(i.id AS CHAR) AS cursorId,i.messageKey,i.senderKey,i.sealed,
           UNIX_TIMESTAMP(i.receivedAt) AS received, o.senderKey IS NOT NULL AS stopped
         FROM sms_inquiries i LEFT JOIN sms_opt_out o ON i.senderKey=o.senderKey
         LEFT JOIN sms_removed d ON i.messageKey=d.messageKey
         WHERE d.messageKey IS NULL
           AND UNIX_TIMESTAMP(i.receivedAt) > UNIX_TIMESTAMP(CURRENT_TIMESTAMP(6)) - 2592000 ${before ? "AND i.id < CAST(? AS UNSIGNED)" : ""}
         ORDER BY i.id DESC LIMIT 26`,
          before ? [before] : []
        );
        return {
          items: rows.slice(0, 25).map(row => ({
            ref: row.messageKey.toString("hex") as string,
            receivedAt: Math.floor(Number(row.received) * 1000),
            stopped: Boolean(row.stopped),
            ...unseal(
              row.sealed,
              Buffer.concat([row.messageKey, row.senderKey])
            ),
          })),
          next: rows.length > 25 ? (rows[24].cursorId as string) : null,
        };
      });
    },
    async remove(ref: string) {
      const message = Buffer.from(ref, "hex");
      return recovery.write({ kind: "remove", ref }, () =>
        transaction(review, async db => {
          const [result] = await db.execute<mysql.ResultSetHeader>(
            "DELETE FROM sms_inquiries WHERE messageKey=?",
            [message]
          );
          if (result.affectedRows === 1) {
            await db.execute(
              "INSERT INTO sms_removed (messageKey) VALUES (?)",
              [message]
            );
            return true;
          }
          const [seen] = await db.execute<mysql.RowDataPacket[]>(
            "SELECT 1 FROM sms_removed WHERE messageKey=?",
            [message]
          );
          return seen.length === 1;
        })
      );
    },
  };
}
