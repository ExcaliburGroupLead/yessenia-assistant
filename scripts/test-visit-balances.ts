// Called by test:trial, in a separate process and schema after the trial has
// stopped. The optional balance operation has no public or trial route.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";

const port = Number(process.env.TEST_MYSQL_PORT);
assert(Number.isInteger(port) && port > 1024 && port <= 65535);
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.RESTORED_FIXTURE, "local-only");
assert(
  !Object.keys(process.env).some(k =>
    /^(DATABASE_URL|RAILWAY_|STRIPE_|TWILIO_|GOOGLE_|RESEND_|REVIEW_PROFILE|STUDIO_OWNER_TRIAL)/.test(
      k
    )
  )
);
await import("./restored-admin-stubs.mjs"); // Only the disposable port is reachable.
const base = "mysql://root@127.0.0.1:" + port + "/";
const conn = await mysql.createConnection(base);
const name = "balance_" + randomUUID().replaceAll("-", "");
await conn.query("CREATE DATABASE " + name);
await conn.query("USE " + name);
Object.assign(process.env, {
  DATABASE_URL: base + name,
  AUTOMATED_MESSAGING_ENABLED: "false",
  STRIPE_SECRET_KEY: "synthetic-configuration-only",
  MESSAGING_MOCK: "1",
});
const db = await import("../server/db");
const { insertLinkedInvoice } = await import("../server/practice");
const { requestBalanceAfterVisit } = await import("../server/visitBalance");
const rows = async (sql: string, args: number[] = []) =>
  (await conn.execute<mysql.RowDataPacket[]>(sql, args))[0];
const notices: string[] = [];
const committed: number[] = [];
const request = (id: number) =>
  requestBalanceAfterVisit(id, async (invoiceId, channel) => {
    // Independent connection. Record the observed result outside the adapter
    // since adapter failures are intentionally non-fatal after commit.
    notices.push(invoiceId + "-" + channel);
    const found = await rows(
      "SELECT id FROM invoices WHERE id=? AND appointmentId=? AND status='sent'",
      [invoiceId, id]
    );
    if (found.length === 1) committed.push(invoiceId);
    return found.length === 1;
  });
let day = 0;
async function visit(clientId = 1) {
  day++;
  const { insertId } = await db.createAppointmentChecked({
    clientId,
    serviceType: "Synthetic session",
    price: 115,
    durationMinutes: 60,
    status: "completed",
    depositStatus: "paid",
    depositAmountCents: 2000,
    startTime: new Date(Date.UTC(2030, 2, day, 17)),
    endTime: new Date(Date.UTC(2030, 2, day, 18)),
  });
  return insertId;
}
async function race(id: number) {
  const results = await Promise.all(
    Array.from({ length: 8 }, () => request(id))
  );
  assert.equal(results.filter(r => r === null).length, 7);
  const winner = results.find(Boolean);
  assert(winner);
  const records = await rows(
    "SELECT id,total,status FROM invoices WHERE appointmentId=?",
    [id]
  );
  assert.equal(records.length, 1);
  assert.equal(records[0].id, winner.invoiceId);
  assert.equal(Number(records[0].total), 95);
  assert.equal(records[0].status, "sent");
  return winner;
}
try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query(
    "INSERT INTO business_settings (businessHours,paymentMode) VALUES ('{}','stripe')"
  );
  await conn.query(
    "INSERT INTO clients (name,email,phone,channel,smsConsent) VALUES ('Fixture','one@example.test','+12025550111','both',1),('Other','two@example.test','+12025550112','both',1)"
  );
  await conn.query(
    "CREATE TRIGGER delay_balance BEFORE INSERT ON invoices FOR EACH ROW DO SLEEP(0.10)"
  );
  const silent = await race(await visit());
  assert.equal(silent.channelsAccepted, 0);
  assert.deepEqual(notices, []);
  console.log(
    "PASS eight attempts, one $95 balance after $20 deposit, no disabled notices"
  );

  await conn.execute(
    "UPDATE invoices SET invoiceNumber='INV-9999' WHERE id=?",
    [silent.invoiceId]
  );
  const left = await visit();
  const right = await visit(2);
  const manualId = await visit();
  const [a, b, manual] = await Promise.all([
    request(left),
    request(right),
    insertLinkedInvoice({
      clientId: 1,
      appointmentId: manualId,
      invoiceDate: "2025-01-02",
      lineItems: [
        { description: "Fixture", quantity: 1, unitPrice: 21, total: 21 },
      ],
      subtotal: 21,
      total: 21,
      status: "draft",
    }),
  ]);
  assert(a && b);
  assert.deepEqual([a.invoiceNumber, b.invoiceNumber, manual].sort(), [
    "INV-10000",
    "INV-10001",
    "INV-10002",
  ]);
  assert.equal(await request(manualId), null);
  assert.equal((await rows("SELECT id FROM invoices")).length, 4);
  assert.deepEqual(notices, []);
  console.log(
    "PASS concurrent balances across clients plus a manual draft through INV-10002, linked draft blocks a second balance"
  );

  process.env.AUTOMATED_MESSAGING_ENABLED = "true";
  const id = await visit();
  const positive = await race(id);
  assert.equal(positive.channelsAccepted, 2);
  assert.equal(await request(id), null);
  assert.equal(await request(left), null);
  assert.deepEqual(notices, [
    positive.invoiceId + "-sms",
    positive.invoiceId + "-email",
  ]);
  assert.deepEqual(committed, [positive.invoiceId, positive.invoiceId]);
  console.log(
    "PASS only the committed winner offered one synthetic notice per eligible channel"
  );

  const rollback = await visit();
  await conn.query(
    "CREATE TRIGGER refuse_invoice BEFORE INSERT ON invoices FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture refuses insert'"
  );
  await assert.rejects(request(rollback));
  assert.equal(
    (await rows("SELECT id FROM invoices WHERE appointmentId=?", [rollback]))
      .length,
    0
  );
  await conn.query("DROP TRIGGER refuse_invoice");
  for (const change of [
    "status='confirmed'",
    "clientPackageId=1",
    "depositStatus='pending'",
    "price=20",
  ]) {
    const skipped = await visit();
    await conn.execute("UPDATE appointments SET " + change + " WHERE id=?", [
      skipped,
    ]);
    assert.equal(await request(skipped), null);
  }
  await conn.query("UPDATE business_settings SET paymentMode='zelle'");
  assert.equal(await request(await visit()), null);
  assert.equal((await rows("SELECT id FROM invoices")).length, 5);
  assert.equal(notices.length, 2);
  console.log(
    "PASS rollback, pending deposit, uncompleted, package, zero balance and Zelle controls"
  );
} finally {
  await conn.end();
  await (await db.getDb())?.$client.end();
}
