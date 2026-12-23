import { defineConfig } from "@playwright/test";
if (process.env.STRIPE_LOCAL_TEST !== "disposable-only")
  throw new Error("Explicit local opt-in required");
export default defineConfig({
  testDir: ".",
  testMatch: "05-stripe-payment.spec.ts",
  workers: 1,
  timeout: 120000,
  retries: 0,
  reporter: "list",
  outputDir: "/tmp/yessenia-stripe-results",
  use: {
    launchOptions: { executablePath: "/usr/bin/chromium" },
    screenshot: "off",
    trace: "off",
    video: "off",
  },
});
