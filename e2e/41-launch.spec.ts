import { test, expect } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
test.skip(
  !/^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(base) ||
    !/^mysql:\/\/[^/]+@(localhost|127\.0\.0\.1)(:\d+)?\/yessenia_practice_\w+$/.test(
      process.env.DATABASE_URL ?? ""
    ) ||
    process.env.TWILIO_PHONE_NUMBER !== "+12025550123" ||
    process.env.NODE_ENV !== "development" ||
    process.env.MESSAGING_MOCK !== "1" ||
    process.env.AUTOMATED_MESSAGING_ENABLED !== "false",
  "Use a disposable local practice fixture, held automation and the fictional studio line."
);
test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route("**/*", route =>
      new URL(route.request().url()).origin === base
        ? route.continue()
        : route.abort()
    );
});
for (const width of [375, 1366]) {
  test(`studio text link stays above the navigation at ${width}px with no auto-reply promise`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/", "/services", "/contact", "/blog"]) {
      await page.goto(path);
      const line = page.getByRole("link", {
        name: "Text the studio (202) 555-0123",
      });
      await expect(line).toBeVisible();
      await expect(line).toHaveAttribute("href", "sms:+12025550123");
      const position = await line.boundingBox();
      const nav = await page.locator("header nav").first().boundingBox();
      expect(position!.y).toBeLessThan(2);
      expect(position!.y + position!.height).toBeLessThanOrEqual(nav!.y);
      expect(position!.width).toBeLessThanOrEqual(width);
      await expect(page.locator("body")).not.toContainText(
        /replies in seconds|555.0149|5550149/i
      );
      await expect(page.locator("a[href^='tel:']")).toHaveCount(0);
    }
  });
}
test("owner sees the automation hold without changing saved preferences", async ({
  page,
}) => {
  await page.goto("/api/dev-login");
  await page.goto("/settings");
  await expect(page.getByText(/Automatic messages are off/)).toBeVisible();
  await expect(page.getByLabel("Rebooking reminders")).toBeDisabled();
});

test("the owner's landing page saves business settings across reloads", async ({ page }) => {
  await page.goto("/api/dev-login");
  await expect(page).toHaveURL(/\/settings$/);
  const name = page.getByLabel("Business Name");
  await expect(name).toHaveValue(/\S/);
  const original = await name.inputValue();
  const save = async (value: string) => {
    await name.fill(value);
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Settings saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(name).toHaveValue(value);
  };
  try {
    await save("Synthetic settings round trip");
  } finally {
    await save(original);
  }
});
