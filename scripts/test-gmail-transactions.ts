/** Local synthetic Gmail state/cursor/deduplication tests. No provider calls. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
const target = new URL(
  process.env.GMAIL_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql"
);
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname));
assert.notEqual(process.env.NODE_ENV, "production");
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_gmail_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
const conn = await mysql.createConnection(target.toString());
const domain = await import("../server/db");
const gmail = await import("../server/gmailState");
async function rows(query: string, params: unknown[] = []) {
  const [data] = await conn.query<mysql.RowDataPacket[]>(query, params);
  return data;
}
const mailbox = "owner@example.com";
const email = (id: string) => ({
  messageId: id,
  threadId: `thread_${id}`,
  from: "Synthetic sender <sender@example.com>",
  fromEmail: "sender@example.com",
  subject: "Synthetic subject",
  body: "Synthetic mail body",
  date: new Date(),
});
async function baseline(cursor = "100") {
  const state = (await gmail.getGmailSyncStatus())!;
  await gmail.recordGmailWatch({
    generation: state.generation,
    mailbox,
    historyId: cursor,
    expiration: String(Date.now() + 86400000),
    approvedBaseline: cursor,
  });
}
try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query(
    "INSERT INTO business_settings(email,googleCalendarId) VALUES ('contact@example.com','preserved-calendar')"
  );
  const state = await gmail.issueGmailState(
    1,
    "synthetic-session",
    "https://practice.example.com"
  );
  assert.equal(
    (await rows("SELECT stateHash FROM gmail_oauth_states"))[0].stateHash ===
      state,
    false
  );
  assert.equal(
    await gmail.consumeGmailState(
      state,
      1,
      "wrong-session",
      "https://practice.example.com"
    ),
    false
  );
  assert.equal(
    await gmail.consumeGmailState(
      state,
      2,
      "synthetic-session",
      "https://practice.example.com"
    ),
    false
  );
  assert.equal(
    await gmail.consumeGmailState(
      state,
      1,
      "synthetic-session",
      "https://wrong.example.com"
    ),
    false
  );
  const consumed = await Promise.all(
    Array.from({ length: 8 }, () =>
      gmail.consumeGmailState(
        state,
        1,
        "synthetic-session",
        "https://practice.example.com"
      )
    )
  );
  assert.equal(consumed.filter(Boolean).length, 1);
  const expired = await gmail.issueGmailState(
    1,
    "synthetic-session",
    "https://practice.example.com"
  );
  await conn.query(
    "UPDATE gmail_oauth_states SET expiresAt=DATE_SUB(NOW(), INTERVAL 1 SECOND)"
  );
  assert.equal(
    await gmail.consumeGmailState(
      expired,
      1,
      "synthetic-session",
      "https://practice.example.com"
    ),
    false
  );
  console.log(
    "PASS OAuth state hashed, user/session/origin-bound, expiring and consumed once under concurrency"
  );

  await gmail.saveGmailConnection("synthetic-refresh-token", mailbox);
  const settings = (
    await rows("SELECT email,googleCalendarId FROM business_settings")
  )[0];
  assert.equal(settings.email, "contact@example.com");
  assert.equal(settings.googleCalendarId, "preserved-calendar");
  await assert.rejects(gmail.claimGmailSync(mailbox), /BASELINE_REQUIRED/);
  const initial = (await gmail.getGmailSyncStatus())!;
  await gmail.recordGmailWatch({
    generation: initial.generation,
    mailbox,
    historyId: "900",
    expiration: String(Date.now() + 86400000),
  });
  assert.equal((await gmail.getGmailSyncStatus())!.status, "resync_required");
  await baseline();
  await gmail.recordGmailWatch({
    generation: initial.generation,
    mailbox,
    historyId: "999",
    expiration: String(Date.now() + 86400000),
  });
  assert.equal((await gmail.getGmailSyncStatus())!.historyId, "100");
  await assert.rejects(
    gmail.claimGmailSync("other@example.com"),
    /MAILBOX_MISMATCH/
  );
  console.log(
    "PASS mailbox connection preserves business identity; watch renewal never substitutes unprocessed cursor"
  );

  const claims = await Promise.allSettled(
    Array.from({ length: 5 }, () => gmail.claimGmailSync(mailbox))
  );
  assert.equal(claims.filter(r => r.status === "fulfilled").length, 1);
  const claim = (
    claims.find(r => r.status === "fulfilled") as PromiseFulfilledResult<
      Awaited<ReturnType<typeof gmail.claimGmailSync>>
    >
  ).value;
  assert.equal(claim.historyId, "100");
  await gmail.commitGmailHistory(claim, {
    historyId: "102",
    messages: [email("m1"), email("m1"), email("m2")],
  });
  assert.equal((await rows("SELECT COUNT(*) n FROM gmail_inbox"))[0].n, 2);
  assert.equal((await gmail.getGmailSyncStatus())!.historyId, "102");
  const repeat = await gmail.claimGmailSync(mailbox);
  await gmail.commitGmailHistory(repeat, {
    historyId: "103",
    messages: [{ ...email("m1"), body: "should not overwrite saved original" }],
  });
  assert.equal(
    (await rows("SELECT body FROM gmail_inbox WHERE messageId='m1'"))[0].body,
    "Synthetic mail body"
  );
  console.log(
    "PASS concurrent sync claim serializes; cursor and deduplicated inbox commit together"
  );

  const fail = await gmail.claimGmailSync(mailbox);
  await conn.query(
    "CREATE TRIGGER qa_gmail_fail BEFORE INSERT ON gmail_inbox FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic storage failure'"
  );
  try {
    await assert.rejects(
      gmail.commitGmailHistory(fail, {
        historyId: "104",
        messages: [email("m3")],
      })
    );
  } finally {
    await conn.query("DROP TRIGGER qa_gmail_fail");
  }
  assert.equal((await gmail.getGmailSyncStatus())!.historyId, "103");
  assert.equal((await rows("SELECT COUNT(*) n FROM gmail_inbox"))[0].n, 2);
  await gmail.releaseGmailSync(fail.lease);
  const retry = await gmail.claimGmailSync(mailbox);
  await gmail.commitGmailHistory(retry, {
    historyId: "104",
    messages: [email("m3")],
  });
  console.log(
    "PASS storage failure cannot advance cursor or lose mail; committed retry succeeds"
  );

  const delivered: string[] = [];
  await Promise.all(
    Array.from({ length: 5 }, () =>
      gmail.drainGmailInbox(async job => {
        delivered.push(job.messageId);
      })
    )
  );
  assert.deepEqual(delivered.sort(), ["m1", "m2", "m3"]);
  await gmail.drainGmailInbox(async () => {
    throw new Error("duplicate processing");
  });
  assert.equal(
    (
      await rows("SELECT COUNT(*) n FROM gmail_inbox WHERE state='processed'")
    )[0].n,
    3
  );
  console.log(
    "PASS durable inbox survives postcommit interruption and concurrent drains process each message once"
  );

  const ambiguous = await gmail.claimGmailSync(mailbox);
  await gmail.commitGmailHistory(ambiguous, {
    historyId: "105",
    messages: [email("m4"), email("m5")],
  });
  let attempts = 0;
  await gmail.drainGmailInbox(async () => {
    attempts++;
    throw new Error("private provider details");
  });
  await gmail.drainGmailInbox(async () => {
    attempts++;
  });
  assert.equal(attempts, 2);
  assert.equal((await gmail.getGmailSyncStatus())!.uncertainMessages, 2);
  assert(
    (
      await rows(
        "SELECT lastErrorCode FROM gmail_inbox WHERE state='uncertain'"
      )
    ).every(r => r.lastErrorCode === "PROCESSING_OUTCOME_UNKNOWN")
  );
  console.log(
    "PASS failed/ambiguous downstream outcomes require reconciliation and never blindly replay"
  );

  const abandoned = await gmail.claimGmailSync(mailbox);
  await gmail.commitGmailHistory(abandoned, {
    historyId: "106",
    messages: [email("m6")],
  });
  await conn.query(
    "UPDATE gmail_inbox SET state='processing',processingToken='synthetic-abandoned',processingUntil=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE messageId='m6'"
  );
  await gmail.drainGmailInbox(async () => {
    throw new Error("must not replay abandoned processing");
  });
  assert.equal(
    (await rows("SELECT state FROM gmail_inbox WHERE messageId='m6'"))[0].state,
    "uncertain"
  );
  const expiredClaim = await gmail.claimGmailSync(mailbox);
  await gmail.releaseGmailSync(expiredClaim.lease, true);
  await gmail.recordGmailWatch({
    generation: initial.generation,
    mailbox,
    historyId: "1000",
    expiration: String(Date.now() + 86400000),
  });
  assert.equal((await gmail.getGmailSyncStatus())!.status, "resync_required");
  assert.equal((await gmail.getGmailSyncStatus())!.historyId, "106");
  await baseline("106");
  console.log(
    "PASS interrupted processing stays uncertain; expired history requires approved resync, not watch reset"
  );

  const replaced = await gmail.claimGmailSync(mailbox);
  await baseline("200");
  await assert.rejects(
    gmail.commitGmailHistory(replaced, { historyId: "150", messages: [] }),
    /LEASE_LOST/
  );
  assert.equal((await gmail.getGmailSyncStatus())!.historyId, "200");
  await assert.rejects(baseline("0"));
  await assert.rejects(baseline("001"));
  console.log(
    "PASS approved baseline replacement fences old sync and rejects noncanonical cursors"
  );

  const stale = await gmail.claimGmailSync(mailbox);
  await gmail.saveGmailConnection(null, null);
  await assert.rejects(
    gmail.commitGmailHistory(stale, {
      historyId: "201",
      messages: [email("m7")],
    }),
    /LEASE_LOST/
  );
  assert.equal(
    (await rows("SELECT COUNT(*) n FROM gmail_inbox WHERE messageId='m7'"))[0]
      .n,
    0
  );
  assert.equal((await gmail.getGmailSyncStatus())!.status, "inactive");
  assert.equal(
    (await rows("SELECT googleRefreshToken FROM business_settings"))[0]
      .googleRefreshToken,
    null
  );
  console.log(
    "PASS disconnect/reconnection generation fences in-flight history writes without changing contact email"
  );
  console.log(`Synthetic database retained: ${name}`);
} finally {
  const db = await domain.getDb();
  if (db) await (db as unknown as { $client: mysql.Pool }).$client.end();
  await conn.end();
  await admin.end();
}
