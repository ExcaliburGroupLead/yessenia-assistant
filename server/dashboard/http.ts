import express from "express";
import { once } from "node:events";
import { resolve } from "node:path";
import { parse } from "cookie";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { studioMenu } from "@shared/bodywork";
import { effectiveRole } from "../_core/authz";
import { installHttpDefaults, limitSignIn, publicBudget } from "../_core/http";
import { registerOAuthRoutes } from "../_core/oauth";
import { servePages } from "../_core/pages";
import { verifySessionToken } from "../_core/session";
import { router, publicProcedure, adminProcedure } from "../_core/trpc";
import { appRouter as a } from "../routers";
import { readVisits } from "./visits";

// Positive allowlist only. Never spread a router that could gain new actions.
// All selected admin procedures also enforce the normal role check.
function dashboard(line: string) {
  return router({
    auth: router({
      me: publicProcedure.query(({ ctx }) =>
        ctx.user ? { name: ctx.user.name, role: ctx.user.role } : null
      ),
      logout: a.auth.logout,
    }),
    booking: router({
      info: publicProcedure.query(() => ({
        businessName: "Yessie's Bodywork",
        phone: null,
        smsTextLine: line,
        groups: studioMenu(),
        enhancements: [],
        automaticMessages: false,
        depositEnabled: false,
        paymentMode: "zelle",
      })),
    }),
    settings: router({
      get: a.settings.get,
      update: adminProcedure
        .input(
          z
            .object({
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
      adminList: a.packages.adminList,
      create: a.packages.create,
      update: a.packages.update,
      forAppointment: a.packages.forAppointment,
    }),
    appointments: router({
      list: a.appointments.list,
      get: a.appointments.get,
      readiness: a.appointments.readiness,
    }),
    timeBlocks: router({ list: a.timeBlocks.list }),
    messages: router({
      inbox: a.messages.inbox,
      thread: a.messages.thread,
      get: a.messages.get,
      updateStatus: a.messages.updateStatus,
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
async function principal(req: express.Request) {
  const token = parse(req.headers.cookie ?? "")[COOKIE_NAME];
  const session = await verifySessionToken(token);
  // Production verification already rejected Google tokens missing the verified claim.
  if (!session?.openId.startsWith("google_") || !session.email)
    return null;
  return { ...session, role: effectiveRole({ ...session, role: "user" }) };
}
export async function listen(
  port: number,
  bind: string,
  origin: string,
  line: string
) {
  const app = express();
  app.set("trust proxy", 1);
  installHttpDefaults(app, true);
  app.locals.publicBudget = publicBudget();
  app.get("/api/health", (_req, res) => res.status(200).end());
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (
      !req.secure ||
      req.headers.host !== new URL(origin).host ||
      (!["GET", "HEAD"].includes(req.method) && req.headers.origin !== origin)
    )
      return res.status(403).end();
    next();
  });
  app.get("/api/auth/google", limitSignIn());
  registerOAuthRoutes(app, true);
  app.get("/api/studio/visits", async (req, res) => {
    const user = await principal(req);
    if (!user) return res.status(401).end();
    if (user.role === "admin") return res.status(403).end();
    try {
      res.json(await readVisits(user));
    } catch {
      res.status(503).end();
    }
  });
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: dashboard(line),
      createContext: async ({ req, res }) => {
        const user = await principal(req);
        // Google-only request identity, never inserted into users or linked by
        // email. No account procedures use this principal for database lookups.
        const at = new Date();
        return {
          req,
          res,
          user: user
            ? {
                ...user,
                id: 0,
                clientId: null,
                loginMethod: "google",
                createdAt: at,
                updatedAt: at,
                lastSignedIn: at,
              }
            : null,
        };
      },
    })
  );
  app.use("/api", (_req, res) => res.status(403).end());
  app.get(
    [
      "/account",
      "/overview",
      "/settings",
      "/clients",
      "/clients/:id",
      "/calendar",
      "/forms",
      "/inbox",
      "/inbox/:clientId",
      "/invoices",
      "/insights",
      "/analytics",
      "/reviews",
      "/waitlist",
      "/expenses",
      "/products",
      "/marketing",
      "/referrals",
      "/blog-admin",
    ],
    async (req, res, next) => {
      const user = await principal(req);
      if (!user) return res.redirect("/login");
      if (user.role !== "admin" && req.path !== "/account")
        return res.redirect("/account");
      if (user.role === "admin" && req.path === "/account")
        return res.redirect("/settings");
      next();
    }
  );
  servePages(app, resolve(import.meta.dirname, "public"), origin);
  const server = app.listen(port, bind);
  await once(server, "listening");
  console.log("Studio dashboard ready");
}
