import { test, expect } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
test.skip(
  !/^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(base) ||
    !/^mysql:\/\/[^/]+@(localhost|127\.0\.0\.1)(:\d+)?\/yessenia_practice_\w+$/.test(
      process.env.DATABASE_URL ?? ""
    ) ||
    process.env.NODE_ENV !== "development" ||
    process.env.MESSAGING_MOCK !== "1",
  "Disposable, seeded practice database only"
);

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route("**/*", r =>
      new URL(r.request().url()).origin === base ? r.continue() : r.abort()
    );
});

test("review missing lengths on the existing menu before owner save", async ({
  page,
}) => {
  await page.goto("/api/dev-login");
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Services", exact: true }).click();
  const missing = page
    .locator("summary")
    .filter({ hasText: "Review missing bodywork options" });
  // Fresh installs already have all twelve. Older synthetic catalogs need four additions.
  await expect(
    page.getByLabel("Active service Deep Tissue Massage")
  ).toBeVisible();
  if (await missing.count()) {
    await missing.click();
    const add = page.getByRole("button", {
      name: /^Add (Sports|Therapeutic) Massage —/,
    });
    await expect(add).toHaveCount(4);
    for (let i = 0; i < 4; i++) await add.first().click();
    await expect(missing).toHaveCount(0);
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(
      page.getByText("Settings saved", { exact: true })
    ).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Services", exact: true }).click();
  }
  await expect(
    page.getByLabel("Active service Therapeutic Massage")
  ).toBeChecked();
  await expect(missing).toHaveCount(0);
});

for (const width of [375, 1280])
  test("services to keyboard booking at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    if (width < 768)
      await page.locator("summary").filter({ hasText: "Menu" }).click();
    await page.getByRole("link", { name: "Services", exact: true }).click();
    await expect(page.locator("meta[name=viewport]")).not.toHaveAttribute(
      "content",
      /maximum-scale|user-scalable=no/
    );
    await expect(
      page.getByRole("heading", { name: "Maintenance Bodywork" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Targeted Bodywork" })
    ).toBeVisible();
    await expect(page.getByText("Up to 4 areas")).toHaveCount(2);
    await expect(
      page.getByRole("heading", { name: "Assisted Stretching" })
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    await page.getByRole("link", { name: /Book Therapeutic Massage/ }).click();
    const chosen = page.getByRole("button", {
      name: "Therapeutic Massage",
      exact: true,
    });
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
    const sports = page.getByRole("button", {
      name: "Sports Massage",
      exact: true,
    });
    await sports.press("Space");
    await expect(sports).toHaveAttribute("aria-pressed", "true");
    await expect(chosen).toHaveAttribute("aria-pressed", "false");
    await page
      .getByRole("combobox", { name: "Session length for Sports Massage" })
      .click();
    await page.getByRole("option", { name: /90 Min.*190/ }).click();
    await expect(page.getByText("Up to 3 areas in 90 minutes")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
  });
