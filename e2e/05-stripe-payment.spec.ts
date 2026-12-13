/**
 * Stripe test-mode deposit payment.
 *
 * Requires STRIPE_SECRET_KEY (a test-mode sk_test_… key) in .env — the local
 * QA posture deliberately has none, so this spec SKIPS by default. When keys
 * are present, every non-package booking pays its deposit upfront (the balance
 * is invoiced after the visit; see RUNBOOK "Stripe setup"): the review step's
 * button becomes "Continue to Payment" and the browser is redirected to
 * Stripe Checkout. Note: completing the deposit's DB status transition needs
 * the Stripe webhook forwarded to localhost (`stripe listen`), which this
 * spec does not assume — it verifies through the hosted test-mode payment
 * and the return redirect.
 */
import { expect, test } from "@playwright/test";
import { cleanupEmail } from "./helpers";

const email = `e2e.payer.${Date.now()}@example.com`;

function centralDatePlus(days: number) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

test.describe("deposit payment (Stripe test mode)", () => {
  test.skip(
    !process.env.STRIPE_SECRET_KEY,
    "STRIPE_SECRET_KEY not set — add test-mode keys to .env to enable this spec",
  );
  test.skip(
    !!process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_SECRET_KEY.startsWith("sk_test_"),
    "refusing to run payments against a non-test Stripe key",
  );

  test.afterAll(async () => {
    await cleanupEmail(email);
  });

  test("booking redirects to Stripe Checkout and returns to success", async ({ page }) => {
    const target = centralDatePlus(6);
    const today = centralDatePlus(0);

    await page.goto("/book");
    await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    if (target.month !== today.month || target.year !== today.year) {
      await page.getByRole("button", { name: "Next month" }).click();
    }
    await page.getByRole("button", { name: String(target.day), exact: true }).click();
    await page.getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ }).first().click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Full Name").fill("Paula Payer");
    await page.getByLabel("Phone Number").fill("(713) 555-0142");
    await page.getByLabel("Email Address").fill(email);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("checkbox").check();

    // With Stripe configured the review CTA changes and hard-redirects.
    await page.getByRole("button", { name: "Continue to Payment" }).click();
    await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });

    // Stripe's hosted test-mode form.
    await page.getByPlaceholder("1234 1234 1234 1234").fill("4242424242424242");
    await page.getByPlaceholder("MM / YY").fill("12/34");
    await page.getByPlaceholder("CVC").fill("123");
    const nameField = page.getByLabel(/name on card/i);
    if (await nameField.isVisible().catch(() => false)) {
      await nameField.fill("Paula Payer");
    }
    await page.getByTestId("hosted-payment-submit-button").click();

    await page.waitForURL(/\/book\?deposit=success/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Check your appointment status." })).toBeVisible();
  });
});
