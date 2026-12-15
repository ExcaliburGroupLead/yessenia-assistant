import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import { request as httpsRequest } from "node:https";
// Created by scripts/test-existing-review.mjs; never commit generated access material.
const { credentials, database } = JSON.parse(
  readFileSync("/tmp/yessenia-review-test-access.json", "utf8")
);
// All browser traffic stays on loopback. Only Origin is projected to the pinned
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
function signedOutStatus(path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      { hostname: "127.0.0.1", port: 3443, path, rejectUnauthorized: false },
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
    for (const path of [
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
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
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
