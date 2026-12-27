import { recordEvent } from "./events";
import { randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import ipaddr from "ipaddr.js";
import { trustedOrigin } from "./origin";

// No request-supplied strings. A URL can contain intake tokens, email addresses,
// referral codes, OAuth codes or a full tRPC input, including on unsuccessful calls.
export function requestEvents(
  write: (line: string) => void = console.log
): RequestHandler {
  return (req, res, next) => {
    const id = randomUUID();
    const start = performance.now();
    const method = [
      "GET",
      "POST",
      "HEAD",
      "PUT",
      "DELETE",
      "PATCH",
      "OPTIONS",
    ].includes(req.method)
      ? req.method
      : "OTHER";
    const route = req.path.startsWith("/api/trpc/")
      ? "rpc"
      : req.path.startsWith("/api/auth/")
        ? "auth"
        : req.path.startsWith("/api/webhooks/")
          ? "webhook"
          : req.path.startsWith("/api/")
            ? "api"
            : "web";
    res.setHeader("X-Request-ID", id);
    res.once("close", () => {
      const status = res.writableFinished ? res.statusCode : null;
      recordEvent(
        status && status >= 500
          ? "error"
          : !status || status >= 400
            ? "warn"
            : "info",
        {
          event: status ? "http.completed" : "http.interrupted",
          requestId: id,
          method,
          route,
          status,
          durationMs: Math.round(performance.now() - start),
        },
        write
      );
    });
    next();
  };
}

const policy = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
].join("; ");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function ownOrigin(): string | null {
  try {
    return trustedOrigin();
  } catch {
    return null;
  }
}

/**
 * Refuse state-changing API requests that a browser marks as coming from
 * another site. The session cookie is SameSite=None, so without this a page
 * elsewhere could submit a multipart form to /api/trpc (tRPC accepts
 * multipart without a CORS preflight) and act as the signed-in owner or
 * client. Provider webhooks are server-to-server and stay exempt; requests
 * with neither Sec-Fetch-Site nor Origin come from servers, not browsers, so
 * they carry no visitor's cookie and pass (webhook-style callers rely on it).
 */
export function rejectCrossSiteWrites(
  origin: () => string | null = ownOrigin,
  production = process.env.NODE_ENV === "production"
): RequestHandler {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    // Express matches routes case-insensitively (/API/trpc reaches /api/trpc),
    // so every write is checked except the signed provider webhooks.
    if (req.path.toLowerCase().startsWith("/api/webhooks/")) return next();
    const site = req.get("sec-fetch-site");
    if (site !== undefined) {
      if (site === "same-origin" || site === "none") return next();
      res.status(403).end();
      return;
    }
    const from = req.get("origin");
    if (from !== undefined) {
      const own = origin();
      // Fail closed in production if the public origin can't be resolved.
      if (own ? from !== own : production) {
        res.status(403).end();
        return;
      }
    }
    next();
  };
}

export function installHttpDefaults(app: Express, production: boolean) {
  app.disable("x-powered-by");
  app.use(requestEvents());
  app.use(rejectCrossSiteWrites());
  app.use((req, res, next) => {
    res.set({
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    if (production) {
      res.set("Content-Security-Policy", policy);
      if (req.secure) res.set("Strict-Transport-Security", "max-age=31536000");
    }
    next();
  });
}

function network(req: Request) {
  // Use Express's configured proxy boundary. Never parse forwarded headers here.
  if (!req.ip || !ipaddr.isValid(req.ip)) return "unknown";
  const ip = ipaddr.process(req.ip);
  return ip.kind() === "ipv4"
    ? ip.toString()
    : ip.toByteArray().slice(0, 8).join(".");
}

// Per-process fixed window. One short-lived bucket per network and operation.
// Insertion order is expiry order. Fail closed on new keys if capacity is hit.
export function budget(
  max: number,
  windowMs: number,
  capacity = 10_000,
  now = Date.now
) {
  const buckets = new Map<string, { used: number; until: number }>();
  return (req: Request, operation: string) => {
    const time = now();
    while (buckets.size) {
      const first = buckets.entries().next();
      if (first.done || first.value[1].until > time) break;
      buckets.delete(first.value[0]);
    }
    const key = operation + "/" + network(req);
    let bucket = buckets.get(key);
    if (!bucket) {
      if (buckets.size >= capacity) return Math.ceil(windowMs / 1000);
      bucket = { used: 0, until: time + windowMs };
      buckets.set(key, bucket);
    }
    if (++bucket.used <= max) return 0;
    return Math.ceil((bucket.until - time) / 1000);
  };
}

export function limitSignIn(): RequestHandler {
  const consume = budget(10, 15 * 60_000);
  return (req, res, next) => {
    const wait = consume(req, "signin");
    if (!wait) return next();
    res.set("Retry-After", String(wait)).status(429).json({
      ok: false,
      error:
        "Too many sign-in requests. Please wait before requesting another email.",
    });
  };
}

// Charge each resolved tRPC call individually, including calls in a batch.
export function publicBudget() {
  const consume = budget(30, 60_000);
  return (req: Request, path: string, type: string) => {
    if (
      type !== "mutation" &&
      !["intakePublic.load", "reviewPublic.load", "referrals.lookup"].includes(
        path
      )
    )
      return 0;
    return consume(req, path);
  };
}
