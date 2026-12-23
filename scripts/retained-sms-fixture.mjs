// Synthetic MySQL bootstrap. Run only on the port chosen by the existing
// tmpfs test harness. No database URL or provider settings from the shell.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

const schema = readFileSync(
  new URL("../server/inbox/schema.sql", import.meta.url),
  "utf8"
);
const trial = "yessie_owner_trial_v1";
const inbox = "yessie_sms_v1";

export async function provision(port, line) {
  assert.match(port, /^\d{1,5}$/);
  assert.equal(line, "+12025550100");
  assert(
    !process.env.DATABASE_URL &&
      !process.env.RAILWAY_PROJECT_ID &&
      !process.env.DOCKER_HOST
  );
  const host = "127.0.0.1:" + port;
  const root = await mysql.createConnection({
    uri: "mysql://root@" + host + "/" + trial,
    dateStrings: true,
  });
  const rows = async (sql, args = []) => (await root.execute(sql, args))[0];
  const key = () => randomBytes(32).toString("hex");
  const master = key();
  const user = async (name, db, grants) => {
    const secret = key();
    await root.query("CREATE USER ?@'%' IDENTIFIED BY ?", [name, secret]);
    for (const [table, permissions] of Object.entries(grants))
      await root.query(
        "GRANT " + permissions + " ON " + db + "." + table + " TO ?@'%'",
        [name]
      );
    return "mysql://" + name + ":" + secret + "@" + host + "/" + db;
  };
  const create = async name => {
    await root.query("CREATE DATABASE " + name);
    await root.query("USE " + name);
    for (const statement of schema.trim().split(";"))
      if (statement.trim()) await root.query(statement);
  };
  try {
    assert.deepEqual(await rows("SELECT version FROM studio_trial_guard"), [
      { version: 1 },
    ]);
    await create(inbox);
    const binding = createHmac("sha256", Buffer.from(master, "hex"))
      .update("studio-inbox-v1/" + line)
      .digest();
    await rows("INSERT INTO inbox_guard VALUES (1,?)", [binding]);
    const app = await user("studio_trial_app", trial, {
      "*": "SELECT,INSERT,UPDATE,DELETE",
    });
    const writer = await user("studio_sms_rx", inbox, {
      inbox_guard: "SELECT",
      sms_receipts: "INSERT,SELECT",
      sms_inquiries: "INSERT",
      sms_opt_out: "INSERT",
    });
    const owner = await user("studio_sms_owner", inbox, {
      inbox_guard: "SELECT",
      sms_inquiries: "SELECT,DELETE",
      sms_opt_out: "SELECT",
      sms_removed: "INSERT,SELECT",
    });

    // Pin the generated tmpfs server's public key for each synthetic
    // account's first connection, without enabling dynamic key retrieval.
    const [[{ Value: serverPublicKey }]] = await root.query(
      "SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key'"
    );
    assert(serverPublicKey);
    // Negative controls on the actual grants, including access in reverse.
    for (const [uri, forbidden] of [
      [
        app,
        [
          "SELECT * FROM yessie_sms_v1.sms_inquiries",
          "DELETE FROM yessie_sms_v1.sms_receipts WHERE 0",
        ],
      ],
      [
        writer,
        [
          "SELECT * FROM sms_inquiries",
          "DELETE FROM sms_opt_out WHERE 0",
          "SELECT * FROM yessie_owner_trial_v1.clients",
        ],
      ],
      [
        owner,
        [
          "DELETE FROM sms_opt_out WHERE 0",
          "DELETE FROM sms_removed WHERE 0",
          "SELECT * FROM sms_receipts",
          "SELECT * FROM yessie_owner_trial_v1.clients",
        ],
      ],
    ]) {
      const conn = await mysql.createConnection({ uri, serverPublicKey });
      try {
        for (const sql of forbidden)
          await assert.rejects(conn.query(sql), {
            code: "ER_TABLEACCESS_DENIED_ERROR",
          });
      } finally {
        await conn.end();
      }
    }
    const tables = [
      "inbox_guard",
      "sms_receipts",
      "sms_opt_out",
      "sms_inquiries",
      "sms_removed",
    ];
    // All rows are encrypted fixture data. Nothing leaves the tmpfs test
    // and its local process, including the stale pre-deletion snapshot.
    const snapshot = async (source = inbox) => {
      const result = {};
      await root.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
      try {
        for (const name of tables)
          result[name] = await rows(
            "SELECT * FROM " + source + "." + name + " ORDER BY 1"
          );
        await root.commit();
        return result;
      } catch (error) {
        await root.rollback();
        throw error;
      }
    };
    async function restoreCheck(old) {
      const current = await snapshot();
      const restored = "restore_check";
      await create(restored);
      // Rehearse only on a different empty schema. Simulate the checked
      // append-only tail from the quiesced source, including erasures.
      for (const name of tables) {
        for (const row of old[name])
          await root.query("INSERT INTO " + name + " SET ?", [row]);
      }
      assert(isDeepStrictEqual(await snapshot(restored), old));
      assert(old.sms_opt_out.length === 0 && old.sms_removed.length === 0);
      assert(current.sms_opt_out.length > 0 && current.sms_removed.length > 0);
      for (const name of tables) {
        for (const row of current[name]) {
          if (!old[name].some(r => isDeepStrictEqual(r, row)))
            await root.query("INSERT INTO " + name + " SET ?", [row]);
        }
      }
      await root.query(
        "DELETE i FROM sms_inquiries i INNER JOIN sms_removed d ON d.messageKey=i.messageKey"
      );
      assert(
        isDeepStrictEqual(await snapshot(restored), current),
        "Recovered encrypted rows, STOP and deletion records must all match"
      );
      await root.query("USE " + inbox);
    }
    return {
      snapshot,
      restoreCheck,
      options: {
        DATABASE_URL: app.replace("/" + trial, "/practice_copy"),
        SMS_INBOX_WRITER_URL: writer,
        SMS_INBOX_OWNER_URL: owner,
        SMS_INBOX_MASTER_KEY: master,
      },
      rows,
      query: async sql => (await root.query(sql))[0],
      close: () => root.end(),
    };
  } catch {
    await root.end();
    throw Error("Disposable SMS grants or schema failed");
  }
}
