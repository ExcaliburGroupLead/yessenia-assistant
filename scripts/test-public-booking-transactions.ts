/** Local synthetic public receipt tests; never invoke external integrations. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
const target = new URL(process.env.PUBLIC_BOOKING_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname));
assert.notEqual(process.env.NODE_ENV, "production");
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_public_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`; process.env.DATABASE_URL = target.toString();
const conn = await mysql.createConnection(target.toString());
const { createPublicBooking, findPublicBookingReplay } = await import("../server/publicBooking");
const db = await import("../server/db");
const at = (day: number) => new Date(Date.UTC(new Date().getUTCFullYear() + 2, 10, day, 16));
const request = (day: number) => ({ requestId: randomUUID(), name: "Synthetic Public", phone: "(713) 555-0101", email: "public@example.com", smsConsent: true,
  serviceType: "Synthetic massage", durationMinutes: 60, price: 115, startTime: at(day), endTime: new Date(at(day).getTime() + 3600000), notes: null });
async function rows(sql: string, args: unknown[] = []) { return (await conn.query<mysql.RowDataPacket[]>(sql, args))[0]; }
try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query("INSERT INTO business_settings (bookingBufferMinutes) VALUES (15)");
  const first = request(1);
  const results = await Promise.all(Array.from({ length: 8 }, () => createPublicBooking(first)));
  assert.equal(results.filter(r => !r.replayed).length, 1);
  assert.equal(new Set(results.map(r => r.appointment.id)).size, 1);
  for (const table of ["clients", "appointments", "public_booking_requests"]) assert.equal((await rows(`SELECT COUNT(*) n FROM ${table}`))[0].n, 1);
  assert.equal((await rows("SELECT COUNT(*) n FROM appointment_outbox"))[0].n, 4);
  assert((await rows("SELECT * FROM appointment_outbox")).every(e => e.state === "held" && e.executionMode === "record_only"));
  console.log("PASS eight concurrent anonymous first requests create one client, booking, receipt and held effect set");

  assert.equal((await findPublicBookingReplay({ ...first, email: "PUBLIC@EXAMPLE.COM", phone: "+17135550101", name: "  Synthetic   Public " }))?.id, results[0].appointment.id);
  for (const patch of [{ email: "other@example.com" }, { phone: "7135550102" }, { name: "Other Person" }, { startTime: at(2) }, { price: 1 }, { smsConsent: false }, { ref: "YB1" }, { notes: "different" }]) {
    await assert.rejects(findPublicBookingReplay({ ...first, ...patch }), /different details/);
  }
  console.log("PASS replay binds full normalized contact and server-resolved request; key alone cannot retrieve a booking");

  const collisionId = randomUUID();
  const collision = await Promise.allSettled([
    createPublicBooking({ ...request(2), requestId: collisionId }),
    createPublicBooking({ ...request(3), requestId: collisionId, email: "another@example.com", phone: "7135550103" }),
  ]);
  assert.equal(collision.filter(r => r.status === "fulfilled").length, 1);
  assert.match((collision.find(r => r.status === "rejected") as PromiseRejectedResult).reason.message, /different details/);
  console.log("PASS global receipt rejects concurrent cross-client/request reuse without creating loser client");

  await assert.rejects(createPublicBooking({ ...request(4), email: "spoof@example.com" }), /confirm your contact/);
  await assert.rejects(createPublicBooking({ ...request(4), phone: "7135550999" }), /confirm your contact/);
  await conn.query("UPDATE clients SET phone='(713) 555-0101' WHERE email='public@example.com'");
  await assert.rejects(createPublicBooking({ ...request(4), email: "spoof@example.com" }), /confirm your contact/);
  const sameClient = await createPublicBooking(request(4));
  assert.equal(sameClient.appointment.clientId, results[0].appointment.clientId);
  console.log("PASS mismatched one-contact identities fail closed; formatted matching contacts reuse original client");

  await db.updateAppointmentAsAdmin(results[0].appointment.id, { status: "cancelled" });
  await assert.rejects(createPublicBooking(first), /changed or ended/);
  const movedRequest = request(5), moved = await createPublicBooking(movedRequest);
  await db.updateAppointmentAsAdmin(moved.appointment.id, { startTime: at(6) });
  await assert.rejects(findPublicBookingReplay(movedRequest), /changed or ended/);
  console.log("PASS delayed retry after cancellation or reschedule cannot recreate the original appointment");

  const rollback = { ...request(7), email: "rollback@example.com", phone: "7135550107" };
  const countBefore = (await rows("SELECT COUNT(*) n FROM clients"))[0].n;
  await conn.query("CREATE TRIGGER synthetic_public_reject BEFORE INSERT ON public_booking_requests FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic receipt failure'");
  await assert.rejects(createPublicBooking(rollback));
  await conn.query("DROP TRIGGER synthetic_public_reject");
  assert.equal((await rows("SELECT COUNT(*) n FROM clients"))[0].n, countBefore);
  assert.equal((await rows("SELECT COUNT(*) n FROM appointments WHERE bookingRequestId=?", [rollback.requestId]))[0].n, 0);
  assert.equal((await rows("SELECT COUNT(*) n FROM appointment_outbox o LEFT JOIN appointments a ON a.id=o.appointmentId WHERE a.id IS NULL"))[0].n, 0);
  await createPublicBooking(rollback);
  console.log("PASS late receipt failure rolls back new client/appointment/effects; retry succeeds");
  const unchecked = { ...request(10), email: "emailonly@example.com", phone: "7135550110", smsConsent: false };
  const guest = await createPublicBooking(unchecked);
  const preference = async (id: number) => (await rows("SELECT channel,smsConsent,smsConsentAt,smsOptOutAt FROM clients WHERE id=?",[id]))[0];
  assert.deepEqual(await preference(guest.appointment.clientId),{channel:"email",smsConsent:0,smsConsentAt:null,smsOptOutAt:null});
  const previous = await preference(results[0].appointment.clientId);
  await createPublicBooking({...request(11),smsConsent:false});
  assert.deepEqual(await preference(results[0].appointment.clientId),previous);
  await conn.query("UPDATE clients SET smsConsent=0,smsOptOutAt='2025-01-01 00:00:00' WHERE id=?",[results[0].appointment.clientId]);
  const optedOut = await preference(results[0].appointment.clientId);
  await createPublicBooking({...request(12),smsConsent:false});
  assert.deepEqual(await preference(results[0].appointment.clientId),optedOut);
  console.log("PASS fresh unchecked guest is email-only; unchecked repeat preserves prior consent/channel and explicit opt-out");
  await createPublicBooking({...request(13),smsConsent:true});
  assert.deepEqual(await preference(results[0].appointment.clientId),optedOut);
  console.log("PASS an anonymous checked repeat cannot clear a recorded opt-out");
  // The occupied time may have been imported or blocked after the client
  // fetched availability. The write must check the latest schedule again.
  const stale = request(16);
  const weekly = request(23);
  const adjacent = (minute: number, before = false) => {
    const start = new Date(before ? +weekly.startTime - (60 + minute) * 60000 : +weekly.endTime + minute * 60000);
    return { ...request(23), startTime: start, endTime: new Date(+start + 3600000) };
  };
  await db.createTimeBlock({
    title: "Busy", startTime: stale.startTime, endTime: stale.endTime, recurrence: "weekly",
    recurrenceUntil: weekly.startTime,
  });
  for (const attempt of [stale, weekly, adjacent(14), adjacent(14, true)]) {
    await assert.rejects(createPublicBooking(attempt), db.SlotTakenError);
    assert.equal(await findPublicBookingReplay(attempt), undefined);
  }
  const early = adjacent(15, true);
  assert.equal(+(await createPublicBooking(early)).appointment.startTime, +early.startTime);
  const selected = adjacent(15);
  const ok = await createPublicBooking(selected);
  assert.equal(+ok.appointment.startTime, +selected.startTime);
  assert.equal((await createPublicBooking(selected)).appointment.id, ok.appointment.id);
  const range = await db.listTimeBlocksForRange(weekly.startTime, weekly.endTime);
  assert.equal(range.length,1);
  const single = request(24);
  await db.createTimeBlock({ title: "Busy", startTime: single.startTime, endTime: single.endTime, recurrence: "none" });
  await assert.rejects(createPublicBooking(single), db.SlotTakenError);
  await assert.rejects(db.createAppointmentChecked({
    clientId: guest.appointment.clientId, startTime: single.startTime, endTime: single.endTime,
    serviceType: single.serviceType, durationMinutes: 60, price: 115, status: "scheduled",
  }), db.SlotTakenError);
  console.log("PASS stale public and assistant writes respect current blocks, recurrence, buffer and exact adjacent slot");
  console.log(`Synthetic database retained: ${name}`);
} finally {
  await (await db.getDb() as any)?.$client?.end(); await conn.end(); await admin.end();
}
