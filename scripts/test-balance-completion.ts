// Use only an empty disposable MySQL instance on loopback. No dotenv,
// real provider configuration, listener, scheduler or payment request.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import type { TrpcContext } from "../server/_core/context";

const port = Number(process.env.BALANCE_FIXTURE_PORT);
assert(Number.isInteger(port) && port > 1024 && port <= 65535);
assert(
  process.env.NODE_ENV !== "production" && !process.env.RAILWAY_PROJECT_ID
);
assert(
  !Object.keys(process.env).some(k =>
    /^(DATABASE_URL|STRIPE_|TWILIO_|GOOGLE_|RESEND_|REVIEW_PROFILE)/.test(k)
  )
);
const base = "mysql://root@127.0.0.1:" + port + "/";
const root = await mysql.createConnection(base);
const name = "balance_" + randomUUID().replaceAll("-", "");
await root.query("CREATE DATABASE " + name);
await root.end();
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: base + name,
  STRIPE_SECRET_KEY: "synthetic-configuration-only",
  PUBLIC_BASE_URL: "https://studio.invalid",
  MESSAGING_MOCK: "1",
  AUTOMATED_MESSAGING_ENABLED: "false",
});
let requests = 0;
globalThis.fetch = async () => {
  requests++;
  throw Error("External requests refused");
};
const conn = await mysql.createConnection(base + name);
await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
const { appRouter } = await import("../server/routers");
const db = await import("../server/db");
const { isMessagingMocked } = await import("../server/integrations/mock");
assert(isMessagingMocked());
const caller = (role: "admin" | "user", clientId: number | null) =>
  appRouter.createCaller({
    user: { id: clientId ?? 9, clientId, role },
    req: { protocol: "https", headers: {} },
    res: {},
  } as TrpcContext);
const admin = caller("admin", null);
const client = caller("user", 1);
const other = caller("user", 2);
async function book(day: number, extra = {}) {
  const result = await db.createAppointmentChecked({
    clientId: 1,
    serviceType: "Fixture session",
    durationMinutes: 60,
    startTime: new Date(Date.UTC(2030, 2, day, 17)),
    endTime: new Date(Date.UTC(2030, 2, day, 18)),
    status: "confirmed",
    price: 115,
    depositStatus: "paid",
    depositAmountCents: 2000,
    ...extra,
  });
  return result.insertId;
}
async function count(sql: string, id: number) {
  const [rows] = await conn.execute<mysql.RowDataPacket[]>(sql, [id]);
  return Number(rows[0].n);
}
const invoiceCount = (id: number) =>
  count("SELECT COUNT(*) n FROM invoices WHERE appointmentId=?", id);
const sent = (id: number) =>
  count(
    "SELECT COUNT(*) n FROM notification_log WHERE recipient='client' AND appointmentId=?",
    id
  );
const complete = (id: number) =>
  admin.appointments.update({ id, status: "completed" });
try {
  await conn.query(
    "INSERT INTO clients (name,email,phone,channel,smsConsent) VALUES ('Fixture','visit@example.test','+12025550153','both',1),('Other','other@example.test',NULL,'email',0)"
  );
  await conn.query(
    "INSERT INTO business_settings (businessHours,paymentMode) VALUES ('{}','stripe')"
  );
  const id = await book(1);
  await assert.rejects(client.appointments.requestBalance({ id }));
  const first = await complete(id);
  assert.equal(first.balanceRequest?.status, "created");
  const again = await complete(id);
  assert.equal(again.balanceRequest, null);
  assert.equal(
    (await admin.appointments.requestBalance({ id })).status,
    "skipped"
  );
  assert.equal((await client.account.balance())?.total, 95);
  assert.equal(await other.account.balance(), null);
  assert.equal(await invoiceCount(id), 1);
  const deliveryCount = await sent(id);
  console.log("OBSERVED disabled client notification count", deliveryCount);

  const concurrentId = await book(2);
  await db.updateAppointmentAsAdmin(concurrentId, { status: "completed" });
  // Expose any gap between the existence check and INSERT under load.
  await conn.query(
    "CREATE TRIGGER delay_balance BEFORE INSERT ON invoices FOR EACH ROW DO SLEEP(0.25)"
  );
  const concurrent = await Promise.allSettled(
    Array.from({ length: 8 }, () =>
      admin.appointments.requestBalance({ id: concurrentId })
    )
  );
  await conn.query("DROP TRIGGER delay_balance");
  const failures = concurrent.filter(item => item.status === "rejected").length;
  const invoices = await invoiceCount(concurrentId);
  console.log(
    "OBSERVED simultaneous requests",
    concurrent.length,
    "failures",
    failures,
    "invoices",
    invoices
  );
  assert.equal(deliveryCount, 0);
  assert.equal(failures, 0);
  assert.equal(invoices, 1);
  assert.equal(await sent(concurrentId), 0);
  assert.equal(
    concurrent.filter(
      item => item.status === "fulfilled" && item.value.status === "created"
    ).length,
    1
  );
  console.log(
    "PASS authorized completion and Account, same visit retry and concurrent requests, no customer notices"
  );

  const [purchase] = await conn.execute<mysql.ResultSetHeader>(
    "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,amountCents) VALUES (1,1,'Fixture',2,10000)"
  );
  const covered = await book(3, {
    clientPackageId: purchase.insertId,
    bookingRequestId: randomUUID(),
  });
  assert.equal((await complete(covered)).balanceRequest?.status, "skipped");
  assert.equal(await invoiceCount(covered), 0);
  await conn.query("UPDATE business_settings SET paymentMode='zelle'");
  const zelle = await book(4);
  assert.equal((await complete(zelle)).balanceRequest?.status, "skipped");
  assert.equal(await invoiceCount(zelle), 0);
  console.log("PASS package-covered and Zelle controls");
  await conn.query("UPDATE business_settings SET paymentMode='stripe'");
  process.env.AUTOMATED_MESSAGING_ENABLED = "true";
  const positive = await book(5);
  await complete(positive);
  await complete(positive);
  assert.equal(await sent(positive), 2);
  assert.equal(await invoiceCount(positive), 1);
  assert.equal(requests, 0);
  console.log("PASS enabled mock SMS and email once each, no network fetch");
} finally {
  await conn.end();
  const pool = (await db.getDb())?.$client;
  await pool?.end();
}
