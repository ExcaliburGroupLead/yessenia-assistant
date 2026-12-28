/** Loopback only. No provider credentials or real messages. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { centralWallClock } from "../server/_core/time";

assert.notEqual(process.env.NODE_ENV, "production");
for (const key of Object.keys(process.env)) {
  if (
    /^(GOOGLE_|STRIPE_|RESEND_|ANTHROPIC_|OPENAI_|BUILT_IN_FORGE_|GMAIL_|TWILIO_|AGENT_MODE_OVERRIDE)/.test(
      key
    )
  )
    throw Error("Use a clean synthetic environment");
}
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
// The inspection client reads the disposable MySQL server's UTC timestamps.
// Leave the app connection untouched so each host time zone is exercised.
const conn = await mysql.createConnection({
  uri: target.toString(),
  timezone: "Z",
});
await conn.query("SET time_zone = '+00:00'");
const domain = await import("../server/db");
const db = (await domain.getDb())!;
const { maybeSendDailyDigest, readBrief } = await import(
  "../server/eveningBrief"
);
const rows = async (q: string) =>
  (await conn.query<mysql.RowDataPacket[]>(q))[0];

try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await migrate(drizzle(conn), {
    migrationsFolder: "./drizzle/full",
    migrationsTable: "__drizzle_full_migrations",
  });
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
  // Run the actual Gmail callback and the signed-route payload handler against
  // the same open calendar. Provider adapters use the built-in local mocks.
  const { processBookingEmail, registerWebhooks } = await import(
    "../server/webhooks"
  );
  const { default: express } = await import("express");
  const { once } = await import("node:events");
  // Use the next summer after the winter brief above.
  const bookingYear = year + 1;
  const targetDate = bookingYear + "-06-10";
  const keys = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  await domain.upsertBusinessSettings({
    agentMode: "auto",
    paymentMode: "zelle",
    requireIntakeSigned: true,
    businessHours: Object.fromEntries(
      keys.map(k => [k, { enabled: true, open: "08:00", close: "18:00" }])
    ),
    services: [
      {
        name: "Sports Massage — 90 Min",
        price: 190,
        durationMinutes: 90,
        description: "Synthetic service",
      },
    ],
  });
  const book = async () => ({
    historyId: "702",
    messages: [
      {
        messageId: "session2",
        threadId: "thread2",
        from: "fixture@example.com",
        fromEmail: "fixture@example.com",
        subject: "Session request",
        body: `Please book a 90-minute Sports Massage on ${targetDate} at 10 AM`,
        date: new Date(),
      },
    ],
  });
  await pollBookingMailbox(processBookingEmail, book);
  await pollBookingMailbox(processBookingEmail, book);
  const booked = await rows(
    "SELECT * FROM appointments WHERE serviceType LIKE 'Sports%'"
  );
  assert.equal(booked.length, 1);
  assert.equal(booked[0].status, "confirmed");
  assert.equal(booked[0].price, 190);
  assert.equal(+booked[0].startTime, +centralWallClock(bookingYear, 6, 10, 10));
  assert(booked[0].confirmationSentAt);
  const confirmationReceipts = () =>
    rows(
      "SELECT channel,body FROM notification_log WHERE type='confirmation' AND recipient='client' AND appointmentId IS NOT NULL ORDER BY id"
    );
  const emailOnly = await confirmationReceipts();
  assert.deepEqual(
    emailOnly.map(r => r.channel),
    ["email"]
  );
  assert.match(emailOnly[0].body, /10:00 AM.*11:30 AM/);
  assert.match(emailOnly[0].body, /Zelle at your visit/);
  assert.match(emailOnly[0].body, /sign in to Account/);
  assert.doesNotMatch(emailOnly[0].body, /reply to this email/i);
  assert.equal(
    (
      await rows(
        "SELECT * FROM messages WHERE calendarAction='create' AND appointmentId IS NOT NULL"
      )
    ).length,
    1
  );
  console.log(
    "PASS Gmail delivery and replay booked one exact visit, without owner approval"
  );
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  registerWebhooks(app);
  const http = app.listen(0, "127.0.0.1");
  await once(http, "listening");
  try {
    const address = http.address();
    assert(address && typeof address === "object");
    const twilio = (await import("twilio")).default;
    const secret = (await import("node:crypto")).randomUUID();
    const base = "https://fixture.example.com";
    const path = "/api/webhooks/twilio/inbound";
    process.env.TWILIO_AUTH_TOKEN = secret;
    process.env.PUBLIC_BASE_URL = base;
    const sms = async (
      sid: string,
      body: string,
      to = "+12025550123",
      valid = true
    ) => {
      const fields = {
        MessageSid: "SM" + sid.repeat(32),
        From: "+17135550110",
        To: to,
        Body: body,
      };
      const signature = twilio.getExpectedTwilioSignature(
        secret,
        base + (valid ? path : "/wrong"),
        fields
      );
      return (
        await fetch(`http://127.0.0.1:${address.port}${path}`, {
          method: "POST",
          headers: { "X-Twilio-Signature": signature },
          body: new URLSearchParams(fields),
        })
      ).status;
    };
    const command = `Book Sports Massage 90 min on ${targetDate} at 2 PM CT`;
    assert.equal(await sms("f", command, "+12025550123", false), 403);
    assert.equal(await sms("e", command, "+12025550124"), 400);
    assert.deepEqual(
      await Promise.all([
        sms("a", command),
        sms("a", command),
        sms("a", command),
      ]),
      [200, 200, 200]
    );
    const requests = await rows(
      "SELECT * FROM appointments WHERE serviceType LIKE 'Sports%' ORDER BY startTime"
    );
    assert.equal(requests.length, 2);
    assert.equal(
      +requests[1].startTime,
      +centralWallClock(bookingYear, 6, 10, 14)
    );
    assert.equal(requests[1].status, "confirmed");
    const confirmations = await confirmationReceipts();
    assert.deepEqual(
      confirmations.map(r => r.channel),
      ["email", "sms"]
    );
    assert.match(confirmations[1].body, /2:00 PM/);
    assert.match(confirmations[1].body, /Zelle at your visit/);
    assert.equal(
      (
        await rows(
          "SELECT * FROM messages WHERE direction='inbound' AND channel='sms'"
        )
      ).length,
      1
    );
    assert.equal(await sms("b", command), 200);
    assert.equal(await sms("c", "Book a massage tomorrow"), 200);
    assert.equal(
      (
        await rows(
          "SELECT * FROM messages WHERE direction='outbound' AND body LIKE '%unavailable%'"
        )
      ).length,
      1
    );
    assert.equal(
      (
        await rows(
          "SELECT * FROM messages WHERE direction='outbound' AND body LIKE '%Please send one service%'"
        )
      ).length,
      1
    );
    assert.equal(await sms("d", "STOP"), 200);
    assert.equal(await sms("e", command.replace("2 PM", "4 PM")), 200);
    assert.equal(
      (
        await rows(
          "SELECT * FROM appointments WHERE serviceType LIKE 'Sports%'"
        )
      ).length,
      2
    );
    assert.equal(
      (await rows("SELECT * FROM notification_log WHERE recipient='yessenia'"))
        .length,
      1
    );
    assert.equal(
      (await rows("SELECT * FROM messages WHERE status='pending_review'"))
        .length,
      1
    );
    console.log(
      "PASS SMS duplicate delivery, wrong destination, exact booking, alternatives, clarification, STOP and zero additional owner alerts"
    );
  } finally {
    http.close();
  }

  const afterBrief = new Date(+evening + 60000);
  await conn.execute(
    "INSERT INTO notification_log(type,recipient,channel,status,deliveryStatus,body,createdAt) VALUES ('custom','yessenia','push','failed','calendar_unverified','Check original calendar block',?),('custom','yessenia','push','pending','brief_only','Visit moved',?)",
    [afterBrief, afterBrief]
  );
  const preview = await readBrief(new Date(+evening + 120000));
  assert.match(preview.summary, /1 rescheduled visit/);
  assert.match(preview.summary, /1 calendar update to verify/);
  assert.doesNotMatch(
    preview.summary,
    /failed deliver|Check original calendar block/
  );
  assert.equal(preview.calendarIssues.length, 1);
  assert.equal(preview.calendarIssues[0].body, "Check original calendar block");
  console.log(
    "PASS schedule changes and sync issues separated from delivery failures"
  );
  // Place both synthetic requests on the day of the simulated brief.
  // Only their creation dates move. Keep the booked slots and receipts intact.
  const summer = centralWallClock(bookingYear, 6, 9, 19);
  const [dated] = await conn.execute<mysql.ResultSetHeader>(
    "UPDATE appointments SET createdAt=? WHERE serviceType=?",
    [centralWallClock(bookingYear, 6, 9, 16), "Sports Massage — 90 Min"]
  );
  assert.equal(dated.affectedRows, 2);
  assert.equal(await maybeSendDailyDigest(new Date(+summer - 60000)), false);
  assert.equal(await maybeSendDailyDigest(summer), true);
  assert.equal(await maybeSendDailyDigest(new Date(+summer + 300000)), false);
  const ownerReceipts = await rows(
    "SELECT status,twilioSid,body FROM notification_log WHERE recipient='yessenia' ORDER BY id"
  );
  // Two briefs, with the two explicit calendar fixtures above between them.
  assert.deepEqual(
    ownerReceipts.map(r => r.status),
    ["sent", "failed", "pending", "sent"]
  );
  const sent = ownerReceipts[3];
  assert.equal(sent.status, "sent");
  assert.match(sent.twilioSid, /^mock_sms_/);
  assert.match(sent.body, /2 new bookings since the last brief/);
  assert.match(sent.body, /Tomorrow .*CT.*10:00 AM, 2:00 PM/);
  assert.match(sent.body, /Next 7 days .*2 visits/);
  assert.doesNotMatch(sent.body, /Private|555|example\.com|Sports Massage/);
  console.log(
    "PASS both client confirmations match one 7 PM Central brief, two visits, no early or repeat send"
  );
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
