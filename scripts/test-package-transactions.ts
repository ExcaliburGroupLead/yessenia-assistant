/** Local-only package accounting regression. Retains its synthetic DB for review. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";

const target = new URL(process.env.PACKAGE_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Package tests require localhost");
assert.notEqual(process.env.NODE_ENV, "production", "Package tests refuse production");
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_packages_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
const conn = await mysql.createConnection(target.toString());
const db = await import("../server/db");
let clock = Date.UTC(2030, 10, 4, 16);
const nextSlot = () => {
  const startTime = new Date(clock);
  clock += 86_400_000;
  return { startTime, endTime: new Date(startTime.getTime() + 3_600_000) };
};
async function purchase(clientId: number, sessionsTotal = 1) {
  const [result] = await conn.execute<mysql.ResultSetHeader>(
    "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,amountCents) VALUES (?,1,'Synthetic QA purchase',?,10000)",
    [clientId, sessionsTotal],
  );
  return result.insertId;
}
async function balance(id: number) {
  const [rows] = await conn.query<mysql.RowDataPacket[]>("SELECT sessionsUsed,status FROM client_packages WHERE id=?", [id]);
  return { sessionsUsed: rows[0].sessionsUsed, status: rows[0].status };
}
async function appointment(id: number) {
  const [rows] = await conn.query<mysql.RowDataPacket[]>("SELECT * FROM appointments WHERE id=?", [id]);
  return rows[0];
}
const booking = (clientId: number, clientPackageId: number, slot = nextSlot()) => ({
  clientId, clientPackageId, bookingRequestId: randomUUID(), ...slot, serviceType: "Synthetic package session", durationMinutes: 60,
  price: 0, notes: "Synthetic data only", status: "scheduled" as const,
});

try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query("INSERT INTO clients (name,email) VALUES ('Package QA one','package1@example.com'),('Package QA two','package2@example.com')");

  const pkg = await purchase(1);
  const request = booking(1, pkg);
  const identical = await Promise.all([db.createAppointmentChecked(request), db.createAppointmentChecked(request)]);
  assert.equal(identical[0].insertId, identical[1].insertId);
  assert.equal(identical.filter((r) => r.replayed).length, 1);
  assert.deepEqual(await balance(pkg), { sessionsUsed: 1, status: "completed" });
  assert.equal((await db.findPackageBookingReplay(request))?.id, identical[0].insertId);
  await assert.rejects(db.findPackageBookingReplay({ ...request, notes: "different request" }), /different details/);
  console.log("PASS concurrent exact retries: one appointment, one draw, existing result replayed");

  const cancellations = await Promise.all([
    db.cancelAppointmentWithPackageReturn(identical[0].insertId, 1),
    db.cancelAppointmentWithPackageReturn(identical[0].insertId, 1),
  ]);
  assert.equal(cancellations.filter((r) => r.cancelled).length, 1);
  assert.deepEqual(await balance(pkg), { sessionsUsed: 0, status: "active" });
  assert((await appointment(identical[0].insertId)).packageSessionReturnedAt);
  await db.cancelAppointmentWithPackageReturn(identical[0].insertId, 1);
  assert.deepEqual(await balance(pkg), { sessionsUsed: 0, status: "active" });
  assert.equal(await db.confirmAppointmentIfScheduled(identical[0].insertId), false);
  assert.deepEqual(await balance(pkg), { sessionsUsed: 0, status: "active" });
  assert.equal((await appointment(identical[0].insertId)).status, "cancelled");
  await assert.rejects(db.createAppointmentChecked(request), /already cancelled/);
  await assert.rejects(db.findPackageBookingReplay(request), /already cancelled/);
  assert.deepEqual(await balance(pkg), { sessionsUsed: 0, status: "active" });
  await db.updateAppointment(identical[0].insertId, { status: "scheduled" });
  await db.updateAppointment(identical[0].insertId, { status: "scheduled" });
  assert.deepEqual(await balance(pkg), { sessionsUsed: 1, status: "completed" });
  assert.equal((await appointment(identical[0].insertId)).packageSessionReturnedAt, null);
  await db.updateAppointment(identical[0].insertId, { status: "cancelled" });
  await db.updateAppointment(identical[0].insertId, { status: "cancelled" });
  assert.deepEqual(await balance(pkg), { sessionsUsed: 0, status: "active" });
  console.log("PASS concurrent/repeated cancellation and admin reactivation: one return/draw per transition");

  const movedPackage = await purchase(1, 2);
  const originalRequest = booking(1, movedPackage);
  const original = await db.createAppointmentChecked(originalRequest);
  const movedSlot = nextSlot();
  await db.rescheduleAppointmentChecked(original.insertId, movedSlot.startTime, movedSlot.endTime);
  await assert.rejects(db.createAppointmentChecked(originalRequest), /rescheduled or changed/);
  await assert.rejects(db.findPackageBookingReplay(originalRequest), /rescheduled or changed/);
  await assert.rejects(db.createAppointmentChecked({ ...originalRequest, ...movedSlot }), /different details/);
  const moved = await appointment(original.insertId);
  assert.equal(moved.bookingRequestId, originalRequest.bookingRequestId);
  assert.equal(moved.startTime.getTime(), movedSlot.startTime.getTime());
  assert.deepEqual(await balance(movedPackage), { sessionsUsed: 1, status: "active" });
  console.log("PASS delayed retries after reschedule preserve the original receipt and cannot recreate or debit");

  const conflictRequest = booking(1, await purchase(1, 2));
  const conflicting = await Promise.allSettled([
    db.createAppointmentChecked(conflictRequest),
    db.createAppointmentChecked({ ...conflictRequest, ...nextSlot() }),
  ]);
  assert.equal(conflicting.filter((r) => r.status === "fulfilled").length, 1);
  const conflictFailure = conflicting.find((r) => r.status === "rejected") as PromiseRejectedResult;
  assert.match(conflictFailure.reason.message, /different details/);
  assert.deepEqual(await balance(conflictRequest.clientPackageId), { sessionsUsed: 1, status: "active" });
  console.log("PASS concurrent reuse of one request ID with different payloads accepts only one");

  const crossPackageOne = await purchase(1);
  const crossPackageTwo = await purchase(1);
  const crossRequest = booking(1, crossPackageOne);
  const crossRace = await Promise.allSettled([
    db.createAppointmentChecked(crossRequest),
    db.createAppointmentChecked({ ...crossRequest, clientPackageId: crossPackageTwo, ...nextSlot() }),
  ]);
  assert.equal(crossRace.filter((r) => r.status === "fulfilled").length, 1);
  assert.match((crossRace.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message, /different details/);
  assert.equal((await balance(crossPackageOne)).sessionsUsed + (await balance(crossPackageTwo)).sessionsUsed, 1);
  console.log("PASS unique client/request receipt prevents concurrent reuse across different packages");

  const scarce = await purchase(1);
  const distinct = await Promise.allSettled([
    db.createAppointmentChecked(booking(1, scarce)), db.createAppointmentChecked(booking(1, scarce)),
  ]);
  assert.equal(distinct.filter((r) => r.status === "fulfilled").length, 1);
  assert.deepEqual(await balance(scarce), { sessionsUsed: 1, status: "completed" });
  console.log("PASS concurrent distinct bookings cannot overspend the last package session");

  const sharedSlot = nextSlot();
  const firstPackage = await purchase(1);
  const secondPackage = await purchase(2);
  const slotRace = await Promise.allSettled([
    db.createAppointmentChecked(booking(1, firstPackage, sharedSlot)),
    db.createAppointmentChecked(booking(2, secondPackage, sharedSlot)),
  ]);
  assert.equal(slotRace.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await balance(firstPackage)).sessionsUsed + (await balance(secondPackage)).sessionsUsed, 1);
  console.log("PASS competing packages for one slot: one winner, losing balance preserved");

  const rollbackPackage = await purchase(1);
  await assert.rejects(db.createAppointmentChecked(booking(1, rollbackPackage, sharedSlot)));
  assert.deepEqual(await balance(rollbackPackage), { sessionsUsed: 0, status: "active" });
  await assert.rejects(db.createAppointmentChecked({ ...booking(1, rollbackPackage), serviceType: "x".repeat(1000) }));
  assert.deepEqual(await balance(rollbackPackage), { sessionsUsed: 0, status: "active" });
  console.log("PASS overlap and post-draw insert failure roll back the package balance");

  await assert.rejects(db.createAppointmentChecked(booking(2, rollbackPackage)), /doesn't belong/);
  await assert.rejects(db.cancelAppointmentWithPackageReturn(identical[0].insertId, 2), /not found/);
  console.log("PASS package/cancellation ownership enforced inside the transaction");

  for (const state of ["expired", "cancelled"] as const) {
    const id = await purchase(1);
    const result = await db.createAppointmentChecked(booking(1, id));
    if (state === "expired") await conn.query("UPDATE client_packages SET expiresAt='2020-01-01' WHERE id=?", [id]);
    else await conn.query("UPDATE client_packages SET status='cancelled' WHERE id=?", [id]);
    await db.cancelAppointmentWithPackageReturn(result.insertId, 1);
    assert.deepEqual(await balance(id), { sessionsUsed: 0, status: state });
    await assert.rejects(db.updateAppointment(result.insertId, { status: "confirmed" }), /no longer active/);
    assert.equal((await appointment(result.insertId)).status, "cancelled");
  }
  console.log("PASS returns never reactivate expired/cancelled packages; invalid reactivation rolls back");

  const legacy = await purchase(1);
  const legacyAppt = await db.createAppointmentChecked(booking(1, legacy));
  await conn.query("UPDATE appointments SET status='cancelled' WHERE id=?", [legacyAppt.insertId]);
  await assert.rejects(db.updateAppointment(legacyAppt.insertId, { status: "scheduled" }), /reconciliation/);
  assert.deepEqual(await balance(legacy), { sessionsUsed: 1, status: "completed" });
  console.log("PASS historical cancellation without return receipt fails closed on reactivation");

  const reactivationPackage = await purchase(1);
  const reactivateSlot = nextSlot();
  const cancelled = await db.createAppointmentChecked(booking(1, reactivationPackage, reactivateSlot));
  await db.cancelAppointmentWithPackageReturn(cancelled.insertId, 1);
  await db.createAppointmentChecked(booking(2, await purchase(2), reactivateSlot));
  await assert.rejects(db.updateAppointment(cancelled.insertId, { status: "scheduled" }), /SLOT_TAKEN/);
  assert.deepEqual(await balance(reactivationPackage), { sessionsUsed: 0, status: "active" });
  assert.equal((await appointment(cancelled.insertId)).status, "cancelled");
  console.log("PASS admin reactivation cannot reclaim an occupied slot or spend its returned session");

  await conn.query("INSERT INTO intake_form_templates (name,category,fields) VALUES ('Synthetic required form','medical',?)", [JSON.stringify([
    { id: "answer", type: "text", label: "Answer", required: true },
  ])]);
  const recovery = await db.createAppointmentChecked(booking(1, await purchase(1)));
  const paths = await Promise.all(Array.from({ length: 4 }, () => db.getAppointmentIntakePath(recovery.insertId)));
  assert(paths[0]?.startsWith("/intake/"));
  assert(paths.every((p) => p === paths[0]));
  const [tokenCount] = await conn.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM intake_tokens WHERE appointmentId=?", [recovery.insertId]);
  assert.equal(tokenCount[0].n, 1);
  console.log("PASS retry after booking commit recovers one required intake token under concurrent requests");

  for (const status of ["completed", "no_show"] as const) {
    const id = await purchase(1);
    const request = booking(1, id);
    const result = await db.createAppointmentChecked(request);
    await db.updateAppointment(result.insertId, { status });
    await assert.rejects(db.createAppointmentChecked(request), /already ended/);
    await assert.rejects(db.updateAppointment(result.insertId, { status: "cancelled" }), /owner reconciliation/);
    assert.deepEqual(await balance(id), { sessionsUsed: 1, status: "completed" });
    const unchanged = await appointment(result.insertId);
    assert.equal(unchanged.status, status);
    assert.equal(unchanged.packageSessionReturnedAt, null);
  }
  console.log("PASS completed/no-show package cancellation requires reconciliation without credit or status change");

  const missingKey = booking(1, await purchase(1));
  await assert.rejects(db.createAppointmentChecked({ ...missingKey, bookingRequestId: null }), /request ID is required/);
  await assert.rejects(db.updateAppointment(original.insertId, { bookingRequestId: randomUUID() }), /immutable/);
  assert.deepEqual(await balance(missingKey.clientPackageId), { sessionsUsed: 0, status: "active" });
  console.log("PASS package booking requires a valid request ID and later updates cannot overwrite receipts");
  console.log(`Synthetic database retained: ${name}`);
} finally {
  const applicationDb = await db.getDb();
  if (applicationDb) await (applicationDb as unknown as { $client: mysql.Pool }).$client.end();
  await conn.end();
  await admin.end();
}
