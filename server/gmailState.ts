import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, lte, sql } from "drizzle-orm";
import {
  businessSettings,
  gmailInbox,
  gmailOauthStates,
  gmailSyncState,
} from "../drizzle/schema";
import { getDb } from "./db";
import { lockSchedule } from "./scheduling";
import { validHistoryId, type InboundEmail } from "./integrations/gmail";
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
async function database() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db;
}
export async function issueGmailState(
  userId: number,
  session: string,
  origin: string
) {
  const state = randomBytes(32).toString("hex");
  await (await database()).insert(gmailOauthStates).values({
    stateHash: hash(state),
    userId,
    sessionHash: hash(session),
    origin,
    expiresAt: new Date(Date.now() + 10 * 60000),
  });
  return state;
}
export async function consumeGmailState(
  state: string,
  userId: number,
  session: string,
  origin: string
) {
  if (!/^[a-f0-9]{64}$/.test(state)) return false;
  return (await database()).transaction(async tx => {
    const [row] = await tx
      .select()
      .from(gmailOauthStates)
      .where(eq(gmailOauthStates.stateHash, hash(state)))
      .for("update");
    if (
      !row ||
      row.usedAt ||
      row.expiresAt <= new Date() ||
      row.userId !== userId ||
      row.sessionHash !== hash(session) ||
      row.origin !== origin
    )
      return false;
    await tx
      .update(gmailOauthStates)
      .set({ usedAt: new Date() })
      .where(eq(gmailOauthStates.stateHash, row.stateHash));
    return true;
  });
}
export async function saveGmailConnection(
  refreshToken: string | null,
  mailbox: string | null
) {
  await (
    await database()
  ).transaction(async tx => {
    await lockSchedule(tx);
    const [state] = await tx
      .select()
      .from(gmailSyncState)
      .where(eq(gmailSyncState.id, 1))
      .for("update");
    if (!state) throw new Error("GMAIL_MIGRATION_REQUIRED");
    const [settings] = await tx.select().from(businessSettings).limit(1);
    if (settings)
      await tx
        .update(businessSettings)
        .set({ googleRefreshToken: refreshToken })
        .where(eq(businessSettings.id, settings.id));
    else
      await tx
        .insert(businessSettings)
        .values({ googleRefreshToken: refreshToken });
    await tx
      .update(gmailInbox)
      .set({
        state: "uncertain",
        lastErrorCode: "CONNECTION_CHANGED",
        processingToken: null,
        processingUntil: null,
      })
      .where(sql`${gmailInbox.state} IN ('pending','processing')`);
    await tx
      .update(gmailSyncState)
      .set({
        mailbox,
        generation: state.generation + 1,
        historyId: null,
        status: refreshToken ? "resync_required" : "inactive",
        watchExpiresAt: null,
        syncLease: null,
        syncLeaseUntil: null,
      })
      .where(eq(gmailSyncState.id, 1));
  });
}
export async function getGmailSyncStatus() {
  const db = await database();
  const [state] = await db
    .select()
    .from(gmailSyncState)
    .where(eq(gmailSyncState.id, 1));
  const [counts] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(gmailInbox)
    .where(eq(gmailInbox.state, "uncertain"));
  return state
    ? { ...state, uncertainMessages: Number(counts.count) }
    : undefined;
}
/** Records a verified watch response without replacing a previously committed cursor.
 * Initial approved baseline must come from a separately reviewed initial-sync workflow.
 * This helper calls no provider and is not wired to an automatic watch/renewal job. */
export async function recordGmailWatch(input: {
  generation: number;
  mailbox: string;
  historyId: string;
  expiration: string;
  approvedBaseline?: string;
}) {
  validHistoryId(input.historyId);
  if (input.approvedBaseline !== undefined)
    validHistoryId(input.approvedBaseline);
  if (!/^\d{10,16}$/.test(input.expiration))
    throw new Error("INVALID_WATCH_RESPONSE");
  const expiration = new Date(Number(input.expiration));
  if (!Number.isFinite(expiration.getTime()) || expiration <= new Date())
    throw new Error("INVALID_WATCH_RESPONSE");
  await (
    await database()
  ).transaction(async tx => {
    const [state] = await tx
      .select()
      .from(gmailSyncState)
      .where(eq(gmailSyncState.id, 1))
      .for("update");
    if (
      !state ||
      state.generation !== input.generation ||
      state.mailbox !== input.mailbox ||
      state.status === "inactive"
    )
      throw new Error("CONNECTION_CHANGED");
    const historyId = input.approvedBaseline ?? state.historyId;
    await tx
      .update(gmailSyncState)
      .set({
        historyId,
        watchExpiresAt: expiration,
        ...(input.approvedBaseline
          ? { syncLease: null, syncLeaseUntil: null }
          : {}),
        status:
          historyId && (state.status === "ready" || !!input.approvedBaseline)
            ? "ready"
            : "resync_required",
      })
      .where(eq(gmailSyncState.id, 1));
  });
}
export async function claimGmailSync(mailbox: string) {
  return (await database()).transaction(async tx => {
    const [state] = await tx
      .select()
      .from(gmailSyncState)
      .where(eq(gmailSyncState.id, 1))
      .for("update");
    if (!state || state.mailbox !== mailbox)
      throw new Error("MAILBOX_MISMATCH");
    if (state.status !== "ready" || !state.historyId)
      throw new Error("GMAIL_BASELINE_REQUIRED");
    if (state.syncLeaseUntil && state.syncLeaseUntil > new Date())
      throw new Error("GMAIL_SYNC_BUSY");
    const [settings] = await tx.select().from(businessSettings).limit(1);
    if (!settings?.googleRefreshToken) throw new Error("GMAIL_DISCONNECTED");
    const lease = randomUUID();
    await tx
      .update(gmailSyncState)
      .set({ syncLease: lease, syncLeaseUntil: new Date(Date.now() + 120000) })
      .where(eq(gmailSyncState.id, 1));
    return {
      ...state,
      historyId: state.historyId,
      lease,
      refreshToken: settings.googleRefreshToken,
    };
  });
}
export async function releaseGmailSync(lease: string, expired = false) {
  await (
    await database()
  )
    .update(gmailSyncState)
    .set({
      syncLease: null,
      syncLeaseUntil: null,
      ...(expired ? { status: "resync_required" as const } : {}),
    })
    .where(eq(gmailSyncState.syncLease, lease));
}
export async function commitGmailHistory(
  claim: Awaited<ReturnType<typeof claimGmailSync>>,
  batch: { historyId: string; messages: InboundEmail[] }
) {
  validHistoryId(batch.historyId);
  if (BigInt(batch.historyId) < BigInt(claim.historyId))
    throw new Error("INVALID_HISTORY_RESPONSE");
  await (
    await database()
  ).transaction(async tx => {
    const [state] = await tx
      .select()
      .from(gmailSyncState)
      .where(eq(gmailSyncState.id, 1))
      .for("update");
    if (
      !state ||
      state.status !== "ready" ||
      state.historyId !== claim.historyId ||
      state.syncLease !== claim.lease ||
      state.generation !== claim.generation ||
      !state.syncLeaseUntil ||
      state.syncLeaseUntil <= new Date()
    )
      throw new Error("GMAIL_LEASE_LOST");
    for (const email of batch.messages) {
      await tx
        .insert(gmailInbox)
        .values({
          mailbox: claim.mailbox!,
          generation: claim.generation,
          messageId: email.messageId,
          threadId: email.threadId,
          fromEmail: email.fromEmail,
          fromName: email.from.slice(0, 512),
          subject: email.subject,
          body: email.body,
          receivedAt: email.date,
        })
        .onDuplicateKeyUpdate({ set: { id: sql`${gmailInbox.id}` } });
    }
    await tx
      .update(gmailSyncState)
      .set({
        historyId: batch.historyId,
        syncLease: null,
        syncLeaseUntil: null,
      })
      .where(eq(gmailSyncState.id, 1));
  });
}
export async function drainGmailInbox(
  processEmail: (email: typeof gmailInbox.$inferSelect) => Promise<void>
) {
  const db = await database();
  for (let i = 0; i < 20; i++) {
    const job = await db.transaction(async tx => {
      const [state] = await tx
        .select()
        .from(gmailSyncState)
        .where(eq(gmailSyncState.id, 1))
        .for("update");
      if (!state || state.status !== "ready" || !state.mailbox) return null;
      await tx
        .update(gmailInbox)
        .set({
          state: "uncertain",
          lastErrorCode: "PROCESSING_INTERRUPTED",
          processingToken: null,
          processingUntil: null,
        })
        .where(
          and(
            eq(gmailInbox.state, "processing"),
            lte(gmailInbox.processingUntil, new Date())
          )
        );
      const [row] = await tx
        .select()
        .from(gmailInbox)
        .where(
          and(
            eq(gmailInbox.state, "pending"),
            eq(gmailInbox.mailbox, state.mailbox),
            eq(gmailInbox.generation, state.generation)
          )
        )
        .orderBy(gmailInbox.id)
        .limit(1)
        .for("update");
      if (!row) return null;
      const token = randomUUID();
      await tx
        .update(gmailInbox)
        .set({
          state: "processing",
          processingToken: token,
          processingUntil: new Date(Date.now() + 120000),
        })
        .where(eq(gmailInbox.id, row.id));
      return { ...row, processingToken: token };
    });
    if (!job) return;
    try {
      await processEmail(job);
      await db
        .update(gmailInbox)
        .set({
          state: "processed",
          processingToken: null,
          processingUntil: null,
        })
        .where(
          and(
            eq(gmailInbox.id, job.id),
            eq(gmailInbox.processingToken, job.processingToken)
          )
        );
    } catch {
      await db
        .update(gmailInbox)
        .set({
          state: "uncertain",
          lastErrorCode: "PROCESSING_OUTCOME_UNKNOWN",
          processingToken: null,
          processingUntil: null,
        })
        .where(
          and(
            eq(gmailInbox.id, job.id),
            eq(gmailInbox.processingToken, job.processingToken)
          )
        );
    }
  }
  // Ask Pub/Sub to retry if more durable pending work remains; do not silently strand it.
  const [pending] = await db
    .select({ id: gmailInbox.id })
    .from(gmailInbox)
    .where(eq(gmailInbox.state, "pending"))
    .limit(1);
  if (pending) throw new Error("GMAIL_PROCESSING_RETRY");
}

/** Start once after owner consent. Competing starts cannot skip a message. */
export async function beginBookingPoll(
  generation: number,
  mailbox: string,
  historyId: string
) {
  validHistoryId(historyId);
  await (
    await database()
  ).transaction(async tx => {
    const [current] = await tx
      .select()
      .from(gmailSyncState)
      .where(eq(gmailSyncState.id, 1))
      .for("update");
    if (
      !current ||
      current.generation !== generation ||
      current.mailbox !== mailbox ||
      current.status !== "resync_required" ||
      current.historyId ||
      current.watchExpiresAt ||
      current.syncLease
    )
      throw Error("CONNECTION_CHANGED");
    await tx
      .update(gmailSyncState)
      .set({ historyId, status: "ready" })
      .where(eq(gmailSyncState.id, 1));
  });
}
