import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "35-private-review.spec.ts",
  workers: 1,
  timeout: 60000,
  reporter: "list",
  outputDir: "/tmp/yessenia-review-results",
  use: {
    baseURL: "http://localhost:3000",
    timezoneId: "America/Chicago",
    launchOptions: { executablePath: "/usr/bin/chromium" },
  },
});
