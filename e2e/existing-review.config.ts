import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "36-existing-review.spec.ts",
  workers: 1,
  timeout: 60000,
  reporter: "list",
  outputDir: "/tmp/yessenia-existing-review-results",
  use: {
    ignoreHTTPSErrors: true,
    timezoneId: "America/Chicago",
    launchOptions: {
      executablePath: "/usr/bin/chromium",
    },
  },
});
