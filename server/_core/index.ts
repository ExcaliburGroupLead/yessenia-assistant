import "dotenv/config";
import { Sentry, sentryEnabled } from "./instrument";
import { ENV } from "./env";
import express from "express";
import { installHttpDefaults, limitSignIn, publicBudget } from "./http";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerMagicLinkRoutes } from "./magicLink";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import {
  registerWebhooks,
  sendPendingReminders,
  reconcileCalendar,
  maybeSendDailyDigest,
  sendRebookReminders,
} from "../webhooks";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

/**
 * Dead-man's-switch ping. After every reminder pass we ping HEARTBEAT_URL (a
 * healthchecks.io / Better Stack heartbeat). If the scheduler silently dies, the
 * pings stop and the external monitor alerts within its grace window. On a caught
 * failure we ping the "/fail" sub-path (healthchecks.io convention) for a faster
 * alert; harmless on providers that don't support it.
 */
async function pingHeartbeat(status: "success" | "fail"): Promise<void> {
  const base = process.env.HEARTBEAT_URL;
  if (!base) return;
  const target = status === "fail" ? `${base.replace(/\/$/, "")}/fail` : base;
  try {
    await fetch(target, { method: "POST" });
  } catch (err) {
    console.warn("[Heartbeat] ping failed:", err);
  }
}

async function startServer() {
  const app = express();
  installHttpDefaults(app, process.env.NODE_ENV === "production");
  const isolatedReview = process.env.REVIEW_PROFILE === "isolated-synthetic";
  if (isolatedReview) {
    const { installReviewGate, reviewConfig, assertReviewPrepared } = await import("../review/gate");
    assertReviewPrepared();
    await installReviewGate(app, reviewConfig(process.env));
  }
  // Trust Railway / reverse proxy so req.protocol, req.secure, and req.ip
  // reflect the original client request (needed for secure cookies + OAuth
  // redirect URLs behind the HTTPS-terminating proxy).
  app.set("trust proxy", 1);
  const server = createServer(app);
  app.post("/api/auth/magic/request", limitSignIn());
  app.locals.publicBudget = publicBudget();
  // Stripe webhook needs the raw body for signature verification — mount raw
  // for that path before the JSON parser consumes the stream.
  app.use("/api/webhooks/stripe", express.raw({ type: "application/json" }));
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // Health check (used by Railway's healthcheckPath + uptime monitors)
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", time: new Date().toISOString() });
  });
  // Forced-error route to verify Sentry is wired (Phase 0 acceptance).
  if (process.env.NODE_ENV === "development") app.get("/api/debug/sentry", () => {
    throw new Error("Sentry test error (intentional)");
  });
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  registerMagicLinkRoutes(app);
  // Image uploads (admin) + public media serving for shop/marketing
  const { registerMediaRoutes } = await import("../media");
  registerMediaRoutes(app);
  // Gmail OAuth + Twilio/Gmail webhooks
  registerWebhooks(app);
  // Dev-only login (bypasses OAuth for local development)
  if (process.env.NODE_ENV === "development") {
    const { default: devRouter } = await import("../devLogin");
    app.use(devRouter);
    console.log("[Dev] Dev login available at /api/dev-login");
  }
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Sentry error handler — must be registered after all routes, before listen.
  if (sentryEnabled) {
    Sentry.setupExpressErrorHandler(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = isolatedReview ? preferredPort : await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    console.log(
      `[Build] commit=${(process.env.RAILWAY_GIT_COMMIT_SHA ?? "unknown").slice(0, 7)} deployed=${new Date().toISOString()}`
    );
    // One-glance AI config: which provider/model the pipeline will use.
    const aiProvider = process.env.ANTHROPIC_API_KEY
      ? "anthropic"
      : ENV.llmApiKey
        ? "openai-compatible"
        : "NONE (replies fall back to the static menu)";
    console.log(
      `[AI] provider=${aiProvider} model=${
        process.env.ANTHROPIC_API_KEY
          ? (ENV.llmModel?.startsWith("claude") ? ENV.llmModel : "claude-opus-4-8")
          : ENV.llmModel
      } base=${ENV.llmApiUrl}`
    );
    // First-boot bootstrap: on an empty database, create Yessenia's real
    // business data (settings, intake forms, products, packages) so a fresh
    // deploy is bookable out of the box. No-ops when data already exists.
    if (isolatedReview) return; // Review launcher already seeded; never run background/provider jobs.
    import("../seed")
      .then((m) => m.seedBusinessEssentials())
      .catch((err) => console.error("[Bootstrap] failed:", err));
    // Hourly scheduled jobs: reminders (quiet-hours aware), DB↔calendar
    // reconciliation, and the once-a-day 8am digest. Each pass ends with a
    // heartbeat ping so a silently-dead scheduler is detected within the hour.
    const runScheduledJobs = async () => {
      try {
        await sendPendingReminders();
        await reconcileCalendar();
        await maybeSendDailyDigest();
        await sendRebookReminders();
        const { sendDueCampaigns } = await import("../campaigns");
        await sendDueCampaigns();
        await pingHeartbeat("success");
      } catch (err) {
        console.error(err);
        if (sentryEnabled) Sentry.captureException(err);
        await pingHeartbeat("fail");
      }
    };
    void runScheduledJobs();
    setInterval(() => void runScheduledJobs(), 60 * 60 * 1000);
  });
}

startServer().catch(console.error);
