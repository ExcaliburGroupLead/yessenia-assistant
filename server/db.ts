import { expandTimeBlocks } from "./timeBlocks";
import { hasCancellationNotice } from "../shared/cancellation";
import { completionForAppointment, intakeNeedsOwnerReview } from "./intakeCompletion";
import { activeWaitlistEntries } from "./waitlistDisplay";
import { businessDate, parseBusinessDateTime } from "../shared/businessTime";
import { recordAppointmentEffects, appointmentLifecycleChanged } from "./appointmentEffects";
import { and, desc, eq, gt, gte, isNull, lt, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  Appointment,
  AuditLog,
  BusinessSettings,
  Campaign,
  Client,
  ClientNote,
  Expense,
  InsertUser,
  IntakeFormTemplate,
  IntakeSubmission,
  IntakeToken,
  InsertIntakeFormTemplate,
  Invoice,
  Message,
  NotificationLog,
  Order,
  Product,
  Referral,
  Review,
  User,
  WaitlistEntry,
  appointments,
  appointmentOutbox,
  auditLog,
  businessSettings,
  campaigns,
  clientNotes,
  clients,
  expenses,
  intakeFormTemplates,
  intakeSubmissions,
  intakeTokens,
  invoices,
  messages,
  notificationLog,
  orders,
  products,
  referrals,
  reviews,
  users,
  waitlistEntries,
  packages,
  clientPackages,
  type Package,
  magicLinkTokens,
  type MagicLinkToken,
  type ClientPackage,
  timeBlocks,
  type TimeBlock,
  type InsertTimeBlock,
  mediaUploads,
  type MediaUpload,
  blogPosts,
  type BlogPost,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import { isOwnerIdentity, ownerAllowlistConfigured } from "./_core/authz";
import { normalizePhone, phoneTail } from "./phone";
import { randomUUID } from "node:crypto";
import { lockSchedule } from "./scheduling";
import type { PackageTransaction } from "./packageTransactions";
import { applyPackageStatusTransition, consumeLockedPackage, findLockedPackageReplay, lockOwnedPackage, packageBookingRequestHash, requirePackageBookingRequestId, type BookingData } from "./packageTransactions";

/**
 * Extract the auto-increment id from a drizzle/mysql2 insert result, whatever
 * its shape. Drizzle returns [ResultSetHeader, FieldPacket[]]-style arrays;
 * some call sites historically read .insertId off the array itself, which is
 * undefined — the bug that silently dropped every first message from a new
 * SMS client. All id reads go through here now.
 */
export function insertIdOf(result: unknown): number {
  const r = result as any;
  const id = Array.isArray(r) ? r[0]?.insertId : (r?.insertId ?? r?.[0]?.insertId);
  return Number(id ?? 0);
}

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ────────────────────────────────────────────────────────────────────
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const value = user[field];
    if (value !== undefined) {
      values[field] = value ?? null;
      updateSet[field] = value ?? null;
    }
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (ownerAllowlistConfigured()) {
    // The owner allowlist is authoritative: sign-in reconciles the stored role
    // in BOTH directions, so an email removed from OWNER_EMAIL loses its
    // stored admin the next time that account signs in. (Requests are already
    // gated by effectiveRole regardless — this just keeps the row honest.)
    // The email is verified by Google OAuth / the magic-link inbox, so
    // matching on it is safe.
    const role = isOwnerIdentity({ openId: user.openId, email: user.email ?? null })
      ? ("admin" as const)
      : ("user" as const);
    values.role = role;
    updateSet.role = role;
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function listUsers() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(users.id);
}

export async function updateUserRole(userId: number, role: "user" | "admin") {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

/**
 * Ensure the login account is linked to its CRM client record. Returns the
 * linked clientId (existing or newly matched by the account's verified email),
 * or null when there is nothing to link. Email matching is safe because the
 * email comes from Google OAuth, which verifies ownership.
 */
export async function ensureUserClientLink(user: User): Promise<number | null> {
  if (user.clientId) return user.clientId;
  if (!user.email) return null;
  const db = await getDb();
  if (!db) return null;
  // Never pick a profile by row order when several records share an email.
  const matches = await db.select({id:clients.id}).from(clients)
    .where(eq(clients.email, user.email.trim())).limit(2);
  if (matches.length !== 1) return null;
  const [client] = matches;
  await db.update(users).set({ clientId: client.id }).where(eq(users.id, user.id));
  return client.id;
}

// ─── Clients ──────────────────────────────────────────────────────────────────
export async function listClients(): Promise<Client[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(clients).orderBy(desc(clients.updatedAt));
}

export async function getClientById(id: number): Promise<Client | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
  return result[0];
}

export async function createClient(data: typeof clients.$inferInsert) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(clients).values(data);
  return result[0];
}

/** Whether we may send SMS to this client: not blocked and not opted out. */
export function canSendSmsTo(client: Pick<Client, "status" | "smsOptOutAt">): boolean {
  return client.status !== "blocked" && client.smsOptOutAt == null;
}

export async function updateClient(id: number, data: Partial<Client>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  // An opt-out always clears promotional consent. Never transfer it to another number.
  if (data.smsOptOutAt || data.smsConsent === false || data.status === "blocked" || data.channel === "email" ||
      (data.phone !== undefined && data.marketingSmsAt === undefined &&
       normalizePhone(data.phone) !== normalizePhone((await getClientById(id))?.phone))) {
    data = {...data,marketingSmsAt:null,marketingSmsPhone:null};
  }
  await db.update(clients).set(data).where(eq(clients.id, id));
}

/**
 * Record a client-initiated cancellation on the client record. Tracks total and
 * late (inside-policy-window) counts, and auto-flags repeat offenders so the AI
 * hands their messages off and the pattern is visible to Yessenia. Returns the
 * updated tallies. Never throws into the cancellation flow.
 */
const AUTO_FLAG_STRIKES = 3; // late-cancels + no-shows before auto-flagging
export async function recordClientCancellation(
  clientId: number,
  opts: { late: boolean },
): Promise<{ cancellationCount: number; lateCancellationCount: number; flagged: boolean }> {
  const client = await getClientById(clientId);
  if (!client) return { cancellationCount: 0, lateCancellationCount: 0, flagged: false };
  const cancellationCount = client.cancellationCount + 1;
  const lateCancellationCount = client.lateCancellationCount + (opts.late ? 1 : 0);
  const strikes = lateCancellationCount + client.noShowCount;
  const shouldFlag = !client.isFlagged && strikes >= AUTO_FLAG_STRIKES;
  const patch: Partial<Client> = { cancellationCount, lateCancellationCount };
  if (shouldFlag) {
    patch.isFlagged = true;
    patch.flagReason = `Auto-flagged: ${lateCancellationCount} late cancellation(s) + ${client.noShowCount} no-show(s)`;
  }
  try {
    await updateClient(clientId, patch);
  } catch (err) {
    console.error("[cancellation] failed to record on client:", err);
  }
  return { cancellationCount, lateCancellationCount, flagged: shouldFlag };
}

export async function appendClientMessage(clientId: number, messageText: string) {
  const db = await getDb();
  if (!db) return;
  const client = await getClientById(clientId);
  if (!client) return;
  const last = Array.isArray(client.lastMessages) ? client.lastMessages : [];
  const updated = [...last, messageText].slice(-10);
  await db.update(clients).set({ lastMessages: updated }).where(eq(clients.id, clientId));
}

/**
 * Format-insensitive phone lookup: "8327552661", "(832) 755-2661", and
 * "+18327552661" all resolve to the same client (matched on the last 10
 * digits after stripping formatting).
 */
export async function findClientByPhoneLoose(phone: string, tx?: PackageTransaction): Promise<Client | undefined> {
  const db = tx ?? await getDb();
  if (!db) return undefined;
  const exact = await db.select().from(clients).where(eq(clients.phone, normalizePhone(phone))).limit(1);
  if (exact[0]) return exact[0];
  const tail = phoneTail(phone);
  if (tail.length !== 10) return undefined;
  const result = await db
    .select()
    .from(clients)
    .where(sql`RIGHT(REGEXP_REPLACE(${clients.phone}, '[^0-9]', ''), 10) = ${tail}`)
    .limit(1);
  return result[0];
}

export async function findClientByEmailOrPhone(email?: string, phone?: string, tx?: PackageTransaction): Promise<Client | undefined> {
  const db = tx ?? await getDb();
  if (!db) return undefined;
  if (email) {
    const result = await db.select().from(clients).where(eq(clients.email, email)).limit(1);
    if (result[0]) return result[0];
  }
  if (phone) {
    const loose = await findClientByPhoneLoose(phone, tx);
    if (loose) return loose;
  }
  return undefined;
}

export async function getAppointmentsForDate(date: Date): Promise<Appointment[]> {
  const db = await getDb();
  if (!db) return [];
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);
  return db
    .select()
    .from(appointments)
    .where(
      and(
        gte(appointments.startTime, startOfDay),
        lte(appointments.startTime, endOfDay),
        sql`${appointments.status} NOT IN ('cancelled')`
      )
    )
    .orderBy(appointments.startTime);
}

// ─── Client Notes ─────────────────────────────────────────────────────────────
export async function getClientNotes(clientId: number): Promise<ClientNote[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(clientNotes).where(and(eq(clientNotes.clientId, clientId), isNull(clientNotes.deletedAt))).orderBy(desc(clientNotes.createdAt), desc(clientNotes.id));
}

export async function addClientNote(clientId: number, note: string, createdBy: "yessenia" | "ai" = "yessenia", sharedWithClient = false) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  if (!await getClientById(clientId)) throw new Error("Client not found.");
  await db.insert(clientNotes).values({ clientId, note, createdBy, sharedWithClient });
}

// ─── Messages ─────────────────────────────────────────────────────────────────
export async function listMessages(filter?: { status?: string; clientId?: number }): Promise<Message[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (filter?.status) conditions.push(eq(messages.status, filter.status as Message["status"]));
  if (filter?.clientId) conditions.push(eq(messages.clientId, filter.clientId));
  const query = db.select().from(messages).orderBy(desc(messages.createdAt));
  if (conditions.length > 0) {
    return query.where(and(...conditions));
  }
  return query;
}

export async function getMessageById(id: number): Promise<Message | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
  return result[0];
}

export async function createMessage(data: Omit<Message, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(messages).values(data as any);
  return result[0];
}

export async function updateMessage(id: number, data: Partial<Message>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(messages).set(data as any).where(eq(messages.id, id));
}

export async function getClientThread(clientId: number): Promise<Message[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(messages).where(eq(messages.clientId, clientId)).orderBy(messages.createdAt);
}

export async function getInboxMessages(): Promise<(Message & { clientName: string; clientPhone: string | null })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: messages.id,
      clientId: messages.clientId,
      direction: messages.direction,
      channel: messages.channel,
      body: messages.body,
      senderType: messages.senderType,
      status: messages.status,
      intent: messages.intent,
      confidence: messages.confidence,
      action: messages.action,
      draftReplyToClient: messages.draftReplyToClient,
      draftReplyToYessenia: messages.draftReplyToYessenia,
      reasoning: messages.reasoning,
      calendarAction: messages.calendarAction,
      proposedTime: messages.proposedTime,
      appointmentId: messages.appointmentId,
      aiResponse: messages.aiResponse,
      readAt: messages.readAt,
      sentAt: messages.sentAt,
      createdAt: messages.createdAt,
      updatedAt: messages.updatedAt,
      clientName: clients.name,
      clientPhone: clients.phone,
    })
    .from(messages)
    .leftJoin(clients, eq(messages.clientId, clients.id))
    .where(eq(messages.direction, "inbound"))
    .orderBy(desc(messages.createdAt));
  return rows as any;
}

// ─── Appointments ─────────────────────────────────────────────────────────────
export async function listAppointments(filter?: { from?: Date; to?: Date; clientId?: number }): Promise<Appointment[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (filter?.from) conditions.push(gte(appointments.startTime, filter.from));
  if (filter?.to) conditions.push(lte(appointments.startTime, filter.to));
  if (filter?.clientId) conditions.push(eq(appointments.clientId, filter.clientId));
  const query = db.select().from(appointments).orderBy(appointments.startTime);
  if (conditions.length > 0) return query.where(and(...conditions));
  return query;
}

/** Full Central-calendar-year aggregate of explicitly recorded completed visits.
 * Independent of the account history's display limit; no attendance inference. */
export async function getClientAnnualAppointmentSummary(clientId: number, now = new Date()): Promise<{
  year: number; completedVisits: number; scheduledMinutes: number;
}> {
  const db = await getDb();
  if (!db) throw new Error("Appointment summary is unavailable. Please try again.");
  const year = businessDate(now).getFullYear();
  const from = parseBusinessDateTime(`${year}-01-01`, "00:00");
  const to = parseBusinessDateTime(`${year + 1}-01-01`, "00:00");
  const [summary] = await db.select({
    completedVisits: sql<number>`COUNT(*)`,
    scheduledMinutes: sql<number>`COALESCE(SUM(${appointments.durationMinutes}), 0)`,
  }).from(appointments).where(and(
    eq(appointments.clientId, clientId), eq(appointments.status, "completed"),
    gte(appointments.startTime, from), lt(appointments.startTime, to),
  ));
  return { year, completedVisits: Number(summary.completedVisits), scheduledMinutes: Number(summary.scheduledMinutes) };
}

export async function getAppointmentById(id: number): Promise<Appointment | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
  return result[0];
}

export async function createAppointment(data: typeof appointments.$inferInsert) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(appointments).values(data);
  return result[0];
}

type ReminderObservation = Pick<Appointment, "id" | "clientId" | "startTime" | "endTime" | "effectRevision">;

function currentReminderPredicate(observed: ReminderObservation) {
  return and(
    eq(appointments.id, observed.id),
    eq(appointments.clientId, observed.clientId),
    eq(appointments.startTime, observed.startTime),
    eq(appointments.endTime, observed.endTime),
    eq(appointments.effectRevision, observed.effectRevision),
    sql`${appointments.status} NOT IN ('cancelled', 'no_show')`,
  );
}

/** Recheck the observed schedule before each channel; an SMS marker must not skip email. */
export async function isAppointmentReminderCurrent(observed: ReminderObservation): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const rows = await db.select({ id: appointments.id }).from(appointments)
    .where(currentReminderPredicate(observed)).limit(1);
  return rows.length === 1;
}

/** Atomically mark only this unchanged schedule, once. Revision fences A→B→A moves. */
export async function markAppointmentReminderSent(observed: ReminderObservation, sentAt: Date): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [result] = await db.update(appointments).set({ reminderSentAt: sentAt }).where(and(
    currentReminderPredicate(observed),
    sql`${appointments.reminderSentAt} IS NULL`,
  ));
  return result.affectedRows === 1;
}

/** Find an appointment by its Stripe Checkout session id (deposit webhook). */
export async function getAppointmentByCheckoutSession(sessionId: string): Promise<Appointment | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(appointments)
    .where(eq(appointments.stripeCheckoutSessionId, sessionId))
    .limit(1);
  return rows[0];
}

/** Thrown by createAppointmentChecked when the slot overlaps an existing booking. */
export class SlotTakenError extends Error {
  constructor() {
    super("SLOT_TAKEN");
    this.name = "SlotTakenError";
  }
}

/**
 * True for InnoDB lock contention: when two bookings tie for the same gap,
 * both conflict SELECTs come back empty, both hold the shared gap lock, and
 * the second INSERT is killed as a deadlock victim (errno 1213) — or times
 * out waiting (1205). Drizzle wraps the driver error, so check causes too.
 */
function isLockContention(err: unknown): boolean {
  let e = err as { errno?: number; code?: string; message?: string; cause?: unknown } | undefined;
  for (let depth = 0; e && depth < 4; depth++) {
    if (
      e.errno === 1213 ||
      e.errno === 1205 ||
      e.code === "ER_LOCK_DEADLOCK" ||
      e.code === "ER_LOCK_WAIT_TIMEOUT" ||
      /deadlock|lock wait timeout/i.test(e.message ?? "")
    ) {
      return true;
    }
    e = e.cause as typeof e;
  }
  return false;
}

/**
 * Create an appointment with a transactional overlap guard. Inside one
 * transaction we SELECT ... FOR UPDATE the appointments overlapping the new
 * window — the gap lock on the startTime index blocks a concurrent request for
 * the same slot until we commit, so two simultaneous bookings can never both
 * succeed. Throws SlotTakenError on conflict.
 */
export async function createAppointmentChecked(
  data: typeof appointments.$inferInsert,
): Promise<{ insertId: number; replayed?: boolean }> {
  try {
    return await attemptCreateAppointmentChecked(data);
  } catch (err) {
    if (!isLockContention(err) && !(data.clientPackageId && isPackageRequestDuplicate(err))) throw err;
    // Deadlock victim of a simultaneous booking: the winner has committed, so
    // one retry sees their row and produces a clean SlotTakenError instead of
    // leaking a raw driver error to the client.
    try {
      return await attemptCreateAppointmentChecked(data);
    } catch (err2) {
      if (isLockContention(err2)) throw new SlotTakenError();
      throw err2;
    }
  }
}

function isPackageRequestDuplicate(err: unknown): boolean {
  let error = err as { code?: string; message?: string; cause?: unknown } | undefined;
  for (let depth = 0; error && depth < 4; depth++) {
    if (error.code === "ER_DUP_ENTRY" && error.message?.includes("idx_appointments_booking_request")) return true;
    error = error.cause as typeof error;
  }
  return false;
}

async function attemptCreateAppointmentChecked(
  data: typeof appointments.$inferInsert,
): Promise<{ insertId: number; replayed?: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  if (data.clientPackageId) requirePackageBookingRequestId(data);
  const start = data.startTime instanceof Date ? data.startTime : new Date(data.startTime as any);
  const end = data.endTime instanceof Date ? data.endTime : new Date(data.endTime as any);

  return db.transaction(async (tx) => {
    await lockSchedule(tx);
    const pkg = data.clientPackageId
      ? await lockOwnedPackage(tx, data.clientPackageId, data.clientId)
      : null;
    if (pkg) {
      const replay = await findLockedPackageReplay(tx, data);
      if (replay) return { insertId: replay.id, replayed: true };
    }
    await assertScheduleSlotFree(tx, start, end);

    if (pkg) await consumeLockedPackage(tx, pkg);
    const res = await tx.insert(appointments).values({
      ...data,
      bookingRequestHash: pkg ? packageBookingRequestHash(data) : null,
      bookingRequestId: pkg ? data.bookingRequestId : null,
    } as any);
    const insertId = insertIdOf(res);
    const [created] = await tx.select().from(appointments).where(eq(appointments.id, insertId));
    await recordAppointmentEffects(tx, null, created, "created");
    return { insertId };
  });
}

/** Caller holds schedule_guard; boundaries match generateDaySlots exactly. */
export async function assertScheduleSlotFree(tx: PackageTransaction, start: Date, end: Date, excludeId?: number) {
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
    throw new Error("The end time must be after the start time.");
  }
  const [settings] = await tx.select().from(businessSettings).limit(1);
  const buffer = (settings?.bookingBufferMinutes ?? 15) * 60_000;
  const conflicts = await tx.select({ id: appointments.id }).from(appointments).where(and(
    lt(appointments.startTime, new Date(end.getTime() + buffer)),
    gt(appointments.endTime, new Date(start.getTime() - buffer)),
    sql`${appointments.status} != 'cancelled'`,
    excludeId === undefined ? undefined : sql`${appointments.id} != ${excludeId}`,
  )).for("update");
  if (conflicts.length) throw new SlotTakenError();

  // Availability may have changed after it was displayed. All slot writers
  // hold the same schedule lock as block edits. Read the current committed
  // blocks here, including the tail of the final weekly occurrence.
  const from = new Date(+start - buffer);
  const to = new Date(+end + buffer);
  const blocks = await tx.select().from(timeBlocks)
    .where(timeBlockOverlap(from, to)).for("update");
  if (expandTimeBlocks(blocks, from, to).length) throw new SlotTakenError();
}

/** Gate checks may race cancellation; confirmation must never reactivate it. */
export async function confirmAppointmentIfScheduled(id: number): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.transaction(async tx => {
    const [current] = await tx.select().from(appointments).where(eq(appointments.id, id)).for("update");
    if (!current || current.status !== "scheduled") return false;
    await tx.update(appointments).set({ status: "confirmed" }).where(eq(appointments.id, id));
    await recordAppointmentEffects(tx, current, { ...current, status: "confirmed" }, "confirmed");
    return true;
  });
}

export async function updateAppointment(id: number, data: Partial<Appointment>) {
  if ("bookingRequestId" in data || "bookingRequestHash" in data || "effectRevision" in data) {
    throw new Error("Booking request identity is immutable.");
  }
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  if (data.status || data.startTime || data.endTime || data.serviceType || data.durationMinutes) {
    await withPackageTransactionRetry(async () => db.transaction(async (tx) => {
      await lockSchedule(tx);
      const [current] = await tx.select().from(appointments).where(eq(appointments.id, id)).for("update");
      if (!current) throw new Error("Appointment not found.");
      if (data.startTime || data.endTime || (current.status === "cancelled" && data.status && data.status !== "cancelled")) {
        const start = data.startTime ?? current.startTime;
        const end = data.endTime ?? current.endTime;
        await assertScheduleSlotFree(tx, start, end, id);
      }
      const packageSessionReturnedAt = data.status ? await applyPackageStatusTransition(tx, current, data.status) : current.packageSessionReturnedAt;
      await tx.update(appointments).set({ ...data, packageSessionReturnedAt })
        .where(eq(appointments.id, id));
      const next = { ...current, ...data, packageSessionReturnedAt };
      if (appointmentLifecycleChanged(current, next)) await recordAppointmentEffects(tx, current, next, "admin_changed");
    }));
    return;
  }
  await db.update(appointments).set(data as any).where(eq(appointments.id, id));
}

export type AdminAppointmentPatch = Partial<Pick<Appointment,
  "status" | "startTime" | "endTime" | "notes" | "homework" | "serviceType" | "price"
>>;

/** Admin hours overrides remain allowed; accounting and the whole edit commit together. */
export async function updateAppointmentAsAdmin(id: number, input: AdminAppointmentPatch) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [snapshot] = await db.select({ clientId: appointments.clientId }).from(appointments).where(eq(appointments.id, id));
  if (!snapshot) throw new Error("Appointment not found.");
  const data = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as AdminAppointmentPatch;
  return withPackageTransactionRetry(() => db.transaction(async tx => {
    // Match intake/cancellation's client-before-appointment order. The schedule
    // guard also serializes these edits with bookings and customer moves.
    const [client] = await tx.select().from(clients).where(eq(clients.id, snapshot.clientId)).for("update");
    if (!client) throw new Error("Client not found.");
    await lockSchedule(tx);
    const [current] = await tx.select().from(appointments).where(eq(appointments.id, id)).for("update");
    if (!current || current.clientId !== snapshot.clientId) throw new Error("Appointment changed. Please refresh and try again.");
    const editsTime = data.startTime !== undefined || data.endTime !== undefined;
    const startTime = data.startTime ?? current.startTime;
    const endTime = data.endTime ?? (data.startTime
      ? new Date(startTime.getTime() + current.endTime.getTime() - current.startTime.getTime())
      : current.endTime);
    if (editsTime || (current.status === "cancelled" && data.status && data.status !== "cancelled")) {
      await assertScheduleSlotFree(tx, startTime, endTime, id);
    }
    const packageSessionReturnedAt = data.status
      ? await applyPackageStatusTransition(tx, current, data.status)
      : current.packageSessionReturnedAt;
    const timesChanged = startTime.getTime() !== current.startTime.getTime() || endTime.getTime() !== current.endTime.getTime();
    const patch = { ...data, startTime, endTime, packageSessionReturnedAt,
      ...(timesChanged ? { reminderSentAt: null } : {}),
    };
    await tx.update(appointments).set(patch).where(eq(appointments.id, id));
    if (data.status === "no_show" && current.status !== "no_show") {
      await tx.update(clients).set({ noShowCount: client.noShowCount + 1 }).where(eq(clients.id, client.id));
    }
    const next = { ...current, ...patch };
    if (appointmentLifecycleChanged(current, next)) {
      next.effectRevision = await recordAppointmentEffects(tx, current, next, "admin_changed");
    }
    return { previousAppointment: current, appointment: next, timesChanged };
  }));
}

async function withPackageTransactionRetry<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (err) {
    if (!isLockContention(err)) throw err;
    return operation();
  }
}

/** Check an exact package retry before availability rejects its occupied slot. */
export async function findPackageBookingReplay(data: BookingData): Promise<Appointment | undefined> {
  if (!data.clientPackageId) return undefined;
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return withPackageTransactionRetry(() => db.transaction(async (tx) => {
    await lockOwnedPackage(tx, data.clientPackageId!, data.clientId);
    return findLockedPackageReplay(tx, data);
  }));
}

export async function getAppointmentIntakePath(appointmentId: number): Promise<string | null> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return withPackageTransactionRetry(() => db.transaction(async (tx) => {
    const [appointment] = await tx.select().from(appointments)
      .where(eq(appointments.id, appointmentId)).for("update");
    if (!appointment || !["scheduled", "confirmed"].includes(appointment.status)) return null;
    const templates = await tx.select({ id: intakeFormTemplates.id, recurrence: intakeFormTemplates.recurrence, role: intakeFormTemplates.role, isActive: intakeFormTemplates.isActive }).from(intakeFormTemplates);
    const completed = await tx.select({ templateId: intakeSubmissions.templateId, appointmentId: intakeSubmissions.appointmentId, responses: intakeSubmissions.responses }).from(intakeSubmissions)
      .where(eq(intakeSubmissions.clientId, appointment.clientId));
    if (!intakeNeedsOwnerReview(templates, completed, appointmentId) && templates.filter(t => t.isActive).every((t) => completionForAppointment(t, templates, completed, appointmentId))) return null;
    const [existing] = await tx.select().from(intakeTokens).where(and(
      eq(intakeTokens.appointmentId, appointmentId),
      sql`${intakeTokens.usedAt} IS NULL`,
      gt(intakeTokens.expiresAt, new Date()),
    )).orderBy(desc(intakeTokens.id)).limit(1);
    if (existing) return `/intake/${existing.token}`;
    const token = randomUUID().replace(/-/g, "");
    await tx.insert(intakeTokens).values({
      token, appointmentId, clientId: appointment.clientId,
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });
    return `/intake/${token}`;
  }));
}

/** Own-account cancellation: exactly one balance return and status transition. */
export async function cancelAppointmentWithPackageReturn(id: number, clientId: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return withPackageTransactionRetry(() => db.transaction(async (tx) => {
    const [client] = await tx.select().from(clients).where(eq(clients.id, clientId)).for("update");
    if (!client) throw new Error("Client not found");
    const [current] = await tx.select().from(appointments).where(eq(appointments.id, id)).for("update");
    if (!current || current.clientId !== clientId) throw new Error("Appointment not found");
    if (current.status === "cancelled") {
      // A retry after the cutoff must describe the original decision. Never
      // reclassify old visits or dispatch held records under a newer policy.
      const [event] = await tx.select({ payload: appointmentOutbox.payload })
        .from(appointmentOutbox).where(and(
          eq(appointmentOutbox.appointmentId, id),
          eq(appointmentOutbox.revision, current.effectRevision),
          eq(appointmentOutbox.kind, "state_observation"),
        )).limit(1);
      const payload = event?.payload;
      return {
        cancelled: false, appointment: current,
        withinFreeWindow: payload?.reason === "customer_cancelled" &&
          typeof payload.withinFreeWindow === "boolean" ? payload.withinFreeWindow : undefined,
      };
    }
    if (current.status === "completed" || current.status === "no_show" || current.startTime <= new Date()) {
      throw new Error("This appointment can no longer be cancelled online.");
    }
    const packageSessionReturnedAt = await applyPackageStatusTransition(tx, current, "cancelled");
    const occurredAt = new Date();
    const withinFreeWindow = hasCancellationNotice(current.startTime, occurredAt);
    const cancellationCount = client.cancellationCount + 1;
    const lateCancellationCount = client.lateCancellationCount + (withinFreeWindow ? 0 : 1);
    const flag = !client.isFlagged && lateCancellationCount + client.noShowCount >= AUTO_FLAG_STRIKES;
    await tx.update(clients).set({ cancellationCount, lateCancellationCount,
      ...(flag ? { isFlagged: true, flagReason: `Auto-flagged: ${lateCancellationCount} late cancellation(s) + ${client.noShowCount} no-show(s)` } : {}),
    }).where(eq(clients.id, clientId));
    await tx.update(appointments).set({ status: "cancelled", packageSessionReturnedAt }).where(eq(appointments.id, id));
    await recordAppointmentEffects(tx, current, { ...current, status: "cancelled", packageSessionReturnedAt }, "customer_cancelled", occurredAt);
    return { cancelled: true, appointment: current, withinFreeWindow };
  }));
}

// ─── Business Settings ────────────────────────────────────────────────────────
/**
 * JSON columns come back pre-parsed on MySQL but as raw strings on MariaDB
 * (where JSON is an alias for LONGTEXT). Normalize so callers always get
 * real objects regardless of which server backs DATABASE_URL.
 */
export function parseJsonColumn<T>(value: T | string | null | undefined): T | null {
  if (value == null) return null;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export async function getBusinessSettings(tx?: PackageTransaction): Promise<BusinessSettings | undefined> {
  const db = tx ?? await getDb();
  if (!db) return undefined;
  const result = await db.select().from(businessSettings).limit(1);
  const row = result[0];
  if (!row) return undefined;
  return {
    ...row,
    services: parseJsonColumn(row.services),
    businessHours: parseJsonColumn(row.businessHours),
  };
}

export async function upsertBusinessSettings(data: Partial<BusinessSettings>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.transaction(async (tx) => {
    await lockSchedule(tx);
    const [existing] = await tx.select().from(businessSettings).limit(1);
    if (existing) await tx.update(businessSettings).set(data as any).where(eq(businessSettings.id, existing.id));
    else await tx.insert(businessSettings).values(data as any);
  });
}

// ─── Notification Log ─────────────────────────────────────────────────────────
export async function listNotifications(limit = 50): Promise<NotificationLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(notificationLog).orderBy(desc(notificationLog.createdAt)).limit(limit);
}

export async function createNotification(
  data: Omit<NotificationLog, "id" | "createdAt" | "twilioSid" | "deliveryStatus"> &
    Partial<Pick<NotificationLog, "twilioSid" | "deliveryStatus">>,
) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(notificationLog).values(data as any);
}

// ─── Audit Log ────────────────────────────────────────────────────────────────
export async function createAuditLog(data: typeof auditLog.$inferInsert) {
  const db = await getDb();
  if (!db) return;
  try {
    await db.insert(auditLog).values(data as any);
  } catch (err) {
    // Auditing must never break the request path.
    console.error("[audit] failed to write audit log:", err);
  }
}

export async function listAuditLog(limit = 100): Promise<AuditLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(limit);
}

/** Failed/undelivered sends in a window (for the daily digest). */
export async function listFailedNotificationsBetween(
  from: Date,
  to: Date,
): Promise<NotificationLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(notificationLog)
    .where(
      and(
        gte(notificationLog.createdAt, from),
        lte(notificationLog.createdAt, to),
        sql`(${notificationLog.status} = 'failed' OR ${notificationLog.deliveryStatus} IN ('failed','undelivered'))`
      )
    )
    .orderBy(desc(notificationLog.createdAt));
}

/** Update the logged notification matching a Twilio message SID (delivery callback). */
export async function updateNotificationByTwilioSid(
  twilioSid: string,
  data: Partial<NotificationLog>,
): Promise<NotificationLog | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  await db.update(notificationLog).set(data as any).where(eq(notificationLog.twilioSid, twilioSid));
  const rows = await db
    .select()
    .from(notificationLog)
    .where(eq(notificationLog.twilioSid, twilioSid))
    .limit(1);
  return rows[0];
}

// ─── Analytics ────────────────────────────────────────────────────────────────
export async function getAnalyticsMetrics() {
  const db = await getDb();
  if (!db) return null;

  const [totalClients] = await db.select({ count: sql<number>`count(*)` }).from(clients);
  const [totalMessages] = await db.select({ count: sql<number>`count(*)` }).from(messages);
  const [totalAppointments] = await db.select({ count: sql<number>`count(*)` }).from(appointments);
  const [pendingReview] = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(eq(messages.status, "pending_review"));
  const [autoReplied] = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(eq(messages.action, "auto"));
  const [handedOff] = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(eq(messages.action, "hand_off"));

  // Average confidence
  const [avgConf] = await db
    .select({ avg: sql<number>`avg(confidence)` })
    .from(messages)
    .where(sql`confidence is not null`);

  // Upcoming appointments (next 7 days)
  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const upcoming = await listAppointments({ from: now, to: nextWeek });

  // Intent breakdown
  const intentBreakdown = await db
    .select({ intent: messages.intent, count: sql<number>`count(*)` })
    .from(messages)
    .groupBy(messages.intent);

  // Daily message volume (last 14 days)
  const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const dailyVolume = await db
    .select({
      date: sql<string>`DATE(createdAt)`,
      count: sql<number>`count(*)`,
    })
    .from(messages)
    .where(gte(messages.createdAt, twoWeeksAgo))
    .groupBy(sql`DATE(createdAt)`)
    .orderBy(sql`DATE(createdAt)`);

  // Appointment status breakdown
  const apptStatus = await db
    .select({ status: appointments.status, count: sql<number>`count(*)` })
    .from(appointments)
    .groupBy(appointments.status);

  return {
    totalClients: Number(totalClients?.count ?? 0),
    totalMessages: Number(totalMessages?.count ?? 0),
    totalAppointments: Number(totalAppointments?.count ?? 0),
    pendingReview: Number(pendingReview?.count ?? 0),
    autoReplied: Number(autoReplied?.count ?? 0),
    handedOff: Number(handedOff?.count ?? 0),
    avgConfidence: avgConf?.avg ? Math.round(Number(avgConf.avg) * 100) / 100 : null,
    upcomingAppointments: upcoming.length,
    intentBreakdown,
    dailyVolume,
    apptStatus,
  };
}

// ─── Intake Form Templates ───────────────────────────────────────────────────
export async function listIntakeTemplates(activeOnly = false): Promise<IntakeFormTemplate[]> {
  const db = await getDb();
  if (!db) return [];
  const q = db.select().from(intakeFormTemplates).orderBy(intakeFormTemplates.sortOrder);
  const rows = activeOnly ? await q.where(eq(intakeFormTemplates.isActive, true)) : await q;
  // JSON columns arrive as strings on MariaDB — normalize like business settings.
  return rows.map((t) => ({ ...t, fields: parseJsonColumn(t.fields) ?? [] }));
}

export async function getIntakeTemplate(id: number): Promise<IntakeFormTemplate | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(intakeFormTemplates).where(eq(intakeFormTemplates.id, id)).limit(1);
  const row = result[0];
  if (!row) return undefined;
  return { ...row, fields: parseJsonColumn(row.fields) ?? [] };
}

export async function createIntakeTemplate(data: Omit<InsertIntakeFormTemplate, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(intakeFormTemplates).values(data as any);
  return result[0];
}

export async function updateIntakeTemplate(id: number, data: Partial<IntakeFormTemplate>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.transaction(async tx => {
    const [current] = await tx.select().from(intakeFormTemplates).where(eq(intakeFormTemplates.id, id)).for("update");
    if (!current) throw new Error("Form not found");
    if (data.role && data.role !== current.role && [data.role, current.role].includes("visit_checkin")) {
      const [submission] = await tx.select({ id: intakeSubmissions.id }).from(intakeSubmissions).where(eq(intakeSubmissions.templateId, id)).limit(1);
      if (submission) throw new Error("A form with saved submissions cannot change to or from Short visit check-in. Retire this form and create a separate form with the new purpose; saved visit requirements are preserved.");
    }
    await tx.update(intakeFormTemplates).set(data as any).where(eq(intakeFormTemplates.id, id));
  }, { isolationLevel: "read committed" });
}

export async function deleteIntakeTemplate(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.transaction(async tx => {
    const [current] = await tx.select().from(intakeFormTemplates).where(eq(intakeFormTemplates.id, id)).for("update");
    if (current?.role === "visit_checkin") {
      const [submission] = await tx.select({ id: intakeSubmissions.id }).from(intakeSubmissions).where(eq(intakeSubmissions.templateId, id)).limit(1);
      if (submission) throw new Error("A check-in with saved submissions cannot be deleted. Retire it instead; saved visit requirements are preserved.");
    }
    await tx.delete(intakeFormTemplates).where(eq(intakeFormTemplates.id, id));
  }, { isolationLevel: "read committed" });
}

// ─── Intake Submissions ──────────────────────────────────────────────────────
export async function listClientSubmissions(clientId: number): Promise<(IntakeSubmission & { templateName: string; templateCategory: string })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: intakeSubmissions.id,
      clientId: intakeSubmissions.clientId,
      templateId: intakeSubmissions.templateId,
      appointmentId: intakeSubmissions.appointmentId,
      responses: intakeSubmissions.responses,
      signedAt: intakeSubmissions.signedAt,
      ipAddress: intakeSubmissions.ipAddress,
      createdAt: intakeSubmissions.createdAt,
      templateName: intakeFormTemplates.name,
      templateCategory: intakeFormTemplates.category,
    })
    .from(intakeSubmissions)
    .leftJoin(intakeFormTemplates, eq(intakeSubmissions.templateId, intakeFormTemplates.id))
    .where(eq(intakeSubmissions.clientId, clientId))
    .orderBy(desc(intakeSubmissions.createdAt));
  return rows as any;
}

/** Treatment readiness, separate from the historical booking confirmation gate. */
export async function hasCompletedIntakeForAppointment(clientId: number, templateId: number, appointmentId?: number | null): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const template = await getIntakeTemplate(templateId);
  if (!template) return false;
  const submissions = await db.select({ templateId: intakeSubmissions.templateId, appointmentId: intakeSubmissions.appointmentId, responses: intakeSubmissions.responses })
    .from(intakeSubmissions).where(eq(intakeSubmissions.clientId, clientId));
  return completionForAppointment(template, await listIntakeTemplates(false), submissions, appointmentId);
}

export async function hasClientCompletedTemplate(clientId: number, templateId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(intakeSubmissions)
    .where(and(eq(intakeSubmissions.clientId, clientId), eq(intakeSubmissions.templateId, templateId)));
  return Number(result[0]?.count ?? 0) > 0;
}

// ─── Intake Tokens ───────────────────────────────────────────────────────────
export async function createIntakeToken(data: {
  token: string;
  clientId: number;
  appointmentId?: number;
  expiresAt: Date;
}) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(intakeTokens).values({
    token: data.token,
    clientId: data.clientId,
    appointmentId: data.appointmentId ?? null,
    expiresAt: data.expiresAt,
  } as any);
}

export async function getIntakeToken(token: string): Promise<IntakeToken | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(intakeTokens).where(eq(intakeTokens.token, token)).limit(1);
  return result[0];
}

// ─── Reviews ─────────────────────────────────────────────────────────────────
export async function listReviews(): Promise<(Review & { clientName: string })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: reviews.id, clientId: reviews.clientId, appointmentId: reviews.appointmentId,
      rating: reviews.rating, comment: reviews.comment, response: reviews.response,
      respondedAt: reviews.respondedAt, status: reviews.status, token: reviews.token,
      createdAt: reviews.createdAt, clientName: clients.name,
    })
    .from(reviews)
    .leftJoin(clients, eq(reviews.clientId, clients.id))
    .orderBy(desc(reviews.createdAt));
  return rows as any;
}

export async function getReviewById(id: number): Promise<Review | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
  return result[0];
}

export async function getReviewByToken(token: string): Promise<(Review & { clientName: string; serviceName?: string }) | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select({
      id: reviews.id, clientId: reviews.clientId, appointmentId: reviews.appointmentId,
      rating: reviews.rating, comment: reviews.comment, response: reviews.response,
      respondedAt: reviews.respondedAt, status: reviews.status, token: reviews.token,
      createdAt: reviews.createdAt, clientName: clients.name, serviceName: appointments.serviceType,
    })
    .from(reviews)
    .leftJoin(clients, eq(reviews.clientId, clients.id))
    .leftJoin(appointments, eq(reviews.appointmentId, appointments.id))
    .where(eq(reviews.token, token))
    .limit(1);
  return rows[0] as any;
}

export async function createReview(data: { clientId: number; appointmentId?: number; rating: number; comment?: string; token?: string }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(reviews).values(data as any);
  return result[0];
}

export async function updateReview(id: number, data: Partial<Review>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(reviews).set(data as any).where(eq(reviews.id, id));
}

export async function getReviewStats(): Promise<{ avg: number; total: number; distribution: Record<number, number> }> {
  const db = await getDb();
  if (!db) return { avg: 0, total: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
  const [stats] = await db.select({ avg: sql<number>`AVG(rating)`, total: sql<number>`COUNT(*)` }).from(reviews).where(eq(reviews.status, "published"));
  const dist = await db.select({ rating: reviews.rating, count: sql<number>`COUNT(*)` }).from(reviews).where(eq(reviews.status, "published")).groupBy(reviews.rating);
  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  dist.forEach((d) => { distribution[d.rating] = Number(d.count); });
  return { avg: Math.round(Number(stats?.avg ?? 0) * 10) / 10, total: Number(stats?.total ?? 0), distribution };
}

// ─── Referrals ───────────────────────────────────────────────────────────────
export async function listReferrals(): Promise<(Referral & { referrerName: string })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: referrals.id, referrerId: referrals.referrerId, referredClientId: referrals.referredClientId,
      referredName: referrals.referredName, referredPhone: referrals.referredPhone,
      referredEmail: referrals.referredEmail, code: referrals.code, status: referrals.status,
      rewardDescription: referrals.rewardDescription, rewardAppliedAt: referrals.rewardAppliedAt,
      createdAt: referrals.createdAt, referrerName: clients.name,
    })
    .from(referrals)
    .leftJoin(clients, eq(referrals.referrerId, clients.id))
    .orderBy(desc(referrals.createdAt));
  return rows as any;
}

export async function createReferral(data: Partial<Referral>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(referrals).values(data as any);
}

export async function updateReferral(id: number, data: Partial<Referral>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(referrals).set(data as any).where(eq(referrals.id, id));
}

export async function getReferralByCode(code: string): Promise<Referral | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(referrals).where(eq(referrals.code, code)).limit(1);
  return result[0];
}

// ─── Expenses ────────────────────────────────────────────────────────────────
export async function listExpenses(filter?: { from?: Date; to?: Date; category?: string }): Promise<Expense[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (filter?.from) conditions.push(gte(expenses.date, filter.from));
  if (filter?.to) conditions.push(lte(expenses.date, filter.to));
  if (filter?.category) conditions.push(eq(expenses.category, filter.category as any));
  const q = db.select().from(expenses).orderBy(desc(expenses.date));
  return conditions.length > 0 ? q.where(and(...conditions)) : q;
}

export async function createExpense(data: Partial<Expense>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(expenses).values(data as any);
}

export async function updateExpense(id: number, data: Partial<Expense>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(expenses).set(data as any).where(eq(expenses.id, id));
}

export async function deleteExpense(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.delete(expenses).where(eq(expenses.id, id));
}

export async function getExpenseStats(year?: number) {
  const db = await getDb();
  if (!db) return { total: 0, byCategory: [], byMonth: [] };
  const y = year ?? new Date().getFullYear();
  const yearStart = new Date(y, 0, 1);
  const yearEnd = new Date(y, 11, 31, 23, 59, 59);
  const [total] = await db.select({ sum: sql<number>`COALESCE(SUM(amount), 0)` }).from(expenses).where(and(gte(expenses.date, yearStart), lte(expenses.date, yearEnd)));
  const byCategory = await db.select({ category: expenses.category, sum: sql<number>`SUM(amount)`, count: sql<number>`COUNT(*)` }).from(expenses).where(and(gte(expenses.date, yearStart), lte(expenses.date, yearEnd))).groupBy(expenses.category);
  const byMonth = await db.select({ month: sql<string>`DATE_FORMAT(date, '%Y-%m')`, sum: sql<number>`SUM(amount)` }).from(expenses).where(and(gte(expenses.date, yearStart), lte(expenses.date, yearEnd))).groupBy(sql`DATE_FORMAT(date, '%Y-%m')`).orderBy(sql`DATE_FORMAT(date, '%Y-%m')`);
  return { total: Number(total?.sum ?? 0), byCategory, byMonth };
}

// ─── Invoices ────────────────────────────────────────────────────────────────
export async function listInvoices(filter?: { status?: string; clientId?: number }): Promise<(Invoice & { clientName: string })[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (filter?.status) conditions.push(eq(invoices.status, filter.status as any));
  if (filter?.clientId) conditions.push(eq(invoices.clientId, filter.clientId));
  const rows = await db
    .select({
      id: invoices.id, clientId: invoices.clientId, appointmentId: invoices.appointmentId,
      clientPackageId: invoices.clientPackageId, invoiceDate: invoices.invoiceDate,
      invoiceNumber: invoices.invoiceNumber, lineItems: invoices.lineItems, subtotal: invoices.subtotal,
      tax: invoices.tax, discount: invoices.discount, total: invoices.total, status: invoices.status,
      stripePaymentIntentId: invoices.stripePaymentIntentId, paidAt: invoices.paidAt, sentAt: invoices.sentAt,
      dueDate: invoices.dueDate, notes: invoices.notes, createdAt: invoices.createdAt, updatedAt: invoices.updatedAt,
      clientName: clients.name,
    })
    .from(invoices)
    .leftJoin(clients, eq(invoices.clientId, clients.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(invoices.createdAt));
  return rows as any;
}

// INV numbers are shared by drafts, fee receipts and visit balances. Acquire the
// single-studio lock before any consistent read, after the client lock (when
// present) and before linked visit/package checks. Never hold it over I/O
// with a payment or messaging provider. PKG receipts use the purchase ID.
export type UnnumberedInvoice = Omit<typeof invoices.$inferInsert, "invoiceNumber">;

export async function issueNumberedInvoice(
  clientId: number | null,
  prepare: (tx: PackageTransaction) => Promise<UnnumberedInvoice | null>,
) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return withPackageTransactionRetry(() => db.transaction(async tx => {
    if (clientId !== null) {
      const [owner] = await tx.select({ id: clients.id }).from(clients)
        .where(eq(clients.id, clientId)).for("update");
      if (!owner) throw new Error("Choose an existing client.");
    }
    await lockSchedule(tx);
    // Preparation runs under the lock, and can decline a stale or duplicate
    // operation before allocating a number. It must have no external effects.
    const data = await prepare(tx);
    if (!data) return null;
    if (clientId !== null && data.clientId !== clientId) throw new Error("Invoice client changed");
    const [last] = await tx.select({ num: sql<number>`MAX(CAST(SUBSTRING(invoiceNumber,5) AS UNSIGNED))` })
      .from(invoices).where(sql`invoiceNumber REGEXP '^INV-[0-9]+$'`);
    const next = Number(last?.num ?? 0) + 1;
    if (!Number.isSafeInteger(next)) throw new Error("Invalid invoice sequence");
    const invoiceNumber = `INV-${String(next).padStart(4, "0")}`;
    const result = await tx.insert(invoices).values({ ...data, invoiceNumber });
    const invoiceId = insertIdOf(result);
    if (!invoiceId) throw new Error("Invoice unavailable");
    return { invoiceId, invoiceNumber };
  }));
}

export async function createInvoice(
  data: UnnumberedInvoice,
  validateLinks?: (tx: PackageTransaction) => Promise<void>,
) {
  const issued = await issueNumberedInvoice(validateLinks ? data.clientId : null, async tx => {
    if (validateLinks) await validateLinks(tx);
    return data;
  });
  if (!issued) throw new Error("Invoice unavailable");
  return issued.invoiceNumber;
}

export async function updateInvoice(id: number, data: Partial<Invoice>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(invoices).set(data as any).where(eq(invoices.id, id));
}

// ─── Products (shop) ─────────────────────────────────────────────────────────
export async function listProducts(activeOnly = false): Promise<Product[]> {
  const db = await getDb();
  if (!db) return [];
  const q = db.select().from(products).orderBy(products.sortOrder, products.id);
  if (activeOnly) return q.where(eq(products.isActive, true));
  return q;
}

export async function getProductById(id: number): Promise<Product | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
  return rows[0];
}

export async function createProduct(data: typeof products.$inferInsert) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(products).values(data);
}

export async function updateProduct(id: number, data: Partial<Product>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(products).set(data as any).where(eq(products.id, id));
}

export async function deleteProduct(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.delete(products).where(eq(products.id, id));
}

// ─── Orders (shop) ───────────────────────────────────────────────────────────
export async function createOrder(data: typeof orders.$inferInsert) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(orders).values(data);
}

export async function updateOrder(id: number, data: Partial<Order>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(orders).set(data as any).where(eq(orders.id, id));
}

export async function getOrderByCheckoutSession(sessionId: string): Promise<Order | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.stripeCheckoutSessionId, sessionId))
    .limit(1);
  return rows[0];
}

export async function listOrdersByClient(clientId: number): Promise<(Order & { productName: string | null })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: orders.id, productId: orders.productId, clientId: orders.clientId,
      quantity: orders.quantity, amountCents: orders.amountCents,
      customerEmail: orders.customerEmail, customerName: orders.customerName,
      shippingAddress: orders.shippingAddress, status: orders.status,
      stripeCheckoutSessionId: orders.stripeCheckoutSessionId,
      stripePaymentIntentId: orders.stripePaymentIntentId,
      createdAt: orders.createdAt, updatedAt: orders.updatedAt,
      productName: products.name,
    })
    .from(orders)
    .leftJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.clientId, clientId))
    .orderBy(desc(orders.createdAt));
  return rows as any;
}

export async function listOrders(limit = 100): Promise<(Order & { productName: string | null })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({
      id: orders.id, productId: orders.productId, clientId: orders.clientId,
      quantity: orders.quantity, amountCents: orders.amountCents,
      customerEmail: orders.customerEmail, customerName: orders.customerName,
      shippingAddress: orders.shippingAddress, status: orders.status,
      stripeCheckoutSessionId: orders.stripeCheckoutSessionId,
      stripePaymentIntentId: orders.stripePaymentIntentId,
      createdAt: orders.createdAt, updatedAt: orders.updatedAt,
      productName: products.name,
    })
    .from(orders)
    .leftJoin(products, eq(orders.productId, products.id))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
  return rows as any;
}

// ─── Waitlist ────────────────────────────────────────────────────────────────
export async function getWaitlistEntry(id: number): Promise<WaitlistEntry | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(waitlistEntries).where(eq(waitlistEntries.id, id)).limit(1);
  return rows[0];
}

export async function updateWaitlistEntry(id: number, data: Partial<WaitlistEntry>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(waitlistEntries).set(data as any).where(eq(waitlistEntries.id, id));
}

/** Admin: all entries, newest first (optionally only active waiting/notified). */
export async function listWaitlistEntries(activeOnly = false): Promise<WaitlistEntry[]> {
  const db = await getDb();
  if (!db) return [];
  const q = db.select().from(waitlistEntries).orderBy(desc(waitlistEntries.createdAt));
  if (activeOnly) {
    return activeWaitlistEntries(await q.where(sql`${waitlistEntries.status} IN ('waiting','notified')`));
  }
  return q;
}

export async function listWaitlistByClient(clientId: number): Promise<WaitlistEntry[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(waitlistEntries)
    .where(eq(waitlistEntries.clientId, clientId))
    .orderBy(desc(waitlistEntries.createdAt));
}

/**
 * Entries still waiting for a given Central date (or any-date entries),
 * oldest first (fair ordering). Used to notify when a slot frees up.
 */
export async function listWaitingForDate(dateKey: string): Promise<WaitlistEntry[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.status, "waiting"),
        sql`(${waitlistEntries.preferredDate} = ${dateKey} OR ${waitlistEntries.preferredDate} IS NULL)`
      )
    )
    .orderBy(waitlistEntries.createdAt);
}

/** Close only new, confidently matched requests; null legacy keys stay open. */
export async function markWaitlistBooked(clientId: number, dateKey: string, appointmentId: number, selectionKey: string | null) {
  if (!selectionKey) return;
  const db = await getDb();
  if (!db) return;
  await db
    .update(waitlistEntries)
    .set({ status: "booked", bookedAppointmentId: appointmentId })
    .where(
      and(
        eq(waitlistEntries.clientId, clientId),
        eq(waitlistEntries.selectionKey, selectionKey),
        sql`${waitlistEntries.status} IN ('waiting','notified')`,
        sql`(${waitlistEntries.preferredDate} = ${dateKey} OR ${waitlistEntries.preferredDate} IS NULL)`
      )
    );
}

// ─── Campaigns ───────────────────────────────────────────────────────────────
export async function listCampaigns(): Promise<Campaign[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(campaigns).orderBy(desc(campaigns.createdAt));
}

export async function createCampaign(data: Partial<Campaign>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(campaigns).values(data as any);
}

export async function claimCampaign(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [result] = await db.update(campaigns).set({status:"sending"})
    .where(and(eq(campaigns.id,id),sql`${campaigns.status} IN ('draft','scheduled')`));
  return result.affectedRows === 1;
}

export async function editPendingCampaign(id: number, changes: Partial<Campaign>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [result] = await db.update(campaigns).set(changes)
    .where(and(eq(campaigns.id,id),sql`${campaigns.status} IN ('draft','scheduled')`));
  if (!result.affectedRows) throw new Error("Only pending campaigns can be edited.");
}

export async function updateCampaign(id: number, data: Partial<Campaign>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(campaigns).set(data as any).where(eq(campaigns.id, id));
}

export async function getCampaignById(id: number): Promise<Campaign | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
  return rows[0];
}

/** Scheduled campaigns whose send time has arrived. */
export async function listDueCampaigns(now: Date = new Date()): Promise<Campaign[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.status, "scheduled"), lte(campaigns.scheduledAt, now)));
}

// ─── Personal time blocks ────────────────────────────────────────────────────
/** Block rows that could produce an instance inside [from, to).
 * A final weekly occurrence can start before its cutoff yet extend into the
 * requested day. Include the stored elapsed duration in this coarse filter;
 * expandTimeBlocks applies the precise occurrence/cutoff bounds. */
function timeBlockOverlap(from: Date, to: Date) {
  // Bind against the same timestamp columns used on writes. Passing a
  // bare Date through mysql2 would shift these bounds on non-UTC hosts.
  const lower = sql.param(from, timeBlocks.endTime);
  const upper = sql.param(to, timeBlocks.startTime);
  return sql`(${timeBlocks.recurrence} = 'weekly' AND ${timeBlocks.startTime} < ${upper}
    AND (${timeBlocks.recurrenceUntil} IS NULL OR DATE_ADD(${timeBlocks.recurrenceUntil},
      INTERVAL TIMESTAMPDIFF(SECOND, ${timeBlocks.startTime}, ${timeBlocks.endTime}) SECOND) > ${lower}))
    OR (${timeBlocks.recurrence} = 'none' AND ${timeBlocks.endTime} > ${lower}
      AND ${timeBlocks.startTime} < ${upper})`;
}

export async function listTimeBlocksForRange(from: Date, to: Date): Promise<TimeBlock[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(timeBlocks).where(timeBlockOverlap(from, to));
}

export async function createTimeBlock(data: InsertTimeBlock): Promise<{ insertId: number }> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.transaction(async (tx) => {
    await lockSchedule(tx);
    const res = await tx.insert(timeBlocks).values(data);
    return { insertId: insertIdOf(res) };
  });
}

export async function getTimeBlockById(id: number): Promise<TimeBlock | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(timeBlocks).where(eq(timeBlocks.id, id)).limit(1);
  return rows[0];
}

export async function updateTimeBlock(id: number, data: Partial<TimeBlock>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.transaction(async (tx) => {
    await lockSchedule(tx);
    await tx.update(timeBlocks).set(data as any).where(eq(timeBlocks.id, id));
  });
}

export async function deleteTimeBlock(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.transaction(async (tx) => {
    await lockSchedule(tx);
    await tx.delete(timeBlocks).where(eq(timeBlocks.id, id));
  });
}

// ─── Media uploads ───────────────────────────────────────────────────────────
export async function createMediaUpload(data: {
  mediaKey: string;
  filename: string | null;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(mediaUploads).values(data);
}

export async function getMediaByKey(mediaKey: string): Promise<MediaUpload | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(mediaUploads).where(eq(mediaUploads.mediaKey, mediaKey)).limit(1);
  return rows[0];
}

// ─── Blog ────────────────────────────────────────────────────────────────────
export async function listBlogPosts(publishedOnly: boolean): Promise<BlogPost[]> {
  const db = await getDb();
  if (!db) return [];
  const base = db.select().from(blogPosts);
  const rows = publishedOnly ? await base.where(eq(blogPosts.published, true)) : await base;
  // Published posts read newest-first by publish date; drafts float to the top
  // of the admin list by recency of editing.
  return rows.sort(
    (a, b) =>
      (b.publishedAt ?? b.updatedAt).getTime() - (a.publishedAt ?? a.updatedAt).getTime(),
  );
}

export async function getBlogPostBySlug(slug: string): Promise<BlogPost | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(blogPosts).where(eq(blogPosts.slug, slug)).limit(1);
  return rows[0];
}

export async function getBlogPostById(id: number): Promise<BlogPost | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
  return rows[0];
}

export async function createBlogPost(data: typeof blogPosts.$inferInsert): Promise<{ insertId: number }> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const res = await db.insert(blogPosts).values(data);
  return { insertId: insertIdOf(res) };
}

export async function updateBlogPost(id: number, data: Partial<BlogPost>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(blogPosts).set(data as any).where(eq(blogPosts.id, id));
}

export async function deleteBlogPost(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.delete(blogPosts).where(eq(blogPosts.id, id));
}

// ─── Packages (multi-session blocks) ─────────────────────────────────────────
export async function listPackages(activeOnly = false): Promise<Package[]> {
  const db = await getDb();
  if (!db) return [];
  const q = db.select().from(packages).orderBy(packages.sortOrder, packages.id);
  if (activeOnly) return q.where(eq(packages.isActive, true));
  return q;
}

export async function getPackageById(id: number): Promise<Package | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(packages).where(eq(packages.id, id)).limit(1);
  return rows[0];
}

export async function createClientPackage(data: typeof clientPackages.$inferInsert) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(clientPackages).values(data);
}

export async function getClientPackageById(id: number): Promise<ClientPackage | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(clientPackages).where(eq(clientPackages.id, id)).limit(1);
  return rows[0];
}

export async function getClientPackageByCheckout(sessionId: string): Promise<ClientPackage | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(clientPackages)
    .where(eq(clientPackages.stripeCheckoutSessionId, sessionId))
    .limit(1);
  return rows[0];
}

export async function listClientPackages(clientId: number): Promise<ClientPackage[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(clientPackages)
    .where(eq(clientPackages.clientId, clientId))
    .orderBy(desc(clientPackages.purchasedAt));
}

export async function updateClientPackage(id: number, data: Partial<ClientPackage>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(clientPackages).set(data as any).where(eq(clientPackages.id, id));
}

/**
 * Atomically move an appointment to a new slot with the same overlap guard as
 * createAppointmentChecked (excluding the appointment itself). Resets the
 * reminder so the new time gets its own reminder pass.
 */
export async function rescheduleAppointmentChecked(
  id: number,
  start: Date,
  end: Date,
): Promise<void> {
  try {
    await attemptRescheduleChecked(id, start, end);
  } catch (err) {
    if (!isLockContention(err)) throw err;
    // Same deadlock-victim retry as createAppointmentChecked.
    try {
      await attemptRescheduleChecked(id, start, end);
    } catch (err2) {
      if (isLockContention(err2)) throw new SlotTakenError();
      throw err2;
    }
  }
}

async function attemptRescheduleChecked(
  id: number,
  start: Date,
  end: Date,
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.transaction(async (tx) => {
    await lockSchedule(tx);
    const [current] = await tx.select().from(appointments).where(eq(appointments.id, id)).for("update");
    if (!current) throw new Error("Appointment not found");
    await assertScheduleSlotFree(tx, start, end, id);
    await tx
      .update(appointments)
      .set({ startTime: start, endTime: end, reminderSentAt: null })
      .where(eq(appointments.id, id));
    const next = { ...current, startTime: start, endTime: end };
    if (appointmentLifecycleChanged(current, next)) await recordAppointmentEffects(tx, current, next, "admin_changed");
  });
}

/** Latest unpaid (sent/overdue) invoice for a client, if any. */
export async function getUnpaidInvoiceForClient(clientId: number): Promise<Invoice | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.clientId, clientId), sql`${invoices.status} IN ('sent','overdue')`))
    .orderBy(desc(invoices.createdAt))
    .limit(1);
  return rows[0];
}

export async function getInvoiceById(id: number): Promise<Invoice | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  return rows[0];
}

/** A client's referral rows (they are the referrer). */
export async function listReferralsByReferrer(clientId: number): Promise<Referral[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(referrals).where(eq(referrals.referrerId, clientId)).orderBy(desc(referrals.createdAt));
}

// ─── Magic-link sign-in tokens ────────────────────────────────────────────────
export async function createMagicLinkToken(data: {
  email: string;
  token: string;
  expiresAt: Date;
  ipAddress?: string | null;
}) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(magicLinkTokens).values({
    email: data.email,
    token: data.token,
    expiresAt: data.expiresAt,
    ipAddress: data.ipAddress ?? null,
  });
}

export async function getMagicLinkToken(token: string): Promise<MagicLinkToken | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db.select().from(magicLinkTokens).where(eq(magicLinkTokens.token, token)).limit(1);
  return row ?? null;
}

export async function markMagicLinkUsed(token: string) {
  const db = await getDb();
  if (!db) return;
  await db.update(magicLinkTokens).set({ usedAt: new Date() }).where(eq(magicLinkTokens.token, token));
}

/** All package grants tied to one Stripe checkout session (cart purchases). */
export async function listClientPackagesForCheckout(sessionId: string): Promise<ClientPackage[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(clientPackages).where(eq(clientPackages.stripeCheckoutSessionId, sessionId));
}

/** True if we have ever sent this client an outbound SMS (any pipeline). */
export async function hasOutboundSmsHistory(clientId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return true; // fail safe: assume yes so we never double-append
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.clientId, clientId),
        eq(messages.direction, "outbound"),
        eq(messages.channel, "sms"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * CTIA/A2P first-contact disclosure: appended to the very first SMS we send
 * a client, whoever sends it (AI auto-reply or an approved manual reply).
 */
export async function withFirstContactFooter(clientId: number, text: string): Promise<string> {
  if (await hasOutboundSmsHistory(clientId)) return text;
  const base = process.env.PUBLIC_BASE_URL;
  return (
    `${text}\n\nYessie's Bodywork: msg & data rates may apply. Reply STOP to opt out, HELP for help.` +
    (base ? ` Privacy: ${base.replace(/\/$/, "")}/privacy` : "")
  );
}

/**
 * Permanently delete a client and their personal data (messages, appointments,
 * forms, packages, waitlist, sessions). Financial/audit records that must
 * survive for bookkeeping (orders, audit log) are unlinked instead; the
 * client's invoices are removed with them. Login accounts are unlinked.
 */
export async function deleteClientCascade(clientId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const schema = await import("../drizzle/schema");
  await db.delete(messages).where(eq(messages.clientId, clientId));
  await db.delete(notificationLog).where(eq(notificationLog.clientId, clientId));
  await db.delete(appointments).where(eq(appointments.clientId, clientId));
  await db.delete(clientNotes).where(eq(clientNotes.clientId, clientId));
  await db.delete(intakeSubmissions).where(eq(intakeSubmissions.clientId, clientId));
  await db.delete(intakeTokens).where(eq(intakeTokens.clientId, clientId));
  await db.delete(waitlistEntries).where(eq(waitlistEntries.clientId, clientId));
  await db.delete(clientPackages).where(eq(clientPackages.clientId, clientId));
  await db.delete(reviews).where(eq(reviews.clientId, clientId));
  await db.delete(invoices).where(eq(invoices.clientId, clientId));
  await db.delete(schema.legacyClientSessions).where(eq(schema.legacyClientSessions.clientId, clientId));
  await db.update(orders).set({ clientId: null }).where(eq(orders.clientId, clientId));
  await db.update(auditLog).set({ clientId: null }).where(eq(auditLog.clientId, clientId));
  await db.update(users).set({ clientId: null }).where(eq(users.clientId, clientId));
  await db.update(referrals).set({ referredClientId: null }).where(eq(referrals.referredClientId, clientId));
  await db.delete(clients).where(eq(clients.id, clientId));
}

export async function appointmentIntakeNeedsReview(clientId: number, appointmentId?: number | null) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const submissions = await db.select().from(intakeSubmissions).where(eq(intakeSubmissions.clientId, clientId));
  return intakeNeedsOwnerReview(await listIntakeTemplates(false), submissions, appointmentId);
}
