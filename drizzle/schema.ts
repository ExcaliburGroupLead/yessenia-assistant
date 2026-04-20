import {
  boolean,
  float,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

// ─── Users (auth) ────────────────────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─── Clients ─────────────────────────────────────────────────────────────────
export const clients = mysqlTable("clients", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 320 }),
  channel: mysqlEnum("channel", ["sms", "email", "both"]).default("sms").notNull(),
  status: mysqlEnum("status", ["active", "blocked", "vip"]).default("active").notNull(),
  // Flags
  noShowCount: int("noShowCount").default(0).notNull(),
  rescheduleCount: int("rescheduleCount").default(0).notNull(),
  isFlagged: boolean("isFlagged").default(false).notNull(),
  flagReason: text("flagReason"),
  // Memory / context
  preferences: text("preferences"),
  summary: text("summary"),
  // Rolling last-10 messages stored as JSON array of strings
  lastMessages: json("lastMessages").$type<string[]>().default([]),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Client = typeof clients.$inferSelect;
export type InsertClient = typeof clients.$inferInsert;

// ─── Client Notes ─────────────────────────────────────────────────────────────
export const clientNotes = mysqlTable("client_notes", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  note: text("note").notNull(),
  createdBy: mysqlEnum("createdBy", ["yessenia", "ai"]).default("yessenia").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ClientNote = typeof clientNotes.$inferSelect;

// ─── Messages ─────────────────────────────────────────────────────────────────
export const messages = mysqlTable("messages", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  direction: mysqlEnum("direction", ["inbound", "outbound"]).notNull(),
  channel: mysqlEnum("channel", ["sms", "email"]).default("sms").notNull(),
  body: text("body").notNull(),
  senderType: mysqlEnum("senderType", ["client", "yessenia", "ai"]).notNull(),
  // AI processing results
  status: mysqlEnum("status", ["new", "processing", "ai_replied", "pending_review", "sent", "archived"]).default("new").notNull(),
  intent: mysqlEnum("intent", ["booking", "reschedule", "cancel", "inquiry", "yessenia_directive", "other"]).default("other"),
  confidence: float("confidence"),
  action: mysqlEnum("action", ["auto", "hand_off"]),
  // AI-generated drafts
  draftReplyToClient: text("draftReplyToClient"),
  draftReplyToYessenia: text("draftReplyToYessenia"),
  reasoning: text("reasoning"),
  // Calendar
  calendarAction: mysqlEnum("calendarAction", ["create", "update", "cancel", "none"]).default("none"),
  proposedTime: timestamp("proposedTime"),
  appointmentId: int("appointmentId"),
  // Raw AI response JSON
  aiResponse: json("aiResponse"),
  readAt: timestamp("readAt"),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

// ─── Appointments ─────────────────────────────────────────────────────────────
export const appointments = mysqlTable("appointments", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  serviceType: varchar("serviceType", { length: 128 }).notNull(),
  durationMinutes: int("durationMinutes").default(60).notNull(),
  price: float("price"),
  startTime: timestamp("startTime").notNull(),
  endTime: timestamp("endTime").notNull(),
  status: mysqlEnum("status", ["scheduled", "confirmed", "completed", "cancelled", "no_show"]).default("scheduled").notNull(),
  googleEventId: varchar("googleEventId", { length: 256 }),
  notes: text("notes"),
  reminderSentAt: timestamp("reminderSentAt"),
  confirmationSentAt: timestamp("confirmationSentAt"),
  // If set, this appointment was redeemed from the referenced client_packages row.
  clientPackageId: int("clientPackageId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Appointment = typeof appointments.$inferSelect;
export type InsertAppointment = typeof appointments.$inferInsert;

// ─── Business Settings ────────────────────────────────────────────────────────
export const businessSettings = mysqlTable("business_settings", {
  id: int("id").autoincrement().primaryKey(),
  businessName: varchar("businessName", { length: 255 }).default("Yessenia's Massage Therapy").notNull(),
  ownerName: varchar("ownerName", { length: 255 }).default("Yessenia").notNull(),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 320 }),
  // AI thresholds
  autoReplyThreshold: float("autoReplyThreshold").default(0.85).notNull(),
  handOffThreshold: float("handOffThreshold").default(0.65).notNull(),
  // Business hours JSON: { monday: { open: "09:00", close: "18:00", enabled: true }, ... }
  businessHours: json("businessHours").$type<Record<string, { open: string; close: string; enabled: boolean }>>(),
  // Services JSON: [{ name, description, variants: [{durationMinutes, price}] }]
  // Legacy flat shape also supported at read time: [{ name, durationMinutes, price, description }]
  services: json("services").$type<
    Array<{
      name: string;
      description?: string;
      variants: Array<{ durationMinutes: number; price: number }>;
    }>
  >(),
  // Add-on services JSON: [{ name, durationMinutes, price, description? }]
  addOns: json("addOns").$type<
    Array<{ name: string; durationMinutes: number; price: number; description?: string }>
  >(),
  // Cancellation policy
  cancellationPolicy: text("cancellationPolicy").default("24-hour cancellation notice required."),
  bookingBufferMinutes: int("bookingBufferMinutes").default(15).notNull(),
  // Google Calendar
  googleCalendarId: varchar("googleCalendarId", { length: 256 }),
  googleRefreshToken: text("googleRefreshToken"),
  // Google Business Profile (for reviews)
  googleBusinessAccountId: varchar("googleBusinessAccountId", { length: 256 }),
  googleBusinessLocationId: varchar("googleBusinessLocationId", { length: 256 }),
  googlePlaceId: varchar("googlePlaceId", { length: 256 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type BusinessSettings = typeof businessSettings.$inferSelect;

// ─── Notification Log ─────────────────────────────────────────────────────────
export const notificationLog = mysqlTable("notification_log", {
  id: int("id").autoincrement().primaryKey(),
  type: mysqlEnum("type", ["confirmation", "reminder", "hand_off_alert", "booking_alert", "custom"]).notNull(),
  recipient: mysqlEnum("recipient", ["client", "yessenia"]).notNull(),
  clientId: int("clientId"),
  messageId: int("messageId"),
  appointmentId: int("appointmentId"),
  channel: mysqlEnum("channel", ["sms", "email", "push"]).default("push").notNull(),
  body: text("body").notNull(),
  status: mysqlEnum("status", ["pending", "sent", "failed"]).default("pending").notNull(),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type NotificationLog = typeof notificationLog.$inferSelect;

// ─── Intake Form Templates ───────────────────────────────────────────────────
export const intakeFormTemplates = mysqlTable("intake_form_templates", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  category: mysqlEnum("category", ["medical", "waiver", "preferences", "emergency"]).notNull(),
  /** JSON array of field definitions: { id, type, label, required, options?, placeholder? } */
  fields: json("fields").$type<Array<{
    id: string;
    type: "text" | "textarea" | "checkbox" | "select" | "radio" | "date" | "signature" | "heading" | "paragraph";
    label: string;
    required: boolean;
    options?: string[];
    placeholder?: string;
  }>>().notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type IntakeFormTemplate = typeof intakeFormTemplates.$inferSelect;
export type InsertIntakeFormTemplate = typeof intakeFormTemplates.$inferInsert;

// ─── Intake Form Submissions ─────────────────────────────────────────────────
export const intakeSubmissions = mysqlTable("intake_submissions", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  templateId: int("templateId").notNull(),
  /** JSON object keyed by field ID → value */
  responses: json("responses").$type<Record<string, unknown>>().notNull(),
  /** For waivers: timestamp when client signed */
  signedAt: timestamp("signedAt"),
  /** IP address for audit trail on waivers */
  ipAddress: varchar("ipAddress", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type IntakeSubmission = typeof intakeSubmissions.$inferSelect;

// ─── Intake Tokens (public form access) ──────────────────────────────────────
export const intakeTokens = mysqlTable("intake_tokens", {
  id: int("id").autoincrement().primaryKey(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  clientId: int("clientId").notNull(),
  appointmentId: int("appointmentId"),
  usedAt: timestamp("usedAt"),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type IntakeToken = typeof intakeTokens.$inferSelect;

// ─── Reviews ─────────────────────────────────────────────────────────────────
export const reviews = mysqlTable("reviews", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  appointmentId: int("appointmentId"),
  rating: int("rating").notNull(), // 1–5
  comment: text("comment"),
  /** Yessenia's public response */
  response: text("response"),
  respondedAt: timestamp("respondedAt"),
  status: mysqlEnum("status", ["pending", "published", "hidden"]).default("pending").notNull(),
  /** Public access token for the review form */
  token: varchar("token", { length: 128 }).unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Review = typeof reviews.$inferSelect;

// ─── Referrals ───────────────────────────────────────────────────────────────
export const referrals = mysqlTable("referrals", {
  id: int("id").autoincrement().primaryKey(),
  /** The client who referred */
  referrerId: int("referrerId").notNull(),
  /** The new client who was referred */
  referredClientId: int("referredClientId"),
  referredName: varchar("referredName", { length: 255 }).notNull(),
  referredPhone: varchar("referredPhone", { length: 32 }),
  referredEmail: varchar("referredEmail", { length: 320 }),
  /** Referral code the referrer shares */
  code: varchar("code", { length: 32 }).notNull().unique(),
  status: mysqlEnum("status", ["pending", "booked", "completed", "rewarded"]).default("pending").notNull(),
  /** Reward given to referrer (e.g., "$15 off next visit") */
  rewardDescription: varchar("rewardDescription", { length: 255 }),
  rewardAppliedAt: timestamp("rewardAppliedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Referral = typeof referrals.$inferSelect;

// ─── Expenses ────────────────────────────────────────────────────────────────
export const expenses = mysqlTable("expenses", {
  id: int("id").autoincrement().primaryKey(),
  date: timestamp("date").notNull(),
  category: mysqlEnum("category", [
    "supplies", "equipment", "rent", "insurance", "marketing",
    "software", "education", "travel", "utilities", "other"
  ]).default("other").notNull(),
  description: varchar("description", { length: 500 }).notNull(),
  amount: float("amount").notNull(),
  vendor: varchar("vendor", { length: 255 }),
  /** Optional receipt image URL (S3 or local) */
  receiptUrl: text("receiptUrl"),
  isRecurring: boolean("isRecurring").default(false).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Expense = typeof expenses.$inferSelect;

// ─── Invoices ────────────────────────────────────────────────────────────────
export const invoices = mysqlTable("invoices", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  appointmentId: int("appointmentId"),
  invoiceNumber: varchar("invoiceNumber", { length: 32 }).notNull().unique(),
  /** Line items as JSON: [{ description, quantity, unitPrice, total }] */
  lineItems: json("lineItems").$type<Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
  }>>().notNull(),
  subtotal: float("subtotal").notNull(),
  tax: float("tax").default(0).notNull(),
  discount: float("discount").default(0).notNull(),
  total: float("total").notNull(),
  status: mysqlEnum("status", ["draft", "sent", "paid", "overdue", "cancelled"]).default("draft").notNull(),
  /** Stripe payment intent ID when wired */
  stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 256 }),
  paidAt: timestamp("paidAt"),
  sentAt: timestamp("sentAt"),
  dueDate: timestamp("dueDate"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Invoice = typeof invoices.$inferSelect;

// ─── Marketing Campaigns ─────────────────────────────────────────────────────
export const campaigns = mysqlTable("campaigns", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  channel: mysqlEnum("channel", ["sms", "email", "both"]).default("both").notNull(),
  subject: varchar("subject", { length: 500 }),
  body: text("body").notNull(),
  /** Audience filter as JSON: { status?, lastVisitBefore?, lastVisitAfter?, serviceType? } */
  audienceFilter: json("audienceFilter").$type<{
    status?: string[];
    lastVisitBefore?: string;
    lastVisitAfter?: string;
    serviceType?: string;
  }>(),
  audienceCount: int("audienceCount").default(0).notNull(),
  sentCount: int("sentCount").default(0).notNull(),
  status: mysqlEnum("status", ["draft", "scheduled", "sending", "sent", "cancelled"]).default("draft").notNull(),
  scheduledAt: timestamp("scheduledAt"),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Campaign = typeof campaigns.$inferSelect;

// ─── Customer Portal Auth ─────────────────────────────────────────────────────
/**
 * Single-use email magic-link tokens.  Created when a client requests sign-in,
 * consumed once when they click the link.  Expires after 15 minutes.
 */
export const magicLinkTokens = mysqlTable("magic_link_tokens", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  ipAddress: varchar("ipAddress", { length: 45 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MagicLinkToken = typeof magicLinkTokens.$inferSelect;
export type InsertMagicLinkToken = typeof magicLinkTokens.$inferInsert;

/**
 * Long-lived sessions for customer portal logins, keyed by opaque token.
 * Separate table from admin user sessions so the two auth systems cannot
 * cross-contaminate.
 */
export const clientSessions = mysqlTable("client_sessions", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  ipAddress: varchar("ipAddress", { length: 45 }),
  userAgent: text("userAgent"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ClientSession = typeof clientSessions.$inferSelect;
export type InsertClientSession = typeof clientSessions.$inferInsert;

// ─── Service Packages ─────────────────────────────────────────────────────────
/**
 * Package templates defined by the owner (e.g. "Sports Recovery Pack — 5 x 90 min").
 * Purchases materialize into `clientPackages` rows so the pricing and rules
 * stay frozen per client even if the template is later edited.
 */
export const servicePackages = mysqlTable("service_packages", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  price: float("price").notNull(),
  sessionCount: int("sessionCount").notNull(),
  /** Service names this package can redeem. `["*"]` means any service. */
  applicableServices: json("applicableServices").$type<string[]>().notNull(),
  /**
   * Variant durations this package redeems against (e.g. [60, 90]). `null`
   * means any duration offered for the applicable service(s).
   */
  applicableVariantMinutes: json("applicableVariantMinutes").$type<number[] | null>(),
  /** Auto-expire each purchase N days after purchase. Null = never expires. */
  expiresAfterDays: int("expiresAfterDays"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ServicePackage = typeof servicePackages.$inferSelect;
export type InsertServicePackage = typeof servicePackages.$inferInsert;

/**
 * A purchased instance of a package, owned by a specific client. Key fields
 * from the package template are denormalized at purchase time so later edits
 * to the template don't alter what the client bought.
 */
export const clientPackages = mysqlTable("client_packages", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  packageId: int("packageId").notNull(),
  /** Denormalized at purchase so label & terms stay frozen. */
  packageName: varchar("packageName", { length: 255 }).notNull(),
  applicableServices: json("applicableServices").$type<string[]>().notNull(),
  applicableVariantMinutes: json("applicableVariantMinutes").$type<number[] | null>(),
  sessionsTotal: int("sessionsTotal").notNull(),
  sessionsRemaining: int("sessionsRemaining").notNull(),
  pricePaid: float("pricePaid").notNull(),
  purchasedAt: timestamp("purchasedAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt"),
  status: mysqlEnum("status", ["active", "expired", "refunded", "exhausted"])
    .default("active")
    .notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ClientPackage = typeof clientPackages.$inferSelect;
export type InsertClientPackage = typeof clientPackages.$inferInsert;
