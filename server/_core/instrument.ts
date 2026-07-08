/**
 * Sentry server-side initialization.
 *
 * Imported once, as early as possible, from server/_core/index.ts (right after
 * dotenv so SENTRY_DSN is loaded). Initialization is a no-op unless SENTRY_DSN
 * is set, so the app runs identically with Sentry disabled.
 */
import * as Sentry from "@sentry/node";

const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    // Light tracing; raise if/when we want performance data.
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
  });
  console.log("[Sentry] Server error tracking enabled");
}

export const sentryEnabled = Boolean(dsn);
export { Sentry };
