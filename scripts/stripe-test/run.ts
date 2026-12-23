/** Test tooling only: never import the normal server entrypoint or scheduler. */
import { configuration, preflight, checkout } from "./contract.mjs";
import { randomBytes } from "node:crypto";
import { writeFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import Stripe from "stripe";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
const cfg = configuration(process.env);
const webhookSecret = cfg.fixture
  ? `whsec_${randomBytes(24).toString("hex")}`
  : process.env.STRIPE_LOCAL_WEBHOOK_SECRET!;
const path = process.env.PATH!;
// Neither dotenv nor inherited application/provider credentials enter app imports/build.
for (const name of Object.keys(process.env)) delete process.env[name];
Object.assign(process.env, {
  PATH: path,
  NODE_ENV: "test",
  DATABASE_URL: cfg.database,
  JWT_SECRET: randomBytes(48).toString("hex"),
  STRIPE_SECRET_KEY: cfg.key,
  STRIPE_WEBHOOK_SECRET: webhookSecret,
  STRIPE_DEPOSIT_AMOUNT_CENTS: "11500",
  APP_BASE_URL: cfg.origin,
});
for (const dir of [".", "client"])
  assert(
    !readdirSync(dir).some(n => n.startsWith(".env") && n !== ".env.example"),
    "Remove/isolate dotenv files before test build; never consume existing credentials"
  );
const build = spawnSync(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build"],
  {
    env: { PATH: path, HOME: "/tmp", NODE_ENV: "production" },
    encoding: "utf8",
  }
);
writeFileSync(
  "/tmp/yessenia-stripe-build.log",
  (build.stdout || "") + (build.stderr || ""),
  { mode: 0o600 }
);
assert.equal(
  build.status,
  0,
  "Clean local build failed; see /tmp/yessenia-stripe-build.log (no provider values supplied)"
);
const conn = await mysql.createConnection(cfg.database);
const [tables]: any = await conn.query("SHOW TABLES");
assert.equal(
  tables.length,
  0,
  "Refusing nonempty database; supply a new disposable synthetic DB"
);
await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
const rawFetch = globalThis.fetch;
const { disableReviewHttp } = await import("../../server/review/outbound");
disableReviewHttp(); // all non-Stripe outbound provider HTTP blocked, credentials absent
let session: any = null;
let captured: { body: string; signature: string } | null = null;
let accountVerified = false;
const runId = randomBytes(12).toString("hex");
const stripeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const method = init?.method || "GET";
  assert.equal(url.origin, "https://api.stripe.com");
  const p = url.pathname;
  const supported =
    (method === "GET" &&
      /^\/v1\/(account|balance|checkout\/sessions\/cs_test_[A-Za-z0-9_]+|payment_intents\/pi_[A-Za-z0-9_]+|payment_methods\/pm_[A-Za-z0-9_]+)$/.test(
        p
      )) ||
    (method === "POST" && p === "/v1/checkout/sessions");
  assert(supported, "Unsupported Stripe request refused");
  let requestedAppointment: number | undefined;
  if (method === "POST") {
    assert(accountVerified, "Sandbox preflight required before Checkout");
    const form = new URLSearchParams(String(init?.body));
    requestedAppointment = Number(form.get("metadata[appointmentId]"));
    assert(
      Number.isSafeInteger(requestedAppointment) && requestedAppointment > 0
    );
    assert.equal(form.get("customer_email"), "customer@example.test");
    assert.equal(form.get("line_items[0][price_data][unit_amount]"), "11500");
    assert(form.get("success_url")?.startsWith(cfg.origin + "/book?"));
    assert(form.get("cancel_url")?.startsWith(cfg.origin + "/book?"));
  }
  let data: any;
  if (cfg.fixture) {
    if (p === "/v1/account") data = { id: cfg.account };
    else if (p === "/v1/balance") data = { object: "balance", livemode: false };
    else if (p === "/v1/checkout/sessions") {
      const f = new URLSearchParams(String(init?.body));
      session = {
        id: "cs_test_synthetic",
        object: "checkout.session",
        livemode: false,
        mode: "payment",
        metadata: { appointmentId: f.get("metadata[appointmentId]") },
        currency: "usd",
        amount_total: 11500,
        payment_status: "unpaid",
        status: "open",
        url: cfg.origin + "/__stripe_test/checkout",
        payment_intent: null,
        customer: "cus_synthetic",
      };
      data = session;
    } else if (p.startsWith("/v1/checkout/sessions/")) data = session;
    else if (p.startsWith("/v1/payment_intents/"))
      data = {
        id: "pi_synthetic",
        livemode: false,
        payment_method: "pm_synthetic",
      };
    else
      data = {
        id: "pm_synthetic",
        livemode: false,
        card: { brand: "visa", last4: "4242" },
      };
  } else {
    const response = await rawFetch(input, init);
    assert(
      response.ok,
      `Stripe permission/configuration failure: HTTP ${response.status}`
    );
    data = await response.json();
  }
  if (p.includes("/checkout/sessions")) {
    checkout(
      data,
      requestedAppointment ?? Number(session?.metadata?.appointmentId)
    );
    if (method === "POST") {
      if (!cfg.fixture)
        assert.equal(new URL(data.url).origin, "https://checkout.stripe.com");
      session = data;
    }
  }
  if (p.startsWith("/v1/payment_")) assert.equal(data.livemode, false);
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};
// Test-process-only SDK transport override; application integration remains unmodified.
(Stripe as any)._platformFunctions.createDefaultHttpClient = () =>
  Stripe.createFetchHttpClient(stripeFetch);
const stripe = new Stripe(cfg.key, { maxNetworkRetries: 0 });
preflight(
  await stripe.accounts.retrieve(),
  await stripe.balance.retrieve(),
  cfg.account
);
accountVerified = true;
const { prepareReview } = await import("../../server/review/prepare");
await prepareReview();
await conn.query(
  "UPDATE business_settings SET agentMode='paused',paymentMode='stripe',requireDeposit=1,requireIntakeSigned=0"
);
const { appRouter } = await import("../../server/routers");
const { createContext } = await import("../../server/_core/context");
const { registerWebhooks } = await import("../../server/webhooks");
const { createSessionToken } = await import("../../server/_core/session");
const cookie = await createSessionToken({
  openId: "review_customer",
  name: "Synthetic Review Customer",
  email: "customer@example.test",
});
const { COOKIE_NAME } = await import("../../shared/const");
const app = express();
app.use((req, res, next) => {
  if (
    req.headers.host !== new URL(cfg.origin).host ||
    (req.headers.origin && req.headers.origin !== cfg.origin)
  )
    return res.sendStatus(403);
  next();
});
app.use("/api/webhooks/stripe", express.raw({ type: "application/json" }));
app.post("/api/webhooks/stripe", async (req, res, next) => {
  try {
    const signature = String(req.headers["stripe-signature"] || "");
    const event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      webhookSecret
    );
    assert.equal(event.livemode, false);
    assert.equal(event.type, "checkout.session.completed");
    const s = event.data.object as any;
    assert(
      session && s.id === session.id,
      "Only this run’s Checkout may be delivered"
    );
    checkout(s, Number(session.metadata.appointmentId), { paid: true });
    const current = await stripe.checkout.sessions.retrieve(s.id);
    checkout(current, Number(session.metadata.appointmentId), { paid: true });
    assert.equal(current.payment_intent, s.payment_intent);
    session = current;
    const [rows]: any = await conn.query(
      "SELECT stripeCheckoutSessionId FROM appointments WHERE id=?",
      [Number(s.metadata.appointmentId)]
    );
    assert.equal(rows[0]?.stripeCheckoutSessionId, s.id);
    captured = { body: req.body.toString(), signature };
    next();
  } catch {
    return res.status(400).send("Test webhook validation failed");
  }
});
app.use(express.json());
const deliver = async () => {
  assert(captured);
  return rawFetch(cfg.origin + "/api/webhooks/stripe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": captured.signature,
    },
    body: captured.body,
  });
};
app.get("/__stripe_test/ready", (_req, res) =>
  res.json({
    mode: cfg.fixture ? "fixture" : "sandbox",
    accountVerified,
    runId,
  })
);
app.get("/__stripe_test/session", (_req, res) => res.json(session));
app.post("/__stripe_test/replay", async (_req, res) => {
  try {
    const r = await deliver();
    res.sendStatus(r.status);
  } catch {
    res.sendStatus(409);
  }
});
if (cfg.fixture) {
  app.get("/__stripe_test/checkout", (_req, res) =>
    res.send(
      '<h1>Synthetic Checkout — no Stripe connection</h1><form method="post" action="/__stripe_test/pay"><button>Complete synthetic payment</button></form>'
    )
  );
  app.post("/__stripe_test/pay", async (_req, res) => {
    session = {
      ...session,
      payment_status: "paid",
      status: "complete",
      payment_intent: "pi_synthetic",
    };
    const body = JSON.stringify({
      id: "evt_synthetic",
      object: "event",
      type: "checkout.session.completed",
      livemode: false,
      data: { object: session },
    });
    captured = {
      body,
      signature: stripe.webhooks.generateTestHeaderString({
        payload: body,
        secret: webhookSecret,
      }),
    };
    const response = await deliver();
    assert.equal(response.status, 200);
    res.redirect("/book?deposit=success");
  });
}
// Only relevant webhook reachable, even though the app registers other provider routes.
app.use("/api/webhooks", (req, res, next) =>
  req.path === "/stripe" ? next() : res.sendStatus(403)
);
registerWebhooks(app);
app.use(
  "/api/trpc",
  createExpressMiddleware({ router: appRouter, createContext })
);
app.use(express.static(resolve("dist/public")));
app.get("*", (_req, res) => res.sendFile(resolve("dist/public/index.html")));
const manifest = "/tmp/yessenia-stripe-local-manifest.json";
writeFileSync(
  manifest,
  JSON.stringify({
    origin: cfg.origin,
    database: cfg.database,
    mode: cfg.fixture ? "fixture" : "sandbox",
    account: cfg.account,
    cookie: { name: COOKIE_NAME, value: cookie },
    runId,
  }),
  { mode: 0o600 }
);
app.listen(3017, "127.0.0.1", () =>
  console.log(
    `Local ${cfg.fixture ? "SYNTHETIC" : "SANDBOX"} Stripe harness ready; manifest ${manifest}. No background jobs started.`
  )
);
