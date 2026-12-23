import express from "express";
import { once } from "node:events";
import { resolve } from "node:path";
import { parse } from "cookie";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { COOKIE_NAME } from "@shared/const";
import { studioMenu } from "@shared/bodywork";
import { effectiveRole } from "../_core/authz";
import { installHttpDefaults, limitSignIn, publicBudget } from "../_core/http";
import { registerOAuthRoutes } from "../_core/oauth";
import { servePages } from "../_core/pages";
import { verifySessionToken } from "../_core/session";
import type { AnyRouter } from "@trpc/server";
import { router, publicProcedure } from "../_core/trpc";
import { getSessionCookieOptions } from "../_core/cookies";
import { readVisits, readSchedule } from "./visits";

export function studioPublic(line: string) {
  return {
    auth: router({
      me: publicProcedure.query(({ ctx }) =>
        ctx.user ? { name: ctx.user.name, role: ctx.user.role } : null
      ),
      logout: publicProcedure.mutation(({ ctx }) => {
        ctx.res.clearCookie(COOKIE_NAME, {
          ...getSessionCookieOptions(ctx.req),
          maxAge: -1,
        });
        return { success: true };
      }),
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
  };
}

async function principal(req: express.Request) {
  const token = parse(req.headers.cookie ?? "")[COOKIE_NAME];
  const session = await verifySessionToken(token);
  // Production verification already rejected Google tokens missing the verified claim.
  if (!session?.openId.startsWith("google_") || !session.email) return null;
  return { ...session, role: effectiveRole({ ...session, role: "user" }) };
}
export async function serveStudio(
  port: number,
  bind: string,
  origin: string,
  routes: AnyRouter,
  profile: "dashboard" | "setup",
  checks?: import("../trial/connections").TrialChecks,
  receipts?: import("../trial/receipts").Receiver,
  sms?: import("../trial/inboundSms").SmsReceiver
) {
  const app = express();
  app.set("trust proxy", 1);
  installHttpDefaults(app, true);
  app.locals.publicBudget = publicBudget();
  app.get("/api/health", (_req, res) => res.status(200).end());
  if(profile === "dashboard" && receipts) {
    const {mountReceiver}=await import("../trial/receipts");
    mountReceiver(app,origin,receipts);
  }
  // Only this exact signed POST may bypass the browser Origin check.
  if (profile === "dashboard" && checks && bind === "127.0.0.1") sms?.webhook(app);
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
  if (profile === "dashboard" && checks) {
    const { mountOwnerInbox } = await import("../trial/inboundSms");
    mountOwnerInbox(app, async req => {
      const user = await principal(req);
      // Keep the disabled-profile response for existing admins. Active
      // retained data requires the pinned, verified Google subject as well.
      return user?.role === "admin" && (!sms || user.openId === sms.ownerSubject);
    }, sms?.owner);
    const { registerTrial } = await import("../trial/routes");
    registerTrial(app, checks, async req => (await principal(req))?.role === "admin", origin, receipts);
  }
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
  if (profile === "setup") {
    app.get("/api/studio/schedule", async (req, res) => {
      const user = await principal(req);
      if (!user) return res.status(401).end();
      if (user.role !== "admin") return res.status(403).end();
      try {
        res.json(await readSchedule());
      } catch {
        res.status(503).end();
      }
    });
  }
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: routes,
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
      if (
        profile === "setup" &&
        !["/account", "/calendar", "/settings"].includes(req.path)
      )
        return res.redirect("/settings");
      next();
    }
  );
  servePages(app, resolve(import.meta.dirname, "public"), origin);
  const server = app.listen(port, bind);
  await once(server, "listening");
  console.log("Studio dashboard ready");
}
