/** Local synthetic recovery harness. Never invokes real provider integrations. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import {
  createMockOutboxWorker,
  type MockOutboxAdapter,
} from "../server/outboxWorker";

const target = new URL(
  process.env.OUTBOX_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql"
);
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname),
  "Outbox tests require localhost"
);
assert.notEqual(process.env.NODE_ENV, "production");
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_outbox_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
const conn = await mysql.createConnection(target.toString());
const domain = await import("../server/db");
const db = (await domain.getDb())!;
let clock = Math.ceil(Date.now() / 1000) * 1000 + 2000;
let day = 1;
const now = () => new Date(clock);
const advance = () => {
  clock += 120_000;
};
async function rows(sql: string, params: unknown[] = []) {
  const [result] = await conn.query<mysql.RowDataPacket[]>(sql, params);
  return result;
}
async function row(id: number) {
  return (await rows("SELECT * FROM appointment_outbox WHERE id=?", [id]))[0];
}
async function booking(extra = {}) {
  const startTime = new Date(
    Date.UTC(new Date().getUTCFullYear() + 2, 0, day++, 16)
  );
  return domain.createAppointmentChecked({
    clientId: 1,
    serviceType: "Synthetic recovery session",
    startTime,
    endTime: new Date(startTime.getTime() + 3600000),
    durationMinutes: 60,
    status: "scheduled",
    ...extra,
  });
}
// Explicit fixture activation only. Application code cannot promote record-only rows.
async function activate(appointmentId: number, kind = "calendar_sync") {
  const [job] = await rows(
    "SELECT o.id FROM appointment_outbox o JOIN appointments a ON a.id=o.appointmentId AND a.effectRevision=o.revision WHERE o.appointmentId=? AND o.kind=?",
    [appointmentId, kind]
  );
  assert(job);
  await conn.query(
    "UPDATE appointment_outbox SET executionMode='mock',state='pending',availableAt=? WHERE id=?",
    [now(), job.id]
  );
  return Number(job.id);
}
function provider(
  replaySafety: "idempotent" | "non_idempotent" = "idempotent"
) {
  const receipts = new Map<string, string>();
  let calls = 0;
  const adapter: MockOutboxAdapter = {
    mode: "mock",
    replaySafety,
    async deliver({ key }) {
      calls++;
      if (!receipts.has(key))
        receipts.set(key, `mock_receipt_${receipts.size + 1}`);
      return { status: "delivered", receipt: receipts.get(key)! };
    },
  };
  return { adapter, receipts, calls: () => calls };
}
function worker(adapter: MockOutboxAdapter) {
  return createMockOutboxWorker(db, {
    adapters: {
      calendar_sync: adapter,
      owner_notice: adapter,
      refund_review: adapter,
    },
    now,
    leaseMs: 1000,
  });
}
try {
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.query(
    "INSERT INTO clients (name,email) VALUES ('Outbox QA','outbox@example.com')"
  );
  const first = await booking();
  const held = await rows(
    "SELECT * FROM appointment_outbox WHERE appointmentId=?",
    [first.insertId]
  );
  assert.equal(held.length, 4);
  assert(
    held.every(
      j =>
        j.state === "held" &&
        j.executionMode === "record_only" &&
        j.revision === 1
    )
  );
  const safe = provider();
  assert.equal(await worker(safe.adapter).run(), false);
  assert.equal(safe.calls(), 0);
  assert.equal(
    (
      await rows("SELECT effectRevision FROM appointments WHERE id=?", [
        first.insertId,
      ])
    )[0].effectRevision,
    1
  );
  console.log(
    "PASS application writes atomically record held, immutable-lane intents; no worker delivery"
  );

  const before = (await rows("SELECT COUNT(*) n FROM appointments"))[0].n;
  await conn.query(
    "CREATE TRIGGER qa_outbox_failure BEFORE INSERT ON appointment_outbox FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic crash'"
  );
  try {
    await assert.rejects(booking());
  } finally {
    await conn.query("DROP TRIGGER qa_outbox_failure");
  }
  assert.equal(
    (await rows("SELECT COUNT(*) n FROM appointments"))[0].n,
    before
  );
  assert.equal(
    (await rows("SELECT COUNT(*) n FROM appointment_outbox"))[0].n,
    held.length
  );
  console.log(
    "PASS injected enqueue failure rolls back appointment and all intents"
  );

  const concurrent = await activate(first.insertId);
  const engines = Array.from({ length: 8 }, () => worker(safe.adapter));
  await Promise.all(engines.map(w => w.run()));
  assert.equal(safe.calls(), 1);
  assert.equal((await row(concurrent)).state, "delivered");
  assert.equal((await row(concurrent)).attempts, 1);
  console.log(
    "PASS commit-before-worker recovery and eight workers deliver one durable identity"
  );

  const beforeStart = await activate((await booking()).insertId);
  const nonidempotent = provider("non_idempotent");
  const wBefore = worker(nonidempotent.adapter);
  const abandoned = (await wBefore.claim())!;
  assert.equal(abandoned.id, beforeStart);
  advance();
  await wBefore.recover();
  advance();
  await worker(nonidempotent.adapter).run();
  assert.equal(nonidempotent.calls(), 1);
  assert.equal((await row(beforeStart)).state, "delivered");
  assert.equal(
    await wBefore.complete(abandoned, {
      status: "delivered",
      receipt: "stale_receipt",
    }),
    false
  );
  console.log(
    "PASS crash before dispatch recovers safely; stale lease cannot acknowledge"
  );

  const lostAck = await activate((await booking()).insertId);
  const idempotent = provider();
  const wAck = worker(idempotent.adapter);
  const lost = (await wAck.claim())!;
  const job = (await wAck.start(lost))!;
  await idempotent.adapter.deliver({ key: `outbox:${job.id}`, job }); // acceptance, process dies before complete
  advance();
  await wAck.recover();
  advance();
  await worker(idempotent.adapter).run();
  assert.equal(idempotent.calls(), 2);
  assert.equal(idempotent.receipts.size, 1);
  assert.equal((await row(lostAck)).state, "delivered");
  console.log(
    "PASS provider acceptance with lost acknowledgement replays identical key without duplicate effect"
  );

  const uncertainBooking = await booking();
  const uncertainId = await activate(uncertainBooking.insertId);
  const unsafe = provider("non_idempotent");
  const wUnsafe = worker(unsafe.adapter);
  const lease = (await wUnsafe.claim())!;
  const unsafeJob = (await wUnsafe.start(lease))!;
  await unsafe.adapter.deliver({
    key: `outbox:${unsafeJob.id}`,
    job: unsafeJob,
  });
  advance();
  await wUnsafe.recover();
  advance();
  assert.equal((await row(uncertainId)).state, "uncertain");
  const newTime = new Date(Date.UTC(new Date().getUTCFullYear() + 3, 0, 1, 16));
  await domain.rescheduleAppointmentChecked(
    uncertainBooking.insertId,
    newTime,
    new Date(newTime.getTime() + 3600000)
  );
  const newerId = await activate(uncertainBooking.insertId);
  assert.equal(await wUnsafe.run(), false);
  assert.equal((await row(newerId)).state, "pending");
  assert.equal(unsafe.calls(), 1);
  console.log(
    "PASS ambiguous non-idempotent dispatch becomes uncertain and blocks newer same-kind work"
  );

  const exhaustedId = await activate((await booking()).insertId);
  let rejected = 0;
  const rejecting: MockOutboxAdapter = {
    mode: "mock",
    replaySafety: "non_idempotent",
    async deliver() {
      rejected++;
      return { status: "retryable" };
    },
  };
  const wReject = worker(rejecting);
  await wReject.run();
  assert.equal((await row(exhaustedId)).state, "pending");
  assert.equal(await wReject.run(), false); // backoff enforced
  advance();
  await wReject.run();
  advance();
  await wReject.run();
  assert.equal((await row(exhaustedId)).state, "exhausted");
  assert.equal(rejected, 3);
  console.log(
    "PASS definitely-not-accepted failures back off and exhaust bounded attempts"
  );

  const thrownId = await activate((await booking()).insertId);
  const throwing: MockOutboxAdapter = {
    mode: "mock",
    replaySafety: "non_idempotent",
    async deliver() {
      throw new Error("secret customer payload should not be stored");
    },
  };
  await worker(throwing).run();
  assert.equal((await row(thrownId)).state, "uncertain");
  assert.equal((await row(thrownId)).lastErrorCode, "AMBIGUOUS_RESULT");
  console.log(
    "PASS unknown adapter errors are uncertain and store only sanitized codes"
  );

  const ambiguousId = await activate((await booking()).insertId);
  const ambiguous: MockOutboxAdapter = {
    mode: "mock",
    replaySafety: "idempotent",
    async deliver() {
      return { status: "uncertain" };
    },
  };
  const wAmbiguous = worker(ambiguous);
  for (let i = 0; i < 3; i++) {
    await wAmbiguous.run();
    advance();
  }
  assert.equal((await row(ambiguousId)).state, "uncertain");
  console.log(
    "PASS exhausted ambiguous idempotent work remains uncertain, never reported as definite failure"
  );

  const staleBooking = await booking();
  const staleId = await activate(staleBooking.insertId);
  const wStale = worker(safe.adapter);
  const staleLease = (await wStale.claim())!;
  await domain.rescheduleAppointmentChecked(
    staleBooking.insertId,
    new Date(newTime.getTime() + 86400000),
    new Date(newTime.getTime() + 90000000)
  );
  assert.equal(await wStale.start(staleLease), null);
  assert.equal((await row(staleId)).state, "superseded");
  console.log("PASS revision changes suppress obsolete work before dispatch");

  // Between the old and new cutoffs. Race the requests and check both
  // accounting and the held review record. There is no provider here.
  const timelyStart = new Date(Date.now() + 30 * 3_600_000);
  const cancel = await booking({
    startTime: timelyStart,
    endTime: new Date(timelyStart.getTime() + 3_600_000),
    depositStatus: "paid",
    stripePaymentIntentId: "pi_synthetic_only",
  });
  const baselineCount = (
    await rows("SELECT cancellationCount FROM clients WHERE id=1")
  )[0].cancellationCount;
  await Promise.all(
    Array.from({ length: 5 }, () =>
      domain.cancelAppointmentWithPackageReturn(cancel.insertId, 1)
    )
  );
  assert.equal(
    (await rows("SELECT cancellationCount FROM clients WHERE id=1"))[0]
      .cancellationCount,
    baselineCount + 1
  );
  assert.equal((await rows("SELECT lateCancellationCount FROM clients WHERE id=1"))[0].lateCancellationCount, 0);
  const retry = await domain.cancelAppointmentWithPackageReturn(cancel.insertId, 1);
  assert.equal(retry.cancelled, false);
  assert.equal(retry.withinFreeWindow, true);
  const refunds = await rows(
    "SELECT * FROM appointment_outbox WHERE appointmentId=? AND kind='refund_review'",
    [cancel.insertId]
  );
  assert.equal(refunds.length, 1);
  const payload =
    typeof refunds[0].payload === "string"
      ? JSON.parse(refunds[0].payload)
      : refunds[0].payload;
  assert.equal(payload.refundAuthority, "review_only");
  assert.equal(payload.withinFreeWindow, true);
  await activate(cancel.insertId, "refund_review");
  const beforeRefundCalls = safe.calls();
  assert.equal(await worker(safe.adapter).run(), false);
  assert.equal(safe.calls(), beforeRefundCalls);
  assert.equal((await row(refunds[0].id)).state, "pending");
  console.log(
    "PASS cancellation counters/intents commit once; refund review can never execute even in mock lane"
  );
  const gate = await booking();
  const confirms = await Promise.all([
    domain.confirmAppointmentIfScheduled(gate.insertId),
    domain.confirmAppointmentIfScheduled(gate.insertId),
  ]);
  assert.equal(confirms.filter(Boolean).length, 1);
  const gateRows = await rows(
    "SELECT * FROM appointment_outbox WHERE appointmentId=?",
    [gate.insertId]
  );
  assert(gateRows.every(r => r.revision === 1));
  assert.equal(
    gateRows.filter(r => r.kind === "confirmation_observation").length,
    1
  );
  const gateId = await activate(gate.insertId);
  await worker(safe.adapter).run();
  assert.equal((await row(gateId)).state, "delivered");
  console.log(
    "PASS confirmation records once without superseding outstanding booking work"
  );

  const partial = await booking();
  const calendarId = await activate(partial.insertId);
  const ownerId = await activate(partial.insertId, "owner_notice");
  const partialWorker = createMockOutboxWorker(db, {
    now,
    leaseMs: 1000,
    adapters: {
      calendar_sync: safe.adapter,
      owner_notice: {
        mode: "mock",
        replaySafety: "non_idempotent",
        async deliver() {
          return { status: "permanent_failure" };
        },
      },
    },
  });
  await partialWorker.run();
  await partialWorker.run();
  assert.equal((await row(calendarId)).state, "delivered");
  assert.equal((await row(ownerId)).state, "exhausted");
  assert.equal(await partialWorker.run(), false);
  console.log(
    "PASS independent effect kinds retain partial success without replaying completed delivery"
  );

  const rollbackCancel = await booking();
  const countBefore = (
    await rows("SELECT cancellationCount FROM clients WHERE id=1")
  )[0].cancellationCount;
  await conn.query(
    "CREATE TRIGGER qa_outbox_failure BEFORE INSERT ON appointment_outbox FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic crash'"
  );
  try {
    await assert.rejects(
      domain.cancelAppointmentWithPackageReturn(rollbackCancel.insertId, 1)
    );
  } finally {
    await conn.query("DROP TRIGGER qa_outbox_failure");
  }
  assert.equal(
    (
      await rows("SELECT status,effectRevision FROM appointments WHERE id=?", [
        rollbackCancel.insertId,
      ])
    )[0].status,
    "scheduled"
  );
  assert.equal(
    (await rows("SELECT cancellationCount FROM clients WHERE id=1"))[0]
      .cancellationCount,
    countBefore
  );
  console.log(
    "PASS failed cancellation intent rolls back status, revision and counters"
  );

  const contractId = await activate((await booking()).insertId);
  const contractWorker = worker(ambiguous);
  await contractWorker.run();
  advance();
  await worker(unsafe.adapter).run();
  assert.equal((await row(contractId)).state, "uncertain");
  assert.equal(
    (await row(contractId)).lastErrorCode,
    "ADAPTER_CONTRACT_CHANGED"
  );
  console.log(
    "PASS retry cannot change persisted provider replay-safety contract"
  );

  const staleAfter = await booking();
  const staleAfterId = await activate(staleAfter.insertId);
  const wAfter = worker(safe.adapter);
  const afterLease = (await wAfter.claim())!;
  await wAfter.start(afterLease);
  const afterTime = new Date(newTime.getTime() + 2 * 86400000);
  await domain.rescheduleAppointmentChecked(
    staleAfter.insertId,
    afterTime,
    new Date(afterTime.getTime() + 3600000)
  );
  await wAfter.complete(afterLease, {
    status: "delivered",
    receipt: "mock_accepted_old_revision",
  });
  assert.equal((await row(staleAfterId)).state, "uncertain");
  assert.equal(
    (await row(staleAfterId)).providerReceipt,
    "mock_accepted_old_revision"
  );
  console.log(
    "PASS revision change during dispatch preserves receipt and requires reconciliation"
  );

  const backoffBooking = await booking();
  const backoffId = await activate(backoffBooking.insertId);
  const wBackoff = worker(ambiguous);
  await wBackoff.run(); // pending ambiguity, not due yet
  const backoffTime = new Date(newTime.getTime() + 3 * 86400000);
  await domain.rescheduleAppointmentChecked(
    backoffBooking.insertId,
    backoffTime,
    new Date(backoffTime.getTime() + 3600000)
  );
  const successorId = await activate(backoffBooking.insertId);
  assert.equal(await worker(safe.adapter).claim(), null);
  assert.equal((await row(successorId)).attempts, 0);
  advance();
  await worker(safe.adapter).claim();
  assert.equal((await row(backoffId)).state, "uncertain");
  assert.equal((await row(successorId)).attempts, 0);
  console.log(
    "PASS older ambiguity in backoff blocks newer effects before its retry becomes due"
  );

  await conn.query(
    "INSERT INTO clients (name,email,noShowCount) VALUES ('Late cancellation QA','late@example.com',2)"
  );
  const lateStart = new Date(Date.now() + 3600000);
  const late = await booking({
    clientId: 2,
    startTime: lateStart,
    endTime: new Date(lateStart.getTime() + 3600000),
    depositStatus: "paid",
    stripePaymentIntentId: "pi_synthetic_late",
  });
  await Promise.all([
    domain.cancelAppointmentWithPackageReturn(late.insertId, 2),
    domain.cancelAppointmentWithPackageReturn(late.insertId, 2),
  ]);
  const lateClient = (await rows("SELECT * FROM clients WHERE id=2"))[0];
  assert.equal(lateClient.cancellationCount, 1);
  assert.equal(lateClient.lateCancellationCount, 1);
  assert.equal(lateClient.isFlagged, 1);
  assert.equal(
    (
      await rows(
        "SELECT * FROM appointment_outbox WHERE appointmentId=? AND kind='refund_review'",
        [late.insertId]
      )
    ).length,
    0
  );
  console.log(
    "PASS existing late-cancellation/three-strike rules preserved without duplicate counters or refund authority"
  );

  const adminCancel = await booking();
  await domain.updateAppointment(adminCancel.insertId, { status: "cancelled" });
  const adminIntents = await rows(
    "SELECT kind FROM appointment_outbox WHERE appointmentId=? AND revision=2",
    [adminCancel.insertId]
  );
  assert.deepEqual(adminIntents.map(r => r.kind).sort(), [
    "calendar_sync",
    "change_notice",
    "state_observation",
    "waitlist_notice",
  ]);
  const revisionBefore = (
    await rows("SELECT effectRevision FROM appointments WHERE id=?", [
      partial.insertId,
    ])
  )[0].effectRevision;
  await domain.updateAppointment(partial.insertId, {
    googleEventId: "synthetic_provider_receipt",
  });
  assert.equal(
    (
      await rows("SELECT effectRevision FROM appointments WHERE id=?", [
        partial.insertId,
      ])
    )[0].effectRevision,
    revisionBefore
  );
  console.log(
    "PASS admin cancellation records existing waitlist intent; provider receipts do not generate loops"
  );
  console.log(`Synthetic database retained: ${name}`);
} finally {
  await (db as unknown as { $client: mysql.Pool }).$client.end();
  await conn.end();
  await admin.end();
}
