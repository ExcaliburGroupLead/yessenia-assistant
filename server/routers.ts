import { COOKIE_NAME, ZELLE } from "@shared/const";
import { randomUUID } from "crypto";
import { normalizePhone } from "./phone";
import { validateIntakeResponses } from "./intakeValidation";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import type { Appointment } from "../drizzle/schema";
import { notifyOwner } from "./_core/notification";
import { z } from "zod";
import {
  listClients,
  getClientById,
  createClient,
  updateClient,
  canSendSmsTo,
  getClientNotes,
  addClientNote,
  appendClientMessage,
  listMessages,
  getMessageById,
  createMessage,
  updateMessage,
  getClientThread,
  getInboxMessages,
  listAppointments,
  getAppointmentById,
  createAppointment,
  createAppointmentChecked,
  SlotTakenError,
  updateAppointment,
  getBusinessSettings,
  upsertBusinessSettings,
  listNotifications,
  createNotification,
  createAuditLog,
  listAuditLog,
  ensureUserClientLink,
  getAnalyticsMetrics,
  findClientByEmailOrPhone,
  listIntakeTemplates,
  getIntakeTemplate,
  createIntakeTemplate,
  updateIntakeTemplate,
  deleteIntakeTemplate,
  listClientSubmissions,
  createIntakeSubmission,
  hasClientCompletedTemplate,
  createIntakeToken,
  getIntakeToken,
  markIntakeTokenUsed,
  listReviews,
  getReviewByToken,
  createReview,
  updateReview,
  getReviewStats,
  listReferrals,
  createReferral,
  updateReferral,
  getReferralByCode,
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  getExpenseStats,
  listInvoices,
  createInvoice,
  updateInvoice,
  getNextInvoiceNumber,
  listCampaigns,
  createCampaign,
  updateCampaign,
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  listOrders,
  listOrdersByClient,
  updateOrder,
  createWaitlistEntry,
  getWaitlistEntry,
  updateWaitlistEntry,
  listWaitlistEntries,
  listWaitlistByClient,
  markWaitlistBooked,
  recordClientCancellation,
  listPackages,
  getPackageById,
  getClientPackageById,
  listClientPackages,
  drawPackageSession,
  returnPackageSession,
  rescheduleAppointmentChecked,
  getUnpaidInvoiceForClient,
  getInvoiceById,
  listReferralsByReferrer,
  getAppointmentsForDate,
  listTimeBlocksForRange,
  createTimeBlock,
  getTimeBlockById,
  updateTimeBlock,
  deleteTimeBlock,
  listBlogPosts,
  getBlogPostBySlug,
  getBlogPostById,
  createBlogPost,
  updateBlogPost,
  deleteBlogPost,
} from "./db";
import { notifyWaitlistForFreedSlot } from "./waitlist";
import { centralDateKey , centralWeekday, centralHour } from "./_core/time";
import { processMessage, buildSystemInfo, buildClientSummary, getEffectiveAgentMode, resolveAction } from "./aiAgent";
import { seedDatabase } from "./seed";
import { syncAppointmentToCalendar, createCalendarEvent, updateCalendarEvent, cancelCalendarEvent, isCalendarConfigured, getCalendarBusyTimes } from "./integrations/googleCalendar";
import { sendAppointmentConfirmation, sendAppointmentChangeNotice, alertOwnerSms, maybeConfirmAppointment } from "./webhooks";
import { computeOpenSlots, centralDateString } from "./aiBooking";
import { resolveSelection, type MenuService } from "./pricing";
import { expandTimeBlocks } from "./timeBlocks";
import { sendCampaignNow } from "./campaigns";
import { generateDaySlots, type DayHours } from "./_core/availability";
import { centralWallClock, formatCentralDate, formatCentralTime } from "./_core/time";

// ─── Auth ─────────────────────────────────────────────────────────────────────
const authRouter = router({
  me: publicProcedure.query((opts) => opts.ctx.user),
  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),
});

// ─── Clients ──────────────────────────────────────────────────────────────────
const clientsRouter = router({
  list: adminProcedure.query(async () => {
    return listClients();
  }),
  deleteClient: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const { deleteClientCascade } = await import("./db");
      const client = await getClientById(input.id);
      if (!client) throw new Error("Client not found");
      await deleteClientCascade(input.id);
      return { success: true };
    }),

  get: adminProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const client = await getClientById(input.id);
    if (!client) throw new Error("Client not found");
    const notes = await getClientNotes(input.id);
    const thread = await getClientThread(input.id);
    const appts = await listAppointments({ clientId: input.id });
    return { client, notes, thread, appointments: appts };
  }),

  create: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        phone: z.string().optional(),
        email: z.string().email().optional(),
        channel: z.enum(["sms", "email", "both"]).default("sms"),
        preferences: z.string().optional(),
        summary: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      return createClient({
        name: input.name,
        phone: normalizePhone(input.phone) || null,
        email: input.email ?? null,
        channel: input.channel,
        status: "active",
        noShowCount: 0,
        rescheduleCount: 0,
        isFlagged: false,
        flagReason: null,
        preferences: input.preferences ?? null,
        summary: input.summary ?? null,
        lastMessages: [],
      });
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().optional(),
        phone: z.string().optional(),
        email: z.string().optional(),
        channel: z.enum(["sms", "email", "both"]).optional(),
        status: z.enum(["active", "blocked", "vip"]).optional(),
        preferences: z.string().optional(),
        summary: z.string().optional(),
        isFlagged: z.boolean().optional(),
        flagReason: z.string().optional(),
        noShowCount: z.number().optional(),
        rescheduleCount: z.number().optional(),
        humanOnly: z.boolean().optional(),
        contraindications: z.string().optional(),
        injuries: z.string().optional(),
        healthNotes: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateClient(id, data as any);
      return { success: true };
    }),

  addNote: adminProcedure
    .input(
      z.object({
        clientId: z.number(),
        note: z.string().min(1),
        createdBy: z.enum(["yessenia", "ai"]).default("yessenia"),
      })
    )
    .mutation(async ({ input }) => {
      await addClientNote(input.clientId, input.note, input.createdBy);
      return { success: true };
    }),

  /**
   * Charge the client's card on file (no-show / late-cancellation fee).
   * Off-session Stripe charge against the saved payment method; a paid
   * invoice records the money trail. $0.50–$500 guardrails.
   */
  chargeFee: adminProcedure
    .input(
      z.object({
        clientId: z.number(),
        amountCents: z.number().int().min(50).max(50_000),
        reason: z.enum(["no_show", "late_cancellation", "other"]),
        note: z.string().max(200).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { isStripeConfigured, chargeSavedCard } = await import("./integrations/stripe");
      if (!isStripeConfigured()) {
        return { success: false, error: "Stripe is not configured" };
      }
      const client = await getClientById(input.clientId);
      if (!client) throw new Error("Client not found");
      if (!client.stripeCustomerId || !client.stripePaymentMethodId) {
        return { success: false, error: "No card on file for this client" };
      }

      const reasonLabel =
        input.reason === "no_show"
          ? "No-show fee"
          : input.reason === "late_cancellation"
            ? "Late cancellation fee"
            : "Fee";
      const description = `${reasonLabel} — ${client.name}${input.note ? ` (${input.note})` : ""}`;

      const result = await chargeSavedCard({
        customerId: client.stripeCustomerId,
        paymentMethodId: client.stripePaymentMethodId,
        amountCents: input.amountCents,
        description,
        metadata: { clientId: String(input.clientId), reason: input.reason },
      });

      if (result.success) {
        // Money trail: a paid invoice visible on the Invoices page.
        const invoiceNumber = await getNextInvoiceNumber();
        const amount = input.amountCents / 100;
        await createInvoice({
          clientId: input.clientId,
          invoiceNumber,
          lineItems: [{ description: reasonLabel, quantity: 1, unitPrice: amount, total: amount }],
          subtotal: amount,
          tax: 0,
          discount: 0,
          total: amount,
          status: "paid",
          stripePaymentIntentId: result.paymentIntentId ?? null,
          paidAt: new Date(),
          notes: input.note ?? null,
        });
        await createNotification({
          type: "custom",
          recipient: "yessenia",
          clientId: input.clientId,
          messageId: null,
          appointmentId: null,
          channel: "push",
          body: `Charged ${client.name} $${amount.toFixed(2)} (${reasonLabel}) — ${invoiceNumber}`,
          status: "sent",
          sentAt: new Date(),
        });
        return { success: true, invoiceNumber, error: null };
      }
      return { success: false, error: result.error ?? "Charge failed" };
    }),
});

// ─── Messages ─────────────────────────────────────────────────────────────────
const messagesRouter = router({
  inbox: adminProcedure
    .input(z.object({ status: z.string().optional() }).optional())
    .query(async ({ input }) => {
      return getInboxMessages();
    }),

  thread: adminProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      return getClientThread(input.clientId);
    }),

  get: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getMessageById(input.id);
    }),

  updateStatus: adminProcedure
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["new", "processing", "ai_replied", "pending_review", "sent", "archived"]),
      })
    )
    .mutation(async ({ input }) => {
      await updateMessage(input.id, { status: input.status });
      return { success: true };
    }),

  sendReply: adminProcedure
    .input(
      z.object({
        clientId: z.number(),
        body: z.string().min(1),
        channel: z.enum(["sms", "email"]).default("sms"),
        originalMessageId: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const client = await getClientById(input.clientId);
      if (!client) throw new Error("Client not found");

      // Actually deliver the reply — this is Yessenia approving/writing a
      // message, so it must reach the client, not just the thread view.
      let delivered = false;
      let deliveryError: string | null = null;
      let twilioSid: string | null = null;

      if (input.channel === "sms") {
        const { sendSms, isTwilioConfigured } = await import("./integrations/twilio");
        if (!client.phone) {
          deliveryError = "Client has no phone number";
        } else if (!canSendSmsTo(client)) {
          deliveryError = "Client has opted out of SMS";
        } else if (!isTwilioConfigured()) {
          deliveryError = "Twilio is not configured";
        } else {
          const { withFirstContactFooter } = await import("./db");
          const smsBody = await withFirstContactFooter(client.id, input.body);
          const result = await sendSms(client.phone, smsBody);
          delivered = result.success;
          twilioSid = result.sid ?? null;
          if (!result.success) deliveryError = result.error ?? "SMS send failed";
        }
      } else {
        if (!client.email) {
          deliveryError = "Client has no email address";
        } else {
          const { isResendConfigured, sendResendEmail } = await import("./integrations/resend");
          const settings = await getBusinessSettings();
          const subject = `Message from ${settings?.businessName ?? "Yessenia's Massage Therapy"}`;
          if (isResendConfigured()) {
            const result = await sendResendEmail({ to: client.email, subject, text: input.body });
            delivered = result.success;
            if (!result.success) deliveryError = result.error ?? "Email send failed";
          } else if (settings?.googleRefreshToken) {
            const { sendEmail } = await import("./integrations/gmail");
            const result = await sendEmail({
              to: client.email,
              subject,
              body: input.body,
              refreshToken: settings.googleRefreshToken,
            });
            delivered = result.success;
            if (!result.success) deliveryError = result.error ?? "Email send failed";
          } else {
            deliveryError = "No email channel configured";
          }
        }
      }

      await createMessage({
        clientId: input.clientId,
        direction: "outbound",
        channel: input.channel,
        body: input.body,
        senderType: "yessenia",
        status: "sent",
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
        sentAt: delivered ? new Date() : null,
      });
      if (input.originalMessageId) {
        await updateMessage(input.originalMessageId, { status: "sent" });
      }
      await appendClientMessage(input.clientId, `[Yessenia]: ${input.body}`);

      if (delivered) {
        await createNotification({
          type: "custom",
          recipient: "client",
          clientId: input.clientId,
          messageId: null,
          appointmentId: null,
          channel: input.channel,
          body: input.body,
          status: "sent",
          sentAt: new Date(),
          twilioSid,
          deliveryStatus: twilioSid ? "queued" : null,
        });
      }

      return { success: true, delivered, deliveryError };
    }),

  ingest: adminProcedure
    .input(
      z.object({
        clientId: z.number(),
        body: z.string().min(1),
        channel: z.enum(["sms", "email"]).default("sms"),
        senderType: z.enum(["client", "yessenia"]).default("client"),
      })
    )
    .mutation(async ({ input }) => {
      // Save inbound message
      const result = await createMessage({
        clientId: input.clientId,
        direction: "inbound",
        channel: input.channel,
        body: input.body,
        senderType: input.senderType,
        status: "processing",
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

      // Update client rolling messages
      await appendClientMessage(input.clientId, `[${input.senderType}]: ${input.body}`);

      // Fetch client context
      const client = await getClientById(input.clientId);
      if (!client) throw new Error("Client not found");

      const settings = await getBusinessSettings();
      const { insertIdOf } = await import("./db");
      const msgId = insertIdOf(result);
      const agentMode = getEffectiveAgentMode(settings?.agentMode);

      // Kill switch: paused → log + hand off without running the LLM.
      if (agentMode === "paused") {
        await updateMessage(msgId, {
          status: "pending_review",
          action: "hand_off",
          reasoning: "Agent paused (kill switch) — routed to Yessenia.",
        });
        await notifyOwner({
          title: `Agent paused — message from ${client.name}`,
          content: `${client.name}: "${input.body.slice(0, 140)}"`,
        });
        await createNotification({
          type: "hand_off_alert",
          recipient: "yessenia",
          clientId: input.clientId,
          messageId: msgId,
          appointmentId: null,
          channel: "push",
          body: `Review needed (agent paused): ${client.name}`,
          status: "sent",
          sentAt: new Date(),
        });
        await createAuditLog({
          clientId: input.clientId,
          messageId: msgId,
          channel: input.channel,
          agentMode,
          input: input.body,
          chosenAction: "hand_off",
          reasoning: "Agent paused (kill switch) — routed to Yessenia.",
        });
        await alertOwnerSms(
          `Yessie AI (paused): ${client.name} sent "${input.body.slice(0, 100)}". Reply from your dashboard.`,
          { clientId: input.clientId, messageId: msgId },
        );
        return { success: true, messageId: msgId, paused: true };
      }

      const systemInfo = buildSystemInfo(
        settings ?? {
          id: 1,
          businessName: "Yessenia's Massage Therapy",
          ownerName: "Yessenia",
          phone: null,
          email: null,
          autoReplyThreshold: 0.85,
          handOffThreshold: 0.65,
          agentMode: "handoff_all",
          businessHours: null,
          services: null,
          cancellationPolicy: "24-hour cancellation notice required.",
          bookingBufferMinutes: 15,
          requireDeposit: true,
          paymentMode: "zelle",
          requireIntakeSigned: true,
          rebookRemindersEnabled: false,
          rebookAfterDays: 45,
          googleCalendarId: null,
          googleRefreshToken: null,
          googleBusinessAccountId: null,
          googleBusinessLocationId: null,
          googlePlaceId: null,
          addOns: null,
          updatedAt: new Date(),
        }
      );

      // Process with AI agent
      const agentOutput = await processMessage({
        message: input.body,
        senderType: input.senderType,
        lastMessages: Array.isArray(client.lastMessages) ? client.lastMessages : [],
        clientSummary: buildClientSummary(client),
        systemInfo,
        clientFlags: {
          noShowCount: client.noShowCount,
          rescheduleCount: client.rescheduleCount,
          isFlagged: client.isFlagged,
          status: client.status,
        },
      });

      // Determine action from the global mode + per-client flags + confidence.
      const autoThreshold = settings?.autoReplyThreshold ?? 0.85;
      const action = resolveAction({
        mode: agentMode,
        modelAction: agentOutput.action,
        confidence: agentOutput.confidence,
        autoThreshold,
        clientFlagged: client.isFlagged,
        clientHumanOnly: client.humanOnly,
      });
      const newStatus = action === "auto" ? "ai_replied" : "pending_review";

      // Update message with AI results
      await updateMessage(msgId, {
        status: newStatus,
        intent: agentOutput.intent as any,
        confidence: agentOutput.confidence,
        action,
        draftReplyToClient: agentOutput.draft_reply_to_client,
        draftReplyToYessenia: agentOutput.draft_reply_to_yessenia,
        reasoning: agentOutput.reasoning,
        calendarAction: agentOutput.calendar_action as any,
        proposedTime: agentOutput.proposed_time ? new Date(agentOutput.proposed_time) : null,
        aiResponse: agentOutput as any,
      });

      // Auto-send if resolved to auto
      if (action === "auto" && agentOutput.draft_reply_to_client) {
        await createMessage({
          clientId: input.clientId,
          direction: "outbound",
          channel: input.channel,
          body: agentOutput.draft_reply_to_client,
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
        });
        await appendClientMessage(input.clientId, `[AI]: ${agentOutput.draft_reply_to_client}`);
      }

      // Notify owner for hand_off
      if (action === "hand_off") {
        const alertBody = agentOutput.draft_reply_to_yessenia ?? `New message from ${client.name} requires your review.`;
        await notifyOwner({
          title: `⚠️ Review Required: ${client.name}`,
          content: alertBody,
        });
        await createNotification({
          type: "hand_off_alert",
          recipient: "yessenia",
          clientId: input.clientId,
          messageId: msgId,
          appointmentId: null,
          channel: "push",
          body: alertBody,
          status: "sent",
          sentAt: new Date(),
        });
        await alertOwnerSms(
          `Yessie AI: review needed — ${client.name} sent "${input.body.slice(0, 100)}".`,
          { clientId: input.clientId, messageId: msgId },
        );
      }

      // Audit the decision.
      await createAuditLog({
        clientId: input.clientId,
        messageId: msgId,
        channel: input.channel,
        agentMode,
        input: input.body,
        intent: agentOutput.intent,
        confidence: agentOutput.confidence,
        modelAction: agentOutput.action,
        chosenAction: action,
        output: action === "auto" ? agentOutput.draft_reply_to_client : null,
        draftToYessenia: agentOutput.draft_reply_to_yessenia ?? null,
        reasoning: agentOutput.reasoning,
        rawResponse: agentOutput as unknown,
      });

      return { success: true, messageId: msgId, agentOutput };
    }),
});

// ─── Appointments ─────────────────────────────────────────────────────────────
const appointmentsRouter = router({
  list: adminProcedure
    .input(
      z.object({
        from: z.date().optional(),
        to: z.date().optional(),
        clientId: z.number().optional(),
      }).optional()
    )
    .query(async ({ input }) => {
      return listAppointments(input);
    }),

  get: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getAppointmentById(input.id);
    }),

  create: adminProcedure
    .input(
      z.object({
        clientId: z.number(),
        serviceType: z.string(),
        durationMinutes: z.number().default(60),
        price: z.number().optional(),
        startTime: z.date(),
        endTime: z.date(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      let apptId: number;
      try {
        const result = await createAppointmentChecked({
          clientId: input.clientId,
          serviceType: input.serviceType,
          durationMinutes: input.durationMinutes,
          price: input.price ?? null,
          startTime: input.startTime,
          endTime: input.endTime,
          status: "scheduled",
          googleEventId: null,
          notes: input.notes ?? null,
          reminderSentAt: null,
          confirmationSentAt: null,
        });
        apptId = result.insertId;
      } catch (err) {
        if (err instanceof SlotTakenError) {
          throw new Error("That time overlaps an existing appointment. Please pick another slot.");
        }
        throw err;
      }

      const client = await getClientById(input.clientId);

      // Sync to Google Calendar if configured
      const settings = await getBusinessSettings();
      if (settings && isCalendarConfigured(settings.googleRefreshToken) && client) {
        const eventId = await syncAppointmentToCalendar({
          refreshToken: settings.googleRefreshToken ?? null,
          calendarId: settings.googleCalendarId ?? null,
          clientName: client.name,
          clientEmail: client.email ?? undefined,
          serviceType: input.serviceType,
          startTime: input.startTime,
          endTime: input.endTime,
          notes: input.notes,
          businessName: settings.businessName,
        });
        if (eventId) {
          await updateAppointment(apptId, { googleEventId: eventId });
        }
      }

      if (client) {
        await notifyOwner({
          title: `📅 New Appointment: ${client.name}`,
          content: `${input.serviceType} on ${input.startTime.toLocaleDateString()} at ${input.startTime.toLocaleTimeString()}`,
        });
        await createNotification({
          type: "booking_alert",
          recipient: "yessenia",
          clientId: input.clientId,
          messageId: null,
          appointmentId: apptId,
          channel: "push",
          body: `New appointment: ${client.name} — ${input.serviceType}`,
          status: "sent",
          sentAt: new Date(),
        });
      }

      // Send the client their confirmation (SMS via Twilio; email added next).
      // Wrapped so a delivery failure never fails the appointment creation.
      try {
        await sendAppointmentConfirmation(apptId);
      } catch (err) {
        console.error("[appointments.create] confirmation send failed:", err);
      }

      return { success: true, insertId: apptId };
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["scheduled", "confirmed", "completed", "cancelled", "no_show"]).optional(),
        startTime: z.date().optional(),
        endTime: z.date().optional(),
        notes: z.string().optional(),
        homework: z.string().max(4000).optional(),
        serviceType: z.string().optional(),
        price: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;

      const existing = await getAppointmentById(id);
      if (!existing) throw new Error("Appointment not found.");

      // Time changes go through the transactional overlap guard (excluding
      // this appointment) so a reschedule can never double-book a slot.
      const timesChanged = Boolean(input.startTime || input.endTime);
      const durMs = existing.endTime.getTime() - existing.startTime.getTime();
      const newStart = input.startTime ?? existing.startTime;
      const newEnd = input.endTime ?? new Date(newStart.getTime() + durMs);
      if (timesChanged) {
        if (newEnd.getTime() <= newStart.getTime()) {
          throw new Error("The end time must be after the start time.");
        }
        try {
          await rescheduleAppointmentChecked(id, newStart, newEnd);
        } catch (err) {
          if (err instanceof SlotTakenError) {
            throw new Error("That time overlaps another appointment. Please pick a different slot.");
          }
          throw err;
        }
      }
      const { startTime: _s, endTime: _e, ...rest } = data;
      if (Object.keys(rest).length > 0) {
        await updateAppointment(id, rest as any);
      }

      // Side effects live in application code (see launch plan): count no-shows
      // on the transition into no_show so patterns surface on the client record.
      if (existing && input.status === "no_show" && existing.status !== "no_show") {
        const client = await getClientById(existing.clientId);
        if (client) {
          await updateClient(client.id, { noShowCount: client.noShowCount + 1 });
        }
      }

      // Sync changes to Google Calendar
      if (existing?.googleEventId) {
        const settings = await getBusinessSettings();
        if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
          // If cancelled or no_show, delete the calendar event
          if (input.status === "cancelled" || input.status === "no_show") {
            await cancelCalendarEvent(
              settings.googleRefreshToken ?? null,
              settings.googleCalendarId ?? null,
              existing.googleEventId
            );
          } else if (timesChanged || input.serviceType) {
            // If rescheduled, update the calendar event
            const client = await getClientById(existing.clientId);
            await updateCalendarEvent(
              settings.googleRefreshToken ?? null,
              settings.googleCalendarId ?? null,
              existing.googleEventId,
              {
                summary: input.serviceType
                  ? `${input.serviceType} — ${client?.name ?? "Client"}`
                  : undefined,
                startTime: timesChanged ? newStart : undefined,
                endTime: timesChanged ? newEnd : undefined,
              }
            );
          }
        }
      }

      // A future slot freed by cancellation → offer it to the waitlist.
      if (
        existing &&
        input.status === "cancelled" &&
        existing.status !== "cancelled" &&
        existing.startTime.getTime() > Date.now()
      ) {
        await notifyWaitlistForFreedSlot(existing).catch(() => undefined);
      }

      // Cancellations and time changes shouldn't be silent for the client —
      // send them the change over their usual channel. Never fails the update.
      try {
        if (
          input.status === "cancelled" &&
          existing.status !== "cancelled" &&
          existing.startTime.getTime() > Date.now()
        ) {
          await sendAppointmentChangeNotice(id, "cancelled");
        } else if (
          timesChanged &&
          (newStart.getTime() !== existing.startTime.getTime() ||
            newEnd.getTime() !== existing.endTime.getTime())
        ) {
          await sendAppointmentChangeNotice(id, "rescheduled", { previousStart: existing.startTime });
        }
      } catch (err) {
        console.error("[appointments.update] client change notice failed:", err);
      }

      return { success: true };
    }),
});

// ─── Personal time blocks ────────────────────────────────────────────────────
const timeBlocksRouter = router({
  /** Concrete block instances (weekly blocks expanded) inside a range. */
  list: adminProcedure
    .input(z.object({ from: z.date(), to: z.date() }))
    .query(async ({ input }) => {
      const rows = await listTimeBlocksForRange(input.from, input.to);
      return expandTimeBlocks(rows, input.from, input.to);
    }),

  create: adminProcedure
    .input(
      z.object({
        title: z.string().max(120).optional(),
        startTime: z.date(),
        endTime: z.date(),
        weekly: z.boolean().default(false),
        until: z.date().optional(),
      })
    )
    .mutation(async ({ input }) => {
      if (input.endTime.getTime() <= input.startTime.getTime()) {
        throw new Error("The end time must be after the start time.");
      }
      if (input.endTime.getTime() - input.startTime.getTime() > 24 * 60 * 60 * 1000) {
        throw new Error("A block can't be longer than 24 hours.");
      }
      const title = input.title?.trim() || "Personal";
      const { insertId } = await createTimeBlock({
        title,
        startTime: input.startTime,
        endTime: input.endTime,
        recurrence: input.weekly ? "weekly" : "none",
        recurrenceUntil: input.weekly ? (input.until ?? null) : null,
        googleEventId: null,
      });

      // Mirror to Google Calendar so her phone shows the block too. Never
      // fails the block itself.
      try {
        const settings = await getBusinessSettings();
        if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
          let recurrence: string[] | undefined;
          if (input.weekly) {
            const until = input.until
              ? `;UNTIL=${input.until.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`
              : "";
            recurrence = [`RRULE:FREQ=WEEKLY${until}`];
          }
          const result = await createCalendarEvent(
            settings.googleRefreshToken ?? null,
            settings.googleCalendarId ?? null,
            {
              summary: title,
              description: "Blocked from the booking dashboard",
              startTime: input.startTime,
              endTime: input.endTime,
              recurrence,
            }
          );
          if (result.success && result.eventId) {
            await updateTimeBlock(insertId, { googleEventId: result.eventId });
          }
        }
      } catch (err) {
        console.warn("[timeBlocks] calendar mirror failed:", err);
      }

      return { success: true, id: insertId };
    }),

  /** Deletes the whole block (every future week for a weekly one). */
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const block = await getTimeBlockById(input.id);
      if (!block) return { success: true };
      if (block.googleEventId) {
        try {
          const settings = await getBusinessSettings();
          if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
            await cancelCalendarEvent(
              settings.googleRefreshToken ?? null,
              settings.googleCalendarId ?? null,
              block.googleEventId
            );
          }
        } catch (err) {
          console.warn("[timeBlocks] calendar cleanup failed:", err);
        }
      }
      await deleteTimeBlock(input.id);
      return { success: true };
    }),
});

// ─── Blog ─────────────────────────────────────────────────────────────────────
function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 200) || "post"
  );
}

async function uniqueBlogSlug(base: string, excludeId?: number): Promise<string> {
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? base : `${base}-${n + 1}`;
    const existing = await getBlogPostBySlug(candidate);
    if (!existing || existing.id === excludeId) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

const blogRouter = router({
  list: adminProcedure.query(async () => listBlogPosts(false)),

  create: adminProcedure
    .input(
      z.object({
        title: z.string().min(1).max(255),
        content: z.string().min(1).max(60_000),
        excerpt: z.string().max(1000).optional(),
        coverImageUrl: z.string().max(512).optional(),
        published: z.boolean().default(false),
      })
    )
    .mutation(async ({ input }) => {
      const slug = await uniqueBlogSlug(slugifyTitle(input.title));
      const { insertId } = await createBlogPost({
        slug,
        title: input.title.trim(),
        excerpt: input.excerpt?.trim() || null,
        content: input.content,
        coverImageUrl: input.coverImageUrl || null,
        published: input.published,
        publishedAt: input.published ? new Date() : null,
      });
      return { success: true, id: insertId, slug };
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1).max(255).optional(),
        content: z.string().min(1).max(60_000).optional(),
        excerpt: z.string().max(1000).nullable().optional(),
        coverImageUrl: z.string().max(512).nullable().optional(),
        published: z.boolean().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const existing = await getBlogPostById(input.id);
      if (!existing) throw new Error("Post not found.");
      const { id, ...data } = input;
      const patch: Record<string, unknown> = { ...data };
      if (input.title && input.title.trim() !== existing.title) {
        patch.title = input.title.trim();
        patch.slug = await uniqueBlogSlug(slugifyTitle(input.title), id);
      }
      // First publish stamps the public date; unpublishing keeps it for later.
      if (input.published === true && !existing.publishedAt) {
        patch.publishedAt = new Date();
      }
      await updateBlogPost(id, patch as any);
      return { success: true };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteBlogPost(input.id);
      return { success: true };
    }),
});

const blogPublicRouter = router({
  /** Published posts, newest first, for the public /blog page. */
  list: publicProcedure.query(async () => {
    const posts = await listBlogPosts(true);
    return posts.map((p) => ({
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      coverImageUrl: p.coverImageUrl,
      publishedAt: p.publishedAt ?? p.createdAt,
    }));
  }),

  bySlug: publicProcedure
    .input(z.object({ slug: z.string().min(1).max(220) }))
    .query(async ({ input }) => {
      const post = await getBlogPostBySlug(input.slug);
      if (!post || !post.published) return null;
      return {
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt,
        content: post.content,
        coverImageUrl: post.coverImageUrl,
        publishedAt: post.publishedAt ?? post.createdAt,
      };
    }),
});

// ─── Settings ─────────────────────────────────────────────────────────────────
const settingsRouter = router({
  get: adminProcedure.query(async () => {
    const settings = await getBusinessSettings();
    return settings ?? null;
  }),

  update: adminProcedure
    .input(
      z.object({
        businessName: z.string().optional(),
        ownerName: z.string().optional(),
        phone: z.string().optional(),
        email: z.string().optional(),
        autoReplyThreshold: z.number().min(0).max(1).optional(),
        handOffThreshold: z.number().min(0).max(1).optional(),
        businessHours: z.record(z.string(), z.object({ open: z.string(), close: z.string(), enabled: z.boolean() })).optional(),
        services: z
          .array(
            z.object({
              name: z.string(),
              durationMinutes: z.number(),
              price: z.number(),
              description: z.string(),
            })
          )
          .optional(),
        cancellationPolicy: z.string().optional(),
        bookingBufferMinutes: z.number().optional(),
        googleCalendarId: z.string().optional(),
        agentMode: z.enum(["auto", "handoff_all", "paused"]).optional(),
        requireDeposit: z.boolean().optional(),
        paymentMode: z.enum(["stripe", "zelle"]).optional(),
        requireIntakeSigned: z.boolean().optional(),
        rebookRemindersEnabled: z.boolean().optional(),
        rebookAfterDays: z.number().int().min(7).max(365).optional(),
      })
    )
    .mutation(async ({ input }) => {
      await upsertBusinessSettings(input as any);
      return { success: true };
    }),
});

// ─── Integrations ────────────────────────────────────────────────────────────
const integrationsRouter = router({
  status: adminProcedure.query(async () => {
    const { isTwilioConfigured, getTwilioPhone } = await import("./integrations/twilio");
    const { isGoogleConfigured } = await import("./integrations/gmail");
    const { isResendConfigured, getResendFrom } = await import("./integrations/resend");
    const { isServiceAccountConfigured, isCalendarConfigured } = await import("./integrations/googleCalendar");
    const settings = await getBusinessSettings();
    return {
      twilio: {
        configured: isTwilioConfigured(),
        phoneNumber: getTwilioPhone(),
        webhookUrl: `/api/webhooks/twilio/inbound`,
      },
      gmail: {
        configured: isGoogleConfigured(),
        connected: !!settings?.googleRefreshToken,
        connectedEmail: settings?.googleRefreshToken ? (settings.email ?? null) : null,
        webhookUrl: `/api/webhooks/gmail/push`,
      },
      resend: {
        configured: isResendConfigured(),
        from: isResendConfigured() ? getResendFrom() : null,
      },
      calendar: {
        configured: isCalendarConfigured(settings?.googleRefreshToken),
        serviceAccount: isServiceAccountConfigured(),
        calendarId: process.env.GOOGLE_CALENDAR_ID ?? settings?.googleCalendarId ?? null,
      },
    };
  }),

  testSms: adminProcedure
    .input(z.object({ to: z.string(), message: z.string() }))
    .mutation(async ({ input }) => {
      const { sendSms } = await import("./integrations/twilio");
      return sendSms(input.to, input.message);
    }),

  testEmail: adminProcedure
    .input(z.object({ to: z.string(), subject: z.string(), body: z.string() }))
    .mutation(async ({ input }) => {
      const { isResendConfigured, sendResendEmail } = await import("./integrations/resend");
      if (isResendConfigured()) {
        return sendResendEmail({ to: input.to, subject: input.subject, text: input.body });
      }
      const { sendEmail } = await import("./integrations/gmail");
      const settings = await getBusinessSettings();
      if (!settings?.googleRefreshToken) {
        return { success: false, error: "No email channel configured — set RESEND_API_KEY" };
      }
      return sendEmail({ ...input, refreshToken: settings.googleRefreshToken });
    }),

  disconnectGmail: adminProcedure.mutation(async () => {
    await upsertBusinessSettings({ googleRefreshToken: null });
    return { success: true };
  }),
});

// ─── Analytics ────────────────────────────────────────────────────────────────
const analyticsRouter = router({
  metrics: adminProcedure.query(async () => {
    return getAnalyticsMetrics();
  }),

  notifications: adminProcedure.query(async () => {
    return listNotifications();
  }),

  auditLog: adminProcedure.query(async () => {
    return listAuditLog();
  }),
});

// ─── Admin console aggregates (Overview + Insights, per the design brief) ────

/** Monday 00:00 Central for the week containing `ref`, as a UTC Date. */
function centralWeekStart(ref: Date): Date {
  const dayKey = centralDateKey(ref); // YYYY-MM-DD in Central
  const weekday = centralWeekday(ref).toLowerCase();
  const offsets: Record<string, number> = {
    monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6,
  };
  const [y, mo, d] = dayKey.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(y, mo - 1, d, 12));
  noonUtc.setUTCDate(noonUtc.getUTCDate() - (offsets[weekday] ?? 0));
  // Central midnight is UTC-5 (CDT) or UTC-6 (CST): pick the candidate whose
  // Central rendering is actually midnight.
  const base = noonUtc.toISOString().slice(0, 10);
  for (const off of ["-05:00", "-06:00"]) {
    const candidate = new Date(`${base}T00:00:00${off}`);
    if (centralHour(candidate) === 0) return candidate;
  }
  return new Date(`${base}T00:00:00-06:00`);
}

const SESSION_STATUSES = ["scheduled", "confirmed", "completed"] as const;
const isRealSession = (a: Appointment) => (SESSION_STATUSES as readonly string[]).includes(a.status);
const baseServiceOf = (serviceType: string) => serviceType.split(" — ")[0].split(" · ")[0];

const adminRouter = router({
  /** Everything the Overview screen needs, in one query. */
  overview: adminProcedure.query(async () => {
    const now = new Date();
    const todayAppts = (await getAppointmentsForDate(now)).filter((a: Appointment) => isRealSession(a));
    const clientsById = new Map((await listClients()).map((c) => [c.id, c]));

    const schedule = await Promise.all(
      todayAppts.map(async (a) => {
        let packageNote: string | null = null;
        if (a.clientPackageId) {
          const pkg = await getClientPackageById(a.clientPackageId);
          if (pkg) packageNote = `${pkg.name.split(" — ")[0]} package · session ${pkg.sessionsUsed} of ${pkg.sessionsTotal}`;
        }
        return {
          id: a.id,
          clientId: a.clientId,
          clientName: clientsById.get(a.clientId)?.name ?? "Client",
          serviceType: a.serviceType,
          startTime: a.startTime,
          endTime: a.endTime,
          status: a.status,
          packageNote,
          notes: a.notes,
        };
      })
    );

    // Needs attention: unsigned required forms for clients booked in the next
    // 7 days, open invoices, and packages running low or expiring soon.
    const attention: Array<{
      kind: "waiver" | "invoice" | "package";
      title: string;
      detail: string;
      clientId: number | null;
      href: string;
    }> = [];

    const soon = new Date(now.getTime() + 7 * 86_400_000);
    const upcomingAppts = (await listAppointments({ from: now, to: soon })).filter(isRealSession);
    const requiredTemplates = await listIntakeTemplates(true);
    const checkedClients = new Set<number>();
    for (const appt of upcomingAppts) {
      if (checkedClients.has(appt.clientId)) continue;
      checkedClients.add(appt.clientId);
      for (const t of requiredTemplates) {
        if (!(await hasClientCompletedTemplate(appt.clientId, t.id))) {
          const c = clientsById.get(appt.clientId);
          attention.push({
            kind: "waiver",
            title: `${c?.name ?? "Client"} — ${t.name.toLowerCase()} unsigned`,
            detail: `Booked ${centralWeekday(appt.startTime).slice(0, 3)} ${formatCentralTime(appt.startTime)} · not signed yet`,
            clientId: appt.clientId,
            href: `/clients/${appt.clientId}`,
          });
          break;
        }
      }
    }

    const openInvoices = (await listInvoices()).filter((i) => i.status === "sent" || i.status === "overdue");
    for (const inv of openInvoices.slice(0, 3)) {
      const daysOut = Math.max(0, Math.floor((now.getTime() - inv.createdAt.getTime()) / 86_400_000));
      attention.push({
        kind: "invoice",
        title: `Invoice ${inv.invoiceNumber} — $${inv.total.toFixed(0)} ${inv.status === "overdue" ? "overdue" : "open"}`,
        detail: `${(inv as any).clientName ?? "Client"} · ${daysOut} days out`,
        clientId: inv.clientId,
        href: "/invoices",
      });
    }

    const dbi = await import("./db");
    const allClients = Array.from(clientsById.values());
    for (const c of allClients) {
      const pkgs = await dbi.listClientPackages(c.id);
      for (const pkg of pkgs) {
        if (pkg.status !== "active") continue;
        const remaining = pkg.sessionsTotal - pkg.sessionsUsed;
        const expiringSoon = pkg.expiresAt && pkg.expiresAt.getTime() - now.getTime() < 30 * 86_400_000;
        if (remaining <= 2 || expiringSoon) {
          attention.push({
            kind: "package",
            title: `${c.name} — package ${expiringSoon ? "expiring" : "running low"}`,
            detail: `${pkg.name.split(" — ")[0]} · ${remaining} session${remaining === 1 ? "" : "s"} left${pkg.expiresAt ? ` · expires ${formatCentralDate(pkg.expiresAt)}` : ""}`,
            clientId: c.id,
            href: `/clients/${c.id}`,
          });
        }
      }
      if (attention.length > 8) break;
    }

    // Week revenue vs last week at the same point.
    const weekStart = centralWeekStart(now);
    const lastWeekStart = new Date(weekStart.getTime() - 7 * 86_400_000);
    const weekAppts = (await listAppointments({ from: weekStart, to: new Date(weekStart.getTime() + 7 * 86_400_000) })).filter(isRealSession);
    const lastWeekAppts = (await listAppointments({ from: lastWeekStart, to: new Date(lastWeekStart.getTime() + (now.getTime() - weekStart.getTime())) })).filter(isRealSession);
    const sum = (rows: Appointment[]) => rows.reduce((n, a) => n + (a.price ?? 0), 0);
    const weekRevenue = sum(weekAppts);
    const lastWeekRevenue = sum(lastWeekAppts);

    return {
      todayKey: centralDateKey(now),
      schedule,
      attention: attention.slice(0, 6),
      week: {
        revenue: weekRevenue,
        delta: weekRevenue - lastWeekRevenue,
        sessions: weekAppts.length,
        start: weekStart,
      },
    };
  }),

  /** Everything the Insights screen needs for a given range. */
  insights: adminProcedure
    .input(
      z.object({
        range: z.enum(["thisWeek", "lastWeek", "fourWeek", "custom"]).default("thisWeek"),
        // Custom range bounds, inclusive, as Central-time YYYY-MM-DD.
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
    )
    .query(async ({ input }) => {
      const now = new Date();
      const thisWeekStart = centralWeekStart(now);
      let start: Date;
      let end: Date;
      if (input.range === "custom") {
        if (!input.from || !input.to) throw new Error("Pick both a start and an end date.");
        const [fy, fm, fd] = input.from.split("-").map(Number);
        const [ty, tm, td] = input.to.split("-").map(Number);
        start = centralWallClock(fy, fm, fd, 0, 0);
        end = new Date(centralWallClock(ty, tm, td, 0, 0).getTime() + 86_400_000);
        if (end.getTime() <= start.getTime()) throw new Error("The end date must be on or after the start date.");
        if (end.getTime() - start.getTime() > 366 * 86_400_000) throw new Error("Custom ranges are limited to one year.");
      } else {
        start =
          input.range === "thisWeek"
            ? thisWeekStart
            : input.range === "lastWeek"
              ? new Date(thisWeekStart.getTime() - 7 * 86_400_000)
              : new Date(thisWeekStart.getTime() - 3 * 7 * 86_400_000);
        end =
          input.range === "lastWeek" ? thisWeekStart : new Date(thisWeekStart.getTime() + 7 * 86_400_000);
      }
      const rangeMs = end.getTime() - start.getTime();
      const weeks = rangeMs / (7 * 86_400_000);

      const appts = (await listAppointments({ from: start, to: end })).filter(isRealSession);
      // Prior period = the same number of days immediately before the range.
      const priorStart = new Date(start.getTime() - rangeMs);
      const priorAppts = (await listAppointments({ from: priorStart, to: start })).filter(isRealSession);

      const revenue = appts.reduce((n, a) => n + (a.price ?? 0), 0);
      const priorRevenue = priorAppts.reduce((n, a) => n + (a.price ?? 0), 0);

      // Daily bars bucketed by Central weekday, Monday-first — correct even
      // when a custom range doesn't start on a Monday. Completed vs booked
      // kept separate so the UI can render booked-but-not-done as faint.
      const WEEKDAY_IDX: Record<string, number> = {
        monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6,
      };
      const days = Array.from({ length: 7 }, () => ({ completed: 0, booked: 0 }));
      for (const a of appts) {
        const dayIdx = WEEKDAY_IDX[centralWeekday(a.startTime)] ?? 0;
        if (a.status === "completed") days[dayIdx].completed += a.price ?? 0;
        else days[dayIdx].booked += a.price ?? 0;
      }

      const mixMap = new Map<string, number>();
      for (const a of appts) {
        const base = baseServiceOf(a.serviceType);
        mixMap.set(base, (mixMap.get(base) ?? 0) + (a.price ?? 0));
      }
      const serviceMix = Array.from(mixMap.entries())
        .map(([name, rev]) => ({ name, pct: revenue > 0 ? Math.round((rev / revenue) * 100) : 0 }))
        .sort((a, b) => b.pct - a.pct)
        .slice(0, 5);

      const tableMinutes = appts.reduce((n, a) => n + a.durationMinutes, 0);
      const settings = await getBusinessSettings();
      let bookableMinutes = 0;
      const hours = (settings?.businessHours ?? {}) as Record<string, { open: string; close: string; enabled: boolean }>;
      for (const cfg of Object.values(hours)) {
        if (!cfg?.enabled) continue;
        const [oh, om] = cfg.open.split(":").map(Number);
        const [ch, cm] = cfg.close.split(":").map(Number);
        bookableMinutes += Math.max(0, ch * 60 + cm - (oh * 60 + om));
      }
      bookableMinutes *= weeks;

      const allClients = await listClients();
      const newClients = allClients.filter((c) => c.createdAt >= start && c.createdAt < end);

      // Rebook rate: completed sessions in range whose client has another
      // appointment after it.
      const completed = appts.filter((a) => a.status === "completed");
      let rebooked = 0;
      for (const a of completed) {
        const later = await listAppointments({ clientId: a.clientId, from: a.endTime });
        if (later.some((l) => l.id !== a.id && isRealSession(l))) rebooked++;
      }

      const orders = (await listOrders()).filter((o: any) => o.createdAt >= start && o.createdAt < end && o.status !== "cancelled");
      const shopSales = orders.reduce((n: number, o: any) => n + o.amountCents, 0) / 100;

      return {
        range: input.range,
        start,
        end,
        revenue,
        revenueDelta: revenue - priorRevenue,
        days,
        serviceMix,
        sessions: appts.length,
        sessionsDelta: appts.length - priorAppts.length,
        tableHours: Math.round(tableMinutes / 60),
        bookableHours: Math.round(bookableMinutes / 60),
        avgTicket: appts.length > 0 ? Math.round(revenue / appts.length) : 0,
        newClients: newClients.map((c) => c.name),
        rebookRate: completed.length > 0 ? Math.round((rebooked / completed.length) * 100) : null,
        rebookDetail: completed.length > 0 ? `${rebooked} of ${completed.length} rebooked` : null,
        shopSales,
        shopOrders: orders.length,
      };
    }),
});

// ─── Seed ─────────────────────────────────────────────────────────────────────
const seedRouter = router({
  run: adminProcedure.mutation(async () => {
    await seedDatabase();
    return { success: true };
  }),
  /** Nuke all data and re-seed from scratch */
  reset: adminProcedure.mutation(async () => {
    const { resetAndReseed } = await import("./seed");
    await resetAndReseed();
    return { success: true };
  }),
});

// ─── Public Booking (no auth required) ────────────────────────────────────────

/**
 * Group the flat services list into the design's booking-flow shape: one card
 * per base service with duration variants in a dropdown, plus short add-on
 * "enhancements" (≤15 min) that can ride along on any session.
 */
type FlatService = { name: string; durationMinutes: number; price: number; description: string };
function groupServicesForBooking(flat: FlatService[]) {
  const groups: Array<{
    name: string;
    description: string;
    variants: Array<{ minutes: number; price: number }>;
  }> = [];
  const enhancements: Array<{ name: string; description: string; price: number; minutes: number }> = [];
  for (const svc of flat) {
    if (svc.durationMinutes <= 15) {
      enhancements.push({
        name: svc.name,
        description: svc.description,
        price: svc.price,
        minutes: svc.durationMinutes,
      });
      continue;
    }
    const m = /^(.*?)\s+—\s+\d+\s*Min$/i.exec(svc.name);
    const base = m ? m[1] : svc.name;
    let group = groups.find((g) => g.name === base);
    if (!group) {
      group = { name: base, description: svc.description, variants: [] };
      groups.push(group);
    }
    group.variants.push({ minutes: svc.durationMinutes, price: svc.price });
  }
  for (const g of groups) g.variants.sort((a, b) => a.minutes - b.minutes);
  return { groups, enhancements };
}

const bookingRouter = router({
  /** Get public business info: name, services, hours */
  info: publicProcedure.query(async () => {
    const settings = await getBusinessSettings();
    if (!settings) return null;
    const { isStripeConfigured, getDepositAmountCents } = await import("./integrations/stripe");
    const { getTwilioPhone } = await import("./integrations/twilio");
    const paymentMode = settings.paymentMode ?? "zelle";
    // Card checkout only applies in stripe mode — in zelle mode bookings
    // confirm with no online charge and payment happens at the visit.
    const depositEnabled = paymentMode === "stripe" && isStripeConfigured();
    return {
      businessName: settings.businessName,
      ownerName: settings.ownerName,
      phone: settings.phone,
      /** The Twilio text line the AI answers on — for the "text us" banner. */
      smsTextLine: getTwilioPhone(),
      paymentMode,
      zelle: { name: ZELLE.recipientName, phone: ZELLE.phone, qrUrl: ZELLE.qrPath },
      email: settings.email,
      services: settings.services ?? [],
      ...groupServicesForBooking((settings.services ?? []) as FlatService[]),
      businessHours: settings.businessHours ?? {},
      cancellationPolicy: settings.cancellationPolicy ?? "",
      bookingBufferMinutes: settings.bookingBufferMinutes,
      depositEnabled,
      depositAmountCents: null, // full service total is charged, computed per selection
    };
  }),

  /** Get available time slots for a given date and service duration */
  availability: publicProcedure
    .input(
      z.object({
        date: z.string(), // ISO date string YYYY-MM-DD
        durationMinutes: z.number().default(60),
      })
    )
    .query(async ({ input }) => {
      const settings = await getBusinessSettings();
      if (!settings) return { slots: [] };

      const bufferMinutes = settings.bookingBufferMinutes ?? 15;
      const businessHours = settings.businessHours as Record<string, DayHours> | null;

      // Pull the day's appointments using America/Chicago day bounds; drop cancelled.
      const [y, mo, d] = input.date.split("-").map(Number);
      const dayStart = centralWallClock(y, mo, d, 0, 0);
      const dayEnd = centralWallClock(y, mo, d, 23, 59, 59, 999);
      let busy: { startTime: Date | string; endTime: Date | string }[] = (
        await listAppointments({ from: dayStart, to: dayEnd })
      ).filter((a) => a.status !== "cancelled");

      // Owner's personal block-outs (lunch, appointments) remove availability
      // with no client-facing detail.
      const blocks = await listTimeBlocksForRange(dayStart, dayEnd);
      busy = busy.concat(
        expandTimeBlocks(blocks, dayStart, dayEnd).map((b) => ({
          startTime: b.startTime,
          endTime: b.endTime,
        }))
      );

      // Also block out the owner's external calendar busy times (incl. personal
      // events) when the calendar is connected. Never let this break booking.
      if (isCalendarConfigured(settings.googleRefreshToken)) {
        try {
          const gbusy = await getCalendarBusyTimes(
            settings.googleRefreshToken ?? null,
            settings.googleCalendarId ?? null,
            dayStart,
            dayEnd,
          );
          busy = busy.concat(gbusy.map((b) => ({ startTime: b.start, endTime: b.end })));
        } catch (err) {
          console.error("[availability] calendar busy fetch failed:", err);
        }
      }

      const slots = generateDaySlots({
        dateStr: input.date,
        durationMinutes: input.durationMinutes,
        bufferMinutes,
        businessHours,
        busy,
      });

      return { slots };
    }),

  /** Create a booking — auto-creates or finds client */
  create: publicProcedure
    .input(
      z.object({
        name: z.string().min(1).max(200),
        phone: z.string().min(1).max(40),
        email: z.string().email(),
        serviceName: z.string().min(1).max(400),
        // Advisory only — the menu is the authority for duration and price.
        durationMinutes: z.number().int().min(1).max(600),
        price: z.number().min(0).max(100000),
        startTime: z.string(), // ISO string
        notes: z.string().max(2000).optional(),
        smsConsent: z.boolean().default(false),
        /** Draw this session from a purchased package (must belong to the booking client). */
        clientPackageId: z.number().int().positive().optional(),
        /** Referral code from a share link (/book?ref=YB…). */
        ref: z.string().max(32).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Contact details on this public route are not proof of package ownership.
      // Resolve ownership from the signed-in identity before any client writes.
      let packageOwnerId: number | null = null;
      if (input.clientPackageId) {
        if (!ctx.user) throw new Error("Sign in to use your purchased package.");
        packageOwnerId = await resolveOwnClientId(ctx.user);
        if (!packageOwnerId) throw new Error("No client profile is linked to this account yet.");
      }
      // Resolve the selection against the live menu FIRST — duration and price
      // are derived server-side (the endpoint is public; the browser's numbers
      // are advisory at best), and the requested time must be a slot the
      // booking page would actually offer: inside business hours, on the slot
      // grid, clear of appointments and calendar busy blocks.
      const settings = await getBusinessSettings();
      const selection = resolveSelection(
        ((settings?.services ?? []) as MenuService[]),
        input.serviceName,
      );
      if (!selection) {
        throw new Error(
          "Please choose a service from our current menu — it may have just been updated. Refresh and try again."
        );
      }
      const startTime = new Date(input.startTime);
      if (Number.isNaN(startTime.getTime())) {
        throw new Error("That start time isn't valid — please pick a time from the calendar.");
      }
      const durationMinutes = selection.totalMinutes;
      const endTime = new Date(startTime.getTime() + durationMinutes * 60 * 1000);
      const openSlots = await computeOpenSlots(centralDateString(startTime), durationMinutes);
      if (!openSlots.some((s) => new Date(s.time).getTime() === startTime.getTime())) {
        throw new Error(
          "That time isn't available anymore — please pick one of the open slots."
        );
      }

      // Find or create client
      let client = await findClientByEmailOrPhone(input.email, input.phone);
      let clientId: number;

      if (input.clientPackageId && client?.id !== packageOwnerId) {
        throw new Error("Use the contact details linked to your signed-in account to redeem a package.");
      }

      if (client) {
        clientId = client.id;
        // Update name if missing
        if (!client.name || client.name === input.email) {
          await updateClient(clientId, { name: input.name });
        }
        // Record affirmative consent given at booking; clears any prior opt-out.
        if (input.smsConsent) {
          await updateClient(clientId, {
            smsConsent: true,
            smsConsentAt: new Date(),
            smsOptOutAt: null,
          });
        }
      } else {
        const result = await createClient({
          name: input.name,
          phone: normalizePhone(input.phone),
          email: input.email,
          channel: "both",
          status: "active",
          summary: `New client booked online: ${input.serviceName}`,
          lastMessages: [],
          smsConsent: input.smsConsent,
          smsConsentAt: input.smsConsent ? new Date() : null,
        });
        clientId = (result as any).insertId;

        // Referral capture: a brand-new client arriving through a share link
        // credits the referrer (codes are YB + clientId in base36).
        if (input.ref?.toUpperCase().startsWith("YB")) {
          const referrerId = parseInt(input.ref.slice(2), 36);
          if (Number.isFinite(referrerId) && referrerId > 0 && referrerId !== clientId) {
            const referrer = await getClientById(referrerId);
            if (referrer) {
              await createReferral({
                referrerId,
                referredClientId: clientId,
                referredName: input.name,
                referredPhone: input.phone,
                referredEmail: input.email,
                code: `${input.ref.toUpperCase()}-${clientId.toString(36)}`,
                status: "booked",
              }).catch(() => undefined);
            }
          }
        }
      }

      // Package draw-down: validate ownership and pull one session atomically
      // before the slot is taken; give it back if the booking fails.
      let usedPackage = false;
      let effectivePrice = selection.totalPrice;
      if (input.clientPackageId) {
        const pkg = await getClientPackageById(input.clientPackageId);
        if (!pkg || pkg.clientId !== clientId) {
          throw new Error("That package doesn't belong to this account.");
        }
        if (pkg.status !== "active" || (pkg.expiresAt && pkg.expiresAt < new Date())) {
          throw new Error("That package is no longer active.");
        }
        const drew = await drawPackageSession(pkg.id);
        if (!drew) throw new Error("That package has no sessions left.");
        usedPackage = true;
        effectivePrice = 0; // session is covered by the package
      }

      let apptId: number;
      try {
        // Stripe mode with the deposit rule on but Stripe unconfigured: refuse
        // with a clear message rather than silently booking it free. In zelle
        // mode bookings confirm without an online charge (payment at visit).
        if (
          !usedPackage &&
          (settings?.paymentMode ?? "zelle") === "stripe" &&
          (settings?.requireDeposit ?? true)
        ) {
          const { isStripeConfigured: stripeReady } = await import("./integrations/stripe");
          if (!stripeReady()) {
            throw new Error(
              "Online booking is temporarily unavailable while we finish setting up payments. Please email us through the contact page and we'll get you booked — sorry about that!"
            );
          }
        }
        const apptResult = await createAppointmentChecked({
          clientId,
          serviceType: input.serviceName,
          durationMinutes,
          price: effectivePrice,
          startTime,
          endTime,
          status: "scheduled",
          googleEventId: null,
          notes: input.notes ?? null,
          reminderSentAt: null,
          confirmationSentAt: null,
          clientPackageId: input.clientPackageId ?? null,
        });
        apptId = apptResult.insertId;
      } catch (err) {
        if (usedPackage && input.clientPackageId) {
          await returnPackageSession(input.clientPackageId).catch(() => undefined);
        }
        if (err instanceof SlotTakenError) {
          throw new Error("Sorry, that time was just booked. Please choose another slot.");
        }
        throw err;
      }

      // If this client was waiting for this date, close out their entry.
      try {
        await markWaitlistBooked(clientId, centralDateKey(startTime), apptId);
      } catch {
        /* non-critical */
      }

      // Sync to Google Calendar if configured (service account or OAuth token)
      if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
        const eventId = await syncAppointmentToCalendar({
          refreshToken: settings.googleRefreshToken ?? null,
          calendarId: settings.googleCalendarId ?? null,
          clientName: input.name,
          clientEmail: input.email,
          serviceType: input.serviceName,
          startTime,
          endTime,
          notes: input.notes,
          businessName: settings.businessName,
        });
        if (eventId) {
          await updateAppointment(apptId, { googleEventId: eventId });
        }
      }

      // Notify owner
      await notifyOwner({
        title: `📅 Online Booking: ${input.name}`,
        content: `${input.serviceName} on ${startTime.toLocaleDateString()} at ${startTime.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`,
      });

      await createNotification({
        type: "booking_alert",
        recipient: "yessenia",
        clientId,
        messageId: null,
        appointmentId: apptId,
        channel: "push",
        body: `Online booking: ${input.name} — ${input.serviceName} on ${startTime.toLocaleDateString()}`,
        status: "sent",
        sentAt: new Date(),
      });

      // Generate intake form link for new clients
      const activeTemplates = await listIntakeTemplates(true);
      if (activeTemplates.length > 0) {
        const intakeToken = randomUUID().replace(/-/g, "");
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        await createIntakeToken({
          token: intakeToken,
          clientId,
          appointmentId: apptId,
          expiresAt,
        });

        // Notify owner that intake forms were sent
        await createNotification({
          type: "custom",
          recipient: "yessenia",
          clientId,
          messageId: null,
          appointmentId: apptId,
          channel: "push",
          body: `Intake form link generated for ${input.name}: /intake/${intakeToken}`,
          status: "sent",
          sentAt: new Date(),
        });
      }

      // Deposit (Stripe Checkout, confirm-before-charge) when enabled AND the
      // "require deposit" booking rule is on. The client's confirmation is
      // deferred until the deposit clears (webhook).
      const { isStripeConfigured, createDepositCheckoutSession } =
        await import("./integrations/stripe");
      // Base URL from the request (trust proxy is on); env var only overrides.
      const depositBaseUrl =
        process.env.PUBLIC_BASE_URL ||
        `${(ctx.req.headers["x-forwarded-proto"] as string) || ctx.req.protocol || "https"}://${ctx.req.headers.host || "localhost:3000"}`;
      // Uniform rule in stripe mode: whenever Stripe is live, every
      // non-package booking pays upfront — same requirement as SMS bookings;
      // the requireDeposit toggle only governs behavior while payment
      // processing is unavailable. Zelle mode never charges online.
      if (!usedPackage && (settings?.paymentMode ?? "zelle") === "stripe" && isStripeConfigured()) {
        // Full charge for the selected service + any add-ons — same resolver
        // that validated the selection above; the browser's price is never
        // trusted.
        const amountCents = Math.round(selection.totalPrice * 100);
        if (amountCents <= 0) {
          await updateAppointment(apptId, { status: "cancelled" }).catch(() => undefined);
          throw new Error(
            "We couldn't price this service — nothing was booked. Please refresh and try again, or reach us through the contact page."
          );
        }
        const session = await createDepositCheckoutSession({
          appointmentId: apptId,
          amountCents,
          serviceName: input.serviceName,
          clientEmail: input.email,
          successUrl: `${depositBaseUrl}/book?deposit=success`,
          cancelUrl: `${depositBaseUrl}/book?deposit=cancelled`,
        });
        if (session) {
          await updateAppointment(apptId, {
            depositAmountCents: amountCents,
            depositStatus: "pending",
            stripeCheckoutSessionId: session.sessionId,
          });
          return {
            success: true,
            appointmentId: apptId,
            clientId,
            startTime: startTime.toISOString(),
            endTime: endTime.toISOString(),
            checkoutUrl: session.url,
            depositRequired: true,
          };
        }
        // Stripe refused the checkout session: undo the hold and surface it.
        await updateAppointment(apptId, { status: "cancelled" }).catch(() => undefined);
        throw new Error(
          "We couldn't start the payment, so nothing was booked. Please try again in a minute, or reach us through the contact page."
        );
      }

      // Send the client their confirmation (SMS via Twilio; email via Resend).
      // Wrapped so a delivery failure never fails the booking itself.
      try {
        await sendAppointmentConfirmation(apptId);
      } catch (err) {
        console.error("[booking.create] confirmation send failed:", err);
      }

      // No deposit gate on this path — confirm now if the intake gate passes too.
      await maybeConfirmAppointment(apptId).catch(() => undefined);

      // First booking (or forms still unsigned): hand back a signing link so
      // the success screen can walk them straight into medical/liability
      // forms. The confirmation email/SMS carries the same link as backup.
      let intakePath: string | null = null;
      try {
        const requiredTemplates = await listIntakeTemplates(true);
        let needsForms = false;
        for (const t of requiredTemplates) {
          if (!(await hasClientCompletedTemplate(clientId, t.id))) {
            needsForms = true;
            break;
          }
        }
        if (needsForms) {
          const token = randomUUID().replace(/-/g, "");
          await createIntakeToken({
            token,
            clientId,
            appointmentId: apptId,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          });
          intakePath = `/intake/${token}`;
        }
      } catch (err) {
        console.error("[booking.create] intake link mint failed:", err);
      }

      return {
        success: true,
        appointmentId: apptId,
        clientId,
        intakePath,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      };
    }),
});

// ─── Intake Forms (dashboard — protected) ─────────────────────────────────────
const intakeRouter = router({
  /** List all form templates */
  templates: adminProcedure.query(async () => {
    return listIntakeTemplates();
  }),

  /** Create a new form template */
  createTemplate: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        category: z.enum(["medical", "waiver", "preferences", "emergency"]),
        fields: z.array(
          z.object({
            id: z.string(),
            type: z.enum(["text", "textarea", "checkbox", "select", "radio", "date", "signature", "heading", "paragraph"]),
            label: z.string(),
            required: z.boolean(),
            options: z.array(z.string()).optional(),
            placeholder: z.string().optional(),
          })
        ),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const result = await createIntakeTemplate({
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        fields: input.fields,
        isActive: true,
        sortOrder: input.sortOrder ?? 0,
      });
      return { success: true, id: (result as any).insertId };
    }),

  /** Update a form template */
  updateTemplate: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().optional(),
        description: z.string().optional(),
        fields: z.array(
          z.object({
            id: z.string(),
            type: z.enum(["text", "textarea", "checkbox", "select", "radio", "date", "signature", "heading", "paragraph"]),
            label: z.string(),
            required: z.boolean(),
            options: z.array(z.string()).optional(),
            placeholder: z.string().optional(),
          })
        ).optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateIntakeTemplate(id, data as any);
      return { success: true };
    }),

  /** Delete a form template */
  deleteTemplate: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteIntakeTemplate(input.id);
      return { success: true };
    }),

  /** Get submissions for a client */
  /** Per-template signature stats for the Forms & Waivers screen. */
  formStats: adminProcedure.query(async () => {
    const templates = await listIntakeTemplates(false);
    const allClients = await listClients();
    const active = allClients.filter((c) => c.status !== "blocked");
    const now = new Date();
    const soon = new Date(now.getTime() + 14 * 86_400_000);
    const upcoming = (await listAppointments({ from: now, to: soon }))
      .filter((a) => a.status === "scheduled" || a.status === "confirmed");
    const upcomingClientIds = Array.from(new Set(upcoming.map((a) => a.clientId)));

    return Promise.all(
      templates.map(async (t) => {
        let signed = 0;
        const awaiting: Array<{ clientId: number; name: string }> = [];
        for (const c of active) {
          const done = await hasClientCompletedTemplate(c.id, t.id);
          if (done) signed++;
          else if (upcomingClientIds.includes(c.id)) {
            awaiting.push({ clientId: c.id, name: c.name });
          }
        }
        return {
          templateId: t.id,
          totalClients: active.length,
          signed,
          awaiting: awaiting.slice(0, 5),
        };
      })
    );
  }),

  clientSubmissions: adminProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      return listClientSubmissions(input.clientId);
    }),

  /** Generate a token link for a client to fill out forms */
  generateLink: adminProcedure
    .input(
      z.object({
        clientId: z.number(),
        appointmentId: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const token = randomUUID().replace(/-/g, "");
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
      await createIntakeToken({
        token,
        clientId: input.clientId,
        appointmentId: input.appointmentId,
        expiresAt,
      });
      return { token, expiresAt: expiresAt.toISOString() };
    }),
});

// ─── Intake Forms (public — token-based access) ──────────────────────────────
const intakePublicRouter = router({
  /** Validate a token and return client info + active templates */
  load: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const tokenRecord = await getIntakeToken(input.token);
      if (!tokenRecord) throw new Error("Invalid or expired link");
      if (tokenRecord.expiresAt <= new Date()) throw new Error("This link has expired");
      if (tokenRecord.usedAt) throw new Error("This link has already been used");

      const client = await getClientById(tokenRecord.clientId);
      if (!client) throw new Error("Client not found");

      const templates = await listIntakeTemplates(true);

      // Check which ones the client already completed
      const completionStatus = await Promise.all(
        templates.map(async (t) => ({
          templateId: t.id,
          completed: await hasClientCompletedTemplate(client.id, t.id),
        }))
      );

      return {
        clientName: client.name,
        clientId: client.id,
        templates,
        completionStatus,
      };
    }),

  /** Submit a filled form */
  submit: publicProcedure
    .input(
      z.object({
        token: z.string(),
        templateId: z.number(),
        responses: z.record(z.string(), z.unknown()),
        isSigned: z.boolean().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const tokenRecord = await getIntakeToken(input.token);
      if (!tokenRecord) throw new Error("Invalid link");
      if (tokenRecord.expiresAt <= new Date()) throw new Error("Link expired");
      if (tokenRecord.usedAt) throw new Error("This link has already been used");

      const template = await getIntakeTemplate(input.templateId);
      if (!template?.isActive) throw new Error("This form is no longer available");
      const validated = validateIntakeResponses(template.fields, input.responses);

      await createIntakeSubmission({
        clientId: tokenRecord.clientId,
        templateId: input.templateId,
        responses: validated.responses,
        signedAt: validated.signed ? new Date() : undefined,
      });

      // Check if all active templates are now completed
      const templates = await listIntakeTemplates(true);
      const allDone = await Promise.all(
        templates.map((t) => hasClientCompletedTemplate(tokenRecord.clientId, t.id))
      );

      // If all done, mark token as used and re-check the booking gates for the
      // linked appointment (intake requirement may now be satisfied).
      if (allDone.every(Boolean)) {
        await markIntakeTokenUsed(input.token);
        if (tokenRecord.appointmentId) {
          await maybeConfirmAppointment(tokenRecord.appointmentId).catch(() => undefined);
        }
      }

      return { success: true, allCompleted: allDone.every(Boolean) };
    }),
});

// ─── Public Contact Form ─────────────────────────────────────────────────────
const contactRouter = router({
  /**
   * Public submission from the /contact page. Creates or finds a client by
   * email, then funnels the message through the same AI pipeline as inbound
   * SMS/email so it lands in /inbox for review.
   */
  submit: publicProcedure
    .input(
      z.object({
        name: z.string().min(1).max(200),
        email: z.string().email(),
        phone: z.string().optional(),
        subject: z.string().max(200).optional(),
        message: z.string().min(1).max(4000),
      }),
    )
    .mutation(async ({ input }) => {
      const { upsertClientByEmail, ingestAndProcess } = await import("./webhooks");

      const clientId = await upsertClientByEmail(input.email, input.name);

      if (input.phone) {
        await updateClient(clientId, { name: input.name, phone: input.phone });
      } else {
        await updateClient(clientId, { name: input.name });
      }

      const bodyParts = [
        `[Contact form submission from ${input.name}]`,
        input.subject ? `Subject: ${input.subject}` : "",
        input.message,
      ].filter(Boolean);

      // Fire the AI pipeline async so the user gets a quick response.
      ingestAndProcess({
        clientId,
        body: bodyParts.join("\n\n"),
        channel: "email",
      }).catch((err) => console.error("[Contact] Pipeline error:", err));

      return { success: true };
    }),
});

// ─── Reviews (dashboard) ──────────────────────────────────────────────────────
const reviewsRouter = router({
  list: adminProcedure.query(async () => {
    return listReviews();
  }),

  stats: adminProcedure.query(async () => {
    return getReviewStats();
  }),

  respond: adminProcedure
    .input(z.object({ id: z.number(), response: z.string().min(1) }))
    .mutation(async ({ input }) => {
      await updateReview(input.id, { response: input.response, respondedAt: new Date() });
      return { success: true };
    }),

  updateStatus: adminProcedure
    .input(z.object({ id: z.number(), status: z.enum(["pending", "published", "hidden"]) }))
    .mutation(async ({ input }) => {
      await updateReview(input.id, { status: input.status });
      return { success: true };
    }),

  generateRequest: adminProcedure
    .input(z.object({ clientId: z.number(), appointmentId: z.number().optional() }))
    .mutation(async ({ input }) => {
      const token = randomUUID().replace(/-/g, "");
      await createReview({ clientId: input.clientId, appointmentId: input.appointmentId, rating: 0, token });
      return { token, url: `/review/${token}` };
    }),

  /** Fetch Google Reviews from Business Profile API */
  googleReviews: adminProcedure.query(async () => {
    const settings = await getBusinessSettings();
    if (!settings?.googleRefreshToken || !settings?.googleBusinessAccountId || !settings?.googleBusinessLocationId) {
      return { success: false, reviews: [], error: "Google Business Profile not configured" };
    }
    const { fetchGoogleReviews } = await import("./integrations/googleBusiness");
    return fetchGoogleReviews(settings.googleRefreshToken, settings.googleBusinessAccountId, settings.googleBusinessLocationId);
  }),

  /** Reply to a Google Review */
  replyGoogle: adminProcedure
    .input(z.object({ reviewId: z.string(), reply: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const settings = await getBusinessSettings();
      if (!settings?.googleRefreshToken || !settings?.googleBusinessAccountId || !settings?.googleBusinessLocationId) {
        return { success: false, error: "Google Business Profile not configured" };
      }
      const { replyToGoogleReview } = await import("./integrations/googleBusiness");
      return replyToGoogleReview(settings.googleRefreshToken, settings.googleBusinessAccountId, settings.googleBusinessLocationId, input.reviewId, input.reply);
    }),

  /** Get the Google Review link for the public "Leave a Google Review" CTA */
  googleReviewLink: publicProcedure.query(async () => {
    const settings = await getBusinessSettings();
    if (!settings?.googlePlaceId) return null;
    const { getGoogleReviewLink } = await import("./integrations/googleBusiness");
    return { url: getGoogleReviewLink(settings.googlePlaceId), placeId: settings.googlePlaceId };
  }),

  /** Public: get published reviews for display on website */
  published: publicProcedure.query(async () => {
    const all = await listReviews();
    const published = all.filter((r) => r.status === "published" && r.rating > 0);
    const stats = await getReviewStats();
    return { reviews: published, stats };
  }),
});

// ─── Reviews (public — token-based) ──────────────────────────────────────────
const reviewPublicRouter = router({
  load: publicProcedure
    .input(z.object({ token: z.string() }))
    .query(async ({ input }) => {
      const review = await getReviewByToken(input.token);
      if (!review) throw new Error("Review link not found");
      if (review.rating > 0) throw new Error("Review already submitted");
      return { clientName: review.clientName, serviceName: review.serviceName ?? null };
    }),

  submit: publicProcedure
    .input(z.object({ token: z.string(), rating: z.number().min(1).max(5), comment: z.string().optional() }))
    .mutation(async ({ input }) => {
      const review = await getReviewByToken(input.token);
      if (!review) throw new Error("Review link not found");
      if (review.rating > 0) throw new Error("Review already submitted");
      await updateReview(review.id, { rating: input.rating, comment: input.comment ?? null, status: "published" });
      // Notify owner
      const client = await getClientById(review.clientId);
      await notifyOwner({ title: `⭐ New ${input.rating}-star review`, content: `${client?.name ?? "A client"}: "${input.comment ?? "(no comment)"}"` });
      return { success: true };
    }),
});

// ─── Referrals ────────────────────────────────────────────────────────────────
const referralsRouter = router({
  list: adminProcedure.query(async () => {
    return listReferrals();
  }),

  create: adminProcedure
    .input(z.object({
      referrerId: z.number(),
      referredName: z.string().min(1),
      referredPhone: z.string().optional(),
      referredEmail: z.string().optional(),
      rewardDescription: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const code = randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
      await createReferral({ ...input, code, status: "pending" });
      return { success: true, code };
    }),

  update: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["pending", "booked", "completed", "rewarded"]).optional(),
      referredClientId: z.number().optional(),
      rewardDescription: z.string().optional(),
      rewardAppliedAt: z.date().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateReferral(id, data as any);
      return { success: true };
    }),

  lookup: publicProcedure
    .input(z.object({ code: z.string() }))
    .query(async ({ input }) => {
      const ref = await getReferralByCode(input.code.toUpperCase());
      if (!ref) return null;
      return { referrerName: (await getClientById(ref.referrerId))?.name ?? "A friend", code: ref.code };
    }),
});

// ─── Expenses ─────────────────────────────────────────────────────────────────
const expensesRouter = router({
  list: adminProcedure
    .input(z.object({ from: z.date().optional(), to: z.date().optional(), category: z.string().optional() }).optional())
    .query(async ({ input }) => {
      return listExpenses(input ?? undefined);
    }),

  stats: adminProcedure
    .input(z.object({ year: z.number().optional() }).optional())
    .query(async ({ input }) => {
      return getExpenseStats(input?.year);
    }),

  create: adminProcedure
    .input(z.object({
      date: z.date(),
      category: z.enum(["supplies", "equipment", "rent", "insurance", "marketing", "software", "education", "travel", "utilities", "other"]),
      description: z.string().min(1),
      amount: z.number(),
      vendor: z.string().optional(),
      receiptUrl: z.string().optional(),
      isRecurring: z.boolean().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      await createExpense(input as any);
      return { success: true };
    }),

  update: adminProcedure
    .input(z.object({
      id: z.number(),
      date: z.date().optional(),
      category: z.enum(["supplies", "equipment", "rent", "insurance", "marketing", "software", "education", "travel", "utilities", "other"]).optional(),
      description: z.string().optional(),
      amount: z.number().optional(),
      vendor: z.string().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateExpense(id, data as any);
      return { success: true };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteExpense(input.id);
      return { success: true };
    }),

  /** Scan a receipt image and extract expense data via AI */
  scanReceipt: adminProcedure
    .input(z.object({
      imageBase64: z.string(), // base64-encoded image data
      mimeType: z.string().default("image/jpeg"),
    }))
    .mutation(async ({ input }) => {
      const { invokeLLM } = await import("./_core/llm");

      const result = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `You are a receipt parser. Extract expense information from receipt images.
Return ONLY a JSON object with these fields (no markdown, no explanation):
{
  "vendor": "store/business name",
  "amount": 0.00,
  "date": "YYYY-MM-DD",
  "category": "one of: supplies, equipment, rent, insurance, marketing, software, education, travel, utilities, other",
  "description": "brief description of what was purchased",
  "items": ["list of line items if visible"]
}
If you cannot read the receipt clearly, set the fields you can't determine to null.
Always return valid JSON.`,
          },
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: {
                  url: `data:${input.mimeType};base64,${input.imageBase64}`,
                  detail: "high",
                },
              },
              { type: "text", text: "Parse this receipt and extract the expense details." },
            ],
          },
        ],
      });

      try {
        const raw = result.choices?.[0]?.message?.content;
        const text =
          (typeof raw === "string" ? raw : "").replace(/```json\n?|\n?```/g, "").trim() || "{}";
        const parsed = JSON.parse(text);
        return {
          success: true,
          data: {
            vendor: parsed.vendor ?? null,
            amount: typeof parsed.amount === "number" ? parsed.amount : null,
            date: parsed.date ?? null,
            category: parsed.category ?? "other",
            description: parsed.description ?? null,
            items: parsed.items ?? [],
          },
        };
      } catch {
        return { success: false, data: null, error: "Could not parse receipt" };
      }
    }),

  /** Log an expense from natural language via AI (chat-based entry) */
  logFromText: adminProcedure
    .input(z.object({ text: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const { invokeLLM } = await import("./_core/llm");

      const result = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `You are an expense logger. Parse natural language into structured expense data.
Return ONLY a JSON object:
{
  "vendor": "store name or null",
  "amount": 0.00,
  "date": "YYYY-MM-DD (use today ${new Date().toISOString().split("T")[0]} if not specified)",
  "category": "one of: supplies, equipment, rent, insurance, marketing, software, education, travel, utilities, other",
  "description": "brief description"
}
Always return valid JSON, no markdown.`,
          },
          { role: "user", content: input.text },
        ],
      });

      try {
        const raw = result.choices?.[0]?.message?.content;
        const text =
          (typeof raw === "string" ? raw : "").replace(/```json\n?|\n?```/g, "").trim() || "{}";
        const parsed = JSON.parse(text);
        // Auto-create the expense
        const expenseData = {
          vendor: parsed.vendor ?? null,
          amount: typeof parsed.amount === "number" ? parsed.amount : 0,
          date: parsed.date ? new Date(parsed.date) : new Date(),
          category: parsed.category ?? "other",
          description: parsed.description ?? input.text,
        };
        await createExpense(expenseData as any);
        return { success: true, expense: expenseData };
      } catch {
        return { success: false, expense: null, error: "Could not parse expense from text" };
      }
    }),
});

// ─── Invoices ─────────────────────────────────────────────────────────────────
const invoicesRouter = router({
  list: adminProcedure
    .input(z.object({ status: z.string().optional(), clientId: z.number().optional() }).optional())
    .query(async ({ input }) => {
      return listInvoices(input ?? undefined);
    }),

  create: adminProcedure
    .input(z.object({
      clientId: z.number(),
      appointmentId: z.number().optional(),
      lineItems: z.array(z.object({ description: z.string(), quantity: z.number(), unitPrice: z.number(), total: z.number() })),
      subtotal: z.number(),
      tax: z.number().default(0),
      discount: z.number().default(0),
      total: z.number(),
      dueDate: z.date().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const invoiceNumber = await getNextInvoiceNumber();
      await createInvoice({ ...input, invoiceNumber, status: "draft" } as any);
      return { success: true, invoiceNumber };
    }),

  update: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["draft", "sent", "paid", "overdue", "cancelled"]).optional(),
      paidAt: z.date().optional(),
      sentAt: z.date().optional(),
      notes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateInvoice(id, data as any);
      return { success: true };
    }),
});

// ─── Marketing Campaigns ─────────────────────────────────────────────────────
const campaignsRouter = router({
  list: adminProcedure.query(async () => {
    return listCampaigns();
  }),

  create: adminProcedure
    .input(z.object({
      name: z.string().min(1),
      channel: z.enum(["sms", "email", "both"]).default("both"),
      subject: z.string().optional(),
      body: z.string().min(1),
      audienceFilter: z.object({
        status: z.array(z.string()).optional(),
        lastVisitBefore: z.string().optional(),
        lastVisitAfter: z.string().optional(),
        serviceType: z.string().optional(),
      }).optional(),
      imageUrl: z.string().max(512).optional(),
      scheduledAt: z.date().optional(),
    }))
    .mutation(async ({ input }) => {
      // Count matching audience
      const allClients = await listClients();
      let audience = allClients;
      if (input.audienceFilter?.status?.length) {
        audience = audience.filter((c) => input.audienceFilter!.status!.includes(c.status));
      }
      await createCampaign({ ...input, audienceCount: audience.length, status: input.scheduledAt ? "scheduled" : "draft" } as any);
      return { success: true, audienceCount: audience.length };
    }),

  update: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["draft", "scheduled", "sending", "sent", "cancelled"]).optional(),
      name: z.string().optional(),
      body: z.string().optional(),
      subject: z.string().optional(),
      imageUrl: z.string().max(512).nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateCampaign(id, data as any);
      return { success: true };
    }),

  /** Deliver a campaign right now (SMS to consented clients, email to the rest). */
  send: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const result = await sendCampaignNow(input.id);
      if (!result.ok) throw new Error(result.error ?? "Send failed");
      return result;
    }),
});

// ─── Shop (products + Stripe Checkout; orders recorded via webhook) ──────────
const shopRouter = router({
  /** Public: active products for the shop page. */
  products: publicProcedure.query(async () => {
    const all = await listProducts(true);
    return all.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      priceCents: p.priceCents,
      imageUrl: p.imageUrl,
      category: p.category,
      badge: p.badge,
    }));
  }),

  /** Public: start a Stripe Checkout for one product (quantity adjustable on Stripe's page). */
  checkout: publicProcedure
    .input(z.object({ productId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const { isStripeConfigured, createProductCheckoutSession } = await import("./integrations/stripe");
      const zelleMode = ((await getBusinessSettings())?.paymentMode ?? "zelle") === "zelle";
      if (!zelleMode && !isStripeConfigured()) {
        return { success: false as const, reason: "not_configured" as const, url: null };
      }
      const product = await getProductById(input.productId);
      if (!product || !product.isActive) {
        return { success: false as const, reason: "not_found" as const, url: null };
      }
      if (zelleMode) {
        return { success: false as const, reason: "zelle" as const, url: null, totalCents: product.priceCents };
      }
      const proto = (ctx.req.headers["x-forwarded-proto"] as string) || ctx.req.protocol || "https";
      const host = ctx.req.headers.host || "localhost:3000";
      const base = process.env.PUBLIC_BASE_URL || `${proto}://${host}`;
      const session = await createProductCheckoutSession({
        productId: product.id,
        productName: product.name,
        priceCents: product.priceCents,
        imageUrl: product.imageUrl,
        successUrl: `${base}/shop?purchase=success`,
        cancelUrl: `${base}/shop?purchase=cancelled`,
      });
      if (!session) {
        return { success: false as const, reason: "stripe_error" as const, url: null };
      }
      return { success: true as const, url: session.url, reason: null };
    }),

  /**
   * Public: start a Stripe Checkout for a whole cart. Prices always come from
   * the DB — the client only says which products and how many.
   */
  checkoutCart: publicProcedure
    .input(
      z.object({
        items: z
          .array(
            z.object({
              productId: z.number().int().positive(),
              quantity: z.number().int().min(1).max(10),
            })
          )
          .max(20),
        packageIds: z.array(z.number().int().positive()).max(3).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { isStripeConfigured, createCartCheckoutSession } = await import("./integrations/stripe");
      const zelleMode = ((await getBusinessSettings())?.paymentMode ?? "zelle") === "zelle";
      if (!zelleMode && !isStripeConfigured()) {
        return { success: false as const, reason: "not_configured" as const, url: null };
      }
      if (input.items.length === 0 && (input.packageIds?.length ?? 0) === 0) {
        return { success: false as const, reason: "not_found" as const, url: null };
      }
      const packageLines: Array<{ packageId: number; name: string; priceCents: number }> = [];
      for (const pid of Array.from(new Set(input.packageIds ?? []))) {
        const pkg = await getPackageById(pid);
        if (!pkg || !pkg.isActive) {
          return { success: false as const, reason: "not_found" as const, url: null };
        }
        packageLines.push({ packageId: pkg.id, name: pkg.name, priceCents: pkg.priceCents });
      }
      // Merge duplicate product lines, then price each from the DB.
      const wanted = new Map<number, number>();
      for (const item of input.items) {
        wanted.set(item.productId, Math.min((wanted.get(item.productId) ?? 0) + item.quantity, 10));
      }
      const lines = [];
      for (const [productId, quantity] of Array.from(wanted.entries())) {
        const product = await getProductById(productId);
        if (!product || !product.isActive) {
          return { success: false as const, reason: "not_found" as const, url: null };
        }
        lines.push({
          productId: product.id,
          productName: product.name,
          priceCents: product.priceCents,
          imageUrl: product.imageUrl,
          quantity,
        });
      }
      // Zelle mode: no online charge — hand the client the DB-priced total so
      // the UI can show Zelle instructions (fulfillment arranged by text).
      if (zelleMode) {
        const totalCents =
          lines.reduce((n, l) => n + l.priceCents * l.quantity, 0) +
          packageLines.reduce((n, p) => n + p.priceCents, 0);
        return { success: false as const, reason: "zelle" as const, url: null, totalCents };
      }
      const proto = (ctx.req.headers["x-forwarded-proto"] as string) || ctx.req.protocol || "https";
      const host = ctx.req.headers.host || "localhost:3000";
      const base = process.env.PUBLIC_BASE_URL || `${proto}://${host}`;
      const session = await createCartCheckoutSession({
        items: lines,
        packages: packageLines.length ? packageLines : undefined,
        successUrl: `${base}/shop?purchase=success`,
        cancelUrl: `${base}/shop?purchase=cancelled`,
      });
      if (!session) {
        return { success: false as const, reason: "stripe_error" as const, url: null };
      }
      return { success: true as const, url: session.url, reason: null };
    }),

  /** Admin: all products, including inactive. */
  adminProducts: adminProcedure.query(async () => listProducts(false)),

  createProduct: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        priceCents: z.number().int().positive(),
        imageUrl: z.string().url().optional(),
        category: z.string().max(64).optional(),
        badge: z.string().max(64).optional(),
        isActive: z.boolean().default(true),
        sortOrder: z.number().int().default(0),
      })
    )
    .mutation(async ({ input }) => {
      await createProduct({
        name: input.name,
        description: input.description ?? null,
        priceCents: input.priceCents,
        imageUrl: input.imageUrl ?? null,
        category: input.category?.trim() || null,
        badge: input.badge?.trim() || null,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
      });
      return { success: true };
    }),

  updateProduct: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        priceCents: z.number().int().positive().optional(),
        imageUrl: z.string().url().nullable().optional(),
        category: z.string().max(64).nullable().optional(),
        badge: z.string().max(64).nullable().optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().int().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateProduct(id, data as any);
      return { success: true };
    }),

  deleteProduct: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteProduct(input.id);
      return { success: true };
    }),

  /** Admin: recent orders (buyer, product, amount, status). */
  orders: adminProcedure.query(async () => listOrders()),

  /**
   * Admin: bookkeeping status update (e.g. mark fulfilled). Marking "refunded"
   * here does NOT move money — issue the actual refund from the Stripe dashboard.
   */
  updateOrderStatus: adminProcedure
    .input(z.object({ id: z.number(), status: z.enum(["paid", "fulfilled", "refunded", "cancelled"]) }))
    .mutation(async ({ input }) => {
      await updateOrder(input.id, { status: input.status });
      return { success: true };
    }),
});

// ─── Packages (multi-session blocks) ─────────────────────────────────────────
const packagesRouter = router({
  /** Public: active packages for the /packages page. */
  list: publicProcedure.query(async () => {
    const all = await listPackages(true);
    return all.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      tagline: p.tagline,
      priceCents: p.priceCents,
      sessionsTotal: p.sessionsTotal,
      savingsCents: p.savingsCents,
      // MariaDB returns JSON columns as strings; MySQL returns them parsed.
      bullets: (Array.isArray(p.bullets)
        ? p.bullets
        : typeof p.bullets === "string"
          ? (() => { try { return JSON.parse(p.bullets); } catch { return []; } })()
          : []) as string[],
      kind: p.kind,
      expiresMonths: p.expiresMonths,
    }));
  }),

  /**
   * Public: buy a package through Stripe Checkout. The client_packages row is
   * created by the webhook (buyer identified by the checkout email), so
   * abandoned checkouts leave nothing behind.
   */
  purchase: publicProcedure
    .input(z.object({ packageId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const { isStripeConfigured, createPackageCheckoutSession } = await import("./integrations/stripe");
      const zelleMode = ((await getBusinessSettings())?.paymentMode ?? "zelle") === "zelle";
      if (!zelleMode && !isStripeConfigured()) {
        return { success: false as const, reason: "not_configured" as const, url: null };
      }
      const pkg = await getPackageById(input.packageId);
      if (!pkg || !pkg.isActive) {
        return { success: false as const, reason: "not_found" as const, url: null };
      }
      if (zelleMode) {
        return { success: false as const, reason: "zelle" as const, url: null, totalCents: pkg.priceCents };
      }
      const proto = (ctx.req.headers["x-forwarded-proto"] as string) || ctx.req.protocol || "https";
      const host = ctx.req.headers.host || "localhost:3000";
      const base = process.env.PUBLIC_BASE_URL || `${proto}://${host}`;
      const session = await createPackageCheckoutSession({
        packageId: pkg.id,
        packageName: `${pkg.name} — package`,
        priceCents: pkg.priceCents,
        successUrl: `${base}/packages?purchase=success`,
        cancelUrl: `${base}/packages?purchase=cancelled`,
      });
      if (!session) {
        return { success: false as const, reason: "stripe_error" as const, url: null };
      }
      return { success: true as const, url: session.url, reason: null };
    }),
});

// ─── Waitlist (auto-fill cancellations) ──────────────────────────────────────
const waitlistRouter = router({
  /** Public: join the waitlist. Find-or-creates the client and records consent. */
  join: publicProcedure
    .input(
      z.object({
        name: z.string().min(1),
        phone: z.string().min(1),
        email: z.string().email(),
        serviceName: z.string().min(1),
        durationMinutes: z.number(),
        price: z.number().optional(),
        preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        notes: z.string().optional(),
        smsConsent: z.boolean().default(false),
      })
    )
    .mutation(async ({ input }) => {
      let client = await findClientByEmailOrPhone(input.email, input.phone);
      let clientId: number;
      if (client) {
        clientId = client.id;
        if (input.smsConsent) {
          await updateClient(clientId, { smsConsent: true, smsConsentAt: new Date(), smsOptOutAt: null });
        }
      } else {
        const result = await createClient({
          name: input.name,
          phone: normalizePhone(input.phone),
          email: input.email,
          channel: "both",
          status: "active",
          summary: `Joined waitlist: ${input.serviceName}`,
          lastMessages: [],
          smsConsent: input.smsConsent,
          smsConsentAt: input.smsConsent ? new Date() : null,
        });
        clientId = (result as any).insertId;
      }
      await createWaitlistEntry({
        clientId,
        name: input.name,
        phone: normalizePhone(input.phone),
        email: input.email,
        serviceName: input.serviceName,
        durationMinutes: input.durationMinutes,
        price: input.price ?? null,
        preferredDate: input.preferredDate ?? null,
        notes: input.notes ?? null,
        status: "waiting",
      });
      await notifyOwner({
        title: `📝 Waitlist join: ${input.name}`,
        content: `${input.serviceName}${input.preferredDate ? ` — wants ${input.preferredDate}` : ""}`,
      });
      return { success: true };
    }),

  /** Admin: list entries (all, or only active). */
  list: adminProcedure
    .input(z.object({ activeOnly: z.boolean().optional() }).optional())
    .query(async ({ input }) => listWaitlistEntries(input?.activeOnly ?? false)),

  /** Admin: remove an entry. */
  remove: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await updateWaitlistEntry(input.id, { status: "cancelled" });
      return { success: true };
    }),

  /** Admin: manually offer a date to everyone waiting for it. */
  notifyDate: adminProcedure
    .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
    .mutation(async ({ input }) => {
      const notified = await notifyWaitlistForFreedSlot({
        startTime: new Date(`${input.date}T12:00:00Z`),
      });
      return { success: true, notified };
    }),
});

// ─── Account (customer self-service — any authenticated user) ────────────────

/** Fields a customer may see about their own appointment (no internal notes). */
const toCustomerAppointment = (a: Appointment) => ({
  id: a.id,
  serviceType: a.serviceType,
  durationMinutes: a.durationMinutes,
  price: a.price,
  startTime: a.startTime,
  endTime: a.endTime,
  status: a.status,
  depositStatus: a.depositStatus,
  depositAmountCents: a.depositAmountCents,
  homework: a.homework,
});

async function resolveOwnClientId(user: Parameters<typeof ensureUserClientLink>[0]): Promise<number | null> {
  try {
    return await ensureUserClientLink(user);
  } catch (err) {
    console.error("[account] user↔client link failed:", err);
    return null;
  }
}

const accountRouter = router({
  /** The signed-in user plus their linked CRM client record (linked lazily by email). */
  me: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    const client = clientId ? await getClientById(clientId) : undefined;
    return {
      user: {
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        role: ctx.user.role,
      },
      client: client
        ? {
            id: client.id,
            name: client.name,
            phone: client.phone,
            email: client.email,
            smsConsent: client.smsConsent,
            cardBrand: client.cardBrand,
            cardLast4: client.cardLast4,
            hasCardOnFile: Boolean(client.stripePaymentMethodId),
          }
        : null,
    };
  }),

  /**
   * Start a Stripe-hosted card-save (setup mode — nothing is charged).
   * We store only tokenized references; raw card data never touches us.
   */
  getCardSetupLink: protectedProcedure.mutation(async ({ ctx }) => {
    const { isStripeConfigured, getOrCreateStripeCustomer, createCardSetupSession } =
      await import("./integrations/stripe");
    if (!isStripeConfigured()) {
      return { success: false as const, url: null, reason: "not_configured" as const };
    }
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) {
      throw new Error("No client profile is linked to this account yet — book a session first.");
    }
    const client = await getClientById(clientId);
    if (!client) throw new Error("Client not found");

    const customerId = await getOrCreateStripeCustomer({
      existingCustomerId: client.stripeCustomerId,
      email: client.email,
      name: client.name,
      clientId,
    });
    if (!customerId) {
      return { success: false as const, url: null, reason: "stripe_error" as const };
    }
    if (!client.stripeCustomerId) {
      await updateClient(clientId, { stripeCustomerId: customerId });
    }

    const proto = (ctx.req.headers["x-forwarded-proto"] as string) || ctx.req.protocol || "https";
    const host = ctx.req.headers.host || "localhost:3000";
    const base = process.env.PUBLIC_BASE_URL || `${proto}://${host}`;
    const session = await createCardSetupSession({
      customerId,
      clientId,
      successUrl: `${base}/account?card=saved`,
      cancelUrl: `${base}/account?card=cancelled`,
    });
    if (!session) {
      return { success: false as const, url: null, reason: "stripe_error" as const };
    }
    return { success: true as const, url: session.url, reason: null };
  }),

  /** Remove the customer's saved card (detaches it in Stripe too). */
  removeCard: protectedProcedure.mutation(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) throw new Error("No client profile is linked to this account yet.");
    const client = await getClientById(clientId);
    if (!client?.stripePaymentMethodId) return { success: true };
    const { detachPaymentMethod } = await import("./integrations/stripe");
    await detachPaymentMethod(client.stripePaymentMethodId);
    await updateClient(clientId, {
      stripePaymentMethodId: null,
      cardBrand: null,
      cardLast4: null,
      cardSavedAt: null,
    });
    return { success: true };
  }),

  /** Update the customer's own contact details and SMS consent. */
  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(255).optional(),
        phone: z.string().min(7).max(32).optional(),
        smsConsent: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const clientId = await resolveOwnClientId(ctx.user);
      if (!clientId) {
        throw new Error("No client profile is linked to this account yet — book a session first.");
      }
      const data: Record<string, unknown> = {};
      if (input.name !== undefined) data.name = input.name.trim();
      if (input.phone !== undefined) data.phone = input.phone.trim();
      if (input.smsConsent !== undefined) {
        data.smsConsent = input.smsConsent;
        if (input.smsConsent) {
          data.smsConsentAt = new Date();
          data.smsOptOutAt = null;
        } else {
          // Treat turning the toggle off as an opt-out: all sends suppress.
          data.smsOptOutAt = new Date();
        }
      }
      if (Object.keys(data).length > 0) {
        await updateClient(clientId, data as any);
      }
      return { success: true };
    }),

  /**
   * Cancel the customer's own appointment. Outside the 48-hour window the
   * deposit auto-refunds via Stripe; inside it, the deposit is retained per
   * the cancellation policy. Cancellation always proceeds even if the refund
   * call fails — Yessenia is alerted loudly to refund manually.
   */
  cancelAppointment: protectedProcedure
    .input(z.object({ appointmentId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const clientId = await resolveOwnClientId(ctx.user);
      if (!clientId) {
        throw new Error("No client profile is linked to this account yet.");
      }
      const appt = await getAppointmentById(input.appointmentId);
      if (!appt || appt.clientId !== clientId) {
        throw new Error("Appointment not found");
      }
      if (appt.status === "cancelled" || appt.status === "completed" || appt.status === "no_show") {
        throw new Error("This appointment can no longer be cancelled online.");
      }
      if (appt.startTime.getTime() <= Date.now()) {
        throw new Error("This appointment has already started.");
      }

      const hoursUntil = (appt.startTime.getTime() - Date.now()) / 3_600_000;
      const withinFreeWindow = hoursUntil >= 48;

      let refunded = false;
      let refundError: string | null = null;
      if (withinFreeWindow && appt.depositStatus === "paid" && appt.stripePaymentIntentId) {
        const { refundDeposit } = await import("./integrations/stripe");
        const result = await refundDeposit(appt.stripePaymentIntentId);
        refunded = result.success;
        if (!result.success) refundError = result.error ?? "refund failed";
      }

      await updateAppointment(appt.id, {
        status: "cancelled",
        ...(refunded ? { depositStatus: "refunded" as const } : {}),
      });

      // A cancelled package session goes back on the balance.
      if (appt.clientPackageId) {
        await returnPackageSession(appt.clientPackageId).catch(() => undefined);
      }

      // Remove the calendar event so the slot reopens everywhere.
      if (appt.googleEventId) {
        const settings = await getBusinessSettings();
        if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
          await cancelCalendarEvent(
            settings.googleRefreshToken ?? null,
            settings.googleCalendarId ?? null,
            appt.googleEventId
          );
        }
      }

      // Cancellation-policy bookkeeping (counts + auto-flag repeat offenders)
      // and offer the freed slot to anyone on the waitlist.
      await recordClientCancellation(clientId, { late: !withinFreeWindow });
      await notifyWaitlistForFreedSlot(appt).catch(() => undefined);

      const client = await getClientById(clientId);
      const when = `${formatCentralDate(appt.startTime)} at ${formatCentralTime(appt.startTime)}`;
      const depositNote = refunded
        ? "deposit refunded"
        : refundError
          ? `REFUND FAILED — refund manually in Stripe (${refundError})`
          : withinFreeWindow
            ? "no deposit to refund"
            : "inside 48h — deposit retained";
      await notifyOwner({
        title: `❌ Cancellation: ${client?.name ?? "Client"}`,
        content: `${appt.serviceType} on ${when} — ${depositNote}`,
      });
      await createNotification({
        type: "custom",
        recipient: "yessenia",
        clientId,
        appointmentId: appt.id,
        messageId: null,
        channel: "push",
        body: `Client cancelled: ${appt.serviceType} on ${when} (${depositNote})`,
        status: "sent",
        sentAt: new Date(),
      });
      await alertOwnerSms(
        `Yessie AI: ${client?.name ?? "A client"} cancelled ${appt.serviceType} on ${when}. ${depositNote}.`,
        { clientId }
      );

      return { success: true, refunded, withinFreeWindow, refundError };
    }),

  /** The customer's own packages and membership, with draw-down progress. */
  packages: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return { packages: [], membership: null };
    const { listClientPackages } = await import("./db");
    const rows = await listClientPackages(clientId);
    const shaped = rows.map((p) => ({
      id: p.id,
      name: p.name,
      sessionsTotal: p.sessionsTotal,
      sessionsUsed: p.sessionsUsed,
      status: p.status,
      expiresAt: p.expiresAt,
      purchasedAt: p.purchasedAt,
    }));
    const pkgIds = rows.map((r) => r.packageId);
    const catalog = await listPackages(false);
    const membershipIds = new Set(catalog.filter((c) => c.kind === "membership").map((c) => c.id));
    return {
      packages: shaped.filter((_, i) => !membershipIds.has(pkgIds[i])),
      membership: shaped.find((_, i) => membershipIds.has(pkgIds[i]) && rows[i].status === "active") ?? null,
    };
  }),

  /**
   * Move the customer's own upcoming appointment to a new slot. Same overlap
   * guard as booking; the calendar event and reminders follow the new time.
   */
  reschedule: protectedProcedure
    .input(z.object({ appointmentId: z.number(), startTime: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const clientId = await resolveOwnClientId(ctx.user);
      if (!clientId) throw new Error("No client profile is linked to this account yet.");
      const appt = await getAppointmentById(input.appointmentId);
      if (!appt || appt.clientId !== clientId) throw new Error("Appointment not found");
      if (appt.status === "cancelled" || appt.status === "completed" || appt.status === "no_show") {
        throw new Error("This appointment can no longer be rescheduled online.");
      }
      if (appt.startTime.getTime() <= Date.now()) {
        throw new Error("This appointment has already started.");
      }
      const start = new Date(input.startTime);
      if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) {
        throw new Error("Please pick a future time.");
      }
      const end = new Date(start.getTime() + appt.durationMinutes * 60 * 1000);
      try {
        await rescheduleAppointmentChecked(appt.id, start, end);
      } catch (err) {
        if (err instanceof SlotTakenError) {
          throw new Error("Sorry, that time was just booked. Please choose another slot.");
        }
        throw err;
      }

      // Move the calendar event with the appointment.
      const settings = await getBusinessSettings();
      if (appt.googleEventId && settings && isCalendarConfigured(settings.googleRefreshToken)) {
        await cancelCalendarEvent(
          settings.googleRefreshToken ?? null,
          settings.googleCalendarId ?? null,
          appt.googleEventId
        ).catch(() => undefined);
      }
      const client = await getClientById(clientId);
      if (settings && isCalendarConfigured(settings.googleRefreshToken)) {
        const eventId = await syncAppointmentToCalendar({
          refreshToken: settings.googleRefreshToken ?? null,
          calendarId: settings.googleCalendarId ?? null,
          clientName: client?.name ?? "Client",
          clientEmail: client?.email ?? undefined,
          serviceType: appt.serviceType,
          startTime: start,
          endTime: end,
          notes: appt.notes ?? undefined,
          businessName: settings.businessName,
        });
        await updateAppointment(appt.id, { googleEventId: eventId ?? null });
      }

      const when = `${formatCentralDate(start)} at ${formatCentralTime(start)}`;
      await notifyOwner({
        title: `🔁 Rescheduled: ${client?.name ?? "Client"}`,
        content: `${appt.serviceType} moved to ${when}`,
      });
      await createNotification({
        type: "custom",
        recipient: "yessenia",
        clientId,
        appointmentId: appt.id,
        messageId: null,
        channel: "push",
        body: `Client rescheduled: ${appt.serviceType} → ${when}`,
        status: "sent",
        sentAt: new Date(),
      });
      return { success: true };
    }),

  /** The customer's outstanding balance (latest unpaid invoice), if any. */
  balance: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return null;
    const invoice = await getUnpaidInvoiceForClient(clientId);
    if (!invoice) return null;
    const daysOut = Math.max(0, Math.floor((Date.now() - invoice.createdAt.getTime()) / 86_400_000));
    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      total: invoice.total,
      status: invoice.status,
      daysOut,
      description: invoice.lineItems?.[0]?.description ?? null,
    };
  }),

  /** Pay an open invoice through Stripe Checkout (flag-gated on keys). */
  payInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const { isStripeConfigured, createInvoiceCheckoutSession } = await import("./integrations/stripe");
      if (!isStripeConfigured()) {
        return { success: false as const, reason: "not_configured" as const, url: null };
      }
      const clientId = await resolveOwnClientId(ctx.user);
      if (!clientId) throw new Error("No client profile is linked to this account yet.");
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice || invoice.clientId !== clientId) throw new Error("Invoice not found");
      if (invoice.status !== "sent" && invoice.status !== "overdue") {
        throw new Error("This invoice isn't payable online.");
      }
      const proto = (ctx.req.headers["x-forwarded-proto"] as string) || ctx.req.protocol || "https";
      const host = ctx.req.headers.host || "localhost:3000";
      const base = process.env.PUBLIC_BASE_URL || `${proto}://${host}`;
      const session = await createInvoiceCheckoutSession({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amountCents: Math.round(invoice.total * 100),
        clientEmail: ctx.user.email,
        successUrl: `${base}/account?invoice=paid`,
        cancelUrl: `${base}/account?invoice=cancelled`,
      });
      if (!session) {
        return { success: false as const, reason: "stripe_error" as const, url: null };
      }
      return { success: true as const, url: session.url, reason: null };
    }),

  /** Referral share link + progress toward the free-session reward. */
  referralInfo: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return null;
    const code = `YB${clientId.toString(36).toUpperCase()}`;
    const rows = await listReferralsByReferrer(clientId);
    const credited = rows.filter((r) => r.status !== "pending").length;
    return { code, path: `/book?ref=${code}`, credited, target: 3 };
  }),

  /** Active intake/consent forms and whether the customer has completed each. */
  intakeForms: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return [];
    const templates = await listIntakeTemplates(true);
    return Promise.all(
      templates.map(async (t) => ({
        templateId: t.id,
        name: t.name,
        category: t.category,
        completed: await hasClientCompletedTemplate(clientId, t.id),
      }))
    );
  }),

  /**
   * Mint a fresh signing link for the customer's own intake/consent forms.
   * Reuses the public /intake/:token page (signature capture, signedAt + IP).
   */
  getIntakeLink: protectedProcedure.mutation(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) {
      throw new Error("No client profile is linked to this account yet — book a session first.");
    }
    const token = randomUUID().replace(/-/g, "");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await createIntakeToken({ token, clientId, expiresAt });
    return { path: `/intake/${token}` };
  }),

  /** The customer's own active waitlist entries. */
  waitlist: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return [];
    const rows = await listWaitlistByClient(clientId);
    return rows
      .filter((w) => w.status === "waiting" || w.status === "notified")
      .map((w) => ({
        id: w.id,
        serviceName: w.serviceName,
        preferredDate: w.preferredDate,
        status: w.status,
        createdAt: w.createdAt,
      }));
  }),

  /** Leave a waitlist entry the customer owns. */
  leaveWaitlist: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const clientId = await resolveOwnClientId(ctx.user);
      const entry = await getWaitlistEntry(input.id);
      if (!clientId || !entry || entry.clientId !== clientId) {
        throw new Error("Waitlist entry not found");
      }
      await updateWaitlistEntry(input.id, { status: "cancelled" });
      return { success: true };
    }),

  /** The customer's own shop orders. */
  orders: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return [];
    const rows = await listOrdersByClient(clientId);
    return rows.map((o) => ({
      id: o.id,
      productName: o.productName,
      quantity: o.quantity,
      amountCents: o.amountCents,
      status: o.status,
      createdAt: o.createdAt,
    }));
  }),

  /** The customer's own appointments: upcoming (soonest first) and recent past. */
  appointments: protectedProcedure.query(async ({ ctx }) => {
    const clientId = await resolveOwnClientId(ctx.user);
    if (!clientId) return { upcoming: [], past: [] };
    const appts = await listAppointments({ clientId });
    const now = new Date();
    const isUpcoming = (a: Appointment) =>
      a.startTime >= now && a.status !== "cancelled" && a.status !== "no_show";
    return {
      upcoming: appts.filter(isUpcoming).map(toCustomerAppointment),
      past: appts
        .filter((a) => !isUpcoming(a))
        .reverse()
        .slice(0, 20)
        .map(toCustomerAppointment),
    };
  }),
});

// ─── App Router ───────────────────────────────────────────────────────────────
export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  account: accountRouter,
  clients: clientsRouter,
  messages: messagesRouter,
  appointments: appointmentsRouter,
  timeBlocks: timeBlocksRouter,
  settings: settingsRouter,
  analytics: analyticsRouter,
  admin: adminRouter,
  integrations: integrationsRouter,
  booking: bookingRouter,
  shop: shopRouter,
  packages: packagesRouter,
  waitlist: waitlistRouter,
  intake: intakeRouter,
  intakePublic: intakePublicRouter,
  contact: contactRouter,
  reviews: reviewsRouter,
  reviewPublic: reviewPublicRouter,
  blog: blogRouter,
  blogPublic: blogPublicRouter,
  referrals: referralsRouter,
  expenses: expensesRouter,
  invoices: invoicesRouter,
  campaigns: campaignsRouter,
  seed: seedRouter,
});

export type AppRouter = typeof appRouter;
