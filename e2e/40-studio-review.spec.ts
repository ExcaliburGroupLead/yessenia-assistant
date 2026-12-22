/** Synthetic owner rehearsal. No provider access or image of a real payment code. */
import { test, expect } from "@playwright/test";
import { db, availableDate, mintMagicLink, QA_CLIENT_EMAIL } from "./helpers";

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

test("two purchased sessions shared by Calendar and Account, with safe replay", async ({
  page,
  request,
}) => {
  test.setTimeout(110_000);
  const key = Date.now(),
    name = "Series QA " + key,
    email = "series" + key + "@example.test",
    offer = "Duo " + key;
  const [existing]: any = await db().query(
    "SELECT phone FROM clients WHERE phone LIKE '+171355501%'"
  );
  const phone = Array.from(
    { length: 20 },
    (_, i) => "+171355501" + (80 + i)
  ).find(n => !existing.some((r: { phone: string }) => r.phone === n));
  if (!phone) throw new Error("Use a fresh disposable practice database.");
  const [entry]: any = await db().execute(
    "INSERT INTO clients(name,email,phone,channel) VALUES (?,?,?, 'email')",
    [name, email, phone]
  );
  const id = entry.insertId;
  await page.goto("/api/dev-login");
  await expect(
    page.getByRole("tab", { name: "Business", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Packages", exact: true }).click();
  await page.getByRole("button", { name: "Add package" }).click();
  const form = page.locator("#package-management form");
  await form.getByLabel("Name", { exact: true }).fill(offer);
  await form.getByLabel("Number of sessions").fill("2");
  await form.getByRole("button", { name: "Save package" }).click();
  await expect(page.getByRole("heading", { name: offer })).toBeVisible();
  await page.goto("/clients/" + id);
  await page.getByRole("button", { name: "Record package sale" }).click();
  const offers = page.getByLabel("Offer purchased");
  const option = offers.getByRole("option").filter({ hasText: offer });
  await expect(option).toHaveCount(1);
  await offers.selectOption((await option.getAttribute("value")) as string);
  await page.getByLabel(/I received/).check();
  await page.getByRole("button", { name: "Save paid purchase" }).click();
  await expect(page.getByText("2 of 2 sessions remaining")).toBeVisible();
  const [purchases]: any = await db().query(
    "SELECT id FROM client_packages WHERE clientId=?",
    [id]
  );
  const purchaseId = purchases[0].id;
  const date = await availableDate(request, 6);
  await page.goto("/calendar");
  await page
    .getByRole("button", { name: "New Appointment", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").nth(0).click();
  await page.getByRole("option", { name, exact: true }).click();
  await dialog.getByRole("combobox").nth(1).click();
  await page
    .getByRole("option", { name: /Deep Tissue Massage.*60 Min/ })
    .first()
    .click();
  await dialog.locator("input[type=date]").fill(date.key);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Chicago",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date.slots[0].time));
  await dialog.locator("input[type=time]").fill(parts);
  await dialog
    .getByLabel("Use a package session")
    .selectOption(String(purchaseId));
  await expect(dialog.getByLabel("Price ($)")).toHaveValue("0");
  const save = page.waitForRequest(r =>
    r.url().includes("/appointments.create")
  );
  await dialog
    .getByRole("button", { name: "Schedule Appointment", exact: true })
    .click();
  const original = await save;
  await expect(dialog).not.toBeVisible();
  const data = original.postDataJSON();
  const retry = await page.request.post(original.url(), { data });
  expect(retry.ok()).toBe(true);
  const input = data["0"]?.json ?? data.json;
  const damaged = structuredClone(data);
  (damaged["0"]?.json ?? damaged.json).clientId = id + 10000;
  expect(
    (await page.request.post(original.url(), { data: damaged })).ok()
  ).toBeFalsy();
  const appointments = async () =>
    (
      await db().query(
        "SELECT id,price FROM appointments WHERE clientPackageId=?",
        [purchaseId]
      )
    )[0] as Array<{ id: number; price: number }>;
  const created = await appointments();
  expect(created).toHaveLength(1);
  expect(created[0].price).toBe(0);
  expect(input.clientPackageId).toBe(purchaseId);
  const [log]: any = await db().query(
    "SELECT body FROM notification_log WHERE appointmentId=? AND type='confirmation'",
    [created[0].id]
  );
  if (process.env.AUTOMATED_MESSAGING_ENABLED === "false") {
    expect(log).toHaveLength(0);
  } else {
    expect(log).toHaveLength(1);
    expect(log[0].body).not.toContain("Zelle");
  }
  await page.goto("/clients/" + id);
  await expect(page.getByText("1 of 2 sessions remaining")).toBeVisible();
  await page.goto(await mintMagicLink(email));
  await expect(
    page.getByText("1 of 2 used · 1 remaining", { exact: false })
  ).toBeVisible();
  expect((await page.request.post(original.url(), { data })).status()).toBe(
    403
  );
  await page.getByRole("link", { name: "Use a Session", exact: true }).click();
  await expect(page).toHaveURL(new RegExp("pkg=" + purchaseId + "(&|$)"));
  await page
    .getByRole("button", { name: "Deep Tissue Massage", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const target = await availableDate(request);
  const now = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const month = (k: string) => Number(now.find(p => p.type === k)?.value);
  for (
    let i = 0;
    i < (target.year - month("year")) * 12 + target.month - month("month");
    i++
  )
    await page.getByRole("button", { name: "Next month" }).click();
  await page
    .getByRole("button", { name: String(target.day), exact: true })
    .click();
  await page
    .getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Full Name").fill(name);
  await page.getByLabel("Phone Number").fill(phone.slice(2));
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Booking" }).click();
  await expect(
    page.getByText(/covered by your package. No separate session payment/i)
  ).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText(/0 of 2 remaining/)).toBeVisible();
  await expect(page.locator('a[href*="pkg=' + purchaseId + '"]')).toHaveCount(
    0
  );
  expect(await appointments()).toHaveLength(2);
  const [balances]: any = await db().query(
    "SELECT sessionsUsed,status FROM client_packages WHERE id=?",
    [purchaseId]
  );
  expect(balances).toEqual([{ sessionsUsed: 2, status: "completed" }]);
});

test("invoice issue date and payment year stay distinct on a Tokyo device", async ({
  browser,
}) => {
  const page = await browser.newPage({
    baseURL: base,
    timezoneId: "Asia/Tokyo",
    viewport: { width: 820, height: 1024 },
  });
  try {
    await page.route("**/*", r =>
      new URL(r.request().url()).origin === base ? r.continue() : r.abort()
    );
    const name = "Receipt QA " + Date.now();
    const [record]: any = await db().execute(
      "INSERT INTO clients(name,channel) VALUES (?, 'email')",
      [name]
    );
    const rows = async () =>
      (
        await db().query(
          "SELECT id,invoiceDate,paidAt,status,stripePaymentIntentId FROM invoices WHERE clientId=?",
          [record.insertId]
        )
      )[0] as any[];
    await page.goto("/api/dev-login");
    await page.goto("/invoices");
    await page.getByRole("button", { name: "New Invoice" }).click();
    const editor = page.getByRole("dialog");
    await editor.getByRole("combobox").click();
    await page.getByRole("option", { name, exact: true }).click();
    await editor.getByLabel("Invoice date").fill("2024-12-23");
    await editor.getByLabel("Service / Description").fill("Earlier visit");
    await editor.getByLabel("Amount").fill("94.25");
    await editor
      .getByRole("button", { name: "Create Invoice", exact: true })
      .click();
    const card = page.locator('[data-slot="card"]').filter({ hasText: name });
    await expect(card).toContainText("2024-12-23");
    const [draft] = await rows();
    const update = (day: string, status = "paid") =>
      page.request.post("/api/trpc/invoices.update", {
        data: { json: { id: draft.id, status, paymentDate: day } },
      });
    for (const bad of ["2025-02-30", "2099-01-01"])
      expect((await update(bad)).ok()).toBeFalsy();
    expect((await update("2025-01-01", "sent")).ok()).toBeFalsy();
    expect((await rows())[0].paidAt).toBeNull();
    await card.getByRole("combobox").click();
    await page.getByRole("option", { name: "Paid", exact: true }).click();
    const input = editor.getByLabel(/Payment received on/);
    await input.fill("2099-01-01");
    const confirm = editor.getByRole("button", {
      name: "Confirm received payment",
    });
    await expect(confirm).toBeDisabled();
    await input.fill("2025-01-01");
    await confirm.click();
    await expect(card).toContainText("Paid 2025-01-01 CT");
    expect((await update("2025-01-01")).ok()).toBe(true);
    expect((await update("2024-12-31")).ok()).toBe(false);
    const [paid] = await rows();
    expect(paid.paidAt.toISOString()).toBe("2025-01-01T18:00:00.000Z");
    expect(paid.stripePaymentIntentId).toBeNull();
    await page.reload();
    await page.getByRole("button", { name: /^Closed/ }).click();
    await page.getByLabel(/Payment year/).selectOption("2025");
    await expect(card).toContainText("2024-12-23");
    await expect(card).toContainText("Paid 2025-01-01 CT");
    const [totals]: any = await db().query(
      "SELECT SUM(ROUND(total*100)) AS cents FROM invoices WHERE status='paid' AND paidAt>='2025-01-01 06:00:00' AND paidAt<'2026-01-01 06:00:00'"
    );
    await expect(page.getByText(/2025 · .*dated payment/)).toContainText(
      "$" + (Number(totals[0].cents) / 100).toFixed(2)
    );
  } finally {
    await page.close();
  }
});

test("Settings distinguishes disabled screened calls from studio texts", async ({
  page,
}) => {
  await page.goto("/api/dev-login");
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Integrations" }).click();
  const calls = page.getByRole("region", { name: "Call forwarding" });
  await expect(calls.getByText("Off", { exact: true })).toBeVisible();
  await expect(calls).toContainText("press 1");
  await expect(calls).not.toContainText(/5550197|5550149|webhook/);
  await expect(page.getByText("Twilio SMS", { exact: true })).toBeVisible();
});

test("Calendar shows the linked paid invoice instead of another Zelle prompt", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const key = Date.now();
  const name = "Calendar receipt " + key;
  const [client]: any = await db().execute(
    "INSERT INTO clients(name,channel) VALUES (?, 'email')",
    [name]
  );
  const [visit]: any = await db().execute(
    "INSERT INTO appointments(clientId,serviceType,startTime,endTime,status,price) VALUES (?, 'Synthetic receipt visit', NOW(), DATE_ADD(NOW(),INTERVAL 1 HOUR), 'confirmed',115)",
    [client.insertId]
  );
  const id = visit.insertId;
  // Even a mismatched historical link cannot supply this client's receipt.
  const [other]: any = await db().execute(
    "INSERT INTO clients(name,channel) VALUES (?, 'email')",
    ["Unrelated receipt " + key]
  );
  await db().execute(
    "INSERT INTO invoices(clientId,appointmentId,invoiceNumber,lineItems,subtotal,total,status) VALUES (?,?,?, '[]',115,115,'paid')",
    [other.insertId, id, "UNRELATED-" + key]
  );
  const snapshot = async () =>
    (
      await db().query(
        "SELECT status,depositStatus,price,clientPackageId FROM appointments WHERE id=?",
        [id]
      )
    )[0];
  const before = await snapshot();
  await page.goto("/api/dev-login");
  await page.goto("/calendar");
  const row = page.getByTestId("owner-appointment-" + id);
  const reveal = row.getByRole("button", { name: "Show Zelle at visit" });
  await expect(reveal).toBeVisible();
  await reveal.click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Pay at your visit" })
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Hide payment details" }).click();
  await row
    .getByRole("link", { name: "Record visit payment in Invoices" })
    .click();
  await page.getByRole("button", { name: "New Invoice" }).click();
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name, exact: true }).click();
  await dialog.getByLabel("Appointment (optional)").selectOption(String(id));
  await dialog
    .getByLabel("Service / Description")
    .fill("Synthetic visit receipt");
  await dialog.getByLabel("Amount").fill("25");
  await dialog
    .getByRole("button", { name: "Create Invoice", exact: true })
    .click();
  const card = page.locator('[data-slot="card"]').filter({ hasText: name });
  await expect(card).toContainText("Appointment #" + id);
  await page.goto("/calendar");
  await expect(reveal).toBeVisible();
  await row
    .getByRole("link", { name: "Record visit payment in Invoices" })
    .click();
  await card.getByRole("combobox").click();
  await page.getByRole("option", { name: "Paid", exact: true }).click();
  await dialog
    .getByRole("button", { name: "Confirm received payment" })
    .click();
  await expect(card).toContainText(/Paid \d+-\d+-\d+ CT/);
  const number = await card.locator("code").innerText();
  await page.goto("/calendar");
  await expect(row).toContainText("Check any remaining balance");
  await expect(reveal).toHaveCount(0);
  await expect(row).not.toContainText("UNRELATED-");
  await row.getByRole("link", { name: "Paid invoice " + number }).click();
  await expect(card).toBeFocused();
  await expect(card).toContainText("Appointment #" + id);
  expect(await snapshot()).toEqual(before);
});
