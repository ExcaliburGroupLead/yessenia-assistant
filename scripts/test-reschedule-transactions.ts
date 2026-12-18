/** Local-only synthetic rescheduling concurrency regression; retains its database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { centralWallClock } from "../server/_core/time";

const target = new URL(
  process.env.RESCHEDULE_TEST_DATABASE_URL ??
    "mysql://root@127.0.0.1:3307/mysql"
);
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname),
  "Reschedule tests require localhost"
);
assert.notEqual(
  process.env.NODE_ENV,
  "production",
  "Reschedule tests refuse production"
);
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_reschedule_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
const conn = await mysql.createConnection(target.toString());
const db = await import("../server/db");
const { rescheduleCustomer } = await import("../server/customerRescheduling");
const year = new Date().getUTCFullYear() + 2;
const at = (day: number, hour = 10, minute = 0) =>
  centralWallClock(year, 11, day, hour, minute);
const emptyBusy = async (): Promise<
  Array<{ startTime: Date; endTime: Date }>
> => [];
async function row(id: number) {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT * FROM appointments WHERE id=?",
    [id]
  );
  return rows[0];
}
async function receipts(id: number) {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM reschedule_requests WHERE appointmentId=?",
    [id]
  );
  return Number(rows[0].n);
}
async function book(day: number, durationMinutes = 60, extra = {}, hour = 10) {
  const startTime = at(day, hour);
  const result = await db.createAppointmentChecked({
    clientId: 1,
    serviceType: "Synthetic QA",
    durationMinutes,
    startTime,
    endTime: new Date(startTime.getTime() + durationMinutes * 60000),
    status: "scheduled",
    ...extra,
  });
  return result.insertId;
}
async function request(id: number, start: Date) {
  return {
    clientId: 1,
    appointmentId: id,
    requestId: randomUUID(),
    expectedStartTime: (await row(id)).startTime.toISOString(),
    startTime: start.toISOString(),
  };
}
async function unchangedAfterReject(
  id: number,
  start: Date,
  pattern = /unavailable/,
  busy = emptyBusy
) {
  const before = await row(id),
    count = await receipts(id);
  await assert.rejects(
    rescheduleCustomer(await request(id, start), busy),
    pattern
  );
  assert.deepEqual(await row(id), before);
  assert.equal(await receipts(id), count);
}
try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query(
    "INSERT INTO clients (name,email) VALUES ('Move QA one','move1@example.com'),('Move QA two','move2@example.com')"
  );
  const hours = Object.fromEntries(
    [
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ].map(day => [day, { open: "09:00", close: "18:00", enabled: true }])
  );
  await conn.query(
    "INSERT INTO business_settings (businessHours,bookingBufferMinutes) VALUES (?,15)",
    [JSON.stringify(hours)]
  );
  const first = await book(1);
  const firstRevision = (await row(first)).effectRevision;
  const move = await request(first, at(2));
  const results = await Promise.all(
    Array.from({ length: 8 }, () => rescheduleCustomer(move, emptyBusy))
  );
  assert.equal(results.filter(r => !r.replayed).length, 1);
  assert.equal(await receipts(first), 1);
  assert.equal((await row(first)).startTime.getTime(), at(2).getTime());
  assert.equal(
    (
      await rescheduleCustomer(move, async () => {
        throw new Error("provider unavailable");
      })
    ).replayed,
    true
  );
  console.log(
    "PASS eight concurrent exact retries: one move and receipt; committed retry needs no provider"
  );

  assert.equal((await row(first)).effectRevision, firstRevision + 1);
  const [moveEffects] = await conn.query<mysql.RowDataPacket[]>("SELECT * FROM appointment_outbox WHERE appointmentId=? AND revision=? ORDER BY kind", [first, firstRevision + 1]);
  assert.deepEqual(moveEffects.map(effect => effect.kind).sort(), ["calendar_sync", "owner_notice", "state_observation"]);
  assert(moveEffects.every(effect => effect.executionMode === "record_only" && effect.state === "held" && effect.attempts === 0));
  await rescheduleCustomer(move, emptyBusy);
  const [replayedEffects] = await conn.query<mysql.RowDataPacket[]>("SELECT * FROM appointment_outbox WHERE appointmentId=? AND revision=? ORDER BY kind", [first, firstRevision + 1]);
  assert.deepEqual(replayedEffects, moveEffects);
  assert.equal((await row(first)).effectRevision, firstRevision + 1);
  console.log("PASS concurrent move/replay records one revision and exactly three held non-executable intents");

  const competing = await book(3);
  const left = await request(competing, at(4)),
    right = {
      ...left,
      requestId: randomUUID(),
      startTime: at(5).toISOString(),
    };
  const races = await Promise.allSettled([
    rescheduleCustomer(left, emptyBusy),
    rescheduleCustomer(right, emptyBusy),
  ]);
  assert.equal(races.filter(r => r.status === "fulfilled").length, 1);
  assert.match(
    (races.find(r => r.status === "rejected") as PromiseRejectedResult).reason
      .message,
    /changed/
  );
  assert.equal(await receipts(competing), 1);
  console.log("PASS competing moves from one expected start accept only one");

  const collision = await book(6);
  const bookingRace = await Promise.allSettled([
    rescheduleCustomer(await request(collision, at(7)), emptyBusy),
    book(7),
  ]);
  assert.equal(bookingRace.filter(r => r.status === "fulfilled").length, 1);
  const [occupied] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM appointments WHERE startTime=? AND status<>'cancelled'",
    [at(7)]
  );
  assert.equal(Number(occupied[0].n), 1);
  console.log("PASS booking versus move collision reserves target once");

  await book(1); // First move released its old slot.
  await assert.rejects(book(2));
  console.log("PASS old slot released and new slot protected");

  const invalid = await book(8);
  await unchangedAfterReject(invalid, at(9, 8)); // Before opening.
  await unchangedAfterReject(invalid, at(9, 10, 15)); // Off 30-minute grid.
  await unchangedAfterReject(invalid, at(9, 17, 30)); // Duration crosses closing.
  await book(10);
  await unchangedAfterReject(invalid, at(10, 11)); // Existing session's trailing buffer.
  await unchangedAfterReject(invalid, at(11), /unavailable/, async () => [
    { startTime: at(11), endTime: at(11, 11) },
  ]);
  const closedHours = Object.fromEntries(
    Object.entries(hours).map(([day, h]) => [day, { ...h, enabled: false }])
  );
  await conn.query("UPDATE business_settings SET businessHours=?", [
    JSON.stringify(closedHours),
  ]);
  await unchangedAfterReject(invalid, at(12));
  await conn.query("UPDATE business_settings SET businessHours=?", [
    JSON.stringify(hours),
  ]);
  const long = await book(13, 90);
  await unchangedAfterReject(long, at(14, 17));
  console.log(
    "PASS closed day/hours, grid, duration, local buffer and external busy rejects preserve row and receipts"
  );

  const [purchase] = await conn.query<mysql.ResultSetHeader>(
    "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,amountCents) VALUES (1,1,'Synthetic move package',3,10000)"
  );
  const packageId = purchase.insertId;
  const bookingRequestId = randomUUID();
  const linked = await book(15, 60, {
    clientPackageId: packageId,
    bookingRequestId,
    depositStatus: "paid",
    price: 0,
  });
  await conn.query(
    "INSERT INTO intake_tokens (token,clientId,appointmentId,expiresAt) VALUES ('synthetic-reschedule-token',1,?,?)",
    [linked, at(20)]
  );
  const before = await row(linked);
  await assert.rejects(
    rescheduleCustomer(
      { ...(await request(linked, at(16))), clientId: 2 },
      emptyBusy
    ),
    /not found/
  );
  assert.deepEqual(await row(linked), before);
  await rescheduleCustomer(await request(linked, at(16)), emptyBusy);
  const after = await row(linked);
  for (const field of [
    "id",
    "clientId",
    "clientPackageId",
    "bookingRequestId",
    "bookingRequestHash",
    "depositStatus",
    "status",
  ])
    assert.equal(after[field], before[field]);
  const [balances] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT sessionsUsed FROM client_packages WHERE id=?",
    [packageId]
  );
  assert.equal(balances[0].sessionsUsed, 1);
  const [tokens] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT appointmentId FROM intake_tokens WHERE token='synthetic-reschedule-token'"
  );
  assert.equal(tokens[0].appointmentId, linked);
  console.log(
    "PASS ownership enforced and package balance, request identity, payment and intake linkage preserved"
  );

  await assert.rejects(
    rescheduleCustomer({ ...move, startTime: at(17).toISOString() }, emptyBusy),
    /different details/
  );
  await rescheduleCustomer(await request(first, at(18)), emptyBusy);
  await assert.rejects(rescheduleCustomer(move, emptyBusy), /changed after/);
  assert.equal((await row(first)).startTime.getTime(), at(18).getTime());
  console.log(
    "PASS conflicting request payload and delayed retry after another move cannot undo newer state"
  );
  await conn.query(
    "INSERT INTO time_blocks (title,startTime,endTime,recurrence) VALUES ('Synthetic weekly block',?,?,'weekly')",
    [at(19), at(19, 11)]
  );
  await unchangedAfterReject(invalid, at(26));
  console.log("PASS weekly block recurrence rejects move with no changes");

  await conn.query("UPDATE business_settings SET bookingBufferMinutes=30");
  await book(21); // Ends 11:00 Central.
  const boundary = await book(22);
  await rescheduleCustomer(await request(boundary, at(21, 11, 30)), emptyBusy);
  assert.equal(
    (await row(boundary)).startTime.getTime(),
    at(21, 11, 30).getTime()
  );
  const overlap = await book(23);
  await rescheduleCustomer(await request(overlap, at(23, 10, 30)), emptyBusy);
  assert.equal(
    (await row(overlap)).startTime.getTime(),
    at(23, 10, 30).getTime()
  );
  console.log(
    "PASS exact configured buffer boundary and self-overlapping shifted move are permitted"
  );

  const cancelling = await book(24, 60, {
    clientPackageId: packageId,
    bookingRequestId: randomUUID(),
    price: 0,
  });
  const cancellationRace = await Promise.allSettled([
    rescheduleCustomer(await request(cancelling, at(25)), emptyBusy),
    db.cancelAppointmentWithPackageReturn(cancelling, 1),
  ]);
  assert.equal(cancellationRace[1].status, "fulfilled");
  const cancelled = await row(cancelling);
  assert.equal(cancelled.status, "cancelled");
  assert(cancelled.packageSessionReturnedAt);
  const [finalBalance] = await conn.query<mysql.RowDataPacket[]>(
    "SELECT sessionsUsed FROM client_packages WHERE id=?",
    [packageId]
  );
  assert.equal(finalBalance[0].sessionsUsed, 1); // Only the earlier linked booking remains consumed.
  if (cancellationRace[0].status === "rejected") {
    assert.match(cancellationRace[0].reason.message, /no longer|changed/);
    assert.equal(await receipts(cancelling), 0);
  } else assert.equal(await receipts(cancelling), 1);
  console.log(
    "PASS cancellation versus move never reactivates booking or leaks package usage"
  );
  const inactive = await book(27);
  await db.updateAppointment(inactive, { status: "cancelled" });
  const replacement = await book(27);
  const inactiveBefore = await row(inactive),
    replacementBefore = await row(replacement);
  for (const status of ["scheduled", "confirmed"] as const) {
    await assert.rejects(
      db.updateAppointment(inactive, { status }),
      db.SlotTakenError
    );
    assert.deepEqual(await row(inactive), inactiveBefore);
    assert.deepEqual(await row(replacement), replacementBefore);
  }
  console.log(
    "PASS nonpackage cancelled appointment cannot reactivate into an occupied slot"
  );

  const timeEdit = await book(28);
  const editBefore = await row(timeEdit);
  await assert.rejects(
    db.updateAppointment(timeEdit, { startTime: at(27), endTime: at(27, 11) }),
    db.SlotTakenError
  );
  assert.deepEqual(await row(timeEdit), editBefore);
  assert.deepEqual(await row(replacement), replacementBefore);
  console.log(
    "PASS time-only appointment edits reject conflicts without changing either row"
  );
  console.log(`Synthetic database retained: ${name}`);
} finally {
  const applicationDb = await db.getDb();
  if (applicationDb)
    await (applicationDb as unknown as { $client: mysql.Pool }).$client.end();
  await conn.end();
  await admin.end();
}
