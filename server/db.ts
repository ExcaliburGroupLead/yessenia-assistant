import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  Appointment,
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
  Referral,
  Review,
  appointments,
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
  referrals,
  reviews,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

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
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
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

export async function createClient(data: Omit<Client, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(clients).values(data);
  return result[0];
}

export async function updateClient(id: number, data: Partial<Client>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(clients).set(data).where(eq(clients.id, id));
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

export async function findClientByEmailOrPhone(email?: string, phone?: string): Promise<Client | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  if (email) {
    const result = await db.select().from(clients).where(eq(clients.email, email)).limit(1);
    if (result[0]) return result[0];
  }
  if (phone) {
    const result = await db.select().from(clients).where(eq(clients.phone, phone)).limit(1);
    if (result[0]) return result[0];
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
  return db.select().from(clientNotes).where(eq(clientNotes.clientId, clientId)).orderBy(desc(clientNotes.createdAt));
}

export async function addClientNote(clientId: number, note: string, createdBy: "yessenia" | "ai" = "yessenia") {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(clientNotes).values({ clientId, note, createdBy });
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

export async function getAppointmentById(id: number): Promise<Appointment | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
  return result[0];
}

export async function createAppointment(data: Omit<Appointment, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(appointments).values(data as any);
  return result[0];
}

export async function updateAppointment(id: number, data: Partial<Appointment>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(appointments).set(data as any).where(eq(appointments.id, id));
}

// ─── Business Settings ────────────────────────────────────────────────────────
export async function getBusinessSettings(): Promise<BusinessSettings | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(businessSettings).limit(1);
  return result[0];
}

export async function upsertBusinessSettings(data: Partial<BusinessSettings>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const existing = await getBusinessSettings();
  if (existing) {
    await db.update(businessSettings).set(data as any).where(eq(businessSettings.id, existing.id));
  } else {
    await db.insert(businessSettings).values(data as any);
  }
}

// ─── Notification Log ─────────────────────────────────────────────────────────
export async function listNotifications(limit = 50): Promise<NotificationLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(notificationLog).orderBy(desc(notificationLog.createdAt)).limit(limit);
}

export async function createNotification(data: Omit<NotificationLog, "id" | "createdAt">) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(notificationLog).values(data as any);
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
  if (activeOnly) return q.where(eq(intakeFormTemplates.isActive, true));
  return q;
}

export async function getIntakeTemplate(id: number): Promise<IntakeFormTemplate | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(intakeFormTemplates).where(eq(intakeFormTemplates.id, id)).limit(1);
  return result[0];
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
  await db.update(intakeFormTemplates).set(data as any).where(eq(intakeFormTemplates.id, id));
}

export async function deleteIntakeTemplate(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.delete(intakeFormTemplates).where(eq(intakeFormTemplates.id, id));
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

export async function createIntakeSubmission(data: {
  clientId: number;
  templateId: number;
  responses: Record<string, unknown>;
  signedAt?: Date;
  ipAddress?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const result = await db.insert(intakeSubmissions).values(data as any);
  return result[0];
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

export async function markIntakeTokenUsed(token: string) {
  const db = await getDb();
  if (!db) return;
  await db.update(intakeTokens).set({ usedAt: new Date() }).where(eq(intakeTokens.token, token));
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

export async function createInvoice(data: Partial<Invoice>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(invoices).values(data as any);
}

export async function updateInvoice(id: number, data: Partial<Invoice>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(invoices).set(data as any).where(eq(invoices.id, id));
}

export async function getNextInvoiceNumber(): Promise<string> {
  const db = await getDb();
  if (!db) return "INV-0001";
  const [last] = await db.select({ num: sql<string>`MAX(invoiceNumber)` }).from(invoices);
  if (!last?.num) return "INV-0001";
  const n = parseInt(last.num.replace("INV-", ""), 10);
  return `INV-${String(n + 1).padStart(4, "0")}`;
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

export async function updateCampaign(id: number, data: Partial<Campaign>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.update(campaigns).set(data as any).where(eq(campaigns.id, id));
}

// ─── Magic-Link Tokens (customer portal auth) ────────────────────────────────
import {
  clientPackages,
  clientSessions,
  magicLinkTokens,
  servicePackages,
  ClientPackage,
  ClientSession,
  MagicLinkToken,
  ServicePackage,
} from "../drizzle/schema";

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
  } as any);
}

export async function getMagicLinkToken(token: string): Promise<MagicLinkToken | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(magicLinkTokens)
    .where(eq(magicLinkTokens.token, token))
    .limit(1);
  return row ?? null;
}

export async function markMagicLinkUsed(token: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(magicLinkTokens)
    .set({ usedAt: new Date() } as any)
    .where(eq(magicLinkTokens.token, token));
}

// ─── Client Sessions ─────────────────────────────────────────────────────────
export async function createClientSession(data: {
  clientId: number;
  token: string;
  expiresAt: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.insert(clientSessions).values({
    clientId: data.clientId,
    token: data.token,
    expiresAt: data.expiresAt,
    ipAddress: data.ipAddress ?? null,
    userAgent: data.userAgent ?? null,
  } as any);
}

export async function getClientSession(
  token: string,
): Promise<ClientSession | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(clientSessions)
    .where(eq(clientSessions.token, token))
    .limit(1);
  return row ?? null;
}

export async function deleteClientSession(token: string) {
  const db = await getDb();
  if (!db) return;
  await db.delete(clientSessions).where(eq(clientSessions.token, token));
}

export async function findClientByEmail(email: string): Promise<Client | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db.select().from(clients).where(eq(clients.email, email)).limit(1);
  return row ?? null;
}

// ─── Service Packages (admin) ────────────────────────────────────────────────
export async function listServicePackages(includeInactive = false): Promise<ServicePackage[]> {
  const db = await getDb();
  if (!db) return [];
  const q = db.select().from(servicePackages).orderBy(desc(servicePackages.createdAt));
  const rows = await q;
  return includeInactive ? rows : rows.filter((p) => p.isActive);
}

export async function getServicePackage(id: number): Promise<ServicePackage | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(servicePackages)
    .where(eq(servicePackages.id, id))
    .limit(1);
  return row ?? null;
}

export async function createServicePackage(data: Partial<ServicePackage>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(servicePackages).values(data as any);
}

export async function updateServicePackage(id: number, data: Partial<ServicePackage>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(servicePackages)
    .set(data as any)
    .where(eq(servicePackages.id, id));
}

export async function deleteServicePackage(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(servicePackages).where(eq(servicePackages.id, id));
}

// ─── Client Packages ─────────────────────────────────────────────────────────
export async function listClientPackages(clientId: number): Promise<ClientPackage[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(clientPackages)
    .where(eq(clientPackages.clientId, clientId))
    .orderBy(desc(clientPackages.purchasedAt));
}

export async function getClientPackage(id: number): Promise<ClientPackage | null> {
  const db = await getDb();
  if (!db) return null;
  const [row] = await db
    .select()
    .from(clientPackages)
    .where(eq(clientPackages.id, id))
    .limit(1);
  return row ?? null;
}

export async function createClientPackage(data: Partial<ClientPackage>) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.insert(clientPackages).values(data as any);
}

export async function updateClientPackage(id: number, data: Partial<ClientPackage>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(clientPackages)
    .set(data as any)
    .where(eq(clientPackages.id, id));
}

/**
 * Atomically decrement a client package's remaining sessions. Marks the
 * package as exhausted when it hits zero. Returns the updated row.
 */
export async function redeemClientPackage(id: number): Promise<ClientPackage | null> {
  const db = await getDb();
  if (!db) return null;
  const pkg = await getClientPackage(id);
  if (!pkg) return null;
  if (pkg.status !== "active") return pkg;
  if (pkg.sessionsRemaining <= 0) return pkg;

  const nextRemaining = pkg.sessionsRemaining - 1;
  const nextStatus = nextRemaining === 0 ? "exhausted" : pkg.status;
  await db
    .update(clientPackages)
    .set({ sessionsRemaining: nextRemaining, status: nextStatus } as any)
    .where(eq(clientPackages.id, id));
  return { ...pkg, sessionsRemaining: nextRemaining, status: nextStatus };
}

/**
 * Restore a session credit (used when an appointment that redeemed from a
 * package is later cancelled). Will not over-restore past the total.
 */
export async function restoreClientPackageSession(id: number) {
  const db = await getDb();
  if (!db) return;
  const pkg = await getClientPackage(id);
  if (!pkg) return;
  if (pkg.status === "refunded") return;
  const nextRemaining = Math.min(pkg.sessionsRemaining + 1, pkg.sessionsTotal);
  const nextStatus = pkg.status === "exhausted" ? "active" : pkg.status;
  await db
    .update(clientPackages)
    .set({ sessionsRemaining: nextRemaining, status: nextStatus } as any)
    .where(eq(clientPackages.id, id));
}
