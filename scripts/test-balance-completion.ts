// Use only an empty disposable MySQL instance on loopback. No dotenv,
// live provider configuration, public listener, scheduler or payment request.
// Build first with pnpm build. Run against synthetic, ephemeral MySQL only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { once } from "node:events";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { COOKIE_NAME } from "../shared/const";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import type { TrpcContext } from "../server/_core/context";

const port = Number(process.env.BALANCE_FIXTURE_PORT);
assert(Number.isInteger(port) && port > 1024 && port <= 65535);
assert(
  process.env.NODE_ENV !== "production" && !process.env.RAILWAY_PROJECT_ID
);
assert(
  !Object.keys(process.env).some(k =>
    /^(DATABASE_URL|STRIPE_|TWILIO_|GOOGLE_|RESEND_|REVIEW_PROFILE)/.test(k)
  )
);
const base = "mysql://root@127.0.0.1:" + port + "/";
const root = await mysql.createConnection(base);
const name = "balance_" + randomUUID().replaceAll("-", "");
await root.query("CREATE DATABASE " + name);
await root.end();
Object.assign(process.env, {
  NODE_ENV: "test",
  OWNER_OPEN_ID: "fixture-owner",
  JWT_SECRET: randomUUID(),
  DATABASE_URL: base + name,
  STRIPE_SECRET_KEY: "synthetic-configuration-only",
  PUBLIC_BASE_URL: "https://studio.invalid",
  MESSAGING_MOCK: "1",
  AUTOMATED_MESSAGING_ENABLED: "false",
});
let requests = 0;
globalThis.fetch = async () => {
  requests++;
  throw Error("External requests refused");
};
const conn = await mysql.createConnection(base + name);
await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
const { appRouter } = await import("../server/routers");
const db = await import("../server/db");
const { isMessagingMocked } = await import("../server/integrations/mock");
assert(isMessagingMocked());
const caller = (role: "admin" | "user", clientId: number | null) =>
  appRouter.createCaller({
    user: { id: clientId ?? 9, clientId, role },
    req: { protocol: "https", headers: {} },
    res: {},
  } as TrpcContext);
// Real UI, session/role middleware, router and DB. Bypass only the identity
// provider by signing local, temporary fixture sessions. Allow one POST route.
async function checkBrowser(id: number) {
  const { createContext } = await import("../server/_core/context");
  const { createSessionToken } = await import("../server/_core/session");
  const app = express();
  const changes: string[] = [];
  app.use(
    "/api/trpc",
    (req, res, next) => {
      if (req.method === "POST") {
        changes.push(req.path);
        if (req.path !== "/appointments.update") return res.sendStatus(403);
      }
      next();
    },
    createExpressMiddleware({ router: appRouter, createContext })
  );
  app.use(express.static("dist/public"));
  app.get("*", (_, res) => res.sendFile(resolve("dist/public/index.html")));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
  });
  const server = createServer(app);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const url = "http://127.0.0.1:" + address.port;
    async function open(name: string, clientId: number | null, route: string) {
      const identity = {
        openId: "fixture-" + name,
        name,
        email: name + "@example.test",
      };
      await conn.execute(
        "INSERT INTO users (openId, name, email, clientId) VALUES (?,?,?,?)",
        [identity.openId, name, identity.email, clientId]
      );
      const context = await browser.newContext({
        serviceWorkers: "block",
        timezoneId: "America/Chicago",
      });
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === url
          ? route.continue()
          : route.abort()
      );
      await context.addCookies([
        { name: COOKIE_NAME, value: await createSessionToken(identity), url },
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await page.clock.setFixedTime(new Date("2030-03-01T19:00:00Z"));
      await page.goto(url + route);
      return page;
    }
    const owner = await open("owner", null, "/calendar");
    const card = owner.getByTestId("owner-appointment-" + id);
    await card.getByRole("button", { name: "Mark Complete" }).click();
    await owner
      .getByText(/Balance of \$95\.00 invoiced.*no message/i)
      .first()
      .waitFor();
    await owner.reload();
    await card.getByText("completed", { exact: true }).waitFor();
    const account = await open("visit", 1, "/account");
    await account.getByText("$95.00", { exact: true }).first().waitFor();
    await account.getByRole("button", { name: "No tip" }).waitFor();
    const other = await open("other", 2, "/calendar");
    await other.waitForURL(url + "/account");
    await other.getByText(/No unpaid invoices/).waitFor();
    assert.equal(await other.getByText("$95.00", { exact: true }).count(), 0);
    assert.deepEqual(changes, ["/appointments.update"]);
    console.log(
      "PASS Calendar Mark Complete, reload, linked Account and unrelated customer redirect, no checkout"
    );
  } finally {
    await browser.close();
    server.close();
    server.closeAllConnections();
  }
}
const admin = caller("admin", null);
const client = caller("user", 1);
const other = caller("user", 2);
async function book(day: number, extra = {}) {
  const result = await db.createAppointmentChecked({
    clientId: 1,
    serviceType: "Fixture session",
    durationMinutes: 60,
    startTime: new Date(Date.UTC(2030, 2, day, 17)),
    endTime: new Date(Date.UTC(2030, 2, day, 18)),
    status: "confirmed",
    price: 115,
    depositStatus: "paid",
    depositAmountCents: 2000,
    ...extra,
  });
  return result.insertId;
}
async function count(sql: string, id: number) {
  const [rows] = await conn.execute<mysql.RowDataPacket[]>(sql, [id]);
  return Number(rows[0].n);
}
const invoiceCount = (id: number) =>
  count("SELECT COUNT(*) n FROM invoices WHERE appointmentId=?", id);
const sent = (id: number) =>
  count(
    "SELECT COUNT(*) n FROM notification_log WHERE recipient='client' AND appointmentId=?",
    id
  );
const complete = (id: number) =>
  admin.appointments.update({ id, status: "completed" });
try {
  await conn.query(
    "INSERT INTO clients (name,email,phone,channel,smsConsent) VALUES ('Fixture','visit@example.test','+12025550153','both',1),('Other','other@example.test',NULL,'email',0)"
  );
  await conn.query(
    "INSERT INTO business_settings (businessHours,paymentMode) VALUES ('{}','stripe')"
  );
  const id = await book(1);
  await assert.rejects(client.appointments.requestBalance({ id }));
  await assert.rejects(
    appRouter.createCaller({ user: null } as TrpcContext).account.balance()
  );
  await checkBrowser(id);
  assert.equal(
    await count(
      "SELECT COUNT(*) n FROM appointments WHERE id=? AND status='completed' AND depositStatus='paid' AND depositAmountCents=2000",
      id
    ),
    1
  );
  assert.equal(
    await count(
      "SELECT COUNT(*) n FROM invoices WHERE appointmentId=? AND clientId=1 AND status='sent' AND total=95",
      id
    ),
    1
  );
  const again = await complete(id);
  assert.equal(again.balanceRequest, null);
  assert.equal(
    (await admin.appointments.requestBalance({ id })).status,
    "skipped"
  );
  assert.equal((await client.account.balance())?.total, 95);
  assert.equal(await other.account.balance(), null);
  assert.equal(await invoiceCount(id), 1);
  const deliveryCount = await sent(id);
  console.log("OBSERVED disabled client notification count", deliveryCount);

  const concurrentId = await book(2);
  await db.updateAppointmentAsAdmin(concurrentId, { status: "completed" });
  // Expose any gap between the existence check and INSERT under load.
  await conn.query(
    "CREATE TRIGGER delay_balance BEFORE INSERT ON invoices FOR EACH ROW DO SLEEP(0.25)"
  );
  const concurrent = await Promise.allSettled(
    Array.from({ length: 8 }, () =>
      admin.appointments.requestBalance({ id: concurrentId })
    )
  );
  await conn.query("DROP TRIGGER delay_balance");
  const failures = concurrent.filter(item => item.status === "rejected").length;
  const invoices = await invoiceCount(concurrentId);
  console.log(
    "OBSERVED simultaneous requests",
    concurrent.length,
    "failures",
    failures,
    "invoices",
    invoices
  );
  assert.equal(deliveryCount, 0);
  assert.equal(failures, 0);
  assert.equal(invoices, 1);
  assert.equal(await sent(concurrentId), 0);
  assert.equal(
    concurrent.filter(
      item => item.status === "fulfilled" && item.value.status === "created"
    ).length,
    1
  );
  console.log(
    "PASS authorized completion and Account, same visit retry and concurrent requests, no customer notices"
  );

  const [purchase] = await conn.execute<mysql.ResultSetHeader>(
    "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,amountCents) VALUES (1,1,'Fixture',2,10000)"
  );
  const covered = await book(3, {
    clientPackageId: purchase.insertId,
    bookingRequestId: randomUUID(),
  });
  assert.equal((await complete(covered)).balanceRequest?.status, "skipped");
  assert.equal(await invoiceCount(covered), 0);
  await conn.query("UPDATE business_settings SET paymentMode='zelle'");
  const zelle = await book(4);
  assert.equal((await complete(zelle)).balanceRequest?.status, "skipped");
  assert.equal(await invoiceCount(zelle), 0);
  console.log("PASS package-covered and Zelle controls");
  await conn.query("UPDATE business_settings SET paymentMode='stripe'");
  // Exercise the post-verification event handler with local objects only.
  const { handleStripeEvent } = await import("../server/webhooks");
  const hold = {
    status: "scheduled",
    depositStatus: "pending",
    stripeCheckoutSessionId: "fixture-session",
  };
  const expire = (id: number, session = "fixture-session") =>
    handleStripeEvent({
      type: "checkout.session.expired",
      data: {
        object: {
          id: session,
          metadata: { appointmentId: String(id), hold: "web_booking" },
        },
      },
    } as Parameters<typeof handleStripeEvent>[0]);
  const held = await book(6, hold);
  await expire(held, "replaced-session");
  assert.equal((await db.getAppointmentById(held))?.status, "scheduled");
  await Promise.all([expire(held), expire(held)]);
  await expire(held);
  assert.equal(
    await count(
      "SELECT COUNT(*) n FROM appointments WHERE id=? AND status='cancelled' AND depositStatus='failed'",
      held
    ),
    1
  );
  assert.equal(
    await count(
      "SELECT COUNT(*) n FROM notification_log WHERE recipient='yessenia' AND appointmentId=?",
      held
    ),
    1
  );
  assert.equal(await sent(held), 0);
  const paid = await book(7, {
    ...hold,
    stripeCheckoutSessionId: "fixture-paid",
    depositStatus: "paid",
  });
  await expire(paid, "fixture-paid");
  assert.equal((await db.getAppointmentById(paid))?.status, "scheduled");
  console.log(
    "PASS matching hold released once, replaced and paid holds untouched, no client notices"
  );

  const independent = [await book(8), await book(9)];
  for (const id of independent)
    await db.updateAppointmentAsAdmin(id, { status: "completed" });
  await conn.query(
    "CREATE TRIGGER delay_number BEFORE INSERT ON invoices FOR EACH ROW DO SLEEP(0.25)"
  );
  // Exercise both sides of the four-digit rollover with all writers contending.
  await conn.query(
    "UPDATE invoices SET invoiceNumber='INV-9999' WHERE appointmentId=?",
    [concurrentId]
  );
  const manual = {
    clientId: 2,
    lineItems: [
      { description: "Fixture", quantity: 1, unitPrice: 5, total: 5 },
    ],
    subtotal: 5,
    total: 5,
  };
  const [one, two, draft] = await Promise.all([
    admin.appointments.requestBalance({ id: independent[0] }),
    admin.appointments.requestBalance({ id: independent[1] }),
    admin.invoices.create(manual),
  ]);
  await conn.query("DROP TRIGGER delay_number");
  assert(one.status === "created" && two.status === "created");
  assert.deepEqual(
    [one.invoiceNumber, two.invoiceNumber, draft.invoiceNumber].sort(),
    ["INV-10000", "INV-10001", "INV-10002"]
  );
  assert.equal(await other.account.balance(), null);
  console.log(
    "PASS separate visits and private manual draft get three distinct numbers past 9999"
  );
  for (const id of independent) {
    assert.equal(await invoiceCount(id), 1);
    assert.equal(await sent(id), 0);
  }

  process.env.AUTOMATED_MESSAGING_ENABLED = "true";
  const positive = await book(5);
  await complete(positive);
  await complete(positive);
  assert.equal(await sent(positive), 2);
  for (const channel of ["sms", "email"]) {
    assert.equal(
      await count(
        "SELECT COUNT(*) n FROM notification_log WHERE recipient='client' AND channel='" +
          channel +
          "' AND appointmentId=?",
        positive
      ),
      1
    );
  }
  assert.equal(await invoiceCount(positive), 1);
  assert.equal(requests, 0);
  console.log("PASS enabled mock SMS and email once each, no network fetch");
} finally {
  await conn.end();
  const pool = (await db.getDb())?.$client;
  await pool?.end();
}
