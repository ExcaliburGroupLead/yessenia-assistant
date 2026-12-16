import { defineConfig } from "@playwright/test";

/**
 * E2E tests for the client-facing flows, run against the local QA stack
 * (pnpm db:seed:qa + pnpm dev with the dev messaging mock active).
 * Reuses an already-running dev server on :3000, otherwise starts one.
 */
if (process.env.STRIPE_LOCAL_TEST === "disposable-only")
  throw new Error(
    "Use e2e/stripe-local.config.ts; never start the ordinary app for Stripe testing"
  );

export default defineConfig({
  testDir: "./e2e",
  testIgnore: ["**/35-private-review.spec.ts", "**/36-existing-review.spec.ts"], // opt-in production review launcher suite
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Booking tests mutate shared availability — run serially for determinism.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    // Use the environment-provided Chromium when present (avoids downloading
    // a browser build matching the @playwright/test version).
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH ||
    process.env.PLAYWRIGHT_BROWSERS_PATH
      ? {
          launchOptions: {
            executablePath:
              process.env.PLAYWRIGHT_CHROMIUM_PATH ??
              `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
          },
        }
      : {}),
    // The business runs on Central time; pin the browser to it so the
    // BookingPage day math matches the server (it uses the local timezone).
    timezoneId: "America/Chicago",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000/api/health",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
