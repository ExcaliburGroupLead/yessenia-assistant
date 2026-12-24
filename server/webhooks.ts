import { automaticMessagesEnabled } from "./automation";
import { registerGmailRoutes } from "./gmailRoutes";
/**
 * Webhook Routes
 * ──────────────
 * Registers all inbound webhook endpoints on the Express app:
 *
 *   POST /api/webhooks/twilio/inbound   — Twilio inbound SMS
 *   POST /api/webhooks/gmail/push       — Gmail Pub/Sub push notification
 *   GET  /api/oauth/google/start        — Start Gmail OAuth flow
 *   GET  /api/oauth/google/callback     — Gmail OAuth callback (exchange code, store token)
 *
 * Each handler is self-contained: it validates the payload, upserts the client,
 * saves the inbound message, then calls processMessage() from the AI agent.
 * If the agent returns action="auto", the reply is sent immediately via the
 * appropriate channel. If action="hand_off", the owner is notified.
 */

import type { Express, Request, Response } from "express";
import type Stripe from "stripe";
import { normalizePhone } from "./phone";
import { insertIdOf } from "./db";
import { randomUUID } from "crypto";
import {
  parseInboundSms,
  sendSms,
  validateTwilioSignature,
  isTwilioConfigured,
  buildConfirmationSms,
  buildReminderSms,
  parseStatusCallback,
  isFailedStatus,
  getStatusCallbackUrl,
} from "./integrations/twilio";
import {
  sendEmail,
  buildConfirmationEmail,
  buildReminderEmail,
} from "./integrations/gmail";
import {
  appendClientMessage,
  canSendSmsTo,
  createAuditLog,
  createMessage,
  createNotification,
  createOrder,
  findClientByEmailOrPhone,
  getAppointmentById,
  getAppointmentByCheckoutSession,
  getBusinessSettings,
  getClientById,
  getClientThread,
  getOrderByCheckoutSession,
  getProductById,
  listClients,
  updateClient,
  updateMessage,
  updateNotificationByTwilioSid,
  upsertBusinessSettings,
  getDb,
} from "./db";
import { isResendConfigured, sendResendEmail } from "./integrations/resend";
import { isQuietHours } from "./_core/time";
import { ZELLE } from "@shared/const";
import { processMessage, getEffectiveAgentMode, resolveAction, buildClientSummary } from "./aiAgent";
import { notifyOwner } from "./_core/notification";
import { clients } from "../drizzle/schema";
import { eq } from "drizzle-orm";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Finds an existing client by phone number or creates a new one.
 */
async function upsertClientByPhone(phone: string): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");

  const existing = await db
    .select()
    .from(clients)
    .where(eq(clients.phone, phone))
    .limit(1);

  if (existing.length > 0) return existing[0].id;

  // New client — create a minimal record
  const result = await db.insert(clients).values({
    name: phone, // Will be updated by AI or manually
    phone,
    channel: "sms",
    status: "active",
    noShowCount: 0,
    rescheduleCount: 0,
    isFlagged: false,
  });
  return insertIdOf(result);
}

/**
 * Finds an existing client by email address or creates a new one.
 */
export async function upsertClientByEmail(email: string, name?: string): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");

  const existing = await db
    .select()
    .from(clients)
    .where(eq(clients.email, email))
    .limit(1);

  if (existing.length > 0) return existing[0].id;

  const result = await db.insert(clients).values({
    name: name ?? email,
    email,
    channel: "email",
    status: "active",
    noShowCount: 0,
    rescheduleCount: 0,
    isFlagged: false,
  });
  return insertIdOf(result);
}

/**
 * Core pipeline: save inbound message → run AI agent → auto-send or flag.
 * Shared by both SMS and email inbound handlers.
 */
function senderTypeIsClient(msg: { senderType: string | null }): boolean {
  return msg.senderType === "client";
}

export async function ingestAndProcess(opts: {
  clientId: number;
  body: string;
  channel: "sms" | "email";
  emailThreadId?: string;
}): Promise<void> {
  const { clientId, body, channel, emailThreadId } = opts;

  const settings = await getBusinessSettings();
  const client = await getClientById(clientId);
  if (!client) throw new Error("Client unavailable; message was not saved.");

  // Save the inbound message
  const insertResult = await createMessage({
    clientId,
    direction: "inbound",
    channel,
    body,
    senderType: "client",
    status: "new",
    intent: "other",
    confidence: null,
    action: null,
    draftReplyToClient: null,
    draftReplyToYessenia: null,
    reasoning: null,
    calendarAction: "none",
    proposedTime: null,
    appointmentId: null,
    aiResponse: null,
    readAt: null,
    sentAt: null,
  });

  // Append to client's rolling message window
  await appendClientMessage(clientId, body);

  // Use the insert receipt, never the latest client row: concurrent messages
  // must not attach AI decisions or notifications to each other's message.
  const savedMsg = { id: insertIdOf(insertResult), senderType: "client" };

  // Mark as processing
  await updateMessage(savedMsg.id, { status: "processing" });

  // Kill switch: when the agent is paused, do not run the LLM at all — log the
  // inbound message and route it straight to Yessenia.
  const agentMode = getEffectiveAgentMode(settings?.agentMode);
  if (agentMode === "paused") {
    await updateMessage(savedMsg.id, {
      status: "pending_review",
      action: "hand_off",
      reasoning: "Agent paused (kill switch) — routed to Yessenia.",
    });
    await notifyOwner({
      title: `Agent paused — message from ${client.name}`,
      content: `${client.name} sent: "${body.slice(0, 140)}"`,
    });
    await createNotification({
      type: "hand_off_alert",
      recipient: "yessenia",
      clientId,
      messageId: savedMsg.id,
      channel: "push",
      body: `Review needed (agent paused): ${client.name} — "${body.slice(0, 80)}"`,
      status: "sent",
      sentAt: new Date(),
      appointmentId: null,
    });
    await createAuditLog({
      clientId,
      messageId: savedMsg.id,
      channel,
      agentMode,
      input: body,
      chosenAction: "hand_off",
      reasoning: "Agent paused (kill switch) — routed to Yessenia.",
    });
    await alertOwnerSms(
      `Yessie AI (paused): ${client.name} texted "${body.slice(0, 100)}". Reply from your dashboard.`,
      { clientId, messageId: savedMsg.id },
    );
    return;
  }

  // Build conversation history
  const thread = await getClientThread(clientId);

  // Build system info for AI agent
  const { buildSystemInfo } = await import("./aiAgent");
  // buildSystemInfo requires a non-undefined settings; provide a minimal default if missing
  const effectiveSettings = settings ?? {
    id: 0,
    businessName: "Yessenia's Massage Therapy",
    ownerName: "Yessenia",
    phone: null,
    email: null,
    autoReplyThreshold: 0.85,
    handOffThreshold: 0.60,
    businessHours: null,
    services: null,
    cancellationPolicy: "24-hour cancellation notice required.",
    bookingBufferMinutes: 15,
    googleCalendarId: null,
    googleRefreshToken: null,
    updatedAt: new Date(),
  };
  const systemInfo = buildSystemInfo(effectiveSettings as any);

  // Run AI agent
  let agentOutput = await processMessage({
    message: body,
    senderType: "client",
    lastMessages: Array.isArray(client.lastMessages) ? client.lastMessages as string[] : [],
    clientSummary: buildClientSummary(client),
    systemInfo,
    clientFlags: {
      noShowCount: client.noShowCount,
      rescheduleCount: client.rescheduleCount,
      isFlagged: client.isFlagged,
      status: client.status,
    },
  });

  // Second pass with REAL availability: when the model flagged a concrete
  // time request, fetch the day's open slots and let it answer with truth —
  // and if it confirms an open slot, actually book it (confirmation +
  // payment link go out via sendAppointmentConfirmation).
  let bookedAppointmentId: number | null = null;
  if (
    senderTypeIsClient(savedMsg) &&
    agentOutput.calendar_fetch_needed &&
    agentOutput.proposed_time &&
    !(agentOutput as { llm_error?: boolean }).llm_error
  ) {
    try {
      const { computeOpenSlots, resolveMenuService, centralDateString, bookIfOpen } = await import(
        "./aiBooking"
      );
      const menu = ((settings?.services ?? []) as Array<{ name: string; durationMinutes: number; price: number }>);
      const svc =
        resolveMenuService(menu, agentOutput.service_name) ??
        menu.find((m) => m.durationMinutes === 60) ??
        menu[0] ??
        null;
      const requestedStart = new Date(agentOutput.proposed_time);
      if (svc && !Number.isNaN(requestedStart.getTime())) {
        const dateStr = centralDateString(requestedStart);
        const slots = await computeOpenSlots(dateStr, svc.durationMinutes);
        const pass2 = await processMessage({
          message: body,
          senderType: "client",
          lastMessages: Array.isArray(client.lastMessages) ? (client.lastMessages as string[]) : [],
          clientSummary: buildClientSummary(client),
          systemInfo: {
            ...systemInfo,
            availability: {
              date: dateStr,
              requested: agentOutput.proposed_time,
              openSlots: slots.map((sl) => sl.display),
            },
          },
          clientFlags: {
            noShowCount: client.noShowCount,
            rescheduleCount: client.rescheduleCount,
            isFlagged: client.isFlagged,
            status: client.status,
          },
        });
        if (!(pass2 as { llm_error?: boolean }).llm_error && pass2.draft_reply_to_client) {
          agentOutput = pass2;
          if (pass2.calendar_action === "create" && pass2.proposed_time) {
            const confirmStart = new Date(pass2.proposed_time);
            if (!Number.isNaN(confirmStart.getTime())) {
              bookedAppointmentId = await bookIfOpen({
                clientId,
                service: svc,
                startTime: confirmStart,
                openSlots: slots,
              });
            }
          }
        }
      }
    } catch (err) {
      console.error("[Pipeline] availability pass failed — using first draft:", err);
    }
  }

  const autoThreshold = settings?.autoReplyThreshold ?? 0.85;
  const action = resolveAction({
    mode: agentMode,
    modelAction: agentOutput.action,
    confidence: agentOutput.confidence,
    autoThreshold,
    clientFlagged: client.isFlagged,
    clientHumanOnly: client.humanOnly,
  });

  // Update message with AI results
  await updateMessage(savedMsg.id, {
    status: action === "auto" ? "ai_replied" : "pending_review",
    intent: agentOutput.intent as any,
    confidence: agentOutput.confidence,
    action,
    draftReplyToClient: agentOutput.draft_reply_to_client,
    draftReplyToYessenia: agentOutput.draft_reply_to_yessenia,
    reasoning: agentOutput.reasoning,
    calendarAction: agentOutput.calendar_action as any,
  });

  let replyText = agentOutput.draft_reply_to_client ?? "";
  if (action === "auto" && !replyText) {
    // The model failed to produce a client draft — never leave a client on
    // read. Compose the static menu invitation from real settings data.
    const svcSeen = new Set<string>();
    const menuLine = ((settings?.services ?? []) as Array<{ name: string; durationMinutes: number; price: number }>)
      .filter((sv) => sv.durationMinutes > 15)
      .filter((sv) => {
        const b = sv.name.replace(/\s+—\s+\d+\s*Min$/i, "");
        if (svcSeen.has(b)) return false;
        svcSeen.add(b);
        return true;
      })
      .slice(0, 4)
      .map((sv) => `${sv.name.replace(/\s+—\s+\d+\s*Min$/i, "")} (from $${sv.price})`)
      .join(", ");
    replyText = `Thanks for your message! ${menuLine ? `We offer ${menuLine}, and more. ` : ""}Tell me the service and day you're looking for and we'll get you set up — or book online anytime.`;
    await updateMessage(savedMsg.id, { draftReplyToClient: replyText });
  }
  const outboundSids: string[] = [];

  if (action === "auto" && replyText) {
    // Send the reply via the appropriate channel
    if (channel === "sms" && client.phone && canSendSmsTo(client)) {
      const { withFirstContactFooter } = await import("./db");
      const smsBody = await withFirstContactFooter(clientId, replyText);
      const result = await sendSms(client.phone, smsBody);
      if (result.success) {
        if (result.sid) outboundSids.push(result.sid);
        await updateMessage(savedMsg.id, { sentAt: new Date() });
        // Record the sent reply as a real outbound message so conversation
        // views show both sides (and first-contact detection sees history).
        await createMessage({
          clientId,
          direction: "outbound",
          channel: "sms",
          body: replyText,
          senderType: "ai",
          status: "sent",
          intent: agentOutput.intent as any,
          confidence: agentOutput.confidence,
          action: "auto",
          draftReplyToClient: null,
          draftReplyToYessenia: null,
          reasoning: null,
          calendarAction: "none",
          proposedTime: null,
          appointmentId: null,
          aiResponse: null,
          readAt: null,
          sentAt: new Date(),
        }).catch((err) => console.error("[Pipeline] outbound row insert failed:", err));
        await createNotification({
          type: "confirmation",
          recipient: "client",
          clientId,
          messageId: savedMsg.id,
          channel: "sms",
          body: replyText,
          status: "sent",
          sentAt: new Date(),
          appointmentId: null,
          twilioSid: result.sid ?? null,
          deliveryStatus: "queued",
        });
      } else {
        // Transport failure — make it visible instead of silently marking
        // the thread replied. Approve & Send in the inbox retries it.
        await updateMessage(savedMsg.id, { status: "pending_review" });
        await notifyOwner({
          title: `SMS send FAILED — ${client.name}`,
          content: `Reply to "${body.slice(0, 80)}" did not send (${result.error ?? "unknown error"}). Open the inbox to retry.`,
        });
      }
    } else if (channel === "email" && client.email && settings?.googleRefreshToken) {
      const result = await sendEmail({
        to: client.email,
        subject: `Re: Message from ${client.name}`,
        body: replyText,
        threadId: emailThreadId,
        refreshToken: settings.googleRefreshToken,
      });
      if (result.success) {
        await updateMessage(savedMsg.id, { sentAt: new Date() });
        await createMessage({
          clientId,
          direction: "outbound",
          channel: "email",
          body: replyText,
          senderType: "ai",
          status: "sent",
          intent: agentOutput.intent as any,
          confidence: agentOutput.confidence,
          action: "auto",
          draftReplyToClient: null,
          draftReplyToYessenia: null,
          reasoning: null,
          calendarAction: "none",
          proposedTime: null,
          appointmentId: null,
          aiResponse: null,
          readAt: null,
          sentAt: new Date(),
        }).catch((err) => console.error("[Pipeline] outbound row insert failed:", err));
      }
    }
    // A booking was made in this exchange — send the confirmation with the
    // payment link (independent of the conversational reply above).
    if (bookedAppointmentId) {
      sendAppointmentConfirmation(bookedAppointmentId).catch((err) =>
        console.error("[Pipeline] booking confirmation failed:", err),
      );
    }

    // The reply went out, but the model flagged this as needing Yessenia's
    // attention (complaint, injury, refund, …) — ping her without gating.
    if (agentOutput.action === "hand_off") {
      await notifyOwner({
        title: `Heads up — ${client.name} may need you`,
        content: `${client.name} sent: "${body.slice(0, 100)}"

The AI already replied ("${replyText.slice(0, 120)}") and flagged this for your attention: ${agentOutput.reasoning ?? ""}`,
      }).catch(() => undefined);
    }
  } else {
    // Notify owner that manual review is needed
    await notifyOwner({
      title: `Message needs review — ${client.name}`,
      content: `${client.name} sent: "${body.slice(0, 100)}${body.length > 100 ? "…" : ""}"

AI confidence: ${Math.round(agentOutput.confidence * 100)}%
Suggested reply: ${replyText}`,
    });
    await createNotification({
        type: "hand_off_alert",
        recipient: "yessenia",
        clientId,
        messageId: savedMsg.id,
        channel: "push",
        body: `Review needed: ${client.name} — "${body.slice(0, 80)}"`,
        status: "sent",
        sentAt: new Date(),
        appointmentId: null,
      });
    await alertOwnerSms(
      `Yessie AI: review needed — ${client.name} texted "${body.slice(0, 100)}". Check your dashboard.`,
      { clientId, messageId: savedMsg.id },
    );
  }

  // Audit the decision (input, mode, model vs chosen action, output, SIDs).
  await createAuditLog({
    clientId,
    messageId: savedMsg.id,
    channel,
    agentMode,
    input: body,
    intent: agentOutput.intent,
    confidence: agentOutput.confidence,
    modelAction: agentOutput.action,
    chosenAction: action,
    output: action === "auto" ? replyText : null,
    draftToYessenia: agentOutput.draft_reply_to_yessenia ?? null,
    reasoning: agentOutput.reasoning,
    outboundSids: outboundSids.length ? outboundSids : null,
    rawResponse: agentOutput as unknown,
  });
}

/**
 * Send Yessenia an SMS alert (used on every hand_off). Recipient is OWNER_PHONE,
 * falling back to business_settings.phone. Logged to notification_log so delivery
 * is tracked. Owner alerts are operational/immediate and bypass quiet hours.
 */
export async function alertOwnerSms(
  content: string,
  opts?: { clientId?: number | null; messageId?: number | null },
): Promise<void> {
  try {
    if (!isTwilioConfigured()) return;
    const ownerPhone = process.env.OWNER_PHONE || (await getBusinessSettings())?.phone || null;
    if (!ownerPhone) return;
    const result = await sendSms(ownerPhone, content);
    await createNotification({
      type: "hand_off_alert",
      recipient: "yessenia",
      clientId: opts?.clientId ?? null,
      messageId: opts?.messageId ?? null,
      appointmentId: null,
      channel: "sms",
      body: content,
      status: result.success ? "sent" : "failed",
      sentAt: result.success ? new Date() : null,
      twilioSid: result.sid ?? null,
      deliveryStatus: result.success ? "queued" : null,
    });
  } catch (err) {
    console.error("[alertOwnerSms] failed:", err);
  }
}

/**
 * Booking requirements: move a "scheduled" appointment to "confirmed" once the
 * configured gates (deposit paid, intake signed) are satisfied. Called after
 * booking, after a deposit clears, and after intake forms are submitted.
 */
export async function maybeConfirmAppointment(appointmentId: number): Promise<boolean> {
  try {
    const appt = await getAppointmentById(appointmentId);
    if (!appt || appt.status !== "scheduled") return false;
    const settings = await getBusinessSettings();
    const { isStripeConfigured } = await import("./integrations/stripe");
    const { listIntakeTemplates, hasClientCompletedTemplate, confirmAppointmentIfScheduled } =
      await import("./db");
    const { isBookingConfirmable } = await import("./_core/bookingRules");

    const templates = await listIntakeTemplates(true);
    let intakeComplete = true;
    for (const t of templates) {
      if (!(await hasClientCompletedTemplate(appt.clientId, t.id))) {
        intakeComplete = false;
        break;
      }
    }

    const ok = isBookingConfirmable({
      paymentMode: settings?.paymentMode ?? "zelle",
      coveredByPackage: appt.clientPackageId != null,
      requireDeposit: settings?.requireDeposit ?? true,
      stripeConfigured: isStripeConfigured(),
      depositStatus: appt.depositStatus,
      requireIntakeSigned: settings?.requireIntakeSigned ?? true,
      intakeComplete,
    });
    // The appointment may have been cancelled after the initial read. Never
    // reactivate or debit a package from a stale confirmation check.
    return ok ? confirmAppointmentIfScheduled(appointmentId) : false;
  } catch (err) {
    console.error("[bookingRules] confirm check failed:", err);
    return false;
  }
}

/**
 * Persist tokenized card-on-file references on a client after Stripe saves a
 * payment method (via setup-mode Checkout or a deposit with future usage).
 * Stores only Stripe ids + brand/last4 — never raw card data.
 */
async function saveCardOnClient(
  clientId: number,
  customerId: string | null,
  paymentMethodId: string,
): Promise<void> {
  try {
    const { getPaymentMethodDetails } = await import("./integrations/stripe");
    const details = await getPaymentMethodDetails(paymentMethodId);
    await updateClient(clientId, {
      ...(customerId ? { stripeCustomerId: customerId } : {}),
      stripePaymentMethodId: paymentMethodId,
      cardBrand: details?.brand ?? null,
      cardLast4: details?.last4 ?? null,
      cardSavedAt: new Date(),
    });
    console.log(`[Stripe] Card on file saved for client ${clientId} (${details?.brand ?? "card"} •••• ${details?.last4 ?? "????"})`);
  } catch (err) {
    console.error("[Stripe] saveCardOnClient failed:", err);
  }
}

/**
 * Apply one verified Stripe event. Extracted from the webhook route so the
 * payment rules can be unit-tested with synthetic events; the route keeps
 * signature verification, account filtering and the HTTP response. Returning
 * normally acknowledges the event (200); throwing makes Stripe retry (500).
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as any;

    // Card-on-file save (Checkout in setup mode — no charge).
    if (session.metadata?.type === "card_setup") {
      const clientId = Number(session.metadata?.clientId) || 0;
      const setupIntentId =
        typeof session.setup_intent === "string" ? session.setup_intent : null;
      const customerId = typeof session.customer === "string" ? session.customer : null;
      if (clientId && setupIntentId) {
        const { getSetupIntentPaymentMethod } = await import("./integrations/stripe");
        const pmId = await getSetupIntentPaymentMethod(setupIntentId);
        if (pmId) {
          await saveCardOnClient(clientId, customerId, pmId);
        }
      }
      return;
    }

    // Invoice payment — mark the invoice paid (idempotent: skips if already).
    // A balance-after-visit payment may carry an optional tip (metadata
    // tipCents); it is recorded as a "Tip" line so totals match what was paid.
    if (session.metadata?.type === "invoice_payment") {
      const { getInvoiceById, updateInvoice } = await import("./db");
      const { invoiceWithTip, parseTipCents } = await import("./visitBalance");
      const invoiceId = Number(session.metadata?.invoiceId) || 0;
      const invoice = invoiceId ? await getInvoiceById(invoiceId) : undefined;
      if (invoice && invoice.status !== "paid") {
        const tipCents = parseTipCents(session.metadata?.tipCents);
        const tipped = tipCents > 0 ? invoiceWithTip(invoice, tipCents) : null;
        await updateInvoice(invoice.id, {
          status: "paid",
          paidAt: new Date(),
          stripePaymentIntentId:
            typeof session.payment_intent === "string" ? session.payment_intent : null,
          ...(tipped ?? {}),
        });
        const paidTotal = tipped ? tipped.total : invoice.total;
        await notifyOwner({
          title: `💵 Invoice paid: ${invoice.invoiceNumber}`,
          content:
            `$${paidTotal.toFixed(2)} paid online by ${session.customer_details?.name ?? "client"}` +
            (tipCents > 0 ? ` (includes a $${(tipCents / 100).toFixed(2)} tip)` : ""),
        });
      }
      return;
    }

    // Package purchase — create the owned-package row (idempotent on retry).
    if (session.metadata?.type === "package_purchase") {
      const { getClientPackageByCheckout, getPackageById: getPkg, createClientPackage, createClient } =
        await import("./db");
      const existing = await getClientPackageByCheckout(session.id);
      if (existing) return; // webhook retry
      const packageId = Number(session.metadata?.packageId) || 0;
      const pkg = packageId ? await getPkg(packageId) : undefined;
      if (!pkg) {
        console.error(`[Webhook] package_purchase for unknown package ${packageId}`);
        return;
      }
      const email: string | null = session.customer_details?.email ?? null;
      const buyerName: string | null = session.customer_details?.name ?? null;
      let client = email ? await findClientByEmailOrPhone(email) : undefined;
      if (!client && email) {
        const created = await createClient({
          name: buyerName ?? email,
          phone: "",
          email,
          channel: "both",
          status: "active",
          summary: `Bought the ${pkg.name} package online`,
          lastMessages: [],
        });
        client = await getClientById((created as any).insertId);
      }
      if (!client) {
        console.error(`[Webhook] package_purchase without resolvable client (session ${session.id})`);
        return;
      }
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + (pkg.expiresMonths ?? 6));
      await createClientPackage({
        clientId: client.id,
        packageId: pkg.id,
        name: pkg.name,
        sessionsTotal: pkg.sessionsTotal,
        sessionsUsed: 0,
        amountCents: session.amount_total ?? pkg.priceCents,
        status: "active",
        purchasedAt: new Date(),
        expiresAt,
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId:
          typeof session.payment_intent === "string" ? session.payment_intent : null,
      });
      await notifyOwner({
        title: `📦 Package sold: ${pkg.name}`,
        content: `$${((session.amount_total ?? pkg.priceCents) / 100).toFixed(2)} — ${buyerName ?? "?"} <${email ?? "?"}>\n${pkg.sessionsTotal} sessions, expires ${expiresAt.toLocaleDateString()}`,
      });
      return;
    }

    // Multi-item shop cart — one order row per line item, recorded here so
    // abandoned sessions leave nothing behind. cartItems metadata carries
    // "productId:qty:unitCents,…" captured at session creation, so the rows
    // reflect the prices the buyer actually paid.
    if (session.metadata?.type === "cart_order") {
      // Packages riding in the cart: grant each one (idempotent per package
      // via the session id + packageId pair; client resolved by email).
      try {
        const pkgIds: number[] = JSON.parse(session.metadata?.cartPackages ?? "[]");
        if (Array.isArray(pkgIds) && pkgIds.length > 0) {
          const { getPackageById: getPkg, createClientPackage, createClient, listClientPackagesForCheckout } =
            await import("./db");
          const granted = await listClientPackagesForCheckout(session.id);
          const grantedIds = new Set(granted.map((g) => g.packageId));
          const email: string | null = session.customer_details?.email ?? null;
          const buyerName: string | null = session.customer_details?.name ?? null;
          let client = email ? await findClientByEmailOrPhone(email) : undefined;
          if (!client && email) {
            const created = await createClient({
              name: buyerName ?? email,
              phone: "",
              email,
              channel: "both",
              status: "active",
              summary: "Bought a session package online",
              lastMessages: [],
            });
            client = await getClientById((created as any).insertId);
          }
          for (const pid of pkgIds) {
            if (grantedIds.has(pid) || !client) continue;
            const pkg = await getPkg(pid);
            if (!pkg) continue;
            const expiresAt = new Date();
            expiresAt.setMonth(expiresAt.getMonth() + (pkg.expiresMonths ?? 6));
            await createClientPackage({
              clientId: client.id,
              packageId: pkg.id,
              name: pkg.name,
              sessionsTotal: pkg.sessionsTotal,
              sessionsUsed: 0,
              amountCents: pkg.priceCents,
              status: "active",
              purchasedAt: new Date(),
              expiresAt,
              stripeCheckoutSessionId: session.id,
              stripePaymentIntentId:
                typeof session.payment_intent === "string" ? session.payment_intent : null,
            });
            await notifyOwner({
              title: `📦 Package sold: ${pkg.name}`,
              content: `$${(pkg.priceCents / 100).toFixed(2)} — ${buyerName ?? "?"} <${email ?? "?"}> (via cart)`,
            });
          }
        }
      } catch (err) {
        console.error("[Webhook] cart package grant failed:", err);
      }

      const existing = await getOrderByCheckoutSession(session.id);
      if (existing) return; // webhook retry
      const parsed = (session.metadata?.cartItems ?? "")
        .split(",")
        .map((part: string) => {
          const [productId, quantity, unitCents] = part.split(":").map(Number);
          return { productId, quantity, unitCents };
        })
        .filter((i: { productId: number; quantity: number; unitCents: number }) =>
          Number.isFinite(i.productId) && i.productId > 0 &&
          Number.isFinite(i.quantity) && i.quantity > 0 &&
          Number.isFinite(i.unitCents) && i.unitCents >= 0
        );
      if (parsed.length === 0) {
        console.error(`[Webhook] cart_order session ${session.id} had no parseable cartItems`);
        return;
      }
      const email: string | null = session.customer_details?.email ?? null;
      const buyerName: string | null = session.customer_details?.name ?? null;
      const shipping =
        session.collected_information?.shipping_details ?? session.shipping_details ?? null;
      const client = email ? await findClientByEmailOrPhone(email) : undefined;
      const summaryParts: string[] = [];
      for (const item of parsed) {
        const product = await getProductById(item.productId);
        await createOrder({
          productId: item.productId,
          clientId: client?.id ?? null,
          quantity: item.quantity,
          amountCents: item.unitCents * item.quantity,
          customerEmail: email,
          customerName: buyerName,
          shippingAddress: shipping,
          status: "paid",
          stripeCheckoutSessionId: session.id,
          stripePaymentIntentId:
            typeof session.payment_intent === "string" ? session.payment_intent : null,
        });
        summaryParts.push(`${product?.name ?? `product #${item.productId}`} ×${item.quantity}`);
      }
      const totalCents =
        session.amount_total ?? parsed.reduce((sum: number, i: { quantity: number; unitCents: number }) => sum + i.unitCents * i.quantity, 0);
      await createNotification({
        type: "custom",
        recipient: "yessenia",
        clientId: client?.id ?? null,
        appointmentId: null,
        messageId: null,
        channel: "push",
        body: `New order: ${summaryParts.join(", ")} — $${(totalCents / 100).toFixed(2)} (${email ?? "no email"})`,
        status: "sent",
        sentAt: new Date(),
      });
      await notifyOwner({
        title: `🛒 New order (${parsed.length} item${parsed.length === 1 ? "" : "s"})`,
        content: `${summaryParts.join("\n")}\nTotal $${(totalCents / 100).toFixed(2)}\nBuyer: ${buyerName ?? "?"} <${email ?? "?"}>`,
      });
      return;
    }

    // Shop product purchase — the order row is created here, not at
    // checkout time, so abandoned sessions leave nothing behind.
    if (session.metadata?.type === "product_order") {
      const existing = await getOrderByCheckoutSession(session.id);
      if (existing) return; // webhook retry
      const productId = Number(session.metadata?.productId) || 0;
      const product = productId ? await getProductById(productId) : undefined;
      const { getCheckoutSessionQuantity } = await import("./integrations/stripe");
      const quantity = (await getCheckoutSessionQuantity(session.id)) ?? 1;
      const amountCents =
        session.amount_total ?? (product ? product.priceCents * quantity : 0);
      const email: string | null = session.customer_details?.email ?? null;
      const buyerName: string | null = session.customer_details?.name ?? null;
      const shipping =
        session.collected_information?.shipping_details ?? session.shipping_details ?? null;
      const client = email ? await findClientByEmailOrPhone(email) : undefined;

      await createOrder({
        productId,
        clientId: client?.id ?? null,
        quantity,
        amountCents,
        customerEmail: email,
        customerName: buyerName,
        shippingAddress: shipping,
        status: "paid",
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId:
          typeof session.payment_intent === "string" ? session.payment_intent : null,
      });
      await createNotification({
        type: "custom",
        recipient: "yessenia",
        clientId: client?.id ?? null,
        appointmentId: null,
        messageId: null,
        channel: "push",
        body: `New order: ${product?.name ?? `product #${productId}`} ×${quantity} — $${(amountCents / 100).toFixed(2)} (${email ?? "no email"})`,
        status: "sent",
        sentAt: new Date(),
      });
      await notifyOwner({
        title: `🛒 New order: ${product?.name ?? `product #${productId}`}`,
        content: `${quantity} × $${((product?.priceCents ?? 0) / 100).toFixed(2)} — total $${(amountCents / 100).toFixed(2)}\nBuyer: ${buyerName ?? "?"} <${email ?? "?"}>`,
      });
      return;
    }

    // Appointment deposit
    const apptId = Number(session.metadata?.appointmentId) || 0;
    const appt = apptId
      ? await getAppointmentById(apptId)
      : await getAppointmentByCheckoutSession(session.id);
    if (!appt) return;
    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : null;
    const amountLabel =
      typeof session.amount_total === "number" ? `$${(session.amount_total / 100).toFixed(2)}` : "A payment";

    // Repeat delivery of the payment already recorded: nothing to do.
    if (appt.depositStatus === "paid" && (!paymentIntentId || appt.stripePaymentIntentId === paymentIntentId)) return;

    // A different payment for an already-paid visit (e.g. an older link paid
    // after a newer one): money moved twice. Never confirm or message the client
    // again; the owner refunds one in Stripe.
    if (appt.depositStatus === "paid") {
      await raisePaymentReconciliation(
        appt,
        `${amountLabel} (${paymentIntentId}) arrived for appointment #${appt.id}, which was already paid ` +
          `(${appt.stripePaymentIntentId ?? "no reference"}). Refund one of them in Stripe.`,
      );
      return;
    }

    // Late or replayed completion after a refund: the refund stays the truth.
    // No paid flip, no confirmation, no ordinary notice.
    if (appt.depositStatus === "refunded") {
      console.warn(`[Stripe] Ignoring completion ${session.id} for refunded appointment #${appt.id}`);
      return;
    }

    // First successful payment for a cancelled visit (cancelled by someone, or
    // its unpaid hold already released): record the money so repeats stay
    // idempotent, keep the visit cancelled, and raise one owner reconciliation
    // notice. No confirmation, no client message, no automatic refund.
    if (appt.status === "cancelled") {
      await updateAppointment(appt.id, { depositStatus: "paid", stripePaymentIntentId: paymentIntentId });
      await raisePaymentReconciliation(
        appt,
        `${amountLabel} (${paymentIntentId ?? session.id}) arrived for CANCELLED appointment #${appt.id}. ` +
          `The visit stays cancelled and the client was not messaged. Refund it in Stripe or rebook the client.`,
      );
      return;
    }

    await updateAppointment(appt.id, {
      depositStatus: "paid",
      stripePaymentIntentId: paymentIntentId,
    });
    await createNotification({
      type: "custom",
      recipient: "yessenia",
      clientId: appt.clientId,
      appointmentId: appt.id,
      messageId: null,
      channel: "push",
      body: `Deposit paid for appointment #${appt.id}`,
      status: "sent",
      sentAt: new Date(),
    });
    // The deposit checkout also saved the card for future use
    // (setup_future_usage) — store the tokenized references.
    const customerId = typeof session.customer === "string" ? session.customer : null;
    if (paymentIntentId) {
      const { getPaymentIntentPaymentMethod } = await import("./integrations/stripe");
      const pmId = await getPaymentIntentPaymentMethod(paymentIntentId);
      if (pmId) {
        await saveCardOnClient(appt.clientId, customerId, pmId).catch(() => undefined);
      }
    }

    // The client's confirmation was deferred until the deposit cleared.
    await sendAppointmentConfirmation(appt.id);
    // Deposit gate satisfied — confirm if intake is also satisfied.
    await maybeConfirmAppointment(appt.id);
  } else if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const session = event.data.object as any;
    const apptId = Number(session.metadata?.appointmentId) || 0;
    const appt = apptId
      ? await getAppointmentById(apptId)
      : await getAppointmentByCheckoutSession(session.id);
    if (!appt || appt.depositStatus === "paid") return;
    // Only the link currently attached to the visit may change it: an older,
    // replaced link expiring must not mark a newer pending link as failed.
    if (appt.stripeCheckoutSessionId && appt.stripeCheckoutSessionId !== session.id) return;

    // Public web booking hold (31-minute session): release the slot by
    // cancelling the still-unpaid booking. Owner/agent-created appointments
    // never carry this tag and are never auto-cancelled.
    if (session.metadata?.hold === "web_booking") {
      const { releaseUnpaidCheckoutHold } = await import("./db");
      const released = await releaseUnpaidCheckoutHold(appt.id, session.id);
      if (released) await afterUnpaidHoldReleased(released);
      return;
    }

    if (appt.depositStatus === "pending") {
      await updateAppointment(appt.id, { depositStatus: "failed" });
    }
  }
}

/** Owner-facing alert for money that needs a human decision (never automatic refunds). */
async function raisePaymentReconciliation(
  appt: { id: number; clientId: number },
  body: string,
): Promise<void> {
  console.warn(`[Stripe] Reconciliation needed: ${body}`);
  await createNotification({
    type: "custom",
    recipient: "yessenia",
    clientId: appt.clientId,
    appointmentId: appt.id,
    messageId: null,
    channel: "push",
    body,
    status: "sent",
    sentAt: new Date(),
  });
  await notifyOwner({ title: "⚠️ Payment needs review", content: body }).catch(() => undefined);
}

/**
 * After an unpaid web booking hold is released: remove the calendar mirror made
 * at booking so the time shows free everywhere, and tell the owner (who was
 * already told about the new booking). The client is not messaged; they never
 * finished booking.
 */
async function afterUnpaidHoldReleased(appt: {
  id: number;
  clientId: number;
  serviceType: string;
  startTime: Date;
  googleEventId: string | null;
}): Promise<void> {
  if (appt.googleEventId) {
    try {
      const settings = await getBusinessSettings();
      const { isCalendarConfigured, cancelCalendarEvent } = await import("./integrations/googleCalendar");
      if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
        await cancelCalendarEvent(settings.googleRefreshToken ?? null, settings.googleCalendarId ?? null, appt.googleEventId);
      }
    } catch (err) {
      console.warn("[Stripe] Calendar cleanup after a released hold failed:", err);
    }
  }
  const { formatCentralDate, formatCentralTime } = await import("./_core/time");
  const client = await getClientById(appt.clientId).catch(() => undefined);
  const when = `${formatCentralDate(appt.startTime)} at ${formatCentralTime(appt.startTime)}`;
  const body =
    `Unpaid online booking released: ${client?.name ?? "client"}, ${appt.serviceType} on ${when}. ` +
    `Checkout expired without payment, so the time is open again.`;
  await createNotification({
    type: "custom",
    recipient: "yessenia",
    clientId: appt.clientId,
    appointmentId: appt.id,
    messageId: null,
    channel: "push",
    body,
    status: "sent",
    sentAt: new Date(),
  });
  await notifyOwner({ title: "🕓 Unpaid booking released", content: body }).catch(() => undefined);
}

// ─── Register all webhook routes ──────────────────────────────────────────────

export function registerWebhooks(app: Express): void {

  // ── Twilio inbound SMS ────────────────────────────────────────────────────

  app.post("/api/webhooks/twilio/inbound", async (req: Request, res: Response) => {
    try {
      // Validate Twilio signature in production
      if (process.env.NODE_ENV === "production" && isTwilioConfigured()) {
        const signature = (req.headers["x-twilio-signature"] as string) ?? "";
        const url = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
        const valid = validateTwilioSignature(url, req.body as Record<string, string>, signature);
        if (!valid) {
          // The exact URL matters: Twilio signs the URL it was configured
          // with, so a trailing slash / http-vs-https / different host all
          // break validation. Log what WE computed to compare at a glance.
          console.warn(
            `[Twilio] Invalid signature — rejecting webhook. Computed url="${url}" signaturePresent=${Boolean(
              signature
            )} bodyKeys=${Object.keys(req.body ?? {}).join(",") || "(empty)"}`
          );
          return res.status(403).send("Forbidden");
        }
      }

      const payload = parseInboundSms(req.body as Record<string, string>);
      if (!payload.from || !payload.body) {
        console.warn(
          `[Twilio] Inbound missing From/Body — content-type=${req.headers["content-type"]} bodyKeys=${Object.keys(
            req.body ?? {}
          ).join(",") || "(empty)"}`
        );
        return res.status(400).send("Missing From or Body");
      }

      console.log(`[Twilio] Inbound SMS from ${payload.from}: "${payload.body.slice(0, 80)}"`);

      const clientId = await upsertClientByPhone(payload.from);

      // Handle opt-out / opt-in keywords (app-side, in addition to Twilio's
      // carrier-level handling). This legacy app keyword list is narrower than
      // Twilio's defaults (which include CANCEL for long codes). Do not instruct
      // clients to cancel visits by SMS; use Account/Contact. Handling unchanged.
      const lowerBody = payload.body.trim().toLowerCase();
      const OPT_OUT_WORDS = ["stop", "stopall", "unsubscribe", "quit"];
      const OPT_IN_WORDS = ["start", "unstop"];
      if (OPT_OUT_WORDS.includes(lowerBody)) {
        await updateClient(clientId, { status: "blocked", smsOptOutAt: new Date(), smsConsent: false });
        res.set("Content-Type", "text/xml");
        return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
      }
      if (OPT_IN_WORDS.includes(lowerBody)) {
        await updateClient(clientId, {
          status: "active",
          smsOptOutAt: null,
          smsConsent: true,
          smsConsentAt: new Date(),
        });
        res.set("Content-Type", "text/xml");
        return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
      }

      // Run the AI pipeline (async — respond to Twilio immediately)
      ingestAndProcess({ clientId, body: payload.body, channel: "sms" }).catch((err) =>
        console.error("[Twilio] Pipeline error:", err)
      );

      // Respond with empty TwiML to acknowledge receipt
      res.set("Content-Type", "text/xml");
      return res.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
    } catch (err) {
      console.error("[Twilio] Webhook error:", err);
      return res.status(500).send("Internal Server Error");
    }
  });

  // ── Twilio delivery status callback ───────────────────────────────────────

  app.post("/api/webhooks/twilio/status", async (req: Request, res: Response) => {
    try {
      // Validate against the exact URL Twilio called (PUBLIC_BASE_URL-based),
      // which avoids proxy/protocol mismatches behind Railway.
      if (process.env.NODE_ENV === "production" && isTwilioConfigured()) {
        const signature = (req.headers["x-twilio-signature"] as string) ?? "";
        const url = getStatusCallbackUrl() ?? `${req.protocol}://${req.get("host")}${req.originalUrl}`;
        if (!validateTwilioSignature(url, req.body as Record<string, string>, signature)) {
          console.warn("[Twilio] Invalid status-callback signature — rejecting");
          return res.status(403).send("Forbidden");
        }
      }

      const payload = parseStatusCallback(req.body as Record<string, string>);
      if (!payload.messageSid) return res.status(400).send("Missing MessageSid");

      const updated = await updateNotificationByTwilioSid(payload.messageSid, {
        deliveryStatus: payload.messageStatus,
        ...(isFailedStatus(payload.messageStatus) ? { status: "failed" as const } : {}),
      });

      if (isFailedStatus(payload.messageStatus)) {
        console.warn(
          `[Twilio] Message ${payload.messageSid} ${payload.messageStatus} (errorCode=${payload.errorCode ?? "n/a"})`
        );
        await notifyOwner({
          title: `⚠️ SMS ${payload.messageStatus}`,
          content:
            `A text to ${payload.to || "a client"} was ${payload.messageStatus}` +
            (payload.errorCode ? ` (Twilio error ${payload.errorCode})` : "") +
            (updated?.body ? `\n\nMessage: "${updated.body.slice(0, 120)}"` : ""),
        });
      }

      return res.status(204).send();
    } catch (err) {
      console.error("[Twilio] Status callback error:", err);
      return res.status(200).send("OK");
    }
  });

  registerGmailRoutes(app, async email => {
    const clientId = await upsertClientByEmail(email.fromEmail, email.fromName);
    await ingestAndProcess({ clientId, body: email.body || `[Subject: ${email.subject}]`, channel: "email", emailThreadId: email.threadId });
  });

  // ── Stripe deposit webhook ────────────────────────────────────────────────

  app.post("/api/webhooks/stripe", async (req: Request, res: Response) => {
    const { constructWebhookEvent, isStripeConfigured, isEventForConfiguredAccount } = await import("./integrations/stripe");
    if (!isStripeConfigured()) return res.status(503).send("Stripe not configured");

    const signature = (req.headers["stripe-signature"] as string) ?? "";
    const event = constructWebhookEvent(req.body as Buffer, signature);
    if (!event) return res.status(400).send("Invalid signature");

    // Connect readiness: act only on events for this deployment's account.
    // Others are acknowledged (so Stripe stops retrying) and ignored.
    if (!isEventForConfiguredAccount(event)) {
      console.warn(`[Stripe] Ignoring ${event.type} ${event.id} for another account (${event.account ?? event.context ?? "platform"})`);
      return res.status(200).json({ received: true, ignored: true });
    }

    try {
      await handleStripeEvent(event);
      return res.status(200).json({ received: true });
    } catch (err) {
      console.error("[Stripe] Webhook error:", err);
      return res.status(500).send("error");
    }
  });

  console.log("[Webhooks] Registered: Twilio SMS + status, Gmail push, Gmail OAuth, Stripe");
}

// ─── Notification helpers (called from tRPC routers) ─────────────────────────

/**
 * Sends an appointment confirmation via SMS and/or email.
 * Called after a new appointment is created.
 */
/** Absolute site URL for links in messages: PUBLIC_BASE_URL, else Railway's injected domain. */
function getPublicBaseUrl(): string | null {
  const explicit = process.env.PUBLIC_BASE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN;
  return railway ? `https://${railway}` : null;
}

export async function sendAppointmentConfirmation(appointmentId: number): Promise<void> {
  const { getAppointmentById } = await import("./db");
  const appt = await getAppointmentById(appointmentId);
  if (!appt || !["scheduled", "confirmed"].includes(appt.status)) return;
  const confirmationState = appt.status === "confirmed" ? "confirmed" : "saved";

  const client = await getClientById(appt.clientId);
  if (!client) return;

  const settings = await getBusinessSettings();
  const businessName = settings?.businessName ?? "Your massage therapist";
  const businessPhone = settings?.phone ?? null;
  const cancellationPolicy = settings?.cancellationPolicy ?? undefined;

  // If the client still has consent/intake forms to sign, include a signing
  // link so the waiver is completed before the visit. Needs PUBLIC_BASE_URL
  // for an absolute URL; silently skipped otherwise.
  let intakeUrl: string | null = null;
  try {
    const base = getPublicBaseUrl();
    if (base) {
      const { listIntakeTemplates, hasClientCompletedTemplate, createIntakeToken } = await import("./db");
      const templates = await listIntakeTemplates(true);
      if (templates.length > 0) {
        const done = await Promise.all(
          templates.map((t) => hasClientCompletedTemplate(client.id, t.id))
        );
        if (done.some((d) => !d)) {
          const token = randomUUID().replace(/-/g, "");
          await createIntakeToken({
            token,
            clientId: client.id,
            appointmentId,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          });
          intakeUrl = `${base}/intake/${token}`;
        }
      }
    }
  } catch (err) {
    console.warn("[Confirmation] intake link skipped:", err);
  }

  // Payment link (stripe mode only): when Stripe is live and this appointment
  // hasn't been paid, ask for the booking deposit — the Stripe webhook confirms
  // the booking when it completes. The rest is invoiced after the visit
  // (visitBalance.ts). These links use Stripe's 24-hour default and are never
  // auto-cancelled on expiry (only public web-booking holds are).
  const paymentMode = settings?.paymentMode ?? "zelle";
  let payUrl: string | null = null;
  try {
    const { isStripeConfigured: stripeReady, createDepositCheckoutSession, getBookingDepositCents } = await import(
      "./integrations/stripe"
    );
    const base = getPublicBaseUrl();
    if (paymentMode === "stripe" && !appt.clientPackageId && stripeReady() && base && appt.depositStatus !== "paid") {
      let totalCents = Math.round((appt.price ?? 0) * 100);
      if (totalCents <= 0) {
        const { priceSelectionCents } = await import("./pricing");
        totalCents =
          priceSelectionCents(
            ((settings?.services ?? []) as Array<{ name: string; durationMinutes: number; price: number }>),
            appt.serviceType,
          ) ?? 0;
      }
      const amountCents = getBookingDepositCents(totalCents);
      if (amountCents > 0) {
        const session = await createDepositCheckoutSession({
          appointmentId,
          amountCents,
          serviceName: appt.serviceType,
          clientEmail: client.email ?? undefined,
          successUrl: `${base}/book?deposit=success`,
          cancelUrl: `${base}/book?deposit=cancelled`,
        });
        if (session) {
          await updateAppointment(appointmentId, {
            depositAmountCents: amountCents,
            depositStatus: "pending",
            stripeCheckoutSessionId: session.sessionId,
          });
          payUrl = session.url;
        }
      }
    }
  } catch (err) {
    console.warn("[Confirmation] payment link skipped:", err);
  }

  // Zelle-mode payment instructions (no online charge — payment at the visit).
  const publicBase = getPublicBaseUrl();
  const priceTag = appt.price != null && appt.price > 0 ? ` ($${appt.price})` : "";
  let zelleSmsLine = "";
  let zelleTextBlock = "";
  let zelleHtmlBlock = "";
  if (paymentMode === "zelle" && !appt.clientPackageId && appt.depositStatus !== "paid") {
    zelleSmsLine = publicBase
      ? ` Payment${priceTag} is by Zelle at your visit — save the QR & details here: ${publicBase}/pay.`
      : ` Payment${priceTag} is by Zelle at your visit — send to ${ZELLE.phone} (${ZELLE.recipientName}).`;
    zelleTextBlock =
      `\n\nPayment${priceTag} is by Zelle at your visit — send to ${ZELLE.phone} (${ZELLE.recipientName}).` +
      (publicBase ? `\nSave the QR code & details: ${publicBase}/pay` : "");
    zelleHtmlBlock =
      `<p style="font-size: 0.9em;">Payment${priceTag} is by Zelle at your visit — send to ${ZELLE.phone} (${ZELLE.recipientName}).` +
      (publicBase ? ` <a href="${publicBase}/pay">Save the QR &amp; details</a>.` : "") +
      `</p>` +
      (publicBase
        ? `<p><img src="${publicBase}${ZELLE.qrPath}" width="180" alt="Zelle QR code" /></p>`
        : "");
  }

  // SMS confirmation
  if (client.phone && isTwilioConfigured() && canSendSmsTo(client) && (client.channel === "sms" || client.channel === "both")) {
    const smsBody =
      buildConfirmationSms(client.name, appt.serviceType, appt.startTime, businessName, cancellationPolicy, confirmationState, publicBase) +
      (payUrl ? ` Your time is held — pay the booking deposit to lock it in: ${payUrl} The rest is due after your visit.` : "") +
      (appt.clientPackageId ? " This session is covered by your package." : appt.depositStatus === "paid" ? " Payment is already recorded for this visit." : "") +
      zelleSmsLine +
      (intakeUrl ? ` Please complete your intake & consent forms before your visit: ${intakeUrl}` : "");
    const result = await sendSms(client.phone, smsBody);
    if (result.success) {
      await updateAppointment(appointmentId, { confirmationSentAt: new Date() });
      await createNotification({
        type: "confirmation",
        recipient: "client",
        clientId: client.id,
        appointmentId,
        messageId: null,
        channel: "sms",
        body: smsBody,
        status: "sent",
        sentAt: new Date(),
        twilioSid: result.sid ?? null,
        deliveryStatus: "queued",
      });
    }
  }

  // Email confirmation — Resend is the primary email channel; Gmail is a
  // deferred fallback only used if a refresh token happens to be present.
  if (client.email && (client.channel === "email" || client.channel === "both")) {
    const built = buildConfirmationEmail(
      client.name,
      appt.serviceType,
      appt.startTime,
      appt.durationMinutes,
      appt.price ?? null,
      businessName,
      businessPhone,
      cancellationPolicy,
      confirmationState
    );
    const subject = built.subject;
    const body =
      built.body +
      (appt.clientPackageId ? "\n\nThis session is covered by your package. No separate session payment is requested." : appt.depositStatus === "paid" ? "\n\nPayment is already recorded for this visit." : "") +
      (payUrl ? `\n\nYour time is held — pay the booking deposit to lock it in:\n${payUrl}\nThe rest is due after your visit.` : "") +
      zelleTextBlock +
      (intakeUrl ? `\n\nPlease complete your intake & consent forms before your visit:\n${intakeUrl}` : "");
    const htmlBody =
      built.htmlBody +
      (appt.clientPackageId ? "<p>This session is covered by your package. No separate session payment is requested.</p>" : appt.depositStatus === "paid" ? "<p>Payment is already recorded for this visit.</p>" : "") +
      (payUrl
        ? `<p style="font-size: 0.9em;">Your time is held — <a href="${payUrl}">pay the booking deposit</a> to lock it in. The rest is due after your visit.</p>`
        : "") +
      zelleHtmlBlock +
      (intakeUrl
        ? `<p style="font-size: 0.9em;">Please <a href="${intakeUrl}">complete your intake &amp; consent forms</a> before your visit.</p>`
        : "");
    let sent = false;
    if (isResendConfigured()) {
      const result = await sendResendEmail({ to: client.email, subject, text: body, html: htmlBody });
      sent = result.success;
    } else if (settings?.googleRefreshToken) {
      const result = await sendEmail({ to: client.email, subject, body, htmlBody, refreshToken: settings.googleRefreshToken });
      sent = result.success;
    }
    if (sent) {
      await updateAppointment(appointmentId, { confirmationSentAt: new Date() });
      await createNotification({
        type: "confirmation",
        recipient: "client",
        clientId: client.id,
        appointmentId,
        messageId: null,
        channel: "email",
        body,
        status: "sent",
        sentAt: new Date(),
      });
    }
  }
}

/**
 * Tells the client their appointment was cancelled or moved by the business.
 * Called from the admin update path — a cancellation or reschedule the owner
 * makes on the dashboard shouldn't be something the client finds out about at
 * the front door. Same channel gates as confirmations.
 */
export async function sendAppointmentChangeNotice(
  appointmentId: number,
  kind: "cancelled" | "rescheduled",
  opts?: { previousStart?: Date },
): Promise<void> {
  const { formatCentralDate, formatCentralTime } = await import("./_core/time");
  const appt = await getAppointmentById(appointmentId);
  if (!appt) return;
  const client = await getClientById(appt.clientId);
  if (!client) return;
  const settings = await getBusinessSettings();
  const businessName = settings?.businessName ?? "Yessie's Bodywork";
  const dateStr = formatCentralDate(appt.startTime);
  const timeStr = formatCentralTime(appt.startTime);
  const base = getPublicBaseUrl();

  let smsBody: string;
  let subject: string;
  if (kind === "cancelled") {
    smsBody =
      `Hi ${client.name}, your ${appt.serviceType} on ${dateStr} at ${timeStr} with ${businessName} has been cancelled. ` +
      (base ? `You can grab a new time anytime: ${base}/book` : "Reply here anytime to rebook.");
    subject = `Your appointment on ${dateStr} has been cancelled`;
  } else {
    const prev = opts?.previousStart;
    const prevStr = prev ? `${formatCentralDate(prev)} at ${formatCentralTime(prev)}` : null;
    smsBody =
      `Hi ${client.name}, your ${appt.serviceType} with ${businessName}` +
      (prevStr ? ` (was ${prevStr})` : "") +
      ` has been moved to ${dateStr} at ${timeStr}. Reply here if that doesn't work for you.`;
    subject = `Your appointment has moved to ${dateStr} at ${timeStr}`;
  }

  if (client.phone && isTwilioConfigured() && canSendSmsTo(client) && (client.channel === "sms" || client.channel === "both")) {
    const result = await sendSms(client.phone, smsBody);
    if (result.success) {
      await createNotification({
        type: "custom",
        recipient: "client",
        clientId: client.id,
        appointmentId,
        messageId: null,
        channel: "sms",
        body: smsBody,
        status: "sent",
        sentAt: new Date(),
        twilioSid: result.sid ?? null,
        deliveryStatus: "queued",
      });
    }
  }

  if (client.email && (client.channel === "email" || client.channel === "both")) {
    let sent = false;
    if (isResendConfigured()) {
      const result = await sendResendEmail({ to: client.email, subject, text: smsBody });
      sent = result.success;
    } else if (settings?.googleRefreshToken) {
      const result = await sendEmail({ to: client.email, subject, body: smsBody, refreshToken: settings.googleRefreshToken });
      sent = result.success;
    }
    if (sent) {
      await createNotification({
        type: "custom",
        recipient: "client",
        clientId: client.id,
        appointmentId,
        messageId: null,
        channel: "email",
        body: smsBody,
        status: "sent",
        sentAt: new Date(),
      });
    }
  }
}

/**
 * Tells the client their balance after a visit is ready to pay online, with an
 * optional tip, from their Account page. Same channel gates as confirmations.
 * Returns how many channels accepted the message (0 = nothing was sent).
 */
export async function sendBalanceRequest(invoiceId: number): Promise<number> {
  // Completion creates an Account balance even while automated outreach is held.
  if (!automaticMessagesEnabled()) return 0;
  const { getInvoiceById } = await import("./db");
  const { formatCentralDate } = await import("./_core/time");
  const invoice = await getInvoiceById(invoiceId);
  if (!invoice || (invoice.status !== "sent" && invoice.status !== "overdue")) return 0;
  const client = await getClientById(invoice.clientId);
  if (!client) return 0;
  const base = getPublicBaseUrl();
  if (!base) {
    console.warn(`[Balance] No public base URL — balance request for invoice ${invoice.invoiceNumber} not sent`);
    return 0;
  }
  const appt = invoice.appointmentId ? await getAppointmentById(invoice.appointmentId) : undefined;
  const settings = await getBusinessSettings();
  const businessName = settings?.businessName ?? "Yessie's Bodywork";
  const amount = `$${invoice.total.toFixed(2)}`;
  const visit = appt ? `your ${appt.serviceType}` : "your visit";
  const link = `${base}/account?pay=balance`;
  const smsBody =
    `Hi ${client.name}, thanks for coming in to ${businessName}! The remaining balance for ${visit} is ${amount}. ` +
    `You can pay it and add an optional tip here: ${link}`;
  const subject = appt
    ? `Your balance for ${appt.serviceType} on ${formatCentralDate(appt.startTime)}`
    : `Your balance with ${businessName}`;

  let sent = 0;
  if (client.phone && isTwilioConfigured() && canSendSmsTo(client) && (client.channel === "sms" || client.channel === "both")) {
    const result = await sendSms(client.phone, smsBody);
    if (result.success) {
      sent++;
      await createNotification({
        type: "custom",
        recipient: "client",
        clientId: client.id,
        appointmentId: invoice.appointmentId ?? null,
        messageId: null,
        channel: "sms",
        body: smsBody,
        status: "sent",
        sentAt: new Date(),
        twilioSid: result.sid ?? null,
        deliveryStatus: "queued",
      });
    }
  }

  if (client.email && (client.channel === "email" || client.channel === "both")) {
    let ok = false;
    if (isResendConfigured()) {
      ok = (await sendResendEmail({ to: client.email, subject, text: smsBody })).success;
    } else if (settings?.googleRefreshToken) {
      ok = (await sendEmail({ to: client.email, subject, body: smsBody, refreshToken: settings.googleRefreshToken })).success;
    }
    if (ok) {
      sent++;
      await createNotification({
        type: "custom",
        recipient: "client",
        clientId: client.id,
        appointmentId: invoice.appointmentId ?? null,
        messageId: null,
        channel: "email",
        body: smsBody,
        status: "sent",
        sentAt: new Date(),
      });
    }
  }
  return sent;
}

/**
 * Sends appointment reminders for all appointments starting in the next 25 hours
 * that haven't had a reminder sent yet.
 * Call this from a scheduled job or on server startup.
 */
export async function sendPendingReminders(): Promise<void> {
  const now = new Date();

  // Quiet hours: don't send scheduled reminders outside 8am–9pm Central. The
  // hourly scheduler will pick these up again once the window opens.
  if (isQuietHours(now)) {
    console.log("[Reminders] Quiet hours (Central) — skipping this pass");
    return;
  }

  // Wide catch-up window (1h–26h out) instead of a razor-thin 23–25h slice:
  // anything missed while quiet hours suppressed a pass is picked up by the
  // next daytime run. Idempotency: reminderSentAt is only set on a successful
  // send and checked below, so reruns never double-text and transient send
  // failures retry on the next hourly pass.
  const windowStart = new Date(now.getTime() + 1 * 60 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 26 * 60 * 60 * 1000);

  const { listAppointments, isAppointmentReminderCurrent, markAppointmentReminderSent } = await import("./db");
  const upcoming = await listAppointments({ from: windowStart, to: windowEnd });

  const settings = await getBusinessSettings();
  const businessName = settings?.businessName ?? "Your massage therapist";
  const businessPhone = settings?.phone ?? null;
  const cancellationPolicy = settings?.cancellationPolicy ?? undefined;

  const zelleActive = (settings?.paymentMode ?? "zelle") === "zelle";
  const reminderBase = getPublicBaseUrl();

  for (const appt of upcoming) {
    if (appt.reminderSentAt) continue; // Already sent
    if (appt.status === "cancelled" || appt.status === "no_show") continue;

    const client = await getClientById(appt.clientId);
    if (!client) continue;

    // In Zelle mode the day-before reminder doubles as the bring-payment
    // nudge — the booking itself carried no upfront payment ask.
    const zelleTail =
      zelleActive && appt.price != null && appt.price > 0
        ? ` Friendly reminder: payment ($${appt.price}) is by Zelle at your visit — ${ZELLE.phone}${reminderBase ? `, or save the code: ${reminderBase}/pay` : ""}.`
        : "";

    // SMS reminder
    if (client.phone && isTwilioConfigured() && canSendSmsTo(client) && (client.channel === "sms" || client.channel === "both")) {
      const smsBody =
        buildReminderSms(client.name, appt.serviceType, appt.startTime, businessName, cancellationPolicy, reminderBase) + zelleTail;
      if (!await isAppointmentReminderCurrent(appt)) continue;
      const result = await sendSms(client.phone, smsBody);
      if (result.success) {
        await markAppointmentReminderSent(appt, new Date());
        // Even a stale send was accepted: retain its actual old-slot body below.
        // A failed comparison must not mark the moved appointment or imply recall.
        await createNotification({
          type: "reminder",
          recipient: "client",
          clientId: client.id,
          appointmentId: appt.id,
          messageId: null,
          channel: "sms",
          body: smsBody,
          status: "sent",
          sentAt: new Date(),
          twilioSid: result.sid ?? null,
          deliveryStatus: "queued",
        });
      }
    }

    // Email reminder — Resend primary; Gmail deferred fallback.
    if (client.email && (client.channel === "email" || client.channel === "both")) {
      const built = buildReminderEmail(
        client.name,
        appt.serviceType,
        appt.startTime,
        appt.durationMinutes,
        businessName,
        businessPhone,
        cancellationPolicy
      );
      const subject = built.subject;
      const body = built.body + (zelleTail ? `\n\n${zelleTail.trim()}` : "");
      const htmlBody =
        built.htmlBody + (zelleTail ? `<p style="font-size: 0.9em;">${zelleTail.trim()}</p>` : "");
      // The SMS marker does not block same-pass email, but a changed slot does.
      if (!await isAppointmentReminderCurrent(appt)) continue;
      let sent = false;
      if (isResendConfigured()) {
        const result = await sendResendEmail({ to: client.email, subject, text: body, html: htmlBody });
        sent = result.success;
      } else if (settings?.googleRefreshToken) {
        const result = await sendEmail({ to: client.email, subject, body, htmlBody, refreshToken: settings.googleRefreshToken });
        sent = result.success;
      }
      if (sent) {
        await markAppointmentReminderSent(appt, new Date());
        await createNotification({
          type: "reminder",
          recipient: "client",
          clientId: client.id,
          appointmentId: appt.id,
          messageId: null,
          channel: "email",
          body,
          status: "sent",
          sentAt: new Date(),
        });
      }
    }
  }
}

// Helper re-export so webhooks.ts doesn't need to re-import from db
async function updateAppointment(id: number, data: Record<string, unknown>) {
  const { updateAppointment: ua } = await import("./db");
  return ua(id, data as any);
}

// ─── Daily 8am digest ─────────────────────────────────────────────────────────

/**
 * Once per Central day, at the 8am hour, text Yessenia the day ahead: today's
 * schedule, hand_offs awaiting review, and yesterday's failed sends. The
 * hourly scheduler calls this every pass; the hour check + a notification_log
 * lookback make it fire exactly once per day, surviving restarts.
 */
export async function maybeSendDailyDigest(now: Date = new Date()): Promise<boolean> {
  try {
    const { centralHour, centralDateKey, centralWallClock, formatCentralTime } =
      await import("./_core/time");
    if (centralHour(now) !== 8) return false;

    const [y, m, d] = centralDateKey(now).split("-").map(Number);
    const dayStart = centralWallClock(y, m, d, 0, 0);
    const dayEnd = centralWallClock(y, m, d, 23, 59, 59, 999);
    const yesterdayStart = new Date(dayStart.getTime() - 24 * 60 * 60 * 1000);

    // Already sent today? (survives restarts — checked against the DB log)
    const { listNotifications, listAppointments, listMessages, listFailedNotificationsBetween, getClientById: gcb } =
      await import("./db");
    const recent = await listNotifications(100);
    const alreadySent = recent.some(
      (n) => n.body.startsWith("Daily digest") && n.createdAt >= dayStart
    );
    if (alreadySent) return false;

    const todays = (await listAppointments({ from: dayStart, to: dayEnd }))
      .filter((a) => a.status !== "cancelled" && a.status !== "no_show");
    const pendingReview = await listMessages({ status: "pending_review" });
    const failures = await listFailedNotificationsBetween(yesterdayStart, dayStart);

    const lines: string[] = [];
    if (todays.length === 0) {
      lines.push("No appointments today.");
    } else {
      const listed = await Promise.all(
        todays.slice(0, 5).map(async (a) => {
          const c = await gcb(a.clientId);
          const first = (c?.name ?? "client").split(" ")[0];
          return `${formatCentralTime(a.startTime)} ${first} (${a.serviceType})`;
        })
      );
      lines.push(
        `${todays.length} appt${todays.length === 1 ? "" : "s"}: ${listed.join(", ")}${todays.length > 5 ? ", …" : ""}`
      );
    }
    // Zelle mode: tell her what she should collect across today's visits.
    const digestSettings = await getBusinessSettings();
    if ((digestSettings?.paymentMode ?? "zelle") === "zelle" && todays.length > 0) {
      const expected = todays.reduce((n, a) => n + (a.price ?? 0), 0);
      if (expected > 0) lines.push(`Expected by Zelle today: $${Math.round(expected)}.`);
    }
    lines.push(
      pendingReview.length > 0
        ? `${pendingReview.length} message${pendingReview.length === 1 ? "" : "s"} awaiting your review.`
        : "Inbox clear."
    );
    if (failures.length > 0) {
      lines.push(`⚠️ ${failures.length} failed send${failures.length === 1 ? "" : "s"} yesterday — check the dashboard.`);
    }

    const body = `Daily digest — ${lines.join(" ")}`;
    await alertOwnerSms(body);
    await notifyOwner({ title: "☀️ Daily digest", content: lines.join("\n") });
    // alertOwnerSms logs an SMS entry only when Twilio is live; this row is the
    // idempotency marker, so write it unconditionally.
    await createNotification({
      type: "custom",
      recipient: "yessenia",
      clientId: null,
      messageId: null,
      appointmentId: null,
      channel: "push",
      body,
      status: "sent",
      sentAt: new Date(),
    });
    console.log("[Digest] sent");
    return true;
  } catch (err) {
    console.error("[Digest] failed:", err);
    return false;
  }
}

// ─── Win-back reminders for lapsed clients ────────────────────────────────────

const REBOOK_RESEND_COOLDOWN_DAYS = 60; // never nag the same client more often
const REBOOK_MAX_PER_DAY = 10;

/**
 * Gentle "time for another session?" nudge to lapsed clients. OFF by default
 * (Settings toggle) because it is promotional rather than transactional; only
 * clients with affirmative SMS consent (and no opt-out) are ever texted.
 * Runs during the 10am Central hour; per-client lastRebookReminderAt plus a
 * 60-day cooldown keep it duplicate-free across restarts.
 */
export async function sendRebookReminders(now: Date = new Date()): Promise<number> {
  try {
    const settings = await getBusinessSettings();
    if (!settings?.rebookRemindersEnabled) return 0;

    const { centralHour } = await import("./_core/time");
    if (centralHour(now) !== 10) return 0;

    const { listClients: lc, listAppointments } = await import("./db");
    const clients = await lc();
    const lapsedCutoff = new Date(
      now.getTime() - (settings.rebookAfterDays ?? 45) * 24 * 60 * 60 * 1000
    );
    const cooldownCutoff = new Date(
      now.getTime() - REBOOK_RESEND_COOLDOWN_DAYS * 24 * 60 * 60 * 1000
    );
    const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? "";
    const businessName = settings.businessName ?? "Yessie's Bodywork";

    let sent = 0;
    for (const client of clients) {
      if (sent >= REBOOK_MAX_PER_DAY) break;
      if (client.status !== "active") continue;
      if (!client.smsConsent || !canSendSmsTo(client)) continue;
      if (client.lastRebookReminderAt && client.lastRebookReminderAt > cooldownCutoff) continue;

      const appts = await listAppointments({ clientId: client.id });
      const completed = appts.filter((a) => a.status === "completed");
      if (completed.length === 0) continue; // never visited — not a win-back
      const lastVisit = completed[completed.length - 1];
      if (lastVisit.startTime > lapsedCutoff) continue; // not lapsed yet
      const hasUpcoming = appts.some(
        (a) =>
          a.startTime > now && (a.status === "scheduled" || a.status === "confirmed")
      );
      if (hasUpcoming) continue;

      const first = client.name.split(" ")[0];
      const body =
        `Hi ${first}! It's been a little while since your last ${lastVisit.serviceType} at ${businessName}. ` +
        `Ready for a reset?` +
        (base ? ` Book anytime: ${base}/book` : " Reply to book.") +
        ` Reply STOP to opt out.`;

      if (client.phone && isTwilioConfigured()) {
        const result = await sendSms(client.phone, body);
        if (result.success) {
          await createNotification({
            type: "custom",
            recipient: "client",
            clientId: client.id,
            messageId: null,
            appointmentId: null,
            channel: "sms",
            body,
            status: "sent",
            sentAt: new Date(),
            twilioSid: result.sid ?? null,
            deliveryStatus: "queued",
          });
          await updateClient(client.id, { lastRebookReminderAt: new Date() });
          sent++;
        }
      }
    }
    if (sent > 0) console.log(`[Rebook] sent ${sent} win-back reminder(s)`);
    return sent;
  } catch (err) {
    console.error("[Rebook] failed:", err);
    return 0;
  }
}

// ─── Hourly DB ↔ Google Calendar reconciliation ──────────────────────────────

// Re-alert only when the mismatch set changes or 6h have passed — an unfixed
// mismatch shouldn't text Yessenia every hour.
let lastReconcileAlert = { signature: "", at: 0 };

/**
 * Detect drift between the appointment book (source of truth) and Google
 * Calendar before it causes a double-book: events deleted/moved on the
 * calendar side, or appointments that never synced. Alerts Yessenia with an
 * aggregate; per the launch plan it alerts rather than silently mutating.
 */
export async function reconcileCalendar(): Promise<void> {
  try {
    const { isCalendarConfigured, getCalendarEvent } = await import("./integrations/googleCalendar");
    const settings = await getBusinessSettings();
    if (!settings || !isCalendarConfigured(settings.googleRefreshToken)) return;

    const { listAppointments } = await import("./db");
    const now = new Date();
    const horizon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const upcoming = (await listAppointments({ from: now, to: horizon }))
      .filter((a) => a.status === "scheduled" || a.status === "confirmed");

    const problems: string[] = [];
    let unsynced = 0;

    for (const appt of upcoming) {
      if (!appt.googleEventId) {
        unsynced++;
        continue;
      }
      const ev = await getCalendarEvent(
        settings.googleRefreshToken ?? null,
        settings.googleCalendarId ?? null,
        appt.googleEventId
      );
      if (ev === null) continue; // transient API error — skip, don't false-alarm
      if (!ev.exists) {
        problems.push(`#${appt.id} ${appt.serviceType}: calendar event missing/cancelled`);
        continue;
      }
      if (ev.start) {
        const drift = Math.abs(new Date(ev.start).getTime() - appt.startTime.getTime());
        if (drift > 60_000) {
          problems.push(`#${appt.id} ${appt.serviceType}: calendar time differs from the book`);
        }
      }
    }
    if (unsynced > 0) {
      problems.push(`${unsynced} upcoming appointment(s) have no calendar event`);
    }

    if (problems.length > 0) {
      const signature = problems.join("|");
      const stale = Date.now() - lastReconcileAlert.at > 6 * 60 * 60 * 1000;
      if (signature === lastReconcileAlert.signature && !stale) return;
      lastReconcileAlert = { signature, at: Date.now() };

      const summary = problems.slice(0, 5).join("; ") + (problems.length > 5 ? "; …" : "");
      console.warn("[Reconcile] mismatches:", summary);
      await notifyOwner({
        title: "⚠️ Calendar out of sync",
        content: problems.join("\n"),
      });
      await alertOwnerSms(`Yessie AI: calendar out of sync — ${summary}. The appointment book is correct; fix the calendar side.`);
    } else {
      lastReconcileAlert = { signature: "", at: 0 };
    }
  } catch (err) {
    console.error("[Reconcile] failed:", err);
  }
}
