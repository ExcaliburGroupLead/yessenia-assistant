import { expect, test } from "@playwright/test";

test("landing page loads with business branding", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).toContainText(/bodywork|recovery|massage/i, {
    timeout: 15_000,
  });
});

test("health endpoint responds", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBeTruthy();
  expect((await res.json()).status).toBe("ok");
});
