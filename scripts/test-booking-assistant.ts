/** Loopback only. No provider credentials or real messages. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { centralWallClock } from "../server/_core/time";

assert.notEqual(process.env.NODE_ENV, "production");
assert(!process.env.RAILWAY_PROJECT_ID && !process.env.DATABASE_URL);
const target = new URL("mysql://root@127.0.0.1:3307/mysql");
const admin = await mysql.createConnection(target.toString());
const name = "yessenia_assistant_test_" + Date.now();
await admin.query("CREATE DATABASE " + name);
target.pathname = "/" + name;
Object.assign(process.env, {
  DATABASE_URL: target.toString(),
  NODE_ENV: "test",
  AUTOMATED_MESSAGING_ENABLED: "true",
  OWNER_PHONE: "+17135550197",
  TWILIO_PHONE_NUMBER: "+12025550123",
  MESSAGING_MOCK: "1",
});
const conn = await mysql.createConnection(target.toString());
const domain = await import("../server/db");
const db = (await domain.getDb())!;
const { maybeSendDailyDigest, readBrief } = await import(
  "../server/eveningBrief"
);
const rows = async (q: string) =>
  (await conn.query<mysql.RowDataPacket[]>(q))[0];

try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query(
    "INSERT INTO clients(name,phone,email,channel,smsConsent) VALUES ('Example Private','+17135550110','fixture@example.com','both',1)"
  );
  const year = new Date().getUTCFullYear() + 1;
  const evening = centralWallClock(year, 12, 31, 19);
  const startTime = centralWallClock(year + 1, 1, 1, 9);
  await domain.createAppointmentChecked({
    clientId: 1,
    serviceType: "Private service",
    durationMinutes: 60,
    startTime,
    endTime: new Date(+startTime + 3600000),
    status: "scheduled",
  });
  const brief = await readBrief(evening);
  assert.match(brief.summary, /9:00 AM pending/);
  assert.doesNotMatch(brief.summary, /Private|555|example.com/);
  const results = await Promise.all(
    Array.from({ length: 6 }, () => maybeSendDailyDigest(evening))
  );
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await maybeSendDailyDigest(new Date(+evening + 3600000)), false);
  const receipts = await rows(
    "SELECT * FROM notification_log WHERE recipient='yessenia'"
  );
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].status, "sent");
  assert.match(receipts[0].twilioSid, /^mock_sms_/);
  console.log(
    "PASS one private evening brief from six workers, no duplicate on replay, pending status and Central year boundary"
  );
  const gmail = await import("../server/gmailState");
  const { pollBookingMailbox, startBookingMailbox } = await import(
    "../server/bookingMailbox"
  );
  const mailbox = "studio@example.com";
  await gmail.saveGmailConnection("synthetic", mailbox);
  const profile = async () => ({ emailAddress: mailbox, historyId: "700" });
  await assert.rejects(startBookingMailbox(mailbox, profile), /NOT_READY/);
  process.env.GMAIL_BOOKING_MAILBOX = mailbox;
  await assert.rejects(
    startBookingMailbox(mailbox, async () => ({
      emailAddress: "different@example.com",
      historyId: "701",
    })),
    /MISMATCH/
  );
  const starts = await Promise.allSettled([
    startBookingMailbox(mailbox, profile),
    startBookingMailbox(mailbox, profile),
  ]);
  assert.equal(starts.filter(r => r.status === "fulfilled").length, 1);
  const deliveries: string[] = [];
  const receive = async (e: { messageId: string }) => {
    deliveries.push(e.messageId);
  };
  const fetchBatch = async (token: string, cursor: string, scope?: string) => {
    assert.equal(token, "synthetic");
    assert.equal(scope, mailbox);
    assert(["700", "701"].includes(cursor));
    return {
      historyId: "701",
      messages: [
        {
          messageId: "id1",
          threadId: "thread1",
          from: "fixture@example.com",
          fromEmail: "fixture@example.com",
          subject: "Session request",
          body: "Synthetic",
          date: new Date(),
        },
      ],
    };
  };
  assert.equal(await pollBookingMailbox(receive, fetchBatch), true);
  assert.equal(await pollBookingMailbox(receive, fetchBatch), true);
  assert.deepEqual(deliveries, ["id1"]);
  process.env.AUTOMATED_MESSAGING_ENABLED = "false";
  assert.equal(await pollBookingMailbox(receive, fetchBatch), false);
  process.env.AUTOMATED_MESSAGING_ENABLED = "true";
  await assert.rejects(
    pollBookingMailbox(receive, async () => {
      throw Object.assign(Error("expired"), { code: "HISTORY_EXPIRED" });
    })
  );
  assert.equal(await pollBookingMailbox(receive, fetchBatch), false);
  await assert.rejects(startBookingMailbox(mailbox, profile), /NOT_READY/);
  console.log(
    "PASS designated mailbox only, single future baseline, no duplicate on redelivery, automation hold and expired history stop"
  );
} finally {
  await (db as unknown as { $client: mysql.Pool }).$client.end();
  await conn.end();
  await admin.end();
}
