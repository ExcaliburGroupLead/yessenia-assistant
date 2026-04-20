import { COOKIE_NAME } from "@shared/const";
import { randomUUID } from "crypto";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { portalProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  PORTAL_COOKIE_NAME,
  PORTAL_SESSION_TTL_MS,
  MAGIC_LINK_TTL_MS,
  generateOpaqueToken,
} from "./_core/clientSession";
import { notifyOwner } from "./_core/notification";
import { z } from "zod";
import {
  listClients,
  getClientById,
  createClient,
  updateClient,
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
  updateAppointment,
  getBusinessSettings,
  upsertBusinessSettings,
  listNotifications,
  createNotification,
  getAnalyticsMetrics,
  findClientByEmailOrPhone,
  getAppointmentsForDate,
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
  createMagicLinkToken,
  getMagicLinkToken,
  markMagicLinkUsed,
  createClientSession,
  deleteClientSession,
  findClientByEmail,
  listServicePackages,
  getServicePackage,
  createServicePackage,
  updateServicePackage,
  deleteServicePackage,
  listClientPackages,
  getClientPackage,
  createClientPackage,
  redeemClientPackage,
  restoreClientPackageSession,
} from "./db";
import { processMessage, buildSystemInfo } from "./aiAgent";
import { seedDatabase } from "./seed";
import { syncAppointmentToCalendar, updateCalendarEvent, cancelCalendarEvent } from "./integrations/googleCalendar";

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
  list: protectedProcedure.query(async () => {
    return listClients();
  }),

  get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const client = await getClientById(input.id);
    if (!client) throw new Error("Client not found");
    const notes = await getClientNotes(input.id);
    const thread = await getClientThread(input.id);
    const appts = await listAppointments({ clientId: input.id });
    return { client, notes, thread, appointments: appts };
  }),

  create: protectedProcedure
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
        phone: input.phone ?? null,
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

  update: protectedProcedure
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
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateClient(id, data as any);
      return { success: true };
    }),

  addNote: protectedProcedure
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
});

// ─── Messages ─────────────────────────────────────────────────────────────────
const messagesRouter = router({
  inbox: protectedProcedure
    .input(z.object({ status: z.string().optional() }).optional())
    .query(async ({ input }) => {
      return getInboxMessages();
    }),

  thread: protectedProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      return getClientThread(input.clientId);
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getMessageById(input.id);
    }),

  updateStatus: protectedProcedure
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

  sendReply: protectedProcedure
    .input(
      z.object({
        clientId: z.number(),
        body: z.string().min(1),
        channel: z.enum(["sms", "email"]).default("sms"),
        originalMessageId: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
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
        sentAt: new Date(),
      });
      if (input.originalMessageId) {
        await updateMessage(input.originalMessageId, { status: "sent" });
      }
      await appendClientMessage(input.clientId, `[Yessenia]: ${input.body}`);
      return { success: true };
    }),

  ingest: protectedProcedure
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
      const systemInfo = buildSystemInfo(
        settings ?? {
          id: 1,
          businessName: "Yessenia's Massage Therapy",
          ownerName: "Yessenia",
          phone: null,
          email: null,
          autoReplyThreshold: 0.85,
          handOffThreshold: 0.65,
          businessHours: null,
          services: null,
          cancellationPolicy: "24-hour cancellation notice required.",
          bookingBufferMinutes: 15,
          googleCalendarId: null,
          googleRefreshToken: null,
          updatedAt: new Date(),
        }
      );

      // Process with AI agent
      const agentOutput = await processMessage({
        message: input.body,
        senderType: input.senderType,
        lastMessages: Array.isArray(client.lastMessages) ? client.lastMessages : [],
        clientSummary: client.summary ?? `Client: ${client.name}`,
        systemInfo,
        clientFlags: {
          noShowCount: client.noShowCount,
          rescheduleCount: client.rescheduleCount,
          isFlagged: client.isFlagged,
          status: client.status,
        },
      });

      // Determine status based on action
      const autoThreshold = settings?.autoReplyThreshold ?? 0.85;
      const newStatus =
        agentOutput.action === "auto" && agentOutput.confidence >= autoThreshold
          ? "ai_replied"
          : "pending_review";

      // Update message with AI results
      const msgId = (result as any).insertId;
      await updateMessage(msgId, {
        status: newStatus,
        intent: agentOutput.intent as any,
        confidence: agentOutput.confidence,
        action: agentOutput.action as any,
        draftReplyToClient: agentOutput.draft_reply_to_client,
        draftReplyToYessenia: agentOutput.draft_reply_to_yessenia,
        reasoning: agentOutput.reasoning,
        calendarAction: agentOutput.calendar_action as any,
        proposedTime: agentOutput.proposed_time ? new Date(agentOutput.proposed_time) : null,
        aiResponse: agentOutput as any,
      });

      // Auto-send if high confidence
      if (newStatus === "ai_replied" && agentOutput.draft_reply_to_client) {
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
      if (agentOutput.action === "hand_off") {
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
      }

      return { success: true, messageId: msgId, agentOutput };
    }),
});

// ─── Appointments ─────────────────────────────────────────────────────────────
const appointmentsRouter = router({
  list: protectedProcedure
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

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getAppointmentById(input.id);
    }),

  create: protectedProcedure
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
      const result = await createAppointment({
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

      const client = await getClientById(input.clientId);
      const apptId = (result as any).insertId;

      // Sync to Google Calendar if configured
      const settings = await getBusinessSettings();
      if (settings?.googleRefreshToken && client) {
        const eventId = await syncAppointmentToCalendar({
          refreshToken: settings.googleRefreshToken,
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

      return { success: true, insertId: apptId };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["scheduled", "confirmed", "completed", "cancelled", "no_show"]).optional(),
        startTime: z.date().optional(),
        endTime: z.date().optional(),
        notes: z.string().optional(),
        serviceType: z.string().optional(),
        price: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;

      // Fetch existing appointment for Google Calendar sync
      const existing = await getAppointmentById(id);

      await updateAppointment(id, data as any);

      // Sync changes to Google Calendar
      if (existing?.googleEventId) {
        const settings = await getBusinessSettings();
        if (settings?.googleRefreshToken) {
          // If cancelled or no_show, delete the calendar event
          if (input.status === "cancelled" || input.status === "no_show") {
            await cancelCalendarEvent(
              settings.googleRefreshToken,
              settings.googleCalendarId ?? null,
              existing.googleEventId
            );
          } else if (input.startTime || input.endTime || input.serviceType) {
            // If rescheduled, update the calendar event
            const client = await getClientById(existing.clientId);
            await updateCalendarEvent(
              settings.googleRefreshToken,
              settings.googleCalendarId ?? null,
              existing.googleEventId,
              {
                summary: input.serviceType
                  ? `${input.serviceType} — ${client?.name ?? "Client"}`
                  : undefined,
                startTime: input.startTime,
                endTime: input.endTime,
              }
            );
          }
        }
      }

      return { success: true };
    }),
});

// ─── Settings ─────────────────────────────────────────────────────────────────
const settingsRouter = router({
  get: protectedProcedure.query(async () => {
    const settings = await getBusinessSettings();
    return settings ?? null;
  }),

  update: protectedProcedure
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
              description: z.string().optional().default(""),
              variants: z
                .array(
                  z.object({
                    durationMinutes: z.number(),
                    price: z.number(),
                  }),
                )
                .min(1),
            }),
          )
          .optional(),
        addOns: z
          .array(
            z.object({
              name: z.string(),
              durationMinutes: z.number(),
              price: z.number(),
              description: z.string().optional(),
            }),
          )
          .optional(),
        cancellationPolicy: z.string().optional(),
        bookingBufferMinutes: z.number().optional(),
        googleCalendarId: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      await upsertBusinessSettings(input as any);
      return { success: true };
    }),
});

// ─── Integrations ────────────────────────────────────────────────────────────
const integrationsRouter = router({
  status: protectedProcedure.query(async () => {
    const { isTwilioConfigured, getTwilioPhone } = await import("./integrations/twilio");
    const { isGoogleConfigured } = await import("./integrations/gmail");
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
    };
  }),

  testSms: protectedProcedure
    .input(z.object({ to: z.string(), message: z.string() }))
    .mutation(async ({ input }) => {
      const { sendSms } = await import("./integrations/twilio");
      return sendSms(input.to, input.message);
    }),

  testEmail: protectedProcedure
    .input(z.object({ to: z.string(), subject: z.string(), body: z.string() }))
    .mutation(async ({ input }) => {
      const { sendEmail } = await import("./integrations/gmail");
      const settings = await getBusinessSettings();
      if (!settings?.googleRefreshToken) {
        return { success: false, error: "Gmail not connected" };
      }
      return sendEmail({ ...input, refreshToken: settings.googleRefreshToken });
    }),

  disconnectGmail: protectedProcedure.mutation(async () => {
    await upsertBusinessSettings({ googleRefreshToken: null });
    return { success: true };
  }),
});

// ─── Analytics ────────────────────────────────────────────────────────────────
const analyticsRouter = router({
  metrics: protectedProcedure.query(async () => {
    return getAnalyticsMetrics();
  }),

  notifications: protectedProcedure.query(async () => {
    return listNotifications();
  }),
});

// ─── Seed ─────────────────────────────────────────────────────────────────────
const seedRouter = router({
  run: protectedProcedure.mutation(async () => {
    await seedDatabase();
    return { success: true };
  }),
  /** Nuke all data and re-seed from scratch */
  reset: protectedProcedure.mutation(async () => {
    const { resetAndReseed } = await import("./seed");
    await resetAndReseed();
    return { success: true };
  }),
});

// ─── Public Booking (no auth required) ────────────────────────────────────────
// Normalize services to new shape: legacy flat services become single-variant.
function normalizeServices(raw: unknown): Array<{
  name: string;
  description: string;
  variants: Array<{ durationMinutes: number; price: number }>;
}> {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: any) => {
    if (Array.isArray(s?.variants) && s.variants.length > 0) {
      return {
        name: String(s.name ?? ""),
        description: String(s.description ?? ""),
        variants: s.variants.map((v: any) => ({
          durationMinutes: Number(v.durationMinutes) || 60,
          price: Number(v.price) || 0,
        })),
      };
    }
    // Legacy: flat service → convert to one-variant form
    return {
      name: String(s.name ?? ""),
      description: String(s.description ?? ""),
      variants: [
        {
          durationMinutes: Number(s.durationMinutes) || 60,
          price: Number(s.price) || 0,
        },
      ],
    };
  });
}

const bookingRouter = router({
  /** Get public business info: name, services, hours */
  info: publicProcedure.query(async () => {
    const settings = await getBusinessSettings();
    if (!settings) return null;
    return {
      businessName: settings.businessName,
      ownerName: settings.ownerName,
      phone: settings.phone,
      email: settings.email,
      services: normalizeServices(settings.services),
      addOns: (settings as any).addOns ?? [],
      businessHours: settings.businessHours ?? {},
      cancellationPolicy: settings.cancellationPolicy ?? "",
      bookingBufferMinutes: settings.bookingBufferMinutes,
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

      const date = new Date(input.date + "T00:00:00");
      const dayName = date.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
      const hours = settings.businessHours as Record<string, { open: string; close: string; enabled: boolean }> | null;
      const dayHours = hours?.[dayName];
      if (!dayHours?.enabled) return { slots: [] };

      const bufferMinutes = settings.bookingBufferMinutes ?? 15;
      const existingAppts = await getAppointmentsForDate(date);

      // Parse open/close times
      const [openH, openM] = dayHours.open.split(":").map(Number);
      const [closeH, closeM] = dayHours.close.split(":").map(Number);

      const slotStart = new Date(date);
      slotStart.setHours(openH, openM, 0, 0);
      const dayEnd = new Date(date);
      dayEnd.setHours(closeH, closeM, 0, 0);

      // Don't allow booking in the past
      const now = new Date();
      if (slotStart < now) {
        slotStart.setTime(now.getTime());
        // Round up to next 30-min slot
        const mins = slotStart.getMinutes();
        const roundedMins = Math.ceil(mins / 30) * 30;
        slotStart.setMinutes(roundedMins, 0, 0);
      }

      const slots: { time: string; display: string }[] = [];

      while (slotStart.getTime() + input.durationMinutes * 60 * 1000 <= dayEnd.getTime()) {
        const slotEnd = new Date(slotStart.getTime() + input.durationMinutes * 60 * 1000);

        // Check for conflicts (slot + buffer must not overlap existing appointments)
        const slotWithBuffer = new Date(slotEnd.getTime() + bufferMinutes * 60 * 1000);
        const hasConflict = existingAppts.some((appt) => {
          const apptStart = new Date(appt.startTime);
          const apptEnd = new Date(appt.endTime).getTime() + bufferMinutes * 60 * 1000;
          return slotStart.getTime() < apptEnd && slotWithBuffer.getTime() > apptStart.getTime();
        });

        if (!hasConflict) {
          slots.push({
            time: slotStart.toISOString(),
            display: slotStart.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }),
          });
        }

        // Advance by 30 minutes
        slotStart.setMinutes(slotStart.getMinutes() + 30);
      }

      return { slots };
    }),

  /** Create a booking — auto-creates or finds client */
  create: publicProcedure
    .input(
      z.object({
        name: z.string().min(1),
        phone: z.string().min(1),
        email: z.string().email(),
        serviceName: z.string().min(1),
        durationMinutes: z.number(),
        price: z.number(),
        startTime: z.string(), // ISO string
        notes: z.string().optional(),
        addOns: z
          .array(
            z.object({
              name: z.string(),
              durationMinutes: z.number(),
              price: z.number(),
            }),
          )
          .optional(),
      })
    )
    .mutation(async ({ input }) => {
      // Find or create client
      let client = await findClientByEmailOrPhone(input.email, input.phone);
      let clientId: number;

      if (client) {
        clientId = client.id;
        // Update name if missing
        if (!client.name || client.name === input.email) {
          await updateClient(clientId, { name: input.name });
        }
      } else {
        const result = await createClient({
          name: input.name,
          phone: input.phone,
          email: input.email,
          channel: "both",
          status: "active",
          noShowCount: 0,
          rescheduleCount: 0,
          isFlagged: false,
          flagReason: null,
          preferences: null,
          summary: `New client booked online: ${input.serviceName}`,
          lastMessages: [],
        });
        clientId = (result as any).insertId;
      }

      const startTime = new Date(input.startTime);
      const endTime = new Date(startTime.getTime() + input.durationMinutes * 60 * 1000);

      // Fold selected add-ons into the notes so they're visible everywhere
      // (calendar, inbox, confirmations) without needing a new column.
      const addOnSummary = input.addOns && input.addOns.length > 0
        ? `Add-ons: ${input.addOns.map((a) => `${a.name} (+${a.durationMinutes}m, $${a.price})`).join(", ")}`
        : "";
      const combinedNotes = [addOnSummary, input.notes ?? ""].filter(Boolean).join("\n");

      const serviceLabel = input.addOns && input.addOns.length > 0
        ? `${input.serviceName} + ${input.addOns.length} add-on${input.addOns.length === 1 ? "" : "s"}`
        : input.serviceName;

      const apptResult = await createAppointment({
        clientId,
        serviceType: serviceLabel,
        durationMinutes: input.durationMinutes,
        price: input.price,
        startTime,
        endTime,
        status: "scheduled",
        googleEventId: null,
        notes: combinedNotes || null,
        reminderSentAt: null,
        confirmationSentAt: null,
      });

      const apptId = (apptResult as any).insertId;

      // Sync to Google Calendar if configured
      const settings = await getBusinessSettings();
      if (settings?.googleRefreshToken) {
        const eventId = await syncAppointmentToCalendar({
          refreshToken: settings.googleRefreshToken,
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

      return {
        success: true,
        appointmentId: apptId,
        clientId,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      };
    }),
});

// ─── Intake Forms (dashboard — protected) ─────────────────────────────────────
const intakeRouter = router({
  /** List all form templates */
  templates: protectedProcedure.query(async () => {
    return listIntakeTemplates();
  }),

  /** Create a new form template */
  createTemplate: protectedProcedure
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
  updateTemplate: protectedProcedure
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
  deleteTemplate: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteIntakeTemplate(input.id);
      return { success: true };
    }),

  /** Get submissions for a client */
  clientSubmissions: protectedProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      return listClientSubmissions(input.clientId);
    }),

  /** Generate a token link for a client to fill out forms */
  generateLink: protectedProcedure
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
      if (tokenRecord.expiresAt < new Date()) throw new Error("This link has expired");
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
        responses: z.record(z.unknown()),
        isSigned: z.boolean().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const tokenRecord = await getIntakeToken(input.token);
      if (!tokenRecord) throw new Error("Invalid link");
      if (tokenRecord.expiresAt < new Date()) throw new Error("Link expired");

      await createIntakeSubmission({
        clientId: tokenRecord.clientId,
        templateId: input.templateId,
        responses: input.responses,
        signedAt: input.isSigned ? new Date() : undefined,
      });

      // Check if all active templates are now completed
      const templates = await listIntakeTemplates(true);
      const allDone = await Promise.all(
        templates.map((t) => hasClientCompletedTemplate(tokenRecord.clientId, t.id))
      );

      // If all done, mark token as used
      if (allDone.every(Boolean)) {
        await markIntakeTokenUsed(input.token);
      }

      return { success: true, allCompleted: allDone.every(Boolean) };
    }),

  /** Submit the consolidated intake + waiver form (hardcoded fields). */
  submitWaiverIntake: publicProcedure
    .input(
      z.object({
        token: z.string(),
        form: z.object({
          dateOfBirth: z.string(),
          fullLegalName: z.string().min(1),
          address: z.string().min(1),
          phone: z.string().min(1),
          email: z.string().email(),
          occupation: z.string().min(1),
          allergies: z.string(),
          conditions: z.array(z.string()),
          conditionOther: z.string().optional().default(""),
          previousBodywork: z.string(),
          chronicPain: z.string(),
          medications: z.string(),
          pastInjuries: z.string(),
          currentDiscomfort: z.string(),
          targetAreas: z.string(),
          consentServices: z.boolean(),
          consentLiability: z.boolean(),
          consentPayment: z.boolean(),
          signatureName: z.string().min(1),
        }),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const tokenRecord = await getIntakeToken(input.token);
      if (!tokenRecord) throw new Error("Invalid link");
      if (tokenRecord.expiresAt < new Date()) throw new Error("This link has expired.");
      if (!input.form.consentServices || !input.form.consentLiability || !input.form.consentPayment) {
        throw new Error("All three waiver sections must be acknowledged.");
      }

      const ip =
        (ctx.req?.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
        ctx.req?.ip ||
        null;

      await createIntakeSubmission({
        clientId: tokenRecord.clientId,
        templateId: 0,
        responses: input.form as unknown as Record<string, unknown>,
        signedAt: new Date(),
        ipAddress: ip ?? undefined,
      } as any);

      // Update client's contact info / summary with the richer intake data
      await updateClient(tokenRecord.clientId, {
        name: input.form.fullLegalName,
        phone: input.form.phone,
        email: input.form.email,
        summary: [
          `Occupation: ${input.form.occupation}`,
          input.form.allergies ? `Allergies: ${input.form.allergies}` : "",
          input.form.conditions.length > 0
            ? `Conditions: ${input.form.conditions.join(", ")}${input.form.conditionOther ? `, ${input.form.conditionOther}` : ""}`
            : "",
          input.form.targetAreas ? `Target areas: ${input.form.targetAreas}` : "",
          input.form.currentDiscomfort ? `Current discomfort: ${input.form.currentDiscomfort}` : "",
        ]
          .filter(Boolean)
          .join(" | "),
      });

      await markIntakeTokenUsed(input.token);

      return { success: true };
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
  list: protectedProcedure.query(async () => {
    return listReviews();
  }),

  stats: protectedProcedure.query(async () => {
    return getReviewStats();
  }),

  respond: protectedProcedure
    .input(z.object({ id: z.number(), response: z.string().min(1) }))
    .mutation(async ({ input }) => {
      await updateReview(input.id, { response: input.response, respondedAt: new Date() });
      return { success: true };
    }),

  updateStatus: protectedProcedure
    .input(z.object({ id: z.number(), status: z.enum(["pending", "published", "hidden"]) }))
    .mutation(async ({ input }) => {
      await updateReview(input.id, { status: input.status });
      return { success: true };
    }),

  generateRequest: protectedProcedure
    .input(z.object({ clientId: z.number(), appointmentId: z.number().optional() }))
    .mutation(async ({ input }) => {
      const token = randomUUID().replace(/-/g, "");
      await createReview({ clientId: input.clientId, appointmentId: input.appointmentId, rating: 0, token });
      return { token, url: `/review/${token}` };
    }),

  /** Fetch Google Reviews from Business Profile API */
  googleReviews: protectedProcedure.query(async () => {
    const settings = await getBusinessSettings();
    if (!settings?.googleRefreshToken || !settings?.googleBusinessAccountId || !settings?.googleBusinessLocationId) {
      return { success: false, reviews: [], error: "Google Business Profile not configured" };
    }
    const { fetchGoogleReviews } = await import("./integrations/googleBusiness");
    return fetchGoogleReviews(settings.googleRefreshToken, settings.googleBusinessAccountId, settings.googleBusinessLocationId);
  }),

  /** Reply to a Google Review */
  replyGoogle: protectedProcedure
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
  list: protectedProcedure.query(async () => {
    return listReferrals();
  }),

  create: protectedProcedure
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

  update: protectedProcedure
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
  list: protectedProcedure
    .input(z.object({ from: z.date().optional(), to: z.date().optional(), category: z.string().optional() }).optional())
    .query(async ({ input }) => {
      return listExpenses(input ?? undefined);
    }),

  stats: protectedProcedure
    .input(z.object({ year: z.number().optional() }).optional())
    .query(async ({ input }) => {
      return getExpenseStats(input?.year);
    }),

  create: protectedProcedure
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

  update: protectedProcedure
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

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteExpense(input.id);
      return { success: true };
    }),

  /** Scan a receipt image and extract expense data via AI */
  scanReceipt: protectedProcedure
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
        const text = result.content?.replace(/```json\n?|\n?```/g, "").trim() ?? "{}";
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
  logFromText: protectedProcedure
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
        const text = result.content?.replace(/```json\n?|\n?```/g, "").trim() ?? "{}";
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
  list: protectedProcedure
    .input(z.object({ status: z.string().optional(), clientId: z.number().optional() }).optional())
    .query(async ({ input }) => {
      return listInvoices(input ?? undefined);
    }),

  create: protectedProcedure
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

  update: protectedProcedure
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
  list: protectedProcedure.query(async () => {
    return listCampaigns();
  }),

  create: protectedProcedure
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

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(["draft", "scheduled", "sending", "sent", "cancelled"]).optional(),
      name: z.string().optional(),
      body: z.string().optional(),
      subject: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateCampaign(id, data as any);
      return { success: true };
    }),
});

// ─── Customer Portal (public + session-gated) ────────────────────────────────
const portalRouter = router({
  /** Email a one-time magic link. Always returns success to avoid account enumeration. */
  requestLink: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input, ctx }) => {
      const email = input.email.toLowerCase().trim();
      const client = await findClientByEmail(email);

      // Silently succeed if the email isn't on file (privacy).
      if (!client) {
        return { success: true };
      }

      const token = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS);
      await createMagicLinkToken({
        email,
        token,
        expiresAt,
        ipAddress:
          (ctx.req?.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
          ctx.req?.ip ||
          null,
      });

      // Build the magic link using the current request origin.
      const proto =
        (ctx.req?.headers["x-forwarded-proto"] as string | undefined) || "https";
      const host = ctx.req?.headers.host;
      const origin = `${proto}://${host}`;
      const magicUrl = `${origin}/portal/magic/${encodeURIComponent(token)}`;

      // Send via the owner's connected Gmail; if not connected, log and move on.
      try {
        const settings = await getBusinessSettings();
        if (settings?.googleRefreshToken) {
          const { sendEmail } = await import("./integrations/gmail");
          await sendEmail({
            to: email,
            subject: `Your ${settings.businessName ?? "Yessenia's Bodywork"} sign-in link`,
            body: [
              `Hi ${client.name || "there"},`,
              ``,
              `Click the link below to sign in to your client portal. This link expires in 15 minutes and can only be used once.`,
              ``,
              magicUrl,
              ``,
              `If you didn't request this, you can ignore this email.`,
              ``,
              `— ${settings.businessName ?? "Yessenia's Bodywork"}`,
            ].join("\n"),
            refreshToken: settings.googleRefreshToken,
          });
        } else {
          console.warn("[Portal] Gmail not connected — magic link NOT emailed:", magicUrl);
        }
      } catch (err) {
        console.error("[Portal] Magic link email failed:", err);
      }

      return { success: true };
    }),

  /** Consume a magic-link token and issue a portal session cookie. */
  completeLogin: publicProcedure
    .input(z.object({ token: z.string().min(8) }))
    .mutation(async ({ input, ctx }) => {
      const record = await getMagicLinkToken(input.token);
      if (!record) throw new Error("Invalid or expired link.");
      if (record.usedAt) throw new Error("This link has already been used.");
      if (record.expiresAt < new Date()) throw new Error("This link has expired.");

      const client = await findClientByEmail(record.email);
      if (!client) throw new Error("Client not found.");

      const sessionToken = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + PORTAL_SESSION_TTL_MS);

      await createClientSession({
        clientId: client.id,
        token: sessionToken,
        expiresAt,
        ipAddress:
          (ctx.req?.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
          ctx.req?.ip ||
          null,
        userAgent: (ctx.req?.headers["user-agent"] as string | undefined) ?? null,
      });
      await markMagicLinkUsed(input.token);

      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(PORTAL_COOKIE_NAME, sessionToken, {
        ...cookieOptions,
        maxAge: PORTAL_SESSION_TTL_MS,
      });

      return {
        success: true,
        client: { id: client.id, name: client.name, email: client.email },
      };
    }),

  /** Current portal client (null if not signed in). */
  me: publicProcedure.query(({ ctx }) => {
    if (!ctx.portalClient) return null;
    return {
      id: ctx.portalClient.id,
      name: ctx.portalClient.name,
      email: ctx.portalClient.email,
      phone: ctx.portalClient.phone,
    };
  }),

  /** Log out — delete session row + clear cookie. */
  logout: publicProcedure.mutation(async ({ ctx }) => {
    const cookieHeader = ctx.req.headers.cookie;
    if (cookieHeader) {
      const parsed = (await import("cookie")).parse(cookieHeader);
      const token = parsed[PORTAL_COOKIE_NAME];
      if (token) await deleteClientSession(token);
    }
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(PORTAL_COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),

  // ── Signed-in data ────────────────────────────────────────────────────────
  /** Upcoming + past appointments for the signed-in client. */
  appointments: portalProcedure.query(async ({ ctx }) => {
    const all = await listAppointments({ clientId: ctx.portalClient.id });
    const now = new Date();
    const upcoming = all
      .filter((a) => new Date(a.startTime) >= now && a.status !== "cancelled")
      .sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime));
    const past = all
      .filter((a) => new Date(a.startTime) < now || a.status === "cancelled")
      .sort((a, b) => +new Date(b.startTime) - +new Date(a.startTime));
    return { upcoming, past };
  }),

  /** Packages owned by the signed-in client. */
  myPackages: portalProcedure.query(async ({ ctx }) => {
    return listClientPackages(ctx.portalClient.id);
  }),

  /** Active templates the signed-in client could purchase. */
  availablePackages: portalProcedure.query(async () => {
    return listServicePackages(false);
  }),

  /**
   * Record a package purchase. No real payment collected yet — this reflects
   * the owner's honor-system + promised Stripe integration to come.
   */
  purchasePackage: portalProcedure
    .input(z.object({ packageId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const pkg = await getServicePackage(input.packageId);
      if (!pkg) throw new Error("Package not found.");
      if (!pkg.isActive) throw new Error("This package is not available.");

      const expiresAt = pkg.expiresAfterDays
        ? new Date(Date.now() + pkg.expiresAfterDays * 24 * 60 * 60 * 1000)
        : null;

      await createClientPackage({
        clientId: ctx.portalClient.id,
        packageId: pkg.id,
        packageName: pkg.name,
        applicableServices: pkg.applicableServices,
        applicableVariantMinutes: pkg.applicableVariantMinutes,
        sessionsTotal: pkg.sessionCount,
        sessionsRemaining: pkg.sessionCount,
        pricePaid: pkg.price,
        purchasedAt: new Date(),
        expiresAt,
        status: "active",
      });
      return { success: true };
    }),

  /** Update the signed-in client's own profile. */
  updateProfile: portalProcedure
    .input(
      z.object({
        name: z.string().min(1).optional(),
        phone: z.string().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      await updateClient(ctx.portalClient.id, input as any);
      return { success: true };
    }),
});

// ─── Admin: Packages Management ──────────────────────────────────────────────
const packagesRouter = router({
  list: protectedProcedure.query(async () => listServicePackages(true)),

  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        price: z.number().nonnegative(),
        sessionCount: z.number().int().positive(),
        applicableServices: z.array(z.string()).default(["*"]),
        applicableVariantMinutes: z.array(z.number().int().positive()).nullable().optional(),
        expiresAfterDays: z.number().int().positive().nullable().optional(),
        isActive: z.boolean().optional().default(true),
      }),
    )
    .mutation(async ({ input }) => {
      await createServicePackage(input as any);
      return { success: true };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().optional(),
        description: z.string().optional(),
        price: z.number().nonnegative().optional(),
        sessionCount: z.number().int().positive().optional(),
        applicableServices: z.array(z.string()).optional(),
        applicableVariantMinutes: z.array(z.number().int().positive()).nullable().optional(),
        expiresAfterDays: z.number().int().positive().nullable().optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateServicePackage(id, data as any);
      return { success: true };
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteServicePackage(input.id);
      return { success: true };
    }),

  /** All packages a given client has purchased (for the client detail page). */
  listForClient: protectedProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => listClientPackages(input.clientId)),
});

// ─── App Router ───────────────────────────────────────────────────────────────
export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  clients: clientsRouter,
  messages: messagesRouter,
  appointments: appointmentsRouter,
  settings: settingsRouter,
  analytics: analyticsRouter,
  integrations: integrationsRouter,
  booking: bookingRouter,
  intake: intakeRouter,
  intakePublic: intakePublicRouter,
  contact: contactRouter,
  reviews: reviewsRouter,
  reviewPublic: reviewPublicRouter,
  referrals: referralsRouter,
  expenses: expensesRouter,
  invoices: invoicesRouter,
  campaigns: campaignsRouter,
  seed: seedRouter,
  portal: portalRouter,
  packages: packagesRouter,
});

export type AppRouter = typeof appRouter;
