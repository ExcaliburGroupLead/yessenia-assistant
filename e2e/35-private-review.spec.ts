import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
// Created by scripts/test-review-local.mjs; never commit generated access material.
const { credentials, database } = JSON.parse(
  readFileSync("/tmp/yessenia-review-test-access.json", "utf8")
);
test("anonymous pages, static assets and API are denied", async ({
  request,
}) => {
  for (const path of [
    "/",
    "/account",
    "/calendar",
    "/assets/index.js",
    "/apple-touch-icon.png",
    "/favicon.svg",
    "/social-card.png",
    "/404.html",
    "/api/trpc/auth.me",
    "/api/health",
  ])
    expect((await request.get(path)).status()).toBe(401);
  const probe = await request.get("/__review_health");
  expect(probe.status()).toBe(200);
  expect(await probe.text()).toBe("");
});
for (const role of ["customer", "owner"])
  test(`synthetic ${role} entry and provider denial`, async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: "http://localhost:3000",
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
        await page.goto("/settings#packages");
        await expect(
          page.getByRole("heading", { name: "Package catalog" })
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Edit", exact: true }).first()
        ).toBeVisible();
        await page.goto("/invoices");
        await page.getByRole("button", { name: "New Invoice" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("combobox").click();
        await page
          .getByRole("option", { name: "Synthetic Review Customer" })
          .click();
        await expect(
          dialog.getByLabel("Purchased package (optional)")
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole("region", { name: "Forms and waivers" })
        ).toBeVisible();
        expect(
          (await context.request.get("/api/trpc/clients.list")).status()
        ).toBe(403);
        await page
          .getByRole("link", { name: "Privacy and deletion requests" })
          .click();
        await expect(page.locator("#account-requests")).toBeInViewport();
        await expect(
          page.getByRole("link", { name: "Draft an account deletion request" })
        ).toHaveAttribute(
          "href",
          /^mailto:.*subject=Account%20deletion%20request$/
        );
        const missing = await page.goto("/missing-review-page");
        expect(missing?.status()).toBe(404);
        await page.getByRole("link", { name: "Go home" }).click();
        await expect(
          page.getByRole("link", { name: "Book Session", exact: true })
        ).toBeVisible();
        for (const asset of [
          "/favicon.svg",
          "/apple-touch-icon.png",
          "/social-card.png",
        ]) {
          expect((await context.request.get(asset)).status()).toBe(200);
        }
      }
      const me = await context.request.get("/api/trpc/auth.me");
      expect((await me.json()).result.data.json.role).toBe(
        role === "owner" ? "admin" : "user"
      );
      for (const path of [
        "/api/webhooks/stripe",
        "/api/dev-login",
        "/api/auth/magic/request",
        "/api/trpc/shop.checkout",
        "/api/trpc/packages.purchase",
        "/api/trpc/messages.forwardToOwner",
        "/api/trpc/campaigns.send",
        "/api/trpc/settings.update",
        "/api/trpc/integrations.testEmail",
      ])
        expect(
          (
            await context.request.post(path, {
              headers: { origin: "http://localhost:3000" },
              data: {},
            })
          ).status()
        ).toBe(403);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
test("review customer books Zelle then sees the persisted visit after reload", async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    httpCredentials: { username: "customer", password: credentials.customer },
    timezoneId: "America/Chicago",
  });
  const db = await mysql.createConnection(database);
  try {
    const page = await context.newPage();
    await page.goto("/book");
    await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    // Select a future day with availability through the actual calendar controls.
    let chosen = false;
    for (let offset = 1; offset < 15; offset++) {
      const date = new Date(Date.now() + offset * 86400000);
      const day = Number(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "America/Chicago",
          day: "numeric",
        }).format(date)
      );
      const button = page.getByRole("button", {
        name: String(day),
        exact: true,
      });
      if (!(await button.isEnabled())) continue;
      await button.click();
      const slots = page.getByRole("button", { name: /^\d{1,2}:\d{2} [AP]M$/ });
      await page.waitForTimeout(400);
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
    const owner = await browser.newContext({
      baseURL: "http://localhost:3000",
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
