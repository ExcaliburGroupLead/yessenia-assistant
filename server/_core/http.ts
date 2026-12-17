import { randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import ipaddr from "ipaddr.js";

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
      write(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level:
            status && status >= 500
              ? "error"
              : !status || status >= 400
                ? "warn"
                : "info",
          event: status ? "http.completed" : "http.interrupted",
          requestId: id,
          method,
          route,
          status,
          durationMs: Math.round(performance.now() - start),
        })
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

export function installHttpDefaults(app: Express, production: boolean) {
  app.disable("x-powered-by");
  app.use(requestEvents());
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
    for (const [key, bucket] of buckets) {
      if (bucket.until > time) break;
      buckets.delete(key);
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
    res
      .set("Retry-After", String(wait))
      .status(429)
      .json({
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
