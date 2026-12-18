import { timingSafeEqual } from "node:crypto";
import type { Express } from "express";
import { SignJWT } from "jose";

let prepared = false;
export function markReviewPrepared() {
  prepared = true;
}
export function assertReviewPrepared() {
  if (!prepared)
    throw new Error(
      "Use start:review; direct app start cannot establish review isolation"
    );
}

export const reviewPeople = {
  owner: {
    openId: "review_owner",
    name: "Synthetic Review Owner",
    email: "owner@example.test",
  },
  customer: {
    openId: "review_customer",
    name: "Synthetic Review Customer",
    email: "customer@example.test",
  },
};

// Operators see only a fixed label. Never log the rejected value or URL.
export class ReviewInputError extends Error {
  constructor(readonly field: string) {
    super("Invalid private review configuration");
  }
}

export function reviewConfig(env: NodeJS.ProcessEnv) {
  if (env.REVIEW_PROFILE !== "isolated-synthetic")
    throw new ReviewInputError("profile");
  const existingTarget = env.REVIEW_EXISTING_TEST_SITE !== undefined;
  if (existingTarget) {
    if (env.REVIEW_EXISTING_TEST_SITE !== "hfc-test-one-week")
      throw new ReviewInputError("target");
    if (env.RAILWAY_PROJECT_ID !== "4298b741-8b04-4e97-8b05-3a68b034d90c")
      throw new ReviewInputError("project");
    if (env.RAILWAY_ENVIRONMENT_ID !== "b8a68353-02e6-4cc8-a671-f33b6bead1e3")
      throw new ReviewInputError("environment");
    if (env.RAILWAY_SERVICE_ID !== "40cfcf09-3f3a-4357-978d-b384ff709f4c")
      throw new ReviewInputError("service");
    if (
      env.REVIEW_PUBLIC_URL !==
      "https://yessenia-assistant-production.up.railway.app"
    )
      throw new ReviewInputError("origin");
  } else if (env.RAILWAY_ENVIRONMENT_NAME?.toLowerCase() === "production") {
    throw new ReviewInputError("opt-in");
  }
  if (env.REVIEW_DATABASE_ACK !== "isolated-synthetic-only")
    throw new ReviewInputError("database-ack");
  const raw = env.REVIEW_DATABASE_URL;
  if (!raw || raw.includes("${{") || !URL.canParse(raw))
    throw new ReviewInputError("database-reference");
  const database = new URL(raw);
  if (
    database.protocol !== "mysql:" ||
    !database.hostname ||
    database.search ||
    database.hash
  )
    throw new ReviewInputError("database-address");
  if (!/^\/yessenia_review_[a-z0-9_]+$/.test(database.pathname))
    throw new ReviewInputError("database-schema");
  const owner = env.REVIEW_OWNER_PASSWORD || "";
  const customer = env.REVIEW_CUSTOMER_PASSWORD || "";
  const secret = env.REVIEW_JWT_SECRET || "";
  if (owner.length < 32) throw new ReviewInputError("owner-access");
  if (customer.length < 32) throw new ReviewInputError("customer-access");
  if (secret.length < 48) throw new ReviewInputError("review-signing");
  if (new Set([owner, customer, secret]).size !== 3)
    throw new ReviewInputError("distinct-secrets");
  const origin = new URL(env.REVIEW_PUBLIC_URL || "");
  if (
    origin.protocol !== "https:" &&
    !(
      origin.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(origin.hostname)
    )
  )
    throw new Error("HTTPS review origin required");
  if (
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error("Review URL must be an origin");
  return {
    existingTarget,
    database: database.toString(),
    owner,
    customer,
    secret,
    origin: origin.origin,
  };
}

// Explicitly bounded review flows. Everything else fails closed, including future
// integration APIs, settings changes, uploads, checkout and batched mixed calls.
const allowed = new Set([
  "auth.me",
  "auth.logout",
  "account.appointments",
  "account.packages",
  "account.balance",
  "account.intakeForms",
  "account.me",
  "account.referralInfo",
  "account.waitlist",
  "account.orders",
  "account.getIntakeLink",
  "account.reschedule",
  "account.rescheduleAvailability",
  "account.cancelAppointment",
  "account.updateProfile",
  "account.leaveWaitlist",
  "booking.info",
  "booking.availability",
  "booking.create",
  "appointments.list",
  "appointments.get",
  "appointments.readiness",
  "appointments.create",
  "appointments.update",
  "timeBlocks.list",
  "timeBlocks.create",
  "timeBlocks.delete",
  "clients.list",
  "clients.get",
  "clients.create",
  "clients.update",
  "clients.addNote",
  "clients.editNote",
  "clients.deleteNote",
  "intake.templates",
  "intake.createTemplate",
  "intake.updateTemplate",
  "intake.deleteTemplate",
  "intake.formStats",
  "intake.clientSubmissions",
  "intake.generateLink",
  "intakePublic.load",
  "intakePublic.submit",
  "messages.inbox",
  "settings.get",
  "analytics.notifications",
  "analytics.metrics",
  "admin.overview",
  "invoices.list",
  "invoices.links",
  "invoices.create",
  "invoices.update",
  "packages.list",
  "packages.adminList",
  "packages.forAppointment",
  "packages.create",
  "packages.update",
  "packages.recordSale",
  "shop.products",
  "blogPublic.list",
  "blogPublic.bySlug",
  "reviews.published",
  "reviewPublic.load",
]);

export async function installReviewGate(
  app: Express,
  config: ReturnType<typeof reviewConfig>
) {
  const expectedHost = new URL(config.origin).host;
  const tokens = Object.fromEntries(
    await Promise.all(
      Object.entries(reviewPeople).map(async ([role, person]) => [
        role,
        await new SignJWT(person)
          .setProtectedHeader({ alg: "HS256" })
          .sign(new TextEncoder().encode(config.secret)),
      ])
    )
  );
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'"
    );
    // Sole unauthenticated exception: empty process-health response, no app/DB data.
    if (req.method === "GET" && req.originalUrl === "/__review_health") {
      res.status(200).end();
      return;
    }
    // The readiness probe may have Railway's internal healthcheck Host.
    // Do not challenge for credentials or serve the app on a host alias.
    if (
      config.existingTarget &&
      (req.headers.host !== expectedHost || !req.secure)
    ) {
      res.status(421).end();
      return;
    }
    const header = req.headers.authorization || "";
    const supplied = /^Basic [A-Za-z0-9+/]+=*$/i.test(header)
      ? Buffer.from(header.slice(6), "base64").toString()
      : "";
    const role = supplied.split(":")[0];
    const password =
      role === "owner"
        ? config.owner
        : role === "customer"
          ? config.customer
          : undefined;
    const expected = password ? `${role}:${password}` : "";
    if (
      !expected ||
      Buffer.byteLength(expected) !== Buffer.byteLength(supplied) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
    ) {
      res.setHeader(
        "WWW-Authenticate",
        'Basic realm="Private synthetic review", charset="UTF-8"'
      );
      res
        .status(401)
        .send("Private synthetic review. Authorized access required.");
      return;
    }
    if (
      !["GET", "HEAD"].includes(req.method) &&
      req.headers.origin !== config.origin
    ) {
      res.status(403).send("Same-origin review request required");
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent(req.path);
    } catch {
      res.status(400).end();
      return;
    }
    if (/^\/api(?:\/|$)/i.test(path) && path !== "/api/health") {
      const procedures = /^\/api\/trpc\//i.test(path)
        ? path.slice("/api/trpc/".length).split(",")
        : [];
      if (!procedures.length || procedures.some(p => !allowed.has(p))) {
        res.status(403).send("Disabled in isolated review");
        return;
      }
    }
    // Ignore any caller-supplied application session, including an owner cookie.
    req.headers.cookie = `app_session_id=${tokens[role]}`;
    delete req.headers.authorization;
    next();
  });
}
