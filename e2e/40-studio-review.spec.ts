/** Synthetic owner rehearsal. No provider access or image of a real payment code. */
import { test, expect } from "@playwright/test";
import { mintMagicLink, QA_CLIENT_EMAIL } from "./helpers";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
test.skip(
  !/^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(base) ||
    !/^mysql:\/\/[^/]+@(localhost|127\.0\.0\.1)(:\d+)?\/yessenia_practice_\w+$/.test(
      process.env.DATABASE_URL ?? ""
    ) ||
    process.env.MESSAGING_MOCK !== "1" ||
    process.env.NODE_ENV !== "development",
  "Requires disposable seeded practice database, synthetic data and mock messaging."
);

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route("**/*", r =>
      new URL(r.request().url()).origin === base ? r.continue() : r.abort()
    );
});
test("the home page keeps its three studio photos and approved palette", async ({
  page,
}) => {
  await page.goto("/");
  const images = page.locator("main img");
  await expect(images).toHaveCount(3);
  for (const [i, name] of ["recover", "restore", "perform"].entries()) {
    await expect(images.nth(i)).toHaveAttribute(
      "src",
      "/landing/" + name + ".jpg"
    );
    await expect
      .poll(() =>
        images.nth(i).evaluate(el => (el as HTMLImageElement).naturalWidth)
      )
      .toBeGreaterThan(0);
  }
  expect(
    await page.evaluate(() =>
      ["black", "white", "olive", "deep-olive", "muted-olive", "charcoal"].map(
        k =>
          getComputedStyle(document.documentElement)
            .getPropertyValue("--color-" + k)
            .trim()
            .toLowerCase()
      )
    )
  ).toEqual(["#080808", "#f5f5f5", "#343d20", "#242b18", "#a3aa65", "#292929"]);
});

test("Zelle details require an owner and an explicit reveal, including after an old /pay link", async ({
  page,
}) => {
  test.skip(
    process.env.ZELLE_RECIPIENT_NAME !== "Synthetic Payment Only" ||
      process.env.ZELLE_RECIPIENT_PHONE !== "+17135550149" ||
      !process.env.ZELLE_QR_PNG_BASE64,
    "Requires a synthetic payment fixture."
  );
  const endpoint = "/api/trpc/settings.visitPayment";
  await page.goto("/pay");
  await expect(page.getByText(/show you the code in person/)).toBeVisible();
  await expect(page.locator("main img")).toHaveCount(0);
  const info = (await (await page.request.get("/api/trpc/booking.info")).json())
    .result.data.json;
  expect(info).not.toHaveProperty("zelle");
  expect(JSON.stringify(info)).not.toMatch(
    /Synthetic Payment Only|5550149|data:image/
  );
  expect(
    (await page.request.get("/payments/zelle-qr.png")).headers()["content-type"]
  ).not.toContain("image/");
  expect((await page.request.get(endpoint)).status()).toBe(403);
  await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
  await expect(page).toHaveURL(/\/account$/);
  expect((await page.request.get(endpoint)).status()).toBe(403);
  await page.goto("/api/dev-login");
  await page.goto("/settings");
  const dialog = page.getByRole("dialog");
  const show = page.getByRole("button", { name: "Show Zelle at visit" });
  await expect(show).toBeVisible();
  await expect(page.getByText("Synthetic Payment Only")).toHaveCount(0);
  const details = page.waitForResponse(r =>
    r.url().includes("settings.visitPayment")
  );
  await show.click();
  expect((await details).headers()["cache-control"]).toContain("no-store");
  await expect(dialog.getByText("Synthetic Payment Only")).toBeVisible();
  await expect(dialog.getByText("+17135550149")).toBeVisible();
  await expect(dialog.getByAltText("Zelle QR code")).toHaveJSProperty(
    "naturalWidth",
    1
  );
  await dialog.getByRole("button", { name: "Hide payment details" }).click();
  await expect(page.getByText("Synthetic Payment Only")).toHaveCount(0);
});
