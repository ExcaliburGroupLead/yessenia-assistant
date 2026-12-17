/** Real local synthetic invoice workflow. Paid is a manual record, never a transfer. */
import { expect, test, type BrowserContext } from "@playwright/test";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { cleanupEmail, db, mintMagicLink } from "./helpers";

test("owner records a synthetic visit invoice Paid and customers see only their own balance", async ({ page, browser }) => {
  const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(new URL(base).hostname);
  const localOnly = (route: import("@playwright/test").Route) =>
    new URL(route.request().url()).origin === base ? route.continue() : route.abort();
  await page.context().route("**/*", localOnly);
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e.invoice.${suffix}@example.com`;
  const otherEmail = `e2e.invoice.other.${suffix}@example.com`;
  const clientName = `Synthetic Invoice Owner ${suffix}`;
  const description = `Synthetic Zelle visit ${suffix}`;
  const clientIds: number[] = [];
  const customerContexts: BrowserContext[] = [];
  async function invoice(clientId: number) {
    const [rows] = await db().query<RowDataPacket[]>("SELECT * FROM invoices WHERE clientId=? ORDER BY id DESC", [clientId]);
    return rows[0];
  }
  async function ownBalance(context: BrowserContext) {
    const response = await context.request.get("/api/trpc/account.balance");
    expect(response.ok()).toBeTruthy();
    return (await response.json()).result.data.json;
  }
  try {
    for (const [name, address] of [[clientName, email], [`Other Synthetic Invoice ${suffix}`, otherEmail]]) {
      const [result] = await db().execute<ResultSetHeader>("INSERT INTO clients (name,email,channel) VALUES (?,?,'email')", [name, address]);
      clientIds.push(result.insertId);
    }
    await page.goto("/api/dev-login");
    await page.goto("/invoices");
    await page.getByRole("button", { name: "New Invoice" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: clientName, exact: true }).click();
    await dialog.getByPlaceholder("e.g., Deep Tissue Massage - 60 min").fill(description);
    await dialog.getByPlaceholder("0.00").fill("115.50");
    await dialog.getByRole("button", { name: "Create Invoice", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect.poll(async () => (await invoice(clientIds[0]))?.status).toBe("draft");
    const draft = await invoice(clientIds[0]);
    expect(Number(draft.total)).toBe(115.5);
    expect(draft.paidAt).toBeNull();
    expect(draft.stripePaymentIntentId).toBeNull();
    const card = page.locator('[data-slot="card"]').filter({ hasText: draft.invoiceNumber });
    await expect(card.getByText("$115.50", { exact: true })).toBeVisible();
    // Sent is also bookkeeping here: this UI status change does not send email.
    await card.getByRole("combobox").click();
    await page.getByRole("option", { name: "Sent", exact: true }).click();
    await expect.poll(async () => (await invoice(clientIds[0]))?.status).toBe("sent");

    // A separate client's more recent unpaid invoice must never become this customer's balance.
    const setup = await page.request.post("/api/trpc/invoices.create", { data: { json: {
      clientId: clientIds[1], lineItems: [{ description: "Other synthetic visit", quantity: 1, unitPrice: 777, total: 777 }], subtotal: 777, total: 777,
    } } });
    expect(setup.ok()).toBeTruthy();
    const otherInvoice = await invoice(clientIds[1]);
    const sent = await page.request.post("/api/trpc/invoices.update", { data: { json: { id: otherInvoice.id, status: "sent" } } });
    expect(sent.ok()).toBeTruthy();

    const customer = await browser.newContext({ baseURL: base }); customerContexts.push(customer); await customer.route("**/*", localOnly);
    const customerPage = await customer.newPage();
    await customerPage.goto(await mintMagicLink(email));
    await expect.poll(async () => (await ownBalance(customer))?.invoiceId).toBe(draft.id);
    const balance = await ownBalance(customer);
    expect(balance.total).toBe(115.5);
    expect(balance.description).toBe(description);
    expect(balance.invoiceId).not.toBe(otherInvoice.id);
    const privateList = await customer.request.get("/api/trpc/invoices.list");
    expect(privateList.status()).toBe(403);
    const forbiddenUpdate = await customer.request.post("/api/trpc/invoices.update", { data: { json: { id: otherInvoice.id, status: "paid" } } });
    expect(forbiddenUpdate.status()).toBe(403);
    expect((await invoice(clientIds[1])).status).toBe("sent");

    // Owner records already-received synthetic Zelle payment; no checkout endpoint is called.
    await card.getByRole("combobox").click();
    await page.getByRole("option", { name: "Paid", exact: true }).click();
    await page.getByRole("button",{name:"Confirm received payment"}).click();
    await expect.poll(async () => (await invoice(clientIds[0]))?.status).toBe("paid");
    const paid = await invoice(clientIds[0]);
    expect(paid.paidAt).toBeInstanceOf(Date);
    expect(Math.abs(Date.now() - paid.paidAt.getTime())).toBeLessThan(60_000);
    expect(Number(paid.total)).toBe(115.5);
    expect(paid.stripePaymentIntentId).toBeNull();
    await expect.poll(() => ownBalance(customer)).toBeNull();

    const otherCustomer = await browser.newContext({ baseURL: base }); customerContexts.push(otherCustomer); await otherCustomer.route("**/*", localOnly);
    const otherPage = await otherCustomer.newPage();
    await otherPage.goto(await mintMagicLink(otherEmail));
    const otherBalance = await ownBalance(otherCustomer);
    expect(otherBalance.invoiceId).toBe(otherInvoice.id);
    expect(otherBalance.total).toBe(777);
    const [notifications] = await db().query<RowDataPacket[]>("SELECT COUNT(*) n FROM notification_log WHERE clientId IN (?,?)", clientIds);
    expect(Number(notifications[0].n)).toBe(0);
  } finally {
    for (const context of customerContexts) await context.close();
    for (const clientId of clientIds) await db().execute("DELETE FROM invoices WHERE clientId=?", [clientId]);
    await cleanupEmail(email);
    await cleanupEmail(otherEmail);
  }
});
