import {
  boolean,
  date,
  float,
  index,
  int,
  json,
  longtext,
  mediumtext,
  mysqlEnum,
  mysqlTable,
  uniqueIndex,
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
  // Link to the CRM client record this login belongs to (matched by verified
  // email at sign-in). Null for admins and for users who have never booked.
  clientId: int("clientId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
}, (t) => ({
  clientIdx: index("idx_users_client").on(t.clientId),
}));

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Single-practitioner schedule serialization; created by committed migration. */
export const scheduleGuard = mysqlTable("schedule_guard", {
  id: int("id").primaryKey(),
});

/** Durable identity of a customer's committed appointment move. */
export const rescheduleRequests = mysqlTable("reschedule_requests", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  appointmentId: int("appointmentId").notNull(),
  requestId: varchar("requestId", { length: 36 }).notNull(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  previousStartTime: timestamp("previousStartTime").notNull(),
  startTime: timestamp("startTime").notNull(),
  endTime: timestamp("endTime").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  clientRequest: uniqueIndex("idx_reschedule_client_request").on(t.clientId, t.requestId),
}));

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
  // Cancellation policy tracking (client-initiated). "late" = inside the
  // penalty window (deposit retained). Extreme repeat behavior auto-flags.
  cancellationCount: int("cancellationCount").default(0).notNull(),
  lateCancellationCount: int("lateCancellationCount").default(0).notNull(),
  isFlagged: boolean("isFlagged").default(false).notNull(),
  flagReason: text("flagReason"),
  // When true, the agent never auto-replies to this client — always hand_off.
  humanOnly: boolean("humanOnly").default(false).notNull(),
  // SMS consent (compliance). Captured affirmatively at booking; opt-out is set
  // on STOP. Sends are suppressed app-side when opted out (or status=blocked).
  smsConsent: boolean("smsConsent").default(false).notNull(),
  smsConsentAt: timestamp("smsConsentAt"),
  marketingSmsAt: timestamp("marketingSmsAt"),
  marketingSmsPhone: varchar("marketingSmsPhone", { length: 32 }),
  smsOptOutAt: timestamp("smsOptOutAt"),
  /** Last win-back nudge, so a lapsed client is never nagged repeatedly. */
  lastRebookReminderAt: timestamp("lastRebookReminderAt"),
  // Card on file — Stripe-tokenized ONLY. We never store card numbers/CVC
  // (that would put us in PCI SAQ-D scope); these ids are useless outside
  // our own Stripe account. brand/last4 are for display.
  stripeCustomerId: varchar("stripeCustomerId", { length: 256 }),
  stripePaymentMethodId: varchar("stripePaymentMethodId", { length: 256 }),
  cardBrand: varchar("cardBrand", { length: 32 }),
  cardLast4: varchar("cardLast4", { length: 8 }),
  cardSavedAt: timestamp("cardSavedAt"),
  // Memory / context
  preferences: text("preferences"),
  summary: text("summary"),
  // Structured clinical fields — deliberately separate from summary/messages so
  // the 90-day conversation purge/summarizer can NEVER be the only place
  // clinical information lives. Exempt from any retention job.
  contraindications: text("contraindications"),
  injuries: text("injuries"),
  healthNotes: text("healthNotes"),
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
  sharedWithClient: boolean("sharedWithClient").default(false).notNull(),
  deletedAt: timestamp("deletedAt"),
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
}, (t) => ({
  clientIdx: index("idx_messages_client").on(t.clientId),
  createdIdx: index("idx_messages_created").on(t.createdAt),
}));

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

// ─── Appointments ─────────────────────────────────────────────────────────────
export const appointments = mysqlTable("appointments", {
  effectRevision: int("effectRevision").default(0).notNull(),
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
  /** Post-session instructions the client sees in their portal. */
  homework: text("homework"),
  /** Marks an atomic package return; retained so reactivation cannot double-credit. */
  packageSessionReturnedAt: timestamp("packageSessionReturnedAt"),
  /** Durable client request identity; unchanged by rescheduling/cancellation. */
  bookingRequestId: varchar("bookingRequestId", { length: 36 }),
  bookingRequestHash: varchar("bookingRequestHash", { length: 64 }),
  reminderSentAt: timestamp("reminderSentAt"),
  confirmationSentAt: timestamp("confirmationSentAt"),
  // Stripe deposit (behind STRIPE_SECRET_KEY flag)
  depositAmountCents: int("depositAmountCents"),
  depositStatus: mysqlEnum("depositStatus", ["none", "pending", "paid", "refunded", "failed"]).default("none").notNull(),
  stripeCheckoutSessionId: varchar("stripeCheckoutSessionId", { length: 256 }),
  stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 256 }),
  /** Set when this session draws down a purchased package. */
  clientPackageId: int("clientPackageId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (t) => ({
  clientIdx: index("idx_appointments_client").on(t.clientId),
  startIdx: index("idx_appointments_start").on(t.startTime),
  checkoutIdx: index("idx_appointments_checkout").on(t.stripeCheckoutSessionId),
  bookingRequestIdx: uniqueIndex("idx_appointments_booking_request").on(t.clientId, t.bookingRequestId),
}));

export type Appointment = typeof appointments.$inferSelect;
export type InsertAppointment = typeof appointments.$inferInsert;

// ─── Personal Time Blocks ────────────────────────────────────────────────────
/**
 * Owner-reserved time (lunch, appointments, gym) that removes public
 * availability without any client-facing detail. `recurrence` weekly repeats
 * the block at the same Central wall-clock time each week until
 * `recurrenceUntil` (or forever when null). Mirrored to Google Calendar via
 * `googleEventId` when the calendar is connected.
 */
export const timeBlocks = mysqlTable("time_blocks", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 120 }).default("Personal").notNull(),
  startTime: timestamp("startTime").notNull(),
  endTime: timestamp("endTime").notNull(),
  recurrence: mysqlEnum("recurrence", ["none", "weekly"]).default("none").notNull(),
  recurrenceUntil: timestamp("recurrenceUntil"),
  googleEventId: varchar("googleEventId", { length: 256 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (t) => ({
  startIdx: index("idx_time_blocks_start").on(t.startTime),
}));

export type TimeBlock = typeof timeBlocks.$inferSelect;
export type InsertTimeBlock = typeof timeBlocks.$inferInsert;

// ─── Media Uploads ───────────────────────────────────────────────────────────
/**
 * Image storage for shop products and marketing flyers. Content lives in the
 * database (base64) because Railway's filesystem is ephemeral; images are
 * served at /api/media/:key, where `mediaKey` is unguessable. Uploads are
 * downscaled client-side, so rows stay small.
 */
export const mediaUploads = mysqlTable("media_uploads", {
  id: int("id").autoincrement().primaryKey(),
  mediaKey: varchar("mediaKey", { length: 48 }).notNull().unique(),
  filename: varchar("filename", { length: 255 }),
  mimeType: varchar("mimeType", { length: 100 }).notNull(),
  sizeBytes: int("sizeBytes").notNull(),
  dataBase64: longtext("dataBase64").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MediaUpload = typeof mediaUploads.$inferSelect;

// ─── Blog ────────────────────────────────────────────────────────────────────
/**
 * Educational posts the owner writes from the dashboard. Content is plain
 * text; the public page renders blank-line-separated paragraphs. Drafts
 * (published=false) are invisible to the public routes.
 */
export const blogPosts = mysqlTable("blog_posts", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 220 }).notNull().unique(),
  title: varchar("title", { length: 255 }).notNull(),
  excerpt: text("excerpt"),
  content: mediumtext("content").notNull(),
  coverImageUrl: varchar("coverImageUrl", { length: 512 }),
  published: boolean("published").default(false).notNull(),
  publishedAt: timestamp("publishedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type BlogPost = typeof blogPosts.$inferSelect;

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
  // Global agent posture (kill switch). Launch posture starts at handoff_all:
  //   auto        — agent may auto-reply when confident
  //   handoff_all — agent drafts, but every reply is held for Yessenia
  //   paused      — agent does not run; inbound is logged + handed off
  agentMode: mysqlEnum("agentMode", ["auto", "handoff_all", "paused"]).default("handoff_all").notNull(),
  // Business hours JSON: { monday: { open: "09:00", close: "18:00", enabled: true }, ... }
  businessHours: json("businessHours").$type<Record<string, { open: string; close: string; enabled: boolean }>>(),
  // Services JSON: [{ name, durationMinutes, price, description }]
  services: json("services").$type<Array<{ name: string; durationMinutes: number; price: number; description: string }>>(),
  // Cancellation policy
  cancellationPolicy: text("cancellationPolicy").default("24-hour cancellation notice required."),
  bookingBufferMinutes: int("bookingBufferMinutes").default(15).notNull(),
  // Booking requirements: gates on the way to a CONFIRMED appointment.
  // requireDeposit only applies while Stripe is configured.
  requireDeposit: boolean("requireDeposit").default(true).notNull(),
  /**
   * How clients pay. "zelle" (interim default): bookings confirm with no
   * online charge and payment is collected by Zelle at the visit. "stripe":
   * card checkout before confirmation — flip at credential-swap time.
   */
  paymentMode: mysqlEnum("paymentMode", ["stripe", "zelle"]).default("zelle").notNull(),
  requireIntakeSigned: boolean("requireIntakeSigned").default(true).notNull(),
  // Win-back nudges to lapsed clients. Default OFF: this is closer to
  // marketing than transactional, so Yessenia must opt in deliberately.
  rebookRemindersEnabled: boolean("rebookRemindersEnabled").default(false).notNull(),
  rebookAfterDays: int("rebookAfterDays").default(45).notNull(),
  // Google Calendar
  googleCalendarId: varchar("googleCalendarId", { length: 256 }),
  googleRefreshToken: text("googleRefreshToken"),
  // Google Business Profile (for reviews)
  googleBusinessAccountId: varchar("googleBusinessAccountId", { length: 256 }),
  googleBusinessLocationId: varchar("googleBusinessLocationId", { length: 256 }),
  googlePlaceId: varchar("googlePlaceId", { length: 256 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  /** LEGACY (April 2026 live site) — add-on services config, kept so the
   *  schema sync never drops live data. Current code derives add-ons from
   *  the services list instead; do not write to this. */
  addOns: json("addOns").$type<
    Array<{ name: string; durationMinutes: number; price: number; description?: string }>
  >(),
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
  // Provider message id (e.g. Twilio SID) + latest provider delivery status,
  // updated from the Twilio status-callback webhook.
  twilioSid: varchar("twilioSid", { length: 64 }),
  deliveryStatus: varchar("deliveryStatus", { length: 32 }),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  twilioSidIdx: index("idx_notiflog_twilio_sid").on(t.twilioSid),
}));

export type NotificationLog = typeof notificationLog.$inferSelect;

// ─── Audit Log (every agent decision) ────────────────────────────────────────
export const auditLog = mysqlTable("audit_log", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId"),
  messageId: int("messageId"),
  channel: mysqlEnum("channel", ["sms", "email"]),
  /** Effective agent mode at decision time (auto | handoff_all | paused). */
  agentMode: varchar("agentMode", { length: 16 }),
  /** The untrusted client input the decision was based on. */
  input: text("input"),
  intent: varchar("intent", { length: 32 }),
  confidence: float("confidence"),
  /** What the model proposed, before policy was applied. */
  modelAction: mysqlEnum("modelAction", ["auto", "hand_off"]),
  /** What actually happened after policy (mode, flags, threshold). */
  chosenAction: mysqlEnum("chosenAction", ["auto", "hand_off"]),
  /** The reply actually sent to the client (auto only). */
  output: text("output"),
  draftToYessenia: text("draftToYessenia"),
  reasoning: text("reasoning"),
  /** Provider message ids (e.g. Twilio SIDs) produced by this decision. */
  outboundSids: json("outboundSids").$type<string[]>(),
  /** Full raw agent output for forensic review. */
  rawResponse: json("rawResponse"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  clientIdx: index("idx_audit_client").on(t.clientId),
  createdIdx: index("idx_audit_created").on(t.createdAt),
}));

export type AuditLog = typeof auditLog.$inferSelect;

// ─── Intake Form Templates ───────────────────────────────────────────────────
export const intakeFormTemplates = mysqlTable("intake_form_templates", {
  role: mysqlEnum("role", ["general", "full_intake", "visit_checkin"]).default("general").notNull(),
  recurrence: mysqlEnum("recurrence", ["once", "per_appointment"]).default("once").notNull(),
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
  appointmentId: int("appointmentId"),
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

/** Retry receipts only for new atomic submissions; historical forms stay untouched. */
export const intakeSubmissionReceipts = mysqlTable("intake_submission_receipts", {
  id: int("id").autoincrement().primaryKey(),
  tokenId: int("tokenId").notNull(),
  templateId: int("templateId").notNull(),
  submissionId: int("submissionId").notNull(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  tokenTemplate: uniqueIndex("idx_intake_receipt_token_template").on(t.tokenId, t.templateId),
}));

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
  clientPackageId: int("clientPackageId"),
  invoiceDate: date("invoiceDate", { mode: "string" }),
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

// ─── Waitlist (auto-fill last-minute cancellations) ──────────────────────────
// Full booking only. A committed receipt represents the constant { success: true }
// response, independently of later changes to a request's status.
export const waitlistJoinRequests = mysqlTable("waitlist_join_requests", {
  requestId: varchar("requestId", { length: 36 }).primaryKey(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
});

export const waitlistEntries = mysqlTable("waitlist_entries", {
  id: int("id").autoincrement().primaryKey(),
  /** Linked CRM client (find-or-created on join, like booking). */
  clientId: int("clientId"),
  // Contact snapshot at join time.
  name: varchar("name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 320 }),
  // What they want to book.
  serviceName: varchar("serviceName", { length: 128 }).notNull(),
  durationMinutes: int("durationMinutes").notNull(),
  /** Exact server-resolved request identity; null legacy/ambiguous rows stay open. */
  selectionKey: varchar("selectionKey", { length: 64 }),
  price: float("price"),
  /** Preferred Central calendar date (YYYY-MM-DD). Null = any date. */
  preferredDate: varchar("preferredDate", { length: 10 }),
  notes: text("notes"),
  status: mysqlEnum("status", ["waiting", "notified", "booked", "cancelled", "expired"])
    .default("waiting")
    .notNull(),
  notifiedAt: timestamp("notifiedAt"),
  bookedAppointmentId: int("bookedAppointmentId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (t) => ({
  statusDateIdx: index("idx_waitlist_status_date").on(t.status, t.preferredDate),
  clientIdx: index("idx_waitlist_client").on(t.clientId),
}));

export type WaitlistEntry = typeof waitlistEntries.$inferSelect;

// ─── Products (shop / merch) ─────────────────────────────────────────────────
export const products = mysqlTable("products", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  /** Price in cents (money is always integer cents, like appointment deposits). */
  priceCents: int("priceCents").notNull(),
  imageUrl: text("imageUrl"),
  /** Optional shelf grouping shown as filter pills on /shop (e.g. "Topicals"). */
  category: varchar("category", { length: 64 }),
  /** Optional card badge (e.g. "Studio favorite", "Save $16"). */
  badge: varchar("badge", { length: 64 }),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Product = typeof products.$inferSelect;

// ─── Packages (multi-session blocks, per the design brief) ───────────────────
export const packages = mysqlTable("packages", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  /** Shelf label shown as the card eyebrow, e.g. "Rehab Protocol". */
  category: varchar("category", { length: 64 }),
  tagline: text("tagline"),
  priceCents: int("priceCents").notNull(),
  sessionsTotal: int("sessionsTotal").notNull(),
  /** vs. paying per session — shown as the "SAVE $70" pill. */
  savingsCents: int("savingsCents").default(0).notNull(),
  bullets: json("bullets").$type<string[]>(),
  kind: mysqlEnum("kind", ["package", "membership"]).default("package").notNull(),
  expiresMonths: int("expiresMonths").default(6).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Package = typeof packages.$inferSelect;

/** A package a client owns; sessions draw down as they book. */
export const clientPackages = mysqlTable("client_packages", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  packageId: int("packageId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  sessionsTotal: int("sessionsTotal").notNull(),
  sessionsUsed: int("sessionsUsed").default(0).notNull(),
  amountCents: int("amountCents").notNull(),
  status: mysqlEnum("status", ["active", "completed", "expired", "cancelled"]).default("active").notNull(),
  manualSaleId: varchar("manualSaleId", { length: 36 }).unique(),
  purchasedAt: timestamp("purchasedAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt"),
  stripeCheckoutSessionId: varchar("stripeCheckoutSessionId", { length: 256 }),
  stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 256 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (t) => ({
  clientIdx: index("idx_client_packages_client").on(t.clientId),
  checkoutIdx: index("idx_client_packages_checkout").on(t.stripeCheckoutSessionId),
}));

export type ClientPackage = typeof clientPackages.$inferSelect;

// ─── Orders (shop purchases, recorded from the Stripe webhook) ───────────────
export const orders = mysqlTable("orders", {
  id: int("id").autoincrement().primaryKey(),
  productId: int("productId").notNull(),
  /** Linked CRM client when the buyer's email matches one (cross-sell data). */
  clientId: int("clientId"),
  quantity: int("quantity").default(1).notNull(),
  /** Total actually charged, from Stripe's amount_total. */
  amountCents: int("amountCents").notNull(),
  customerEmail: varchar("customerEmail", { length: 320 }),
  customerName: varchar("customerName", { length: 255 }),
  /** Shipping address as collected by Stripe Checkout. */
  shippingAddress: json("shippingAddress"),
  status: mysqlEnum("status", ["paid", "fulfilled", "refunded", "cancelled"]).default("paid").notNull(),
  stripeCheckoutSessionId: varchar("stripeCheckoutSessionId", { length: 256 }),
  stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 256 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (t) => ({
  checkoutIdx: index("idx_orders_checkout").on(t.stripeCheckoutSessionId),
  clientIdx: index("idx_orders_client").on(t.clientId),
  createdIdx: index("idx_orders_created").on(t.createdAt),
}));

export type Order = typeof orders.$inferSelect;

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
  /** Flyer/photo attached to the campaign (MMS media + inline email image). */
  imageUrl: varchar("imageUrl", { length: 512 }),
  status: mysqlEnum("status", ["draft", "scheduled", "sending", "sent", "cancelled"]).default("draft").notNull(),
  scheduledAt: timestamp("scheduledAt"),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Campaign = typeof campaigns.$inferSelect;

/**
 * One-time email sign-in tokens (magic links). Shape matches the table the
 * live deployment created in April 2026, so drizzle-kit push is a no-op on
 * the production database.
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

// ─── LEGACY tables from the April 2026 live deployment ───────────────────────
// The original live site (branch claude/plan-auth-messaging) created these.
// They are declared here VERBATIM so drizzle-kit push manages them without
// interactive create-vs-rename prompts and never tries to alter or drop them.
// Do not write to them from application code; they exist to preserve real
// customer data (purchases, sessions) until it is migrated or archived.

/** LEGACY — customer sessions from the old portal auth (superseded by magic-link + JWT cookie). */
export const legacyClientSessions = mysqlTable("client_sessions", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  ipAddress: varchar("ipAddress", { length: 45 }),
  userAgent: text("userAgent"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** LEGACY — old package definitions (superseded by the `packages` table). */
export const legacyServicePackages = mysqlTable("service_packages", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  price: float("price").notNull(),
  sessionCount: int("sessionCount").notNull(),
  applicableServices: json("applicableServices").$type<string[]>().notNull(),
  applicableVariantMinutes: json("applicableVariantMinutes").$type<number[] | null>(),
  expiresAfterDays: int("expiresAfterDays"),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** LEGACY — old customer package purchases; server/reconcile.ts renames the
 *  live client_packages table to this name before the schema sync runs. */
export const legacyClientPackages = mysqlTable("client_packages_legacy", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  packageId: int("packageId").notNull(),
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


/** Recovery is record-only for application writes; no live dispatcher exists. */
export const outboxGuard = mysqlTable("outbox_guard", { id: int("id").primaryKey() });
export const appointmentOutbox = mysqlTable("appointment_outbox", {
  id: int("id").autoincrement().primaryKey(),
  appointmentId: int("appointmentId").notNull(),
  revision: int("revision").notNull(),
  kind: mysqlEnum("kind", ["state_observation", "confirmation_observation", "calendar_sync", "booking_notice", "change_notice", "owner_notice", "waitlist_notice", "refund_review"]).notNull(),
  executionMode: mysqlEnum("executionMode", ["record_only", "mock"]).default("record_only").notNull(),
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  state: mysqlEnum("state", ["held", "pending", "leased", "delivered", "exhausted", "uncertain", "superseded"]).default("held").notNull(),
  attempts: int("attempts").default(0).notNull(),
  maxAttempts: int("maxAttempts").default(3).notNull(),
  availableAt: timestamp("availableAt").defaultNow().notNull(),
  leaseToken: varchar("leaseToken", { length: 64 }),
  leaseUntil: timestamp("leaseUntil"),
  dispatchStartedAt: timestamp("dispatchStartedAt"),
  replaySafety: mysqlEnum("replaySafety", ["idempotent", "non_idempotent"]),
  providerReceipt: varchar("providerReceipt", { length: 255 }),
  lastErrorCode: varchar("lastErrorCode", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
}, t => ({
  identity: uniqueIndex("idx_outbox_identity").on(t.appointmentId, t.revision, t.kind),
  due: index("idx_outbox_due").on(t.executionMode, t.state, t.availableAt),
}));


export const gmailOauthStates = mysqlTable("gmail_oauth_states", {
  stateHash: varchar("stateHash", { length: 64 }).primaryKey(),
  userId: int("userId").notNull(),
  sessionHash: varchar("sessionHash", { length: 64 }).notNull(),
  origin: varchar("origin", { length: 255 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
});
export const gmailSyncState = mysqlTable("gmail_sync_state", {
  id: int("id").primaryKey(),
  mailbox: varchar("mailbox", { length: 254 }),
  generation: int("generation").default(0).notNull(),
  historyId: varchar("historyId", { length: 64 }),
  status: mysqlEnum("status", ["inactive", "ready", "resync_required"]).default("inactive").notNull(),
  watchExpiresAt: timestamp("watchExpiresAt"),
  syncLease: varchar("syncLease", { length: 64 }),
  syncLeaseUntil: timestamp("syncLeaseUntil"),
});
export const gmailInbox = mysqlTable("gmail_inbox", {
  id: int("id").autoincrement().primaryKey(),
  mailbox: varchar("mailbox", { length: 254 }).notNull(),
  generation: int("generation").notNull(),
  messageId: varchar("messageId", { length: 128 }).notNull(),
  threadId: varchar("threadId", { length: 128 }).notNull(),
  fromEmail: varchar("fromEmail", { length: 254 }).notNull(),
  fromName: varchar("fromName", { length: 512 }).notNull(),
  subject: text("subject").notNull(),
  body: mediumtext("body").notNull(),
  receivedAt: timestamp("receivedAt").notNull(),
  state: mysqlEnum("state", ["pending", "processing", "processed", "uncertain"]).default("pending").notNull(),
  processingToken: varchar("processingToken", { length: 64 }),
  processingUntil: timestamp("processingUntil"),
  lastErrorCode: varchar("lastErrorCode", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => ({ identity: uniqueIndex("idx_gmail_message").on(t.mailbox,t.messageId) }));

/** Anonymous booking request identity; complete normalized request hash is required to replay. */
export const publicBookingRequests = mysqlTable("public_booking_requests", {
  requestId: varchar("requestId", { length: 36 }).primaryKey(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  appointmentId: int("appointmentId").notNull(),
  clientId: int("clientId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
