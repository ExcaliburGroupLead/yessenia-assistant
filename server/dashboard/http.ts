import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import { appRouter as a } from "../routers";
import { studioPublic, serveStudio } from "./web";

// Positive allowlist only. Never spread a router that could gain new actions.
// All selected admin procedures also enforce the normal role check.
function dashboard(line: string, trial: boolean, receiveOnly: boolean) {
  return router({
    ...studioPublic(line),
    settings: router({
      get: a.settings.get,
      update: adminProcedure
        .input(
          z
            .object({
              // The trial can only configure local examples. Do not expose
              // auto, transport switches or ineffective confidence thresholds.
              agentMode: (trial
                ? z.enum(["handoff_all", "paused"])
                : z.never()
              ).optional(),
              businessName: z.string().optional(),
              ownerName: z.string().optional(),
              phone: z.string().optional(),
              email: z.string().optional(),
              cancellationPolicy: z.string().optional(),
              businessHours: z
                .record(
                  z.string(),
                  z.object({
                    open: z.string(),
                    close: z.string(),
                    enabled: z.boolean(),
                  })
                )
                .optional(),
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
            })
            .strict()
        )
        .mutation(({ ctx, input }) =>
          a.createCaller(ctx).settings.update(input)
        ),
    }),
    admin: router({ overview: a.admin.overview, insights: a.admin.insights }),
    analytics: router({
      metrics: a.analytics.metrics,
      notifications: a.analytics.notifications,
      auditLog: a.analytics.auditLog,
    }),
    packages: router({
      ...(trial
        ? {
            recordSale: a.packages.recordSale,
            list: adminProcedure.query(({ ctx }) =>
              a.createCaller(ctx).packages.list()
            ),
          }
        : {}),
      adminList: a.packages.adminList,
      create: a.packages.create,
      update: a.packages.update,
      forAppointment: a.packages.forAppointment,
    }),
    appointments: router({
      ...(trial
        ? { create: a.appointments.create, update: a.appointments.update }
        : {}),
      list: a.appointments.list,
      get: a.appointments.get,
      readiness: a.appointments.readiness,
    }),
    timeBlocks: router({
      list: a.timeBlocks.list,
      ...(trial
        ? { create: a.timeBlocks.create, delete: a.timeBlocks.delete }
        : {}),
    }),
    messages: router({
      inbox: a.messages.inbox,
      thread: a.messages.thread,
      get: a.messages.get,
      ...(receiveOnly ? {} : { updateStatus: a.messages.updateStatus }),
    }),
    clients: router({
      list: a.clients.list,
      get: a.clients.get,
      create: a.clients.create,
      update: a.clients.update,
      addNote: a.clients.addNote,
      editNote: a.clients.editNote,
      deleteNote: a.clients.deleteNote,
    }),
    waitlist: router({ list: a.waitlist.list }),
    intake: router({
      templates: a.intake.templates,
      formStats: a.intake.formStats,
      clientSubmissions: a.intake.clientSubmissions,
      createTemplate: a.intake.createTemplate,
      updateTemplate: a.intake.updateTemplate,
      deleteTemplate: a.intake.deleteTemplate,
    }),
    shop: router({
      adminProducts: a.shop.adminProducts,
      orders: a.shop.orders,
      createProduct: a.shop.createProduct,
      updateProduct: a.shop.updateProduct,
      deleteProduct: a.shop.deleteProduct,
    }),
    invoices: router({
      ...(trial ? { update: a.invoices.update } : {}),
      list: a.invoices.list,
      links: a.invoices.links,
      create: a.invoices.create,
    }),
    reviews: router({
      list: a.reviews.list,
      stats: a.reviews.stats,
      updateStatus: a.reviews.updateStatus,
      respond: a.reviews.respond,
    }),
    referrals: router({
      list: a.referrals.list,
      create: a.referrals.create,
      update: a.referrals.update,
    }),
    expenses: router({
      list: a.expenses.list,
      stats: a.expenses.stats,
      create: a.expenses.create,
      update: a.expenses.update,
      delete: a.expenses.delete,
    }),
    campaigns: router({ list: a.campaigns.list }),
    blog: router({
      list: a.blog.list,
      create: a.blog.create,
      update: a.blog.update,
      delete: a.blog.delete,
    }),
  });
}

export async function listen(
  port: number,
  bind: string,
  origin: string,
  line: string,
  checks?: import("../trial/connections").TrialChecks,
  receipts?: import("../trial/receipts").Receiver,
  sms?: import("../trial/inboundSms").SmsReceiver
) {
  await serveStudio(
    port,
    bind,
    origin,
    dashboard(line, Boolean(checks), Boolean(sms)),
    "dashboard",
    checks, receipts, sms
  );
}
