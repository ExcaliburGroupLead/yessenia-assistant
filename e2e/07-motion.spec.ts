import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
]) {
  test(`motion story and booking handoff at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("heading", { name: /move freely/i })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("button", { name: "Next treatment" }).click();
    const treatment = page.getByRole("link", { name: "Deep tissue massage", exact: true });
    await expect(treatment).toBeInViewport();
    await treatment.click();
    await expect(page).toHaveURL(/services\?focus=touch/);
    await expect(
      page.getByRole("button", { name: /Deep Tissue Massage/, expanded: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: /Book Deep Tissue Massage, 90 minutes/ }).click();
    await expect(page.getByRole("button", { name: /90 min/, pressed: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("reduced motion keeps treatment changes local and the menu keyboard accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
  await page.getByRole("button", { name: "Previous treatment" }).click();
  await expect(page.getByRole("heading", { name: /More range/i })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("link", { name: "Assisted stretching", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Assisted Stretching/i, expanded: true }),
  ).toBeVisible();
});

test("the hamstring marker opens the assisted stretching service", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("link", { name: "Explore Hamstring stretch" }).click();
  await expect(page).toHaveURL(/services\?focus=reach/);
  await expect(
    page.getByRole("button", { name: /Assisted Stretching/i, expanded: true }),
  ).toBeVisible();
});
