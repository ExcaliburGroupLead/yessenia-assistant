// Public website release. No application router, review gate, migrations,
// provider workers or webhooks are registered by this entry point.
import { createHash, createHmac } from "node:crypto";
import path from "node:path";
import express from "express";
import { parse } from "cookie";
import { initTRPC } from "@trpc/server";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import superjson from "superjson";
import { studioMenu } from "../shared/bodywork";
import { COOKIE_NAME } from "../shared/const";
import { pages } from "../shared/pages";
import { installHttpDefaults, limitSignIn } from "./_core/http";
import { registerOAuthRoutes } from "./_core/oauth";
import { trustedOrigin } from "./_core/origin";
import { effectiveRole } from "./_core/authz";
import { ENV } from "./_core/env";
import { verifySessionToken } from "./_core/session";
import { servePages } from "./_core/pages";
import { studioTextLine } from "./visitPayment";
import { checkSchema, readVisits } from "./studioRead";

const line = studioTextLine(process.env.STUDIO_LINE ?? null);
// Pin to the previously published business line. A different destination
// must be explicitly reviewed before it can appear anywhere on the site.
if (
  !line ||
  createHash("sha256").update(line).digest("hex") !==
    "dadd8e305c2c487d02d456c1b1e3f52b17eeac148e374b8ad7958325f230f3cd"
)
  throw Error("Studio line has changed");
if (
  process.env.NODE_ENV !== "production" ||
  process.env.REVIEW_PROFILE ||
  !ENV.cookieSecret ||
  !ENV.googleClientId ||
  !ENV.googleClientSecret ||
  !ENV.ownerEmail.trim() ||
  trustedOrigin() !== "https://yessenia-assistant-production.up.railway.app"
)
  throw Error("Missing studio sign-in configuration");
// Separate session namespace from every earlier app/review deployment.
ENV.cookieSecret = createHmac("sha256", ENV.cookieSecret)
  .update("studio-public-v1")
  .digest("hex");
const app = express();
app.set("trust proxy", 1);
installHttpDefaults(app, true);
app.get("/api/health", (_req, res) => res.status(200).end());
app.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
app.get("/api/auth/google", limitSignIn());
registerOAuthRoutes(app, true);
async function principal(req: express.Request) {
  const token = parse(req.headers.cookie ?? "")[COOKIE_NAME];
  const user = await verifySessionToken(token);
  if (!user?.openId.startsWith("google_") || !user.email) return null;
  return { ...user, role: effectiveRole({ ...user, role: "user" }) };
}
const trpc = initTRPC
  .context<{ user: Awaited<ReturnType<typeof principal>> }>()
  .create({ transformer: superjson });
const router = trpc.router({
  auth: trpc.router({
    me: trpc.procedure.query(({ ctx }) =>
      ctx.user ? { name: ctx.user.name, role: ctx.user.role } : null
    ),
  }),
  booking: trpc.router({
    info: trpc.procedure.query(() => ({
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
});
// No fall-through to the full API. No URL parameter selects a client or role.
app.use(
  "/api/trpc",
  (req, res, next) => {
    if (
      req.method !== "GET" ||
      !req.path
        .slice(1)
        .split(",")
        .every(k => ["auth.me", "booking.info"].includes(k))
    )
      return res.status(403).end();
    next();
  },
  createExpressMiddleware({
    router,
    createContext: async ({ req }) => ({ user: await principal(req) }),
  })
);
app.get("/api/studio/visits", async (req, res) => {
  const user = await principal(req);
  if (!user) return res.status(401).end();
  try {
    res.json(await readVisits(user, user.role === "admin"));
  } catch {
    res.status(503).json({ unavailable: true });
  }
});
app.use("/api", (_req, res) => res.status(403).end());
const protectedPages = Object.values(pages).slice(
  Object.values(pages).indexOf(pages.account)
);
app.get(protectedPages, async (req, res, next) => {
  const user = await principal(req);
  if (!user) return res.redirect("/login");
  if (req.path !== pages.account && user.role !== "admin")
    return res.redirect("/account");
  if (req.path !== pages.account && req.path !== pages.overview)
    return res.redirect("/overview");
  next();
});
servePages(app, path.resolve(import.meta.dirname, "public"), trustedOrigin());
app.listen(Number(process.env.PORT ?? 8080), () => {
  console.log(
    JSON.stringify({
      event: "studio.listening",
      commit: process.env.RAILWAY_GIT_COMMIT_SHA,
      automaticMessages: false,
    })
  );
  checkSchema()
    .then(status =>
      console.log(JSON.stringify({ event: "studio.schema", ...status }))
    )
    .catch(() =>
      console.warn(
        JSON.stringify({ event: "studio.schema", status: "unavailable" })
      )
    );
});
