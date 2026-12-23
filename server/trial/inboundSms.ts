import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import mysql from "mysql2/promise";
import twilio from "twilio";

const path = "/api/webhooks/twilio/inbound";
const stop = new Set([
  "STOP",
  "STOPALL",
  "UNSUBSCRIBE",
  "QUIT",
  "END",
  "CANCEL",
  "REVOKE",
  "OPTOUT",
]);
type Incoming = { sid: string; from: string; body: string; optOut: boolean };
type Result = "accepted" | "conflict";

export type SmsReceiver = (app: express.Express) => void;

// No real sender or provider credential can be configured here. The hosted
// trial can be reset. It must never become a destination for customer texts.
export function localSmsReceiver(
  target: URL,
  origin: string,
  line: string,
  key: string
): SmsReceiver {
  if (
    target.hostname !== "127.0.0.1" ||
    target.pathname !== "/yessie_owner_trial_v1" ||
    !/^https:\/\/localhost:\d+$/.test(origin) ||
    line !== "+12025550100" ||
    !/^[a-f0-9]{64}$/.test(key)
  )
    throw Error("Invalid SMS fixture");

  const pool = mysql.createPool({
    uri: target.href,
    connectionLimit: 4,
    queueLimit: 8,
  });
  return app => {
    const parse = express.raw({
      type: "application/x-www-form-urlencoded",
      inflate: false,
      limit: "32kb",
    });
    app.post(path, (req, res) => {
      res.set("Cache-Control", "no-store");
      const signature = req.get("X-Twilio-Signature");
      if (
        !req.secure ||
        req.headers.host !== new URL(origin).host ||
        req.originalUrl !== path ||
        !signature
      )
        return res.status(403).end();
      if (!req.is("application/x-www-form-urlencoded"))
        return res.status(415).end();
      parse(req, res, async error => {
        if (error || !Buffer.isBuffer(req.body)) return res.status(400).end();
        try {
          // Sign every field, including future Twilio parameters. Reject
          // duplicates rather than letting a parser pick a different value.
          const form: Record<string, string> = Object.create(null);
          for (const [name, value] of Array.from(
            new URLSearchParams(req.body.toString("utf8"))
          )) {
            if (!name || name in form) return res.status(400).end();
            form[name] = value;
          }
          // The SDK's validateRequest also tries alternate ports. Pin the
          // one exact configured HTTPS URL, independent of forwarded hosts.
          const expected = Buffer.from(
            twilio.getExpectedTwilioSignature(key, origin + path, form)
          );
          const given = Buffer.from(signature);
          if (
            expected.length !== given.length ||
            !timingSafeEqual(expected, given) ||
            form.AccountSid !== "AC" + "0".repeat(32) ||
            form.To !== line
          )
            return res.status(403).end();

          const { MessageSid: sid, From: from, Body: body } = form;
          if (
            !/^SM[0-9a-f]{32}$/i.test(sid) ||
            [form.SmsSid, form.SmsMessageSid].some(
              alias => alias !== undefined && alias !== sid
            ) ||
            !/^\+120255501\d{2}$/.test(from) ||
            from === line ||
            !body?.trim() ||
            Array.from(body).length > 1600 ||
            (form.SmsStatus !== undefined && form.SmsStatus !== "received") ||
            form.NumMedia !== "0" ||
            (form.OptOutType !== undefined &&
              !["STOP", "START", "HELP"].includes(form.OptOutType))
          )
            return res.status(422).end();
          const optOut =
            form.OptOutType === "STOP" || stop.has(body.trim().toUpperCase());
          const result = await persist(pool, key, { sid, from, body, optOut });
          if (result === "conflict") return res.status(409).end();
          return res.status(200).type("text/xml").send("<Response></Response>");
        } catch {
          // A database exception may include bound phone/text values. Only
          // the existing content-free HTTP status event may leave this route.
          return res.status(503).end();
        }
      });
    });
  };
}

async function persist(
  pool: mysql.Pool,
  key: string,
  sms: Incoming
): Promise<Result> {
  // Do not keep a second plaintext copy of the message in the receipt.
  const tag = createHmac("sha256", key)
    .update("inbound-sms-v1\0")
    .update(JSON.stringify(sms))
    .digest();
  const db = await pool.getConnection();
  try {
    await db.query("SET SESSION innodb_lock_wait_timeout=3");
    await db.beginTransaction();
    // Serialise the short inbound transactions across workers, including
    // distinct first messages from one sender without a unique client phone.
    const [guard] = await db.query<mysql.RowDataPacket[]>(
      "SELECT version FROM studio_trial_guard WHERE version=1 FOR UPDATE"
    );
    if (guard.length !== 1) throw Error();
    const [seen] = await db.execute<mysql.RowDataPacket[]>(
      "SELECT tag FROM studio_sms_receipts WHERE sid=? FOR UPDATE",
      [sms.sid]
    );
    if (seen.length) {
      await db.commit();
      return tag.equals(seen[0].tag) ? "accepted" : "conflict";
    }

    // The synthetic trial accepts US SMS fixtures only. Never choose the
    // first of several accounts sharing a phone or match a foreign suffix.
    const [matches] = await db.execute<mysql.RowDataPacket[]>(
      "SELECT id FROM clients WHERE REGEXP_REPLACE(phone, '[^0-9]', '') IN (?,?) FOR UPDATE",
      [sms.from.slice(1), sms.from.slice(2)]
    );
    const ids: number[] = matches.map(row => row.id);
    if (!ids.length) {
      const [created] = await db.execute<mysql.ResultSetHeader>(
        "INSERT INTO clients (name,phone,channel,humanOnly) VALUES ('SMS contact',?,'sms',1)",
        [sms.from]
      );
      ids.push(created.insertId);
    }

    let messageId: number | null = null;
    if (sms.optOut) {
      for (const id of ids) {
        await db.execute(
          "UPDATE clients SET status='blocked', smsConsent=0, smsOptOutAt=COALESCE(smsOptOutAt,NOW()), marketingSmsAt=NULL, marketingSmsPhone=NULL WHERE id=?",
          [id]
        );
      }
    } else {
      if (ids.length !== 1) throw Error();
      // START/HELP may reach the owner, but never grant consent, clear a
      // block, dispatch an automatic response or invoke the agent.
      const [message] = await db.execute<mysql.ResultSetHeader>(
        "INSERT INTO messages (clientId,direction,channel,body,senderType,status,action) VALUES (?,'inbound','sms',?,'client','new','hand_off')",
        [ids[0], sms.body]
      );
      messageId = message.insertId;
    }
    await db.execute(
      "INSERT INTO studio_sms_receipts (sid,tag,messageId) VALUES (?,?,?)",
      [sms.sid, tag, messageId]
    );
    await db.commit();
    return "accepted";
  } catch {
    try {
      await db.rollback();
    } catch {
      db.destroy();
    }
    throw Error("SMS receipt unavailable");
  } finally {
    db.release();
  }
}
