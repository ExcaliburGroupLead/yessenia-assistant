// Local-only rehearsal against a disposable MySQL instance published on loopback.
// Uses the studio's already public contact from its original header commit.
// No real identity, Google grant, provider call or outbound message.
import assert from "node:assert/strict";
import { randomBytes, createHmac } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { SignJWT } from "jose";
import { chromium } from "@playwright/test";
import mysql from "mysql2/promise";

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const host = "http://127.0.0.1:3837";
const historical = execFileSync(
  "git",
  ["log", "-1", "--format=%B", "de12457"],
  { encoding: "utf8" }
);
const line =
  "+1" +
  historical
    .match(/Text ([+()\d -]+) to/)[1]
    .replace(/\D/g, "")
    .slice(-10);
const secret = randomBytes(48).toString("hex");
const database = "yessenia_practice_site_" + Date.now();
const ports = JSON.parse(
  docker(
    "inspect",
    "--format",
    "{{json .NetworkSettings.Ports}}",
    "studio-header-mysql"
  )
);
assert.deepEqual(ports["3306/tcp"], [
  { HostIp: "127.0.0.1", HostPort: "3307" },
]);
const db = await mysql.createConnection("mysql://root@127.0.0.1:3307/");
await db.query("CREATE DATABASE " + database);
await db.query("USE " + database);
for (const sql of [
  "CREATE TABLE users (openId varchar(60),clientId int,email varchar(160))",
  "CREATE TABLE clients (id int,email varchar(160),name varchar(80))",
  "CREATE TABLE appointments (id int,clientId int,startTime timestamp,serviceType varchar(100),status varchar(30))",
  "CREATE TABLE client_packages (id int,clientId int,name varchar(60),sessionsTotal int,sessionsUsed int,status varchar(30),expiresAt timestamp NULL)",
  "CREATE TABLE invoices (id int,clientId int,invoiceNumber varchar(10),status varchar(16),total float)",
  "INSERT INTO clients VALUES (1,'linked@example.test','Fixture one'),(2,'second@example.test','Fixture two')",
  "INSERT INTO users VALUES ('google_1',1,'linked@example.test'),('google_2',2,'second@example.test')",
  "INSERT INTO appointments VALUES (1,1,NOW()+INTERVAL 2 DAY,'Customer service','confirmed'),(2,2,NOW()+INTERVAL 1 DAY,'Other service','scheduled'),(3,1,NOW()-INTERVAL 3 DAY,'Past visit','completed')",
  "INSERT INTO invoices VALUES (1,1,'ABC1','paid',115),(2,2,'ABC2','sent',125),(3,1,'ABC3','draft',19)",
  "INSERT INTO client_packages VALUES (1,1,'Series',5,2,'active',NULL),(2,1,'Expired series',3,2,'active',NOW()),(3,2,'Other package',5,4,'active',NULL)",
])
  await db.query(sql);
const snapshot = async () =>
  JSON.stringify(
    await Promise.all(
      (await db.query("SHOW TABLES"))[0].map(async row => {
        const name = Object.values(row)[0];
        assert.match(name, /^[a-z_]+$/);
        return [name, (await db.query("SELECT * FROM " + name))[0]];
      })
    )
  );
const before = await snapshot();
const values = {
  PORT: "3837",
  GOOGLE_CLIENT_ID: "local.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "fixture",
  OWNER_EMAIL: "owner@example.test",
  JWT_SECRET: secret,
  PUBLIC_BASE_URL: "https://yessenia-assistant-production.up.railway.app",
  TWILIO_PHONE_NUMBER: line,
  DATABASE_URL: "mysql://root@127.0.0.1:3307/" + database,
  REVIEW_PROFILE: "isolated-synthetic",
  REVIEW_OWNER_PASSWORD: "never-use",
  REVIEW_CUSTOMER_PASSWORD: "never-use",
  REVIEW_DATABASE_URL: "mysql://127.0.0.1:1/yessenia_review_must_not_use",
  NODE_OPTIONS: "--require /not-a-file",
  STRIPE_SECRET_KEY: "forbidden",
  TWILIO_AUTH_TOKEN: "forbidden",
  AUTOMATED_MESSAGING_ENABLED: "true",
};
const name = "studio-app-" + Date.now();
const container = process.argv.includes("--docker");
let child;
if (container) {
  execFileSync(
    "docker",
    [
      "run",
      "--rm",
      "-d",
      "--network=host",
      "--name",
      name,
      ...Object.keys(values).flatMap(k => ["-e", k]),
      "yessenia-studio:public",
    ],
    { env: { ...process.env, ...values } }
  );
} else {
  child = spawn(process.execPath, ["dist/studio.js"], {
    env: {
      NODE_ENV: "production",
      PORT: values.PORT,
      GOOGLE_CLIENT_ID: values.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: values.GOOGLE_CLIENT_SECRET,
      OWNER_EMAIL: values.OWNER_EMAIL,
      JWT_SECRET: secret,
      PUBLIC_BASE_URL: values.PUBLIC_BASE_URL,
      STUDIO_LINE: line,
      STUDIO_RECORDS_URL: values.DATABASE_URL,
    },
    stdio: "inherit",
  });
}
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(host + "/api/health")
        .then(r => r.ok)
        .catch(() => false)
    )
      break;
    await wait(250);
  }
  const get = (path, cookie = "") =>
    fetch(host + path, { redirect: "manual", headers: { cookie } });
  assert.equal((await get("/")).status, 200);
  assert.equal((await get("/api/studio/visits")).status, 401);
  for (const path of [
    "/api/webhooks/stripe",
    "/api/webhooks/twilio/inbound",
    "/api/trpc/clients.list",
    "/api/trpc/invoices.list",
    "/api/trpc/intake.templates",
    "/api/trpc/settings.visitPayment",
    "/api/trpc/booking.info,clients.list",
    "/api/trpc/account.appointments",
    "/api/dev-login",
    "/api/auth/magic/request",
  ]) {
    assert.equal((await get(path)).status, 403);
    assert.equal((await fetch(host + path, { method: "POST" })).status, 403);
  }
  for (const path of [
    "/calendar",
    "/account",
    "/invoices",
    "/settings",
    "/forms",
    "/overview",
    "/clients",
    "/inbox",
  ]) {
    const response = await get(path);
    assert.equal(response.headers.get("location"), "/login");
  }
  const info = (await (await get("/api/trpc/booking.info")).json()).result.data
    .json;
  assert.equal(info.smsTextLine === line, true);
  assert.equal(info.phone, null);
  assert.equal(info.depositEnabled, false);
  assert.equal(info.automaticMessages, false);
  assert.deepEqual(
    info.groups.map(s => s.variants.map(v => v.price)),
    [
      [50, 95, 140],
      [115, 170, 230],
      [125, 190, 250],
      [125, 190, 250],
    ]
  );
  const oauth = await get("/api/auth/google");
  const url = new URL(oauth.headers.get("location"));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    values.PUBLIC_BASE_URL + "/api/auth/google/callback"
  );
  assert.ok(url.searchParams.get("state"));
  assert.equal(
    (await get("/api/auth/google/callback?code=test&state=bad")).headers.get(
      "location"
    ),
    "/login?error=auth_failed"
  );
  console.log(
    "PASS signed-out pages, protected owner/customer endpoints, blocked provider endpoints, Google redirect and state refusal"
  );
  const key = createHmac("sha256", secret)
    .update("studio-public-v1")
    .digest("hex");
  const sign = (id, email) =>
    new SignJWT({ openId: id, name: "Fixture", email, googleVerified: true })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode(key));
  const user = await sign("google_1", "linked@example.test"),
    owner = await sign("google_3", "owner@example.test");
  const request = async token =>
    get("/api/studio/visits?clientId=2", "app_session_id=" + token);
  assert.equal(
    (await request(await sign("review_owner", "owner@example.test"))).status,
    401
  );
  assert.equal(
    (
      await (
        await request(await sign("google_1", "second@example.test"))
      ).json()
    ).linked,
    false
  );
  const data = await (await request(user)).json();
  assert.equal(data.linked, true);
  assert.equal(data.visits.length, 1);
  assert.equal(data.invoices.length, 1);
  assert.equal(data.packages.length, 1);
  assert.doesNotMatch(
    JSON.stringify(data),
    /Other service|ABC2|ABC3|Expired series|Other package|Fixture two/
  );
  assert.equal((await (await request(owner)).json()).visits.length, 2);
  assert.equal(
    (await get("/calendar", "app_session_id=" + user)).headers.get("location"),
    "/account"
  );
  console.log(
    "PASS locally signed fixture sessions, linked account isolation, owner schedule and package credit"
  );
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/chromium",
  });
  for (const width of [375, 1366]) {
    const context = await browser.newContext({
      viewport: { width, height: 850 },
    });
    const errors = [];
    await context.route("**/*", r =>
      new URL(r.request().url()).origin === host ? r.continue() : r.abort()
    );
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.name));
    page.setDefaultTimeout(6000);
    for (const path of [
      "/",
      "/services",
      "/contact",
      "/meet",
      "/education",
      "/shop",
      "/pay",
      "/book",
    ]) {
      await page.goto(host + path);
      const banner = page.locator("header a[href^='sms:']");
      await banner.waitFor();
      assert.equal((await banner.getAttribute("href")) === "sms:" + line, true);
      assert.ok((await banner.boundingBox()).y < 2);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      );
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /replies in seconds|Synthetic Review|Dev login/
      );
      if (path === "/") {
        assert.equal(await page.locator("main img").count(), 3);
        assert.ok(
          await page
            .locator("main img")
            .evaluateAll(els => els.every(el => el.naturalWidth > 0))
        );
        if (process.env.QA)
          await page.screenshot({
            path: process.env.QA + "/home-" + width + ".png",
          });
      }
      if (path === "/services") {
        for (const title of [
          "Maintenance Bodywork",
          "Targeted Bodywork",
          "Sports Massage",
          "Therapeutic Massage",
          "Assisted Stretching",
          "Deep Tissue Massage",
        ])
          await page
            .getByRole("heading", { name: title, exact: true })
            .waitFor();
        await page.getByText("Book Sports Massage", { exact: false }).click();
        await page.getByText("Sports Massage", { exact: true }).waitFor();
        await page.getByText(/Your visit is booked once/).waitFor();
      }
    }
    const inbox = "yessiesbodywork@gmail.com";
    for (const [link, heading] of [
      ["Privacy", "Privacy Policy"],
      ["Terms", "Terms of Service"],
    ]) {
      await page
        .locator("footer")
        .getByRole("link", { name: link, exact: true })
        .click();
      await page.getByRole("heading", { name: heading, exact: true }).waitFor();
      assert.equal(new URL(page.url()).pathname, "/" + link.toLowerCase());
      const main = page.locator("main");
      assert.ok((await main.innerText()).includes("Email: " + inbox));
      if (link === "Privacy") {
        // Inspect the unsent draft without invoking a mail application.
        const draft = main.getByRole("link", {
          name: "Draft an account deletion request",
          exact: true,
        });
        await draft.waitFor();
        assert.equal(
          await draft.getAttribute("href"),
          "mailto:" + inbox + "?subject=Account%20deletion%20request"
        );
      }
    }
    console.log("PASS signed-out policy contacts and unsent draft at", width);
    await page.goto(host + "/account");
    await page.getByRole("button", { name: "Sign in with Google" }).waitFor();
    for (const [token, path, check] of [
      [user, "/account", "3 of 5 sessions remaining"],
      [owner, "/overview", "Fixture two"],
    ]) {
      await context.addCookies([
        { url: host, name: "app_session_id", value: token },
      ]);
      await page.goto(host + path);
      await page.getByText(check, { exact: false }).waitFor();
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      "PASS browser " +
        width +
        "px, header, photos, menu, contact, login, owner and account"
    );
  }
  assert.equal(await snapshot(), before);
  console.log("PASS schema and synthetic rows unchanged");
} finally {
  await browser?.close();
  await db.end();
  if (container) docker("stop", "--timeout", "3", name);
  else child.kill();
}
