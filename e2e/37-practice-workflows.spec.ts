/** Dedicated scratch database and mock-only local dev server. Never point this at a shared environment. */
import { test, expect, type Page } from "@playwright/test";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { randomUUID } from "node:crypto";
import { db, mintMagicLink } from "./helpers";

test.setTimeout(125000);
const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
test.skip(
  !process.env.DATABASE_URL?.match(
    /^mysql:\/\/[^/]+@(localhost|127\.0\.0\.1)(:\d+)?\/yessenia_practice_\w+$/
  ),
  "Use a fresh disposable yessenia_practice_* database."
);
test.beforeEach(async ({ page }) => {
  expect(["127.0.0.1", "localhost"]).toContain(new URL(base).hostname);
  expect(process.env.MESSAGING_MOCK).toBe("1");
  expect(process.env.OWNER_PHONE).toBe("+17135550197");
  expect(process.env.NODE_ENV).toBe("development");
  await page
    .context()
    .route("**/*", r =>
      new URL(r.request().url()).origin === base ? r.continue() : r.abort()
    );
  await page.goto("/api/dev-login");
});
const post = (page: Page, path: string, json: unknown) =>
  page.request.post("/api/trpc/" + path, { data: { json } });
const rows = async (q: string, args: unknown[] = []) =>
  (await db().query<RowDataPacket[]>(q, args))[0];
const insert = async (q: string, args: unknown[]) =>
  (await db().execute<ResultSetHeader>(q, args as string[]))[0].insertId;
async function fixture(page: Page) {
  const key = randomUUID().slice(0, 8),
    name = "Practice " + key,
    email = key + "@example.com";
  const id = await insert(
    "INSERT INTO clients(name,email,phone,channel,smsConsent) VALUES (?,?,?, 'both',1)",
    [name, email, "+17135550113"]
  );
  const other = await insert(
    "INSERT INTO clients(name,email,phone,channel,smsConsent) VALUES (?,?,?, 'both',1)",
    ["Other " + key, "other" + email, "+17135550114"]
  );
  const visit = await insert(
    "INSERT INTO appointments(clientId,serviceType,startTime,endTime,status) VALUES (?,?,NOW()-INTERVAL 25 HOUR,NOW()-INTERVAL 24 HOUR,'completed')",
    [id, "Past service " + key]
  );
  const customer = await page
    .context()
    .browser()!
    .newPage({ baseURL: base, viewport: { width: 390, height: 844 } });
  await customer.route("**/*", r =>
    new URL(r.request().url()).origin === base ? r.continue() : r.abort()
  );
  await customer.goto(await mintMagicLink(email));
  await expect(customer).toHaveURL(/\/account$/);
  await expect(
    customer.getByText("Past service " + key, { exact: true })
  ).toBeVisible();
  return { customer, id, other, name, email, key, visit };
}

test("Services sale, one receipt and credits, invoice links and cross-client guards", async ({
  page,
}) => {
  const { id, other, name, visit, key, customer } = await fixture(page);
  const offer = "Service series " + key;
  await expect(
    page.getByRole("tab", { name: "Business", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Packages", exact: true }).click();
  await page.getByRole("button", { name: "Add package" }).click();
  await page
    .locator("#package-management form")
    .getByLabel("Name", { exact: true })
    .fill(offer);
  await page.getByLabel("Price (USD)", { exact: true }).fill("104.25");
  await page.getByRole("button", { name: "Save package" }).click();
  await expect(page.getByRole("heading", { name: offer })).toBeVisible();
  const [pkg] = await rows("SELECT * FROM packages WHERE name=?", [offer]);
  expect(pkg.priceCents).toBe(10425);
  await customer.goto("/services");
  await customer
    .getByRole("link", { name: "Explore service packages" })
    .click();
  const title = customer.getByRole("heading", { name: offer });
  await title
    .locator("..")
    .getByRole("button", { name: "Buy package" })
    .click();
  const feedback = title.locator("..").getByText(/arrange your package purchase by Zelle/);
  await expect(feedback).toBeInViewport({ratio: 1});
  await expect(title.locator("..").getByRole("link",{name:"Contact the practice"})).toBeInViewport({ratio:1});
  expect(
    await rows("SELECT id FROM client_packages WHERE clientId=?", [id])
  ).toHaveLength(0);
  await customer.goto("/shop");
  await expect(customer.getByRole("heading", { name: offer })).toHaveCount(0);
  await page.goto("/clients/" + id);
  await page.getByRole("button", { name: "Record package sale" }).click();
  await page.getByLabel("Offer purchased").selectOption(String(pkg.id));
  await page.getByLabel(/I received/).check();
  await page.getByRole("button", { name: "Save paid purchase" }).click();
  await expect(page.getByText("4 of 4 sessions remaining")).toBeVisible();
  const [purchase] = await rows(
    "SELECT * FROM client_packages WHERE clientId=?",
    [id]
  );
  const receipt = {
    clientId: id,
    packageId: pkg.id,
    name: offer,
    priceCents: pkg.priceCents,
    sessionsTotal: 4,
    expiresMonths: 6,
    paid: true,
    saleId: purchase.manualSaleId,
  };
  const retry = await post(page, "packages.recordSale", receipt);
  expect((await retry.json()).result.data.json.id).toBe(purchase.id);
  expect(
    (
      await post(page, "packages.recordSale", { ...receipt, clientId: other })
    ).ok()
  ).toBeFalsy();
  expect(
    (await post(customer, "packages.recordSale", receipt)).ok()
  ).toBeFalsy();
  expect(
    (
      await post(page, "packages.recordSale", {
        ...receipt,
        saleId: randomUUID(),
        priceCents: 1,
      })
    ).ok()
  ).toBeFalsy();
  expect(
    (
      await post(page, "packages.update", { id: pkg.id, kind: "membership" })
    ).ok()
  ).toBeFalsy();
  expect(
    await rows("SELECT id FROM client_packages WHERE clientId=?", [id])
  ).toHaveLength(1);
  expect(
    await rows(
      "SELECT id FROM invoices WHERE clientId=? AND clientPackageId=? AND status='paid'",
      [id, purchase.id]
    )
  ).toHaveLength(1);
  const second = { ...receipt, saleId: randomUUID() };
  const copies = await Promise.all([
    post(page, "packages.recordSale", second),
    post(page, "packages.recordSale", second),
  ]);
  expect(copies.every(r => r.ok())).toBeTruthy();
  const purchases = await rows(
    "SELECT id FROM client_packages WHERE clientId=?",
    [id]
  );
  expect(purchases).toHaveLength(2);
  expect(
    await rows("SELECT id FROM invoices WHERE clientId=?", [id])
  ).toHaveLength(2);
  await page.goto("/settings#packages");
  await page
    .getByRole("heading", { name: offer })
    .locator("../..")
    .getByRole("button", { name: "Edit" })
    .click();
  await page.getByLabel("Available for new purchases").uncheck();
  await page.getByRole("button", { name: "Save package" }).click();
  await expect(
    page.getByRole("heading", { name: offer }).locator("..")
  ).toContainText("Hidden");
  const edited = await post(page, "packages.update", {
    id: pkg.id,
    priceCents: 10750,
    sessionsTotal: 5,
    isActive: true,
  });
  const newId = (await edited.json()).result.data.json.id;
  expect(newId).not.toBe(pkg.id);
  expect(
    await rows(
      "SELECT sessionsTotal,priceCents,isActive FROM packages WHERE id=?",
      [pkg.id]
    )
  ).toEqual([{ sessionsTotal: 4, priceCents: 10425, isActive: 0 }]);
  expect(
    await rows(
      "SELECT sessionsTotal,priceCents,isActive FROM packages WHERE id=?",
      [newId]
    )
  ).toEqual([{ sessionsTotal: 5, priceCents: 10750, isActive: 1 }]);
  await customer.goto("/account");
  await expect(customer.getByText(/0 of 4 used · 4 remaining/)).toHaveCount(2);
  for (const p of purchases)
    await expect(
      customer.locator('a[href="/book?pkg=' + p.id + '"]')
    ).toBeVisible();
  await page.goto("/invoices");
  await page.getByRole("button", { name: "New Invoice" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name, exact: true }).click();
  await dialog.getByLabel("Appointment (optional)").selectOption(String(visit));
  await dialog
    .getByLabel("Purchased package (optional)")
    .selectOption(String(purchase.id));
  await dialog.getByLabel("Invoice date").fill("2026-11-30");
  await dialog
    .getByPlaceholder(/Deep Tissue Massage/)
    .fill("Related visit " + key);
  await dialog.getByPlaceholder("0.00").fill("75.00");
  await dialog.getByRole("button", { name: "Create Invoice" }).click();
  await expect(
    page.getByText("2026-11-30 · Related visit " + key)
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Appointment #" + visit, exact: true })
    .click();
  await expect(page.locator("#visit-" + visit)).toContainText(
    "Past service " + key
  );
  await page.goto("/invoices");
  await page.getByRole("button", { name: /^Closed/ }).click();
  await expect(
    page.getByText("PKG-" + purchase.id, { exact: true })
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Package #" + purchase.id, exact: true })
    .click();
  await expect(page.locator("#purchase-" + purchase.id)).toContainText(offer);
  const invalid = {
    clientId: other,
    subtotal: 1,
    total: 1,
    lineItems: [
      { quantity: 1, description: "invalid", total: 1, unitPrice: 1 },
    ],
  };
  for (const link of [
    { appointmentId: visit },
    { clientPackageId: purchase.id },
    { invoiceDate: "2026-02-30" },
  ]) {
    expect(
      (await post(page, "invoices.create", { ...invalid, ...link })).ok()
    ).toBeFalsy();
  }
  expect(
    await rows("SELECT id FROM invoices WHERE clientId=?", [other])
  ).toHaveLength(0);
  await customer.close();
});

test("Portal link, selective note access, removal and direct owner messages", async ({
  page,
}) => {
  const { id, other, key, email, customer } = await fixture(page);
  const messageId = await insert(
    "INSERT INTO messages(clientId,direction,channel,body,senderType) VALUES (?,'inbound','sms',?,'client')",
    [id, "Incoming " + key]
  );
  await insert(
    "INSERT INTO client_notes(clientId,note,sharedWithClient) VALUES (?,?,1)",
    [other, "Someone else " + key]
  );
  await page.goto("/clients/" + id);
  await expect(page.getByText("Portal linked · " + email)).toBeVisible();
  await page.getByRole("tab", { name: /^Notes/ }).click();
  await page
    .getByPlaceholder("Add a note about this client...")
    .fill("Private text " + key);
  await page.getByRole("button", { name: "Add Note" }).click();
  await expect(page.getByText("Private", { exact: true })).toBeVisible();
  await expect(
    page.locator("p").filter({ hasText: "Private text " + key })
  ).toBeVisible();
  const [note] = await rows("SELECT * FROM client_notes WHERE clientId=?", [
    id,
  ]);
  expect(note.sharedWithClient).toBe(0);
  const visible = async () =>
    (await (await customer.request.get("/api/trpc/account.me")).json()).result
      .data.json.sharedNotes;
  expect(await visible()).toEqual([]);
  const change = {
    id: note.id,
    clientId: id,
    note: "Forged",
    sharedWithClient: true,
  };
  expect((await post(customer, "clients.editNote", change)).ok()).toBeFalsy();
  expect(
    (await post(page, "clients.editNote", { ...change, clientId: other })).ok()
  ).toBeFalsy();
  expect(
    (
      await post(page, "clients.deleteNote", { clientId: other, id: note.id })
    ).ok()
  ).toBeFalsy();
  await page.getByRole("button", { name: "Edit note" }).click();
  await page.getByLabel("Edit note text").fill("Shared content " + key);
  await page.getByLabel("Visible in the client portal").check();
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Shared with client")).toBeVisible();
  await customer.reload();
  await expect(customer.getByText("Shared content " + key)).toBeVisible();
  const publicNotes = await visible();
  expect(publicNotes).toHaveLength(1);
  expect(Object.keys(publicNotes[0]).sort()).toEqual([
    "createdAt",
    "id",
    "note",
  ]);
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Delete note" }).click();
  await expect(page.getByText("No notes yet")).toBeVisible();
  await customer.reload();
  await expect(customer.getByText("No shared notes yet.")).toBeVisible();
  expect(await visible()).toEqual([]);
  await page.getByRole("tab", { name: /^Messages/ }).click();
  for (const fields of [
    { clientId: other, messageId },
    { clientId: id, messageId, to: "+17135550198" },
  ]) {
    expect(
      (await post(page, "messages.forwardToOwner", fields)).ok()
    ).toBeFalsy();
  }
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "Forward to owner" }).click();
  await expect(
    page.getByText("Forward accepted by the SMS provider.")
  ).toBeVisible();
  await page.getByRole("button", { name: "Message client" }).click();
  await expect(page).toHaveURL(new RegExp("/inbox/" + id + "$"));
  const reply = page.getByPlaceholder(/Reply to .* via SMS/);
  await reply.fill("Synthetic response " + key);
  await page.getByRole("button", { name: "Send reply", exact: true }).click();
  await expect
    .poll(async () =>
      (
        await rows(
          "SELECT body FROM messages WHERE clientId=? AND direction='outbound'",
          [id]
        )
      ).map(r => r.body)
    )
    .toEqual(["Synthetic response " + key]);
  await customer.close();
});

test("Marketing texts need separate permission, concurrent send is claimed once and opt-out persists", async ({
  page,
}) => {
  const { id, key, customer } = await fixture(page);
  const opt = customer.getByRole("switch", { name: "Marketing texts" });
  const appointment = customer.getByRole("switch", {
    name: "Appointment texts",
  });
  const emailOnly = await post(page, "clients.update", {
    id,
    channel: "email",
  });
  expect(emailOnly.ok()).toBeTruthy();
  await customer.reload();
  await expect(appointment).not.toBeChecked();
  await expect(opt).toBeDisabled();
  await appointment.click();
  await customer.getByRole("button", { name: "Save changes" }).click();
  await expect
    .poll(
      async () =>
        (await rows("SELECT channel FROM clients WHERE id=?", [id]))[0].channel
    )
    .toBe("both");
  await customer.reload();
  await expect(appointment).toBeChecked();
  await expect(opt).not.toBeChecked();
  const campaign = async (name: string) => {
    const response = await post(page, "campaigns.create", {
      name,
      channel: "sms",
      body: name,
    });
    expect(response.ok()).toBeTruthy();
    return (await rows("SELECT id FROM campaigns WHERE name=?", [name]))[0];
  };
  const permission = async () =>
    (await rows("SELECT marketingSmsPhone FROM clients WHERE id=?", [id]))[0]
      .marketingSmsPhone;
  const no = await campaign("No permission " + key);
  const estimate = async (id: number) =>
    (await rows("SELECT audienceCount FROM campaigns WHERE id=?", [id]))[0]
      .audienceCount;
  expect(await estimate(no.id)).toBe(0);
  const first = await post(page, "campaigns.send", no);
  expect((await first.json()).result.data.json.smsSent).toBe(0);
  await opt.click();
  await customer.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(permission).toBe("+17135550113");
  await page.goto("/marketing");
  await page.getByRole("button", { name: "New Campaign" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder(/Spring Special/).fill(key);
  await dialog.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "SMS Only", exact: true }).click();
  await dialog
    .getByLabel("Message", { exact: true })
    .fill("Synthetic update " + key);
  await dialog.getByRole("button", { name: "Create Draft" }).click();
  await expect(dialog).not.toBeVisible();
  const [draft] = await rows("SELECT id FROM campaigns WHERE name=?", [key]);
  expect(await estimate(draft.id)).toBe(1);
  const results = await Promise.all([
    post(page, "campaigns.send", draft),
    post(page, "campaigns.send", draft),
  ]);
  expect(results.filter(r => r.ok())).toHaveLength(1);
  expect(
    (await results.find(r => r.ok())!.json()).result.data.json.smsSent
  ).toBe(1);
  expect(
    (await post(page, "campaigns.update", { ...draft, status: "draft" })).ok()
  ).toBeFalsy();
  await customer.reload();
  await expect(opt).toBeChecked();
  await opt.click();
  await customer.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(permission).toBeNull();
  const after = await campaign("Withdrawn " + key);
  expect(await estimate(after.id)).toBe(0);
  expect(
    (await (await post(page, "campaigns.send", after)).json()).result.data.json
      .smsSent
  ).toBe(0);
  expect(
    (await rows("SELECT smsConsent FROM clients WHERE id=?", [id]))[0]
      .smsConsent
  ).toBe(1);
  await opt.click();
  await customer.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(permission).toBe("+17135550113");
  expect(
    (
      await post(customer, "account.updateProfile", { phone: "+17135550116" })
    ).ok()
  ).toBeTruthy();
  expect(await permission()).toBeNull();
  expect(
    (
      await post(customer, "account.updateProfile", { marketingTexts: true })
    ).ok()
  ).toBeTruthy();
  expect(await permission()).toBe("+17135550116");
  expect(
    (await post(page, "clients.update", { id, status: "blocked" })).ok()
  ).toBeTruthy();
  expect(await permission()).toBeNull();
  expect(
    (
      await post(customer, "account.updateProfile", { marketingTexts: true })
    ).ok()
  ).toBeFalsy();
  await customer.close();
});

test("Calendar target persists only on explicit save, service-account support is independent of Gmail", async ({
  page,
}) => {
  let writes = 0;
  page.on("request", r => {
    if (r.method() === "POST" && r.url().includes("settings.update")) writes++;
  });
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Integrations" }).click();
  const field = page.getByLabel("Calendar ID", { exact: true });
  await expect(field).toHaveValue("");
  await field.fill("team@example.test");
  expect(writes).toEqual(0);
  await page.getByRole("button", { name: "Save Calendar ID" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  expect(writes).toEqual(1);
  await page.route("**/api/trpc/*integrations.status*", async route => {
    const api = await route.fetch();
    const payload = await api.json();
    const urls = decodeURIComponent(new URL(route.request().url()).pathname)
      .split("/trpc/")[1]
      .split(",");
    const data = (
      Array.isArray(payload)
        ? payload[urls.indexOf("integrations.status")]
        : payload
    ).result.data.json;
    expect(data.gmail.connected).toBeFalsy();
    expect(data.calendar.configured).toBeFalsy();
    data.calendar.configured = true;
    data.calendar.serviceAccount = true;
    await route.fulfill({ response: api, json: payload });
  });
  await page.reload();
  await page.getByRole("tab", { name: "Integrations" }).click();
  await expect(field).toHaveValue("team@example.test");
  await expect(
    page.getByText(/Service account · Selected calendar: team@example.test/)
  ).toBeVisible();
  let probes = 0;
  await page.route("**/api/trpc/*integrations.checkCalendar*", async route => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    expect(request.postDataJSON()["0"].json).toEqual({ expectedId: "team@example.test" });
    probes++;
    await route.fulfill({
      json: [{ result: { data: { json: probes === 1 ? "write_access" : "read_only" } } }],
    });
  });
  const check = page.getByRole("button", { name: "Check Calendar access" });
  expect(probes).toBe(0);
  await check.click();
  await expect(page.getByText(/Google matched this ID and reports permission/)).toBeVisible();
  await check.click();
  await expect(page.getByText(/did not grant permission/)).toBeVisible();
  expect(probes).toBe(2);
  expect(writes).toBe(1);
  await field.clear();
  await expect(check).toHaveCount(0);
  await expect(page.getByText(/did not grant permission/)).toHaveCount(0);
  await page.getByRole("button", { name: "Save Calendar ID" }).click();
  await expect(
    page.getByText(/Service account · Selected calendar: primary/)
  ).toBeVisible();
  await expect(check).toHaveCount(0);
  await expect(page.getByText(/Use the exact studio Calendar ID/)).toBeVisible();
  expect(writes).toEqual(2);
});

test("Owner Journal editor and signed-out article, synthetic database only", async ({
  page,
  browser,
}) => {
  const title = "Synthetic research reading " + randomUUID().slice(0, 8);
  await page.goto("/blog-admin");
  await page.getByRole("button", { name: "New Post" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder(/Why your hips/).fill(title);
  await dialog
    .getByPlaceholder(/Write naturally/)
    .fill("Synthetic educational post for reviewer testing.");
  await dialog.getByRole("switch").click();
  await dialog.getByRole("button", { name: "Save & Publish" }).click();
  await expect(dialog).not.toBeVisible();
  const guest = await browser.newPage({ baseURL: base });
  await guest.route("**/*", r =>
    new URL(r.request().url()).origin === base ? r.continue() : r.abort()
  );
  await guest.goto("/blog");
  await guest.getByText(title, { exact: true }).click();
  await expect(guest).toHaveURL(/\/blog\/.+/);
  await expect(
    guest.getByText("Synthetic educational post for reviewer testing.")
  ).toBeVisible();
  await guest.close();
});
