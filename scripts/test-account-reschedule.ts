/** Real account router + disposable localhost MySQL; providers unconfigured. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { parseBusinessDateTime } from "../shared/businessTime";
import type { TrpcContext } from "../server/_core/context";

async function main() {
  assert.notEqual(process.env.NODE_ENV, "production");
  const target = new URL(process.env.ACCOUNT_RESCHEDULE_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
  assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
  process.env.TZ = "UTC";
  // Must precede runtime app imports: removes all provider credentials, including owner notifications.
  await import("../server/testEnv");
  const originalFetch = globalThis.fetch;
  let attemptedFetches = 0;
  globalThis.fetch = async () => { attemptedFetches++; throw new Error("Provider network forbidden in synthetic account test"); };
  const admin = await mysql.createConnection(target.toString());
  const name = `yessenia_account_reschedule_${Date.now()}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  target.pathname = `/${name}`;
  process.env.DATABASE_URL = target.toString();
  const conn = await mysql.createConnection(target.toString());
  const db = await import("../server/db");
  try {
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    await conn.query("INSERT INTO clients (name,email) VALUES ('Synthetic moving client','move.account@example.com'),('Synthetic other client','other.move.account@example.com')");
    const hours = Object.fromEntries(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(day => [day, { open: "09:00", close: "18:00", enabled: true }]));
    await conn.query("INSERT INTO business_settings (businessHours,bookingBufferMinutes) VALUES (?,15)", [JSON.stringify(hours)]);
    const { ENV } = await import("../server/_core/env");
    const { isCalendarConfigured } = await import("../server/integrations/googleCalendar");
    assert.equal(ENV.forgeApiKey, "");
    assert.equal(ENV.forgeApiUrl, "");
    assert.equal(isCalendarConfigured((await db.getBusinessSettings())?.googleRefreshToken), false);
    const { appRouter } = await import("../server/routers");
    const caller = (clientId: number, signedIn = true) => appRouter.createCaller({
      user: signedIn ? { id: clientId, openId: `synthetic-move-${clientId}`, role: "user", clientId, email: `synthetic-move-${clientId}@example.com` } : null,
      req: { headers: {} }, res: {},
    } as TrpcContext);
    const year = new Date().getUTCFullYear() + 2;
    const oldStart = parseBusinessDateTime(`${year}-11-10`, "10:00");
    const newStart = parseBusinessDateTime(`${year}-11-12`, "11:30");
    async function book(clientId: number, startTime: Date) {
      return (await db.createAppointmentChecked({ clientId, serviceType: "Synthetic account move", status: "confirmed", durationMinutes: 60,
        startTime, endTime: new Date(+startTime + 3600000) })).insertId;
    }
    const id = await book(1, oldStart);
    const otherId = await book(2, parseBusinessDateTime(`${year}-11-14`, "10:00"));
    const before = (await db.getAppointmentById(id))!;
    const otherBefore = (await db.getAppointmentById(otherId))!;
    const beforeRead = await caller(1).account.appointments();
    assert.deepEqual(beforeRead.upcoming.map(a => a.id), [id]);
    const input = { appointmentId: id, expectedStartTime: oldStart.toISOString(), startTime: newStart.toISOString(), requestId: randomUUID() };
    const slots = await caller(1).account.rescheduleAvailability({ appointmentId: id, date: `${year}-11-12` });
    assert(slots.slots.some(slot => +new Date(slot.time) === +newStart), "requested Central slot advertised by real availability route");
    assert.deepEqual(await caller(1).account.reschedule(input), { success: true });
    const after = (await db.getAppointmentById(id))!;
    assert.equal(+after.startTime, +newStart);
    assert.equal(+after.endTime, +newStart + 3600000);
    assert.equal(after.effectRevision, before.effectRevision + 1);
    assert.equal(after.clientId, before.clientId);
    assert.equal(after.status, before.status);
    const afterRead = await caller(1).account.appointments();
    assert.deepEqual(afterRead.upcoming.map(a => a.id), [id]);
    assert.equal(+afterRead.upcoming[0].startTime, +newStart);
    assert.equal(+afterRead.upcoming[0].endTime, +newStart + 3600000);
    assert(!afterRead.upcoming.some(a => +a.startTime === +oldStart));
    console.log("PASS real account move persists exact Central-selected start/end; fresh account read shows only new schedule");

    const counts = async () => {
      const [rows] = await conn.query<mysql.RowDataPacket[]>("SELECT (SELECT COUNT(*) FROM reschedule_requests WHERE appointmentId=?) receipts, (SELECT COUNT(*) FROM notification_log WHERE appointmentId=?) notifications, (SELECT COUNT(*) FROM appointment_outbox WHERE appointmentId=?) effects", [id, id, id]);
      return rows[0];
    };
    const once = await counts();
    assert.equal(Number(once.receipts), 1);
    assert.equal(Number(once.notifications), 1);
    for (let i = 0; i < 3; i++) assert.deepEqual(await caller(1).account.reschedule(input), { success: true });
    assert.deepEqual(await db.getAppointmentById(id), after);
    assert.deepEqual(await counts(), once);
    assert.deepEqual(await caller(1).account.appointments(), afterRead);
    console.log("PASS three identical UUID retries preserve row/revision, one receipt, one local notification and unchanged held effect count");

    const stolen = { ...input, appointmentId: otherId, expectedStartTime: otherBefore.startTime.toISOString(), requestId: randomUUID() };
    await assert.rejects(caller(1).account.reschedule(stolen), /not found/i);
    await assert.rejects(caller(2).account.reschedule(input), /not found/i);
    await assert.rejects(caller(1, false).account.reschedule(input), /login|unauthorized|sign in/i);
    assert.deepEqual(await db.getAppointmentById(otherId), otherBefore);
    assert.deepEqual(await db.getAppointmentById(id), after);
    assert.deepEqual((await caller(2).account.appointments()).upcoming.map(a => a.id), [otherId]);
    assert.deepEqual(await counts(), once);
    const [customerMessages] = await conn.query<mysql.RowDataPacket[]>("SELECT COUNT(*) n FROM notification_log WHERE recipient='client' AND channel IN ('sms','email')");
    assert.equal(Number(customerMessages[0].n), 0);
    assert.equal(attemptedFetches, 0);
    const [live] = await conn.query<mysql.RowDataPacket[]>("SELECT COUNT(*) n FROM appointment_outbox WHERE executionMode <> 'record_only' OR state <> 'held'");
    assert.equal(Number(live[0].n), 0);
    console.log("PASS other-client mutation/replay and anonymous access denied; own reads isolated; zero fetch attempts and all recovery intents held");
    console.log(`Synthetic database retained: ${name}`);
  } finally {
    globalThis.fetch = originalFetch;
    await (await db.getDb() as any)?.$client?.end();
    await conn.end();
    await admin.end();
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Account reschedule regression failed"); process.exitCode = 1; });
