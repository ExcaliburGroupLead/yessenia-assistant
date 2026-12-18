import { businessDate } from "../shared/businessTime";
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import { request as httpsRequest } from "node:https";
// Created by scripts/test-existing-review.mjs; never commit generated access material.
const { credentials, database } = JSON.parse(
  readFileSync("/tmp/yessenia-review-test-access.json", "utf8")
);
// All browser traffic stays on loopback. Host, scheme and Origin are projected to the pinned
// deployment origin; responses and SQL are real, not mocked.
async function reviewContext(browser: any, options: any) {
  const context = await browser.newContext(options);
  await context.route("**/*", (route: any) => {
    if (new URL(route.request().url()).origin !== "https://localhost:3443")
      return route.abort();
    return route.continue();
  });
  return context;
}
function signedOutStatus(
  path: string,
  host = "localhost:3443"
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        hostname: "127.0.0.1",
        port: 3443,
        path,
        headers: { host },
        rejectUnauthorized: false,
      },
      res => {
        res.resume();
        resolve(res.statusCode!);
      }
    );
    req.on("error", reject);
    req.end();
  });
}
async function localBrowserRequest(page: any, path: string, options: any = {}) {
  const result = await page.evaluate(
    async ({ path, options }: any) => {
      const response = await fetch(path, {
        method: options.data ? "POST" : "GET",
        headers: options.headers,
      });
      return { status: response.status, text: await response.text() };
    },
    { path, options }
  );
  return {
    status: () => result.status,
    json: async () => JSON.parse(result.text),
  };
}
test("signed-out local TLS pages and API denied", async ({ browser }) => {
  const context = await reviewContext(browser, {
    ignoreHTTPSErrors: true,
  });
  try {
    const page = await context.newPage();
    const entry = await page.goto("https://localhost:3443/__review_health");
    expect((await entry!.serverAddr())?.ipAddress).toBe("127.0.0.1");
    expect(entry!.status()).toBe(200);
    expect(await entry!.text()).toBe("");
    expect(await signedOutStatus("/", "alias.example.test")).toBe(421);
    expect(
      await signedOutStatus("/__review_health", "healthcheck.railway.app")
    ).toBe(200);
    for (const path of [
      "/__review_health?data=1",
      "/__review_health/",
      "/favicon.svg",
      "/social-card.png",
      "/payments/zelle-qr.png",
      "/",
      "/account",
      "/calendar",
      "/assets/index.js",
      "/api/health",
    ])
      expect(await signedOutStatus(path)).toBe(401);
  } finally {
    await context.close();
  }
});
for (const role of ["customer", "owner"])
  test(`synthetic ${role} entry and provider denial`, async ({ browser }) => {
    const context = await reviewContext(browser, {
      ignoreHTTPSErrors: true,
      baseURL: "https://localhost:3443",
      httpCredentials: { username: role, password: credentials[role] },
      viewport: { width: 820, height: 1100 },
    });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(role === "owner" ? "/calendar" : "/account");
      if (role === "owner") {
        await expect(
          page.getByRole("button", { name: "New Appointment", exact: true })
        ).toBeVisible();
        await page.goto("/forms");
        await expect(
          page.getByRole("heading", { name: "Intake forms & waivers" })
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole("region", { name: "Forms and waivers" })
        ).toBeVisible();
        expect(
          (await localBrowserRequest(page, "/api/trpc/clients.list")).status()
        ).toBe(403);
      }
      const me = await localBrowserRequest(page, "/api/trpc/auth.me");
      expect((await me.json()).result.data.json.role).toBe(
        role === "owner" ? "admin" : "user"
      );
      for (const path of [
        "/api/webhooks/stripe",
        "/api/webhooks/twilio/voice",
        "/api/webhooks/twilio/inbound",
        "/api/webhooks/gmail/push",
        "/api/trpc/settings.visitPayment",
        "/api/trpc/campaigns.send",
        "/api/trpc/campaigns.draftText",
        "/api/trpc/messages.forwardToOwner",
        "/api/trpc/booking.info,shop.checkout",
        "/api/trpc/packages.purchase",
        "/api/media/upload",
        "/api/dev-login",
        "/api/auth/magic/request",
        "/api/trpc/shop.checkout",
        "/api/trpc/settings.update",
        "/api/trpc/integrations.testEmail",
      ])
        expect(
          (
            await localBrowserRequest(page, path, {
              data: {},
            })
          ).status()
        ).toBe(403);
      expect(
        (
          await localBrowserRequest(page, "/api/trpc/settings.visitPayment")
        ).status()
      ).toBe(403);
      const info = (
        await (await localBrowserRequest(page, "/api/trpc/booking.info")).json()
      ).result.data.json;
      expect(info).toMatchObject({
        paymentMode: "zelle",
        depositEnabled: false,
        smsTextLine: null,
      });
      expect(info).not.toHaveProperty("zelle");
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
async function confirmDeepTissue(page: Page) {
  await page
    .getByRole("button", { name: "Deep Tissue Massage", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  // Step across Central dates, including the month boundary, on either device.
  const date = businessDate();
  const slots = page.getByRole("button", { name: /^\d{1,2}:\d{2} [AP]M$/ });
  let chosen = false;
  for (let offset = 1; offset <= 14; offset++) {
    date.setDate(date.getDate() + 1);
    if (date.getDate() === 1)
      await page.getByRole("button", { name: "Next month" }).click();
    const button = page.getByRole("button", {
      name: String(date.getDate()),
      exact: true,
    });
    if (!(await button.isEnabled())) continue;
    await button.click();
    await expect(
      slots.first().or(page.getByText("No open times on this date."))
    ).toBeVisible();
    if (await slots.count()) {
      await slots.first().click();
      chosen = true;
      break;
    }
  }
  expect(chosen).toBe(true);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Full Name").fill("Synthetic Review Customer");
  await page.getByLabel("Phone Number").fill("7135550199");
  await page.getByLabel("Email Address").fill("customer@example.test");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm Booking", exact: true })
    .click();
}

test("review customer books Zelle then sees the persisted visit after reload", async ({
  browser,
}) => {
  const context = await reviewContext(browser, {
    ignoreHTTPSErrors: true,
    baseURL: "https://localhost:3443",
    httpCredentials: { username: "customer", password: credentials.customer },
    timezoneId: "America/Chicago",
  });
  const db = await mysql.createConnection(database);
  try {
    const page = await context.newPage();
    await page.goto("/book");
    await confirmDeepTissue(page);
    await expect(
      page.getByRole("heading", { name: "Your booking is saved." })
    ).toBeVisible();
    await page.getByRole("link", { name: "Manage my appointment" }).click();
    await expect(
      page.getByText("Deep Tissue Massage", { exact: false }).first()
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Deep Tissue Massage", { exact: false }).first()
    ).toBeVisible();
    const [rows]: any = await db.query(
      "SELECT a.id,a.startTime,a.depositStatus FROM appointments a JOIN clients c ON a.clientId=c.id WHERE c.email='customer@example.test'"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].depositStatus).not.toBe("paid");
    const owner = await reviewContext(browser, {
      ignoreHTTPSErrors: true,
      baseURL: "https://localhost:3443",
      httpCredentials: { username: "owner", password: credentials.owner },
      timezoneId: "America/Chicago",
    });
    try {
      const ownerPage = await owner.newPage();
      await ownerPage.goto("/calendar");
      const dateKey = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Chicago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(rows[0].startTime);
      await ownerPage
        .getByRole("button", { name: dateKey, exact: true })
        .click();
      await expect(
        ownerPage
          .getByText("Synthetic Review Customer · Client record & forms", {
            exact: true,
          })
          .first()
      ).toBeVisible();
    } finally {
      await owner.close();
    }
  } finally {
    await db.end();
    await context.close();
  }
});

test("studio colors, original photos, targeted booking and in-person payment instructions", async ({
  browser,
}) => {
  const context = await reviewContext(browser, {
    ignoreHTTPSErrors: true,
    baseURL: "https://localhost:3443",
    httpCredentials: { username: "customer", password: credentials.customer },
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const photos = page.locator("main img");
    await expect(photos).toHaveCount(3);
    for (const [i, name] of ["recover", "restore", "perform"].entries()) {
      await expect(photos.nth(i)).toHaveAttribute(
        "src",
        "/landing/" + name + ".jpg"
      );
      await photos.nth(i).scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          photos.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth)
        )
        .toBeGreaterThan(0);
    }
    expect(
      await page.evaluate(() =>
        [
          "black",
          "white",
          "olive",
          "deep-olive",
          "muted-olive",
          "charcoal",
        ].map(k =>
          getComputedStyle(document.documentElement)
            .getPropertyValue("--color-" + k)
            .trim()
            .toLowerCase()
        )
      )
    ).toEqual([
      "#080808",
      "#f5f5f5",
      "#343d20",
      "#242b18",
      "#a3aa65",
      "#292929",
    ]);
    await page.locator("summary").filter({ hasText: "Menu" }).click();
    await page.getByRole("link", { name: "Services", exact: true }).click();
    for (const name of [
      "Maintenance Bodywork",
      "Targeted Bodywork",
      "Assisted Stretching",
      "Therapeutic Massage",
      "Sports Massage",
      "Deep Tissue Massage",
    ])
      await expect(
        page.getByRole("heading", { name, exact: true })
      ).toBeVisible();
    await expect(page.getByText("Up to 4 areas")).toHaveCount(2);
    await page.getByRole("link", { name: /Book Therapeutic Massage/ }).click();
    await expect(
      page.getByRole("button", { name: "Therapeutic Massage", exact: true })
    ).toHaveAttribute("aria-pressed", "true");
    await page
      .getByRole("combobox", { name: "Session length for Therapeutic Massage" })
      .click();
    await page.getByRole("option", { name: /90 Min.*190/ }).click();
    await expect(page.getByText("Up to 3 areas in 90 minutes")).toBeVisible();
    await page.goto("/pay");
    await expect(page.getByText(/show you the code in person/)).toBeVisible();
    await expect(page.locator("main img")).toHaveCount(0);
    expect((await page.goto("/payments/zelle-qr.png"))?.status()).toBe(404);
  } finally {
    await context.close();
  }
});

test("two credits, one customer redemption visible to both roles, persistent dated invoice", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const contextFor = (role: "owner" | "customer") =>
    reviewContext(browser, {
      ignoreHTTPSErrors: true,
      baseURL: "https://localhost:3443",
      httpCredentials: { username: role, password: credentials[role] },
      viewport: { width: 820, height: 1100 },
      timezoneId: "Asia/Tokyo",
    });
  const owner = await contextFor("owner");
  const customer = await contextFor("customer");
  const db = await mysql.createConnection(database);
  try {
    const [clients]: any = await db.query(
      "SELECT id FROM clients WHERE email='customer@example.test'"
    );
    expect(clients).toHaveLength(1);
    const clientId = clients[0].id;
    const page = await owner.newPage();
    const client = await customer.newPage();
    const offer = "Studio review " + Date.now();
    await page.goto("/settings#packages");
    await page.getByRole("button", { name: "Add package" }).click();
    const form = page.locator("#package-management form");
    await form.getByLabel("Name", { exact: true }).fill(offer);
    await form.getByLabel("Number of sessions").fill("2");
    await form.getByLabel("Price (USD)", { exact: true }).fill("190");
    await form.getByRole("button", { name: "Save package" }).click();
    await expect(page.getByRole("heading", { name: offer })).toBeVisible();
    await client.goto("/services");
    await client
      .getByRole("link", { name: "Explore service packages" })
      .click();
    await expect(client.getByRole("heading", { name: offer })).toBeVisible();
    await page.goto("/clients/" + clientId);
    await page.getByRole("button", { name: "Record package sale" }).click();
    const offers = page.getByLabel("Offer purchased");
    const option = offers.getByRole("option").filter({ hasText: offer });
    await offers.selectOption((await option.getAttribute("value")) as string);
    await page.getByLabel(/I received/).check();
    await page.getByRole("button", { name: "Save paid purchase" }).click();
    await expect(
      page.getByText("2 of 2 sessions remaining").first()
    ).toBeVisible();
    await client.goto("/account");
    await expect(
      client.getByText("0 of 2 used · 2 remaining", { exact: false }).first()
    ).toBeVisible();
    const [credits]: any = await db.query(
      "SELECT id FROM client_packages WHERE clientId=? ORDER BY id DESC LIMIT 1",
      [clientId]
    );
    const purchase = credits[0].id;
    const book = client.getByRole("link", {
      name: "Use a Session",
      exact: true,
    });
    await expect(book).toHaveAttribute("href", "/book?pkg=" + purchase);
    await book.click();
    await confirmDeepTissue(client);
    await expect(
      client.getByText(/covered by your package. No separate session payment/i)
    ).toBeVisible();
    await client.goto("/account");
    await expect(
      client.getByText("1 of 2 used · 1 remaining", { exact: false }).first()
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("1 of 2 sessions remaining").first()
    ).toBeVisible();
    const [charged]: any = await db.query(
      "SELECT sessionsUsed, sessionsTotal, (SELECT COUNT(*) FROM appointments WHERE clientPackageId=cp.id AND clientId=cp.clientId) AS visits FROM client_packages cp WHERE cp.id=? AND cp.clientId=?",
      [purchase, clientId]
    );
    expect(charged).toEqual([{ sessionsUsed: 1, sessionsTotal: 2, visits: 1 }]);
    await page.goto("/invoices");
    await page.getByRole("button", { name: "New Invoice" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await page
      .getByRole("option", { name: "Synthetic Review Customer", exact: true })
      .click();
    await dialog.getByLabel("Invoice date").fill("2024-12-23");
    const item = "Synthetic manual " + Date.now();
    await dialog.getByLabel("Service / Description").fill(item);
    await dialog.getByLabel("Amount").fill("94.25");
    await dialog
      .getByRole("button", { name: "Create Invoice", exact: true })
      .click();
    const card = page.locator('[data-slot="card"]').filter({ hasText: item });
    await expect(card).toContainText("2024-12-23");
    await card.getByRole("combobox").click();
    await page.getByRole("option", { name: "Paid", exact: true }).click();
    await dialog.getByLabel(/Payment received on/).fill("2025-01-01");
    await dialog
      .getByRole("button", { name: "Confirm received payment" })
      .click();
    await expect(card).toContainText("Paid 2025-01-01 CT");
    await page.reload();
    await page.getByRole("button", { name: /^Closed/ }).click();
    await page.getByLabel(/Payment year/).selectOption("2025");
    await expect(card).toContainText("Paid 2025-01-01 CT");
    const [payments]: any = await db.query(
      "SELECT stripePaymentIntentId FROM invoices WHERE clientId=? AND invoiceDate='2024-12-23' AND total=94.25 AND status='paid'",
      [clientId]
    );
    expect(payments.length).toBeGreaterThan(0);
    expect(
      payments.every((entry: any) => entry.stripePaymentIntentId === null)
    ).toBe(true);
  } finally {
    await db.end();
    await owner.close();
    await customer.close();
  }
});

test("the outer gate checks actual host, HTTPS, each role password and write origin", async () => {
  const host = "yessenia-assistant-production.up.railway.app";
  const { request } = await import("node:http");
  function probe(headers: Record<string, string>, post = false) {
    return new Promise<number>((resolve, reject) => {
      const req = request(
        {
          hostname: "127.0.0.1",
          port: 3000,
          method: post ? "POST" : "GET",
          path: post ? "/api/trpc/booking.create" : "/api/trpc/auth.me",
          headers: { host, ...headers },
        },
        res => {
          res.resume();
          resolve(res.statusCode!);
        }
      );
      req.on("error", reject);
      req.end();
    });
  }
  const auth = (password: string) =>
    "Basic " + Buffer.from("owner:" + password).toString("base64");
  const secure = {
    "x-forwarded-proto": "https",
    authorization: auth(credentials.owner),
  };
  expect(await probe({ authorization: secure.authorization })).toBe(421);
  expect(
    await probe({
      ...secure,
      host: "alias.example.test",
      "x-forwarded-host": host,
    })
  ).toBe(421);
  expect(
    await probe({ ...secure, authorization: auth(credentials.customer) })
  ).toBe(401);
  expect(await probe(secure)).toBe(200);
  expect(await probe(secure, true)).toBe(403);
  expect(
    await probe({ ...secure, origin: "https://wrong.example.test" }, true)
  ).toBe(403);
});
