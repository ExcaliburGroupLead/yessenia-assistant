// Invoked only from the disposable MySQL harness. Serve the built full booking
// app and its actual router over loopback TLS, with no startup seeds or jobs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import express from "express";
import mysql from "mysql2/promise";
import { COOKIE_NAME } from "../shared/const";

const port = process.env.TEST_MYSQL_PORT;
assert.equal(process.env.NODE_ENV, "test");
assert.match(port!, /^\d+$/);
assert.equal(
  process.env.DATABASE_URL,
  "mysql://root@127.0.0.1:" + port + "/practice_copy"
);
const tmp = mkdtempSync(join(tmpdir(), "waitlist-tls-"));
const key = join(tmp, "key.pem"),
  cert = join(tmp, "cert.pem");
const connections = new Set([Number(port)]);
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args: any[]) {
  const [first, host] = Array.isArray(args[0]) ? args[0] : args;
  const target = typeof first === "object" ? first : { port: first, host };
  assert(
    target.host === "127.0.0.1" && connections.has(Number(target.port)),
    "Non-fixture socket"
  );
  return connect.apply(this, args as any);
};
const db = await mysql.createConnection(process.env.DATABASE_URL!);
const rows = async (sql: string) =>
  (await db.query<mysql.RowDataPacket[]>(sql))[0];
const entries = () =>
  rows("SELECT id,clientId,preferredDate FROM waitlist_entries ORDER BY id");
const recorded: { content: string; visible: number }[] = [];
let unexpected = 0;
globalThis.fetch = async (url, init) => {
  if (
    url !==
      "https://record.example.test/webdevtoken.v1.WebDevService/SendNotification" ||
    init?.method !== "POST"
  ) {
    unexpected++;
    throw new Error("Unexpected provider");
  }
  const payload = JSON.parse(String(init.body));
  assert.match(payload.title, /^📝 Waitlist join:/);
  // Separate connection: an uncommitted row will not be visible.
  recorded.push({
    content: payload.content,
    visible: (await entries()).length,
  });
  return new Response(null, { status: 204 });
};
const { appRouter } = await import("../server/routers");
const { createContext } = await import("../server/_core/context");
const { createSessionToken } = await import("../server/_core/session");
const { installHttpDefaults, publicBudget } = await import(
  "../server/_core/http"
);
const { servePages } = await import("../server/_core/pages");
const { getDb } = await import("../server/db");
let browser, server;
try {
  const hours = Object.fromEntries(
    [
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ].map(day => [day, { open: "09:00", close: "09:30", enabled: true }])
  );
  const service = "Synthetic Massage — 60 Min";
  await db.execute(
    "UPDATE business_settings SET businessHours=?,services=?,googleCalendarId=NULL,googleRefreshToken=NULL",
    [
      JSON.stringify(hours),
      JSON.stringify([{ name: service, durationMinutes: 60, price: 115 }]),
    ]
  );
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
    ],
    { stdio: "ignore" }
  );
  const app = express();
  installHttpDefaults(app, true);
  app.locals.publicBudget = publicBudget();
  app.use(express.json());
  app.use(
    "/api/trpc",
    createExpressMiddleware({ router: appRouter, createContext })
  );
  servePages(app, resolve("dist/public"));
  server = createServer(
    { key: readFileSync(key), cert: readFileSync(cert) },
    app
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  connections.add(address.port);
  const origin = "https://127.0.0.1:" + address.port;
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
  });
  async function open(role?: string) {
    const context = await browser!.newContext({
      ignoreHTTPSErrors: true,
      timezoneId: "America/Chicago",
      serviceWorkers: "block",
    });
    await context.route("**/*", route =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort()
    );
    if (role) {
      const value = await createSessionToken({
        openId: "google_" + role,
        name: role,
        email: role + "@example.test",
        googleVerified: true,
      });
      await context.addCookies([
        { name: COOKIE_NAME, value, url: origin, secure: true, httpOnly: true },
      ]);
    }
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    return page;
  }
  const page = await open();
  const owner = await open("owner"),
    customer = await open("first"),
    other = await open("second");
  const start = new Date(Date.now() + 5 * 86400000);
  if (start.getUTCDate() > 26) start.setUTCDate(32);
  const day = start.toISOString().slice(0, 10);
  const next = new Date(+start + 86400000).toISOString().slice(0, 10);
  const submitted: any[] = [];
  await page.route(origin + "/api/trpc/waitlist.join**", async route => {
    submitted.push(route.request().postDataJSON()[0].json);
    if (submitted.length !== 1) return route.continue();
    const response = await route.fetch({ maxRetries: 0 });
    assert.equal(response.status(), 200);
    assert.deepEqual((await response.json())[0].result.data.json, {
      success: true,
    });
    assert.equal((await entries()).length, 1);
    assert.equal(recorded.length, 1);
    await route.abort("failed");
  });
  await page.goto(origin + "/book?date=" + day);
  await page
    .getByRole("heading", { name: "Synthetic Massage", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const joinButton = page.getByRole("button", { name: "Join the waitlist" });
  await joinButton.click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Full name").fill("First customer");
  await form.getByLabel("Phone").fill("2025550110");
  await form.getByLabel("Email").fill("first@example.test");
  await form.getByRole("checkbox").check();
  const submit = form.getByRole("button", { name: "Join waitlist" });
  await submit.click();
  await expect(
    page
      .getByText("Couldn't join the waitlist. Please try again.", {
        exact: true,
      })
      .first()
  ).toBeVisible();
  await submit.click();
  const success = page.getByText(/on the waitlist for this date/);
  await expect(success).toBeVisible();
  const measure = async (label: string) => {
    const dates = (await entries()).map(row => row.preferredDate);
    await owner.goto(origin + "/waitlist");
    await customer.goto(origin + "/account");
    const ownerRows = owner.getByTitle("Remove from waitlist");
    const customerRows = customer.getByRole("button", {
      name: "Leave",
      exact: true,
    });
    await expect(ownerRows).toHaveCount(dates.length);
    await expect(customerRows).toHaveCount(dates.length);
    console.log(label, {
      dates,
      owner: await ownerRows.count(),
      customer: await customerRows.count(),
      notifications: recorded.length,
    });
    return dates;
  };
  const retry = await measure("After lost response and retry");
  await page
    .getByRole("button", { name: String(start.getUTCDate() + 1), exact: true })
    .click();
  await joinButton.click();
  await submit.click();
  await expect(success).toBeVisible();
  const distinct = await measure("After intentional second date");
  const [response] = await Promise.all([
    other.waitForResponse(r => r.url().includes("account.waitlist")),
    other.goto(origin + "/account"),
  ]);
  const index = new URL(response.url()).pathname
    .split("/")
    .pop()!
    .split(",")
    .indexOf("account.waitlist");
  assert.deepEqual((await response.json())[index].result.data.json, []);
  await expect(
    other.getByText("Your account", { exact: true }).first()
  ).toBeVisible();
  await expect(
    other.getByRole("button", { name: "Leave", exact: true })
  ).toHaveCount(0);
  console.log(
    "POSTs",
    submitted.length,
    "keyed",
    submitted.filter(x => x.requestId).length
  );
  assert.equal(submitted.length, 3);
  assert.match(submitted[0].requestId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(submitted[1], submitted[0]);
  assert.notEqual(submitted[2].requestId, submitted[0].requestId);
  assert.deepEqual(retry, [day]);
  assert.deepEqual(distinct, [day, next]);
  assert.deepEqual(
    recorded,
    [day, next].map((date, i) => ({
      content: service + " — wants " + date,
      visible: i + 1,
    }))
  );
  assert.equal(unexpected, 0);
} finally {
  await browser?.close();
  server?.close();
  await (await getDb())?.$client.end();
  await db.end();
  rmSync(tmp, { recursive: true, force: true });
}
