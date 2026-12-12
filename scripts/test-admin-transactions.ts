/** Local-only synthetic atomic admin-edit regressions; retains its new database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
const target = new URL(process.env.ADMIN_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Admin tests require localhost");
assert.notEqual(process.env.NODE_ENV, "production");
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_admin_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
const conn = await mysql.createConnection(target.toString());
const db = await import("../server/db");
const year = new Date().getUTCFullYear() + 2;
const at = (day: number, hour = 16, minute = 0) => new Date(Date.UTC(year, 10, day, hour, minute));
async function rows(sql: string, args: unknown[] = []) { return (await conn.query<mysql.RowDataPacket[]>(sql, args))[0]; }
async function row(id: number) { return (await rows("SELECT * FROM appointments WHERE id=?", [id]))[0]; }
async function effects(id: number) { return rows("SELECT * FROM appointment_outbox WHERE appointmentId=? ORDER BY id", [id]); }
async function book(day: number, extra = {}) {
  return (await db.createAppointmentChecked({ clientId: 1, serviceType: "Synthetic QA", startTime: at(day), endTime: at(day, 17), durationMinutes: 60, status: "scheduled", ...extra })).insertId;
}
async function purchase() {
  const [p] = await conn.query<mysql.ResultSetHeader>("INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,amountCents) VALUES (1,1,'Synthetic admin package',2,10000)");
  return p.insertId;
}
try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query("INSERT INTO clients (name,email) VALUES ('Synthetic Admin QA','admin-qa@example.com')");
  await conn.query("INSERT INTO business_settings (businessHours,bookingBufferMinutes) VALUES ('{}',30)");
  const pkg = await purchase();
  const completed = await book(1, { clientPackageId: pkg, bookingRequestId: randomUUID() });
  await db.updateAppointmentAsAdmin(completed, { status: "completed" });
  const original = await row(completed), priorEffects = await effects(completed);
  await assert.rejects(db.updateAppointmentAsAdmin(completed, { startTime: at(2), status: "cancelled", serviceType: "Changed", notes: "Must roll back" }), /reconciliation/);
  assert.deepEqual(await row(completed), original);
  assert.deepEqual(await effects(completed), priorEffects);
  assert.equal((await rows("SELECT sessionsUsed FROM client_packages WHERE id=?", [pkg]))[0].sessionsUsed, 1);
  console.log("PASS rejected performed-package cancellation rolls back time/service/notes and all effects");

  const editable = await book(3), before = await row(editable);
  await conn.query("UPDATE appointments SET reminderSentAt=NOW() WHERE id=?", [editable]);
  const result = await db.updateAppointmentAsAdmin(editable, { startTime: at(4, 3), status: "confirmed", serviceType: "Synthetic revised", price: 125 });
  const moved = await row(editable);
  assert.equal(moved.startTime.getTime(), at(4, 3).getTime());
  assert.equal(moved.endTime.getTime(), at(4, 4).getTime());
  assert.equal(moved.status, "confirmed"); assert.equal(moved.serviceType, "Synthetic revised");
  assert.equal(moved.reminderSentAt, null); assert.equal(moved.effectRevision, before.effectRevision + 1);
  assert.equal(result.previousAppointment.startTime.getTime(), before.startTime.getTime());
  assert.equal(result.appointment.startTime.getTime(), moved.startTime.getTime());
  const latest = (await effects(editable)).filter(e => e.revision === moved.effectRevision);
  assert.deepEqual(latest.map(e => e.kind).sort(), ["calendar_sync", "change_notice", "state_observation"]);
  assert(latest.every(e => e.state === "held" && e.executionMode === "record_only"));
  console.log("PASS combined edit commits one revision, inferred duration and held effects; admin closed-hours override preserved");

  const occupied = await book(5), blocked = await book(6), blockedBefore = await row(blocked);
  await assert.rejects(db.updateAppointmentAsAdmin(blocked, { startTime: at(5, 17), status: "no_show" }), db.SlotTakenError);
  assert.deepEqual(await row(blocked), blockedBefore);
  assert.equal((await rows("SELECT noShowCount FROM clients WHERE id=1"))[0].noShowCount, 0);
  await db.updateAppointmentAsAdmin(blocked, { startTime: at(5, 17, 30) });
  assert.equal((await row(blocked)).startTime.getTime(), at(5, 17, 30).getTime());
  assert.equal((await row(occupied)).startTime.getTime(), at(5).getTime());
  console.log("PASS buffer conflict rolls back combined status/count; exact buffer boundary is permitted");

  const noShow = await book(7);
  const concurrent = await Promise.all(Array.from({ length: 8 }, () => db.updateAppointmentAsAdmin(noShow, { startTime: at(8), status: "no_show" })));
  assert.equal(concurrent.filter(r => r.previousAppointment.status !== "no_show").length, 1);
  assert.equal((await rows("SELECT noShowCount FROM clients WHERE id=1"))[0].noShowCount, 1);
  assert.equal((await row(noShow)).effectRevision, 2);
  console.log("PASS eight concurrent combined no-show edits count once and emit one changed revision");

  const refundablePkg = await purchase();
  const cancellable = await book(9, { clientPackageId: refundablePkg, bookingRequestId: randomUUID() });
  await Promise.all(Array.from({ length: 4 }, () => db.updateAppointmentAsAdmin(cancellable, { startTime: at(10), status: "cancelled" })));
  assert.equal((await rows("SELECT sessionsUsed FROM client_packages WHERE id=?", [refundablePkg]))[0].sessionsUsed, 0);
  await db.updateAppointmentAsAdmin(cancellable, { startTime: at(11), status: "scheduled" });
  assert.equal((await rows("SELECT sessionsUsed FROM client_packages WHERE id=?", [refundablePkg]))[0].sessionsUsed, 1);
  assert.equal((await row(cancellable)).packageSessionReturnedAt, null);
  console.log("PASS combined package cancellation returns once and reactivation redraws once");

  const rollback = await book(12), rollbackBefore = await row(rollback), rollbackEffects = await effects(rollback);
  // Force the final effects insert to fail after appointment/client updates.
  await conn.query("CREATE TRIGGER synthetic_admin_reject BEFORE INSERT ON appointment_outbox FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic rollback fault'");
  await assert.rejects(db.updateAppointmentAsAdmin(rollback, { startTime: at(13), status: "no_show" }));
  await conn.query("DROP TRIGGER synthetic_admin_reject");
  assert.deepEqual(await row(rollback), rollbackBefore);
  assert.deepEqual(await effects(rollback), rollbackEffects);
  assert.equal((await rows("SELECT noShowCount FROM clients WHERE id=1"))[0].noShowCount, 1);
  console.log("PASS late effects failure rolls back appointment, no-show count and revision atomically");
  const { getAppointmentReadiness } = await import("../server/appointmentReadiness");
  await conn.query("INSERT INTO intake_form_templates (name,category,fields,isActive) VALUES ('Synthetic active','waiver','[]',true),('Synthetic second','medical','[]',true),('Synthetic inactive','waiver','[]',false)");
  await conn.query("INSERT INTO intake_submissions (clientId,templateId,responses) VALUES (1,1,'{}'),(1,1,'{}'),(1,3,'{}')");
  const readiness = await getAppointmentReadiness([editable, cancellable]);
  assert.equal(readiness.find(item => item.appointmentId === editable)?.paymentLabel, "Zelle at visit");
  assert.equal(readiness.find(item => item.appointmentId === cancellable)?.paymentLabel, "Covered by package");
  assert(readiness.every(item => item.formsOnFile === 1 && item.activeForms === 2 && !item.intakeComplete));
  console.log("PASS owner requirements read actual payment/package state and active-template presence without rewriting historical submissions");
  console.log(`Synthetic database retained: ${name}`);
} finally {
  const appDb = await db.getDb();
  await (appDb as any)?.$client?.end();
  await conn.end(); await admin.end();
}
