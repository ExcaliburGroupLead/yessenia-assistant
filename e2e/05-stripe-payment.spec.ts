/** Explicit disposable local harness only. Never infer authorization from a key. */
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import { paidRow } from "../scripts/stripe-test/contract.mjs";
if (
  process.env.STRIPE_LOCAL_TEST !== undefined &&
  process.env.STRIPE_LOCAL_TEST !== "disposable-only"
)
  throw new Error("Unsupported Stripe test opt-in");
const enabled = process.env.STRIPE_LOCAL_TEST === "disposable-only";
// In an opted-in run configuration errors FAIL at collection, never silently skip.
const manifest = enabled
  ? JSON.parse(readFileSync(process.env.STRIPE_TEST_MANIFEST || "", "utf8"))
  : null;
if (enabled) {
  if (
    manifest.origin !== "http://127.0.0.1:3017" ||
    !["fixture", "sandbox"].includes(manifest.mode) ||
    !/^\/yessenia_stripe_[a-z0-9_]+$/.test(
      new URL(manifest.database).pathname
    ) ||
    new URL(manifest.database).hostname !== "127.0.0.1"
  )
    throw new Error("Unsupported disposable harness manifest");
}
test("deposit is persisted after a matching signed webhook, reload and duplicate", async ({
  browser,
}) => {
  test.skip(!enabled, "Explicit disposable local harness opt-in required");
  const context = await browser.newContext({
    baseURL: manifest.origin,
    timezoneId: "America/Chicago",
  });
  await context.addCookies([{ ...manifest.cookie, url: manifest.origin }]);
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (
      url.origin === manifest.origin ||
      (manifest.mode === "sandbox" &&
        url.protocol === "https:" &&
        /(^|\.)(stripe\.com|stripe\.network)$/.test(url.hostname))
    )
      return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  const db = await mysql.createConnection(manifest.database);
  const row = async () => {
    const [rows]: any = await db.query(
      "SELECT a.* FROM appointments a JOIN clients c ON c.id=a.clientId WHERE c.email='customer@example.test'"
    );
    expect(rows).toHaveLength(1);
    return rows[0];
  };
  try {
    const ready = await (
      await context.request.get("/__stripe_test/ready")
    ).json();
    expect(ready).toEqual({
      mode: manifest.mode,
      accountVerified: true,
      runId: manifest.runId,
    });
    await page.goto("/book");
    await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    let selected = false;
    for (let offset = 1; offset < 14 && !selected; offset++) {
      const date = new Date(Date.now() + offset * 86400000);
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Chicago",
        day: "numeric",
        month: "long",
      }).formatToParts(date);
      const month = parts.find(p => p.type === "month")!.value;
      if (!(await page.getByText(new RegExp(month + " \\d{4}")).count()))
        await page.getByRole("button", { name: "Next month" }).click();
      const day = page.getByRole("button", {
        name: parts.find(p => p.type === "day")!.value,
        exact: true,
      });
      if (await day.isDisabled()) continue;
      await day.click();
      const slots = page.getByRole("button", {
        name: /^\d{1,2}:\d{2} (AM|PM)$/,
      });
      await expect(page.getByText("Loading available times...")).toHaveCount(0);
      await page.waitForTimeout(300);
      if (await slots.count()) {
        await slots.first().click();
        selected = true;
      }
    }
    expect(selected).toBe(true);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Full Name").fill("Synthetic Review Customer");
    await page.getByLabel("Phone Number").fill("7135550199");
    await page.getByLabel("Email Address").fill("customer@example.test");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue to Payment" }).click();
    await page.waitForURL(
      manifest.mode === "fixture"
        ? /\/__stripe_test\/checkout/
        : /checkout\.stripe\.com/
    );
    const before = await row();
    expect(before.depositStatus).toBe("pending");
    const bad = await context.request.post("/api/webhooks/stripe", {
      data: { type: "checkout.session.completed" },
      headers: { "stripe-signature": "invalid" },
    });
    expect(bad.status()).toBe(400);
    expect((await row()).depositStatus).toBe("pending");
    if (manifest.mode === "fixture")
      await page
        .getByRole("button", { name: "Complete synthetic payment" })
        .click();
    else {
      await page
        .getByPlaceholder("1234 1234 1234 1234")
        .fill("4242424242424242");
      await page.getByPlaceholder("MM / YY").fill("12/34");
      await page.getByPlaceholder("CVC").fill("123");
      const name = page.getByLabel(/name on card/i);
      if (await name.isVisible().catch(() => false))
        await name.fill("Synthetic Review Customer");
      await page.getByTestId("hosted-payment-submit-button").click();
    }
    await page.waitForURL(/\/book\?deposit=success/, { timeout: 60000 });
    await expect
      .poll(async () => (await row()).depositStatus, { timeout: 45000 })
      .toBe("paid");
    const session = await (
      await context.request.get("/__stripe_test/session")
    ).json();
    // Live adapter's session snapshot is refreshed by the validated webhook.
    paidRow(await row(), session);
    await page.goto("/account");
    await expect(
      page.getByText("Payment recorded or covered by your package.")
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Payment recorded or covered by your package.")
    ).toBeVisible();
    const snapshot = async () => {
      const [n]: any = await db.query(
        "SELECT COUNT(*) n FROM notification_log WHERE appointmentId=?",
        [(await row()).id]
      );
      return { appointment: await row(), notifications: n[0].n };
    };
    const paid = await snapshot();
    expect((await context.request.post("/__stripe_test/replay")).status()).toBe(
      200
    );
    expect(await snapshot()).toEqual(paid);
    const [sent]: any = await db.query(
      "SELECT COUNT(*) n FROM notification_log WHERE channel IN ('sms','email') AND status='sent'"
    );
    expect(sent[0].n).toBe(0);
  } finally {
    await db.end();
    await context.close();
  }
});
