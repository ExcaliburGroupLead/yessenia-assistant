/** Synthetic recovery harness only. No live integration is imported or supported. */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lte, ne, sql, or, lt } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import {
  appointments,
  appointmentOutbox,
  outboxGuard,
} from "../drizzle/schema";

type Database = MySql2Database & { $client?: unknown };
type Job = typeof appointmentOutbox.$inferSelect;
export type MockDeliveryResult =
  | { status: "delivered"; receipt: string }
  | { status: "retryable" }
  | { status: "uncertain" }
  | { status: "permanent_failure" };
export interface MockOutboxAdapter {
  mode: "mock";
  replaySafety: "idempotent" | "non_idempotent";
  deliver(input: {
    key: string;
    job: Readonly<Job>;
  }): Promise<MockDeliveryResult>;
}
export interface OutboxLease {
  id: number;
  appointmentId: number;
  token: string;
}

/** Read actual mysql2 connection/pool configuration, never DATABASE_URL. */
export function assertMockOutboxDatabase(db: Database): void {
  if (process.env.NODE_ENV === "production")
    throw new Error("MOCK_OUTBOX_PRODUCTION_FORBIDDEN");
  const client = db.$client as any;
  const config =
    client?.pool?.config?.connectionConfig ??
    client?.config?.connectionConfig ??
    client?.connection?.config ??
    client?.config;
  if (
    !config ||
    config.socketPath ||
    config.stream ||
    !["127.0.0.1", "localhost", "::1", "[::1]"].includes(config.host)
  ) {
    throw new Error("MOCK_OUTBOX_LOCAL_DATABASE_REQUIRED");
  }
}

export function createMockOutboxWorker(
  db: Database,
  options: {
    adapters: Partial<Record<Job["kind"], MockOutboxAdapter>>;
    leaseMs?: number;
    now?: () => Date;
  }
) {
  const now = options.now ?? (() => new Date());
  // MySQL timestamp precision is one second; never truncate a fresh lease to expired.
  const leaseMs = Math.max(1000, Math.min(options.leaseMs ?? 30_000, 60_000));
  const check = () => {
    assertMockOutboxDatabase(db);
    for (const adapter of Object.values(options.adapters)) {
      if (
        adapter &&
        (adapter.mode !== "mock" ||
          !["idempotent", "non_idempotent"].includes(adapter.replaySafety))
      ) {
        throw new Error("MOCK_OUTBOX_ADAPTER_REQUIRED");
      }
    }
  };
  const eligible = (job: Job) =>
    job.executionMode === "mock" && job.kind !== "refund_review";
  const maxAttempts = (job: Job) => Math.max(1, Math.min(job.maxAttempts, 5));
  const ambiguous = (job: Job) =>
    ["AMBIGUOUS_RESULT", "LEASE_EXPIRED_AFTER_DISPATCH"].includes(
      job.lastErrorCode ?? ""
    );
  const retry = (job: Job, at: Date) =>
    job.attempts >= maxAttempts(job)
      ? { state: "exhausted" as const, completedAt: at }
      : {
          state: "pending" as const,
          completedAt: null,
          availableAt: new Date(
            at.getTime() +
              Math.min(60_000, 1000 * 2 ** Math.min(job.attempts, 6))
          ),
        };
  const clearLease = { leaseToken: null, leaseUntil: null };
  const lock = async (tx: any, lease: OutboxLease) => {
    // Domain transactions lock appointment before inserting/changing intents.
    const [appointment] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, lease.appointmentId))
      .for("update");
    const [job] = await tx
      .select()
      .from(appointmentOutbox)
      .where(eq(appointmentOutbox.id, lease.id))
      .for("update");
    return { appointment, job: job as Job | undefined };
  };
  const owned = (job: Job | undefined, lease: OutboxLease, at: Date) =>
    !!job &&
    eligible(job) &&
    job.appointmentId === lease.appointmentId &&
    job.state === "leased" &&
    job.leaseToken === lease.token &&
    !!job.leaseUntil &&
    job.leaseUntil > at;

  async function claim(): Promise<OutboxLease | null> {
    check();
    return db.transaction(async tx => {
      const [guard] = await tx
        .select()
        .from(outboxGuard)
        .where(eq(outboxGuard.id, 1))
        .for("update");
      if (!guard) throw new Error("MOCK_OUTBOX_GUARD_MISSING");
      const at = now();
      const candidates = await tx
        .select()
        .from(appointmentOutbox)
        .where(
          and(
            eq(appointmentOutbox.executionMode, "mock"),
            eq(appointmentOutbox.state, "pending"),
            lte(appointmentOutbox.availableAt, at),
            inArray(
              appointmentOutbox.kind,
              Object.keys(options.adapters).filter(
                kind => kind !== "refund_review"
              ) as Job["kind"][]
            ),
            sql`NOT EXISTS (SELECT 1 FROM appointment_outbox blocking
          WHERE blocking.appointmentId = ${appointmentOutbox.appointmentId}
            AND blocking.kind = ${appointmentOutbox.kind}
            AND blocking.executionMode = 'mock'
            AND (blocking.state IN ('leased','uncertain') OR
              (blocking.id < ${appointmentOutbox.id} AND blocking.state = 'pending'
               AND blocking.lastErrorCode IN ('AMBIGUOUS_RESULT','LEASE_EXPIRED_AFTER_DISPATCH'))))`
          )
        )
        .orderBy(asc(appointmentOutbox.id))
        .limit(100);
      for (const candidate of candidates) {
        if (!eligible(candidate) || !options.adapters[candidate.kind]) continue;
        const lease = {
          id: candidate.id,
          appointmentId: candidate.appointmentId,
          token: randomUUID(),
        };
        const { appointment, job } = await lock(tx, lease);
        if (
          !job ||
          !eligible(job) ||
          job.state !== "pending" ||
          job.availableAt > at
        )
          continue;
        const blockers = await tx
          .select({ id: appointmentOutbox.id })
          .from(appointmentOutbox)
          .where(
            and(
              eq(appointmentOutbox.appointmentId, job.appointmentId),
              eq(appointmentOutbox.kind, job.kind),
              eq(appointmentOutbox.executionMode, "mock"),
              or(
                inArray(appointmentOutbox.state, ["leased", "uncertain"]),
                and(
                  lt(appointmentOutbox.id, job.id),
                  eq(appointmentOutbox.state, "pending"),
                  inArray(appointmentOutbox.lastErrorCode, [
                    "AMBIGUOUS_RESULT",
                    "LEASE_EXPIRED_AFTER_DISPATCH",
                  ])
                )
              )
            )
          );
        if (blockers.length) continue;
        if (!appointment || appointment.effectRevision !== job.revision) {
          await tx
            .update(appointmentOutbox)
            .set({
              state: ambiguous(job) ? "uncertain" : "superseded",
              completedAt: ambiguous(job) ? null : at,
              lastErrorCode: "STALE_REVISION",
            })
            .where(eq(appointmentOutbox.id, job.id));
          continue;
        }
        if (job.attempts >= maxAttempts(job)) {
          await tx
            .update(appointmentOutbox)
            .set({
              state: ambiguous(job) ? "uncertain" : "exhausted",
              completedAt: ambiguous(job) ? null : at,
              lastErrorCode: "ATTEMPTS_EXHAUSTED",
            })
            .where(eq(appointmentOutbox.id, job.id));
          continue;
        }
        await tx
          .update(appointmentOutbox)
          .set({
            state: "leased",
            attempts: job.attempts + 1,
            leaseToken: lease.token,
            leaseUntil: new Date(
              Math.ceil((at.getTime() + leaseMs) / 1000) * 1000
            ),
            dispatchStartedAt: null,
          })
          .where(eq(appointmentOutbox.id, job.id));
        return lease;
      }
      return null;
    });
  }

  async function start(lease: OutboxLease): Promise<Job | null> {
    check();
    return db.transaction(async tx => {
      const { appointment, job } = await lock(tx, lease);
      const at = now();
      if (!owned(job, lease, at) || !job || job.dispatchStartedAt) return null;
      if (!appointment || appointment.effectRevision !== job.revision) {
        await tx
          .update(appointmentOutbox)
          .set({
            ...clearLease,
            state: ambiguous(job) ? "uncertain" : "superseded",
            completedAt: ambiguous(job) ? null : at,
            lastErrorCode: "STALE_REVISION",
          })
          .where(eq(appointmentOutbox.id, job.id));
        return null;
      }
      const adapter = options.adapters[job.kind];
      if (!adapter || adapter.mode !== "mock")
        throw new Error("MOCK_OUTBOX_ADAPTER_REQUIRED");
      if (job.replaySafety && job.replaySafety !== adapter.replaySafety) {
        await tx
          .update(appointmentOutbox)
          .set({
            ...clearLease,
            state: "uncertain",
            lastErrorCode: "ADAPTER_CONTRACT_CHANGED",
          })
          .where(eq(appointmentOutbox.id, job.id));
        return null;
      }
      await tx
        .update(appointmentOutbox)
        .set({ dispatchStartedAt: at, replaySafety: adapter.replaySafety })
        .where(eq(appointmentOutbox.id, job.id));
      return {
        ...job,
        dispatchStartedAt: at,
        replaySafety: adapter.replaySafety,
      };
    });
  }

  async function complete(
    lease: OutboxLease,
    result: MockDeliveryResult
  ): Promise<boolean> {
    check();
    return db.transaction(async tx => {
      const { appointment, job } = await lock(tx, lease);
      const at = now();
      if (!owned(job, lease, at) || !job?.dispatchStartedAt) return false;
      let patch: any;
      if (
        result.status === "delivered" &&
        typeof result.receipt === "string" &&
        /^[a-zA-Z0-9:_-]{1,255}$/.test(result.receipt)
      ) {
        patch = {
          state: "delivered",
          completedAt: at,
          providerReceipt: result.receipt,
          lastErrorCode: null,
        };
      } else if (result.status === "retryable") {
        patch = { ...retry(job, at), lastErrorCode: "DEFINITELY_NOT_ACCEPTED" };
      } else if (result.status === "permanent_failure") {
        patch = {
          state: "exhausted",
          completedAt: at,
          lastErrorCode: "PERMANENT_FAILURE",
        };
      } else {
        patch =
          job.replaySafety === "idempotent" &&
          job.attempts < maxAttempts(job) &&
          appointment?.effectRevision === job.revision
            ? { ...retry(job, at), lastErrorCode: "AMBIGUOUS_RESULT" }
            : {
                state: "uncertain",
                completedAt: null,
                lastErrorCode: "AMBIGUOUS_RESULT",
              };
      }
      // A later failed attempt cannot disprove acceptance of an earlier one.
      if (ambiguous(job) && result.status !== "delivered") {
        patch =
          job.replaySafety === "idempotent" &&
          job.attempts < maxAttempts(job) &&
          appointment?.effectRevision === job.revision
            ? { ...retry(job, at), lastErrorCode: "AMBIGUOUS_RESULT" }
            : {
                state: "uncertain",
                completedAt: null,
                lastErrorCode: "AMBIGUOUS_RESULT",
              };
      }
      if (
        appointment?.effectRevision !== job.revision &&
        (result.status === "delivered" || ambiguous(job))
      ) {
        patch = {
          ...patch,
          state: "uncertain",
          completedAt: null,
          lastErrorCode: "STALE_AFTER_DISPATCH",
        };
      }
      await tx
        .update(appointmentOutbox)
        .set({ ...clearLease, ...patch })
        .where(eq(appointmentOutbox.id, job.id));
      return true;
    });
  }

  async function recover(): Promise<number> {
    check();
    return db.transaction(async tx => {
      const [guard] = await tx
        .select()
        .from(outboxGuard)
        .where(eq(outboxGuard.id, 1))
        .for("update");
      if (!guard) throw new Error("MOCK_OUTBOX_GUARD_MISSING");
      const at = now();
      const expired = await tx
        .select()
        .from(appointmentOutbox)
        .where(
          and(
            eq(appointmentOutbox.executionMode, "mock"),
            eq(appointmentOutbox.state, "leased"),
            lte(appointmentOutbox.leaseUntil, at),
            ne(appointmentOutbox.kind, "refund_review")
          )
        )
        .orderBy(asc(appointmentOutbox.id))
        .limit(100);
      let count = 0;
      for (const candidate of expired) {
        if (!eligible(candidate)) continue;
        const { appointment, job } = await lock(tx, {
          id: candidate.id,
          appointmentId: candidate.appointmentId,
          token: "",
        });
        if (
          !job ||
          job.state !== "leased" ||
          !job.leaseUntil ||
          job.leaseUntil > at
        )
          continue;
        const dispatched = Boolean(job.dispatchStartedAt) || ambiguous(job);
        const uncertain =
          dispatched &&
          (job.replaySafety !== "idempotent" ||
            job.attempts >= maxAttempts(job) ||
            appointment?.effectRevision !== job.revision);
        await tx
          .update(appointmentOutbox)
          .set({
            ...clearLease,
            ...(uncertain
              ? { state: "uncertain" as const, completedAt: null }
              : retry(job, at)),
            lastErrorCode: dispatched
              ? "LEASE_EXPIRED_AFTER_DISPATCH"
              : "LEASE_EXPIRED",
          })
          .where(eq(appointmentOutbox.id, job.id));
        count++;
      }
      return count;
    });
  }

  async function run(): Promise<boolean> {
    check();
    await recover();
    const lease = await claim();
    if (!lease) return false;
    const job = await start(lease);
    if (!job) return true;
    // Revision can change after start commits. No DB lock spans external I/O;
    // a future live adapter needs provider-side fencing/reconciliation.
    const adapter = options.adapters[job.kind]!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        adapter.deliver({ key: `outbox:${job.id}`, job }),
        new Promise<MockDeliveryResult>(resolve => {
          timer = setTimeout(
            () => resolve({ status: "uncertain" }),
            Math.max(1, leaseMs - 10)
          );
        }),
      ]);
      await complete(lease, result);
    } catch {
      await complete(lease, { status: "uncertain" });
    } finally {
      if (timer) clearTimeout(timer);
    }
    return true;
  }
  check();
  return { claim, start, complete, recover, run };
}
