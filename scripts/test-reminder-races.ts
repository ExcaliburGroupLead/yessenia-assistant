/** Local-only reminder schedule fencing regressions; retains synthetic database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { centralWallClock } from "../server/_core/time";

async function main() {
  assert.notEqual(process.env.NODE_ENV, "production");
  const target = new URL(process.env.REMINDER_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
  assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
  process.env.TZ = "UTC";
  await import("../server/testEnv");
  const admin = await mysql.createConnection(target.toString());
  const name = `yessenia_reminder_races_${Date.now()}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  target.pathname = `/${name}`;
  process.env.DATABASE_URL = target.toString();
  const conn = await mysql.createConnection(target.toString());
  const db = await import("../server/db");
  const { rescheduleCustomer } = await import("../server/customerRescheduling");
  const at = (day: number) => centralWallClock(new Date().getUTCFullYear() + 2, 11, day, 10, 0);
  const sentAt = new Date("2026-11-28T15:00:00Z");
  async function row(id: number) {
    const result = await db.getAppointmentById(id);
    assert(result);
    return result;
  }
  async function book(day: number) {
    return (await db.createAppointmentChecked({ clientId: 1, serviceType: "Synthetic reminder",
      durationMinutes: 60, startTime: at(day), endTime: new Date(+at(day) + 3600000), status: "scheduled" })).insertId;
  }
  async function move(id: number, day: number) {
    return rescheduleCustomer({ clientId: 1, appointmentId: id, requestId: randomUUID(),
      expectedStartTime: (await row(id)).startTime.toISOString(), startTime: at(day).toISOString() }, async () => []);
  }
  try {
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    await conn.query("INSERT INTO clients (name,email) VALUES ('Synthetic reminder client','reminder@example.com'),('Synthetic other','other.reminder@example.com')");
    const hours = Object.fromEntries(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(day => [day, { open: "09:00", close: "18:00", enabled: true }]));
    await conn.query("INSERT INTO business_settings (businessHours,bookingBufferMinutes) VALUES (?,15)", [JSON.stringify(hours)]);
    const id = await book(1), other = await book(8), original = await row(id), otherBefore = await row(other);
    assert.equal(await db.isAppointmentReminderCurrent(original), true);
    const marked = await Promise.all(Array.from({ length: 8 }, () => db.markAppointmentReminderSent(original, sentAt)));
    assert.equal(marked.filter(Boolean).length, 1);
    assert.equal(+(await row(id)).reminderSentAt!, +sentAt);
    assert.equal(await db.isAppointmentReminderCurrent(original), true, "same-pass email remains eligible after SMS marker");
    console.log("PASS concurrent unchanged markers write once; revalidation allows same-pass email");

    await move(id, 2);
    assert.equal((await row(id)).reminderSentAt, null);
    assert.equal(await db.isAppointmentReminderCurrent(original), false);
    assert.equal(await db.markAppointmentReminderSent(original, sentAt), false);
    await move(id, 1);
    const returned = await row(id);
    assert.equal(+returned.startTime, +original.startTime);
    assert(returned.effectRevision > original.effectRevision);
    assert.equal(await db.isAppointmentReminderCurrent(original), false);
    assert.equal(await db.markAppointmentReminderSent(original, sentAt), false);
    assert.equal(returned.reminderSentAt, null);
    console.log("PASS actual customer moves clear marker and fence stale observation including A→B→A");

    const overlap = await row(id);
    await Promise.all([move(id, 3), db.markAppointmentReminderSent(overlap, sentAt)]);
    assert.equal((await row(id)).reminderSentAt, null, "either marker precedes move and is reset, or stale marker is rejected");
    assert.equal(await db.markAppointmentReminderSent(overlap, sentAt), false);
    console.log("PASS overlapping customer reschedule and marker cannot mark new schedule");

    const current = await row(id);
    for (const changed of [{ clientId: 2 }, { endTime: new Date(+current.endTime + 1000) }, { startTime: new Date(+current.startTime + 1000) }, { effectRevision: current.effectRevision + 1 }, { id: 999999 }]) {
      assert.equal(await db.isAppointmentReminderCurrent({ ...current, ...changed }), false);
      assert.equal(await db.markAppointmentReminderSent({ ...current, ...changed }, sentAt), false);
    }
    assert.deepEqual(await row(other), otherBefore);
    console.log("PASS identity/schedule/revision mismatches and missing rows fail closed; unrelated row unchanged");

    for (const status of ["cancelled", "no_show", "completed", "confirmed"]) {
      const statusId = await book(10 + ["cancelled", "no_show", "completed", "confirmed"].indexOf(status));
      const observed = await row(statusId);
      // Isolate status predicate without relying on revision advancement.
      await conn.execute("UPDATE appointments SET status=? WHERE id=?", [status, statusId]);
      const eligible = status === "completed" || status === "confirmed";
      assert.equal(await db.isAppointmentReminderCurrent(observed), eligible);
      assert.equal(await db.markAppointmentReminderSent(observed, sentAt), eligible);
      assert.equal((await row(statusId)).reminderSentAt !== null, eligible);
    }
    console.log("PASS cancelled/no-show reject; completed and confirmed retain existing eligibility");
    console.log(`Synthetic database retained: ${name}`);
  } finally {
    const applicationDb = await db.getDb();
    if (applicationDb) await (applicationDb as unknown as { $client: mysql.Pool }).$client.end();
    await conn.end();
    await admin.end();
  }
}
await main();
