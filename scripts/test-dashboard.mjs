import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";
import https from "node:https";
import { chromium, expect } from "@playwright/test";

// Called only by the local tmpfs MySQL harness. Terminate TLS as the host
// would. Intercept Google navigation and verify a synthetic code in the stub.
export async function testDashboard({
  setup = false,
  trial = false,
  run,
  stop,
  snapshot,
  rows,
  catalogs,
  env,
  port,
  target,
  logs,
}) {
  const temp = mkdtempSync(join(tmpdir(), "studio-tls-"));
  const cert = join(temp, "cert.pem"),
    key = join(temp, "key.pem");
  let browser, proxy;
  try {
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
    proxy = https
      .createServer(
        { key: readFileSync(key), cert: readFileSync(cert) },
        (req, res) => {
          const request = http.request(
            {
              hostname: "127.0.0.1",
              port,
              path: req.url,
              method: req.method,
              headers: { ...req.headers, "x-forwarded-proto": "https" },
            },
            r => {
              res.writeHead(r.statusCode, r.headers);
              r.pipe(res);
            }
          );
          request.on("error", () => {
            res.writeHead(502);
            res.end();
          });
          req.pipe(request);
        }
      )
      .listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const base = "https://localhost:" + proxy.address().port;
    const vars = {
      ...env,
      DASHBOARD_MODE: "local-synthetic",
      OWNER_EMAIL: "owner@example.test,unmanaged@example.test",
      DATABASE_URL: target,
      PUBLIC_BASE_URL: base,
    };
    const entry = trial ? "dist/trial/start.js" : setup ? "dist/setup/start.js" : "dist/dashboard/start.js";
    for (const patch of [
      { DASHBOARD_MODE: "" },
      { RAILWAY_PROJECT_ID: "hosted" },
      { DASHBOARD_MODE: "studio-test-data", RAILWAY_PROJECT_ID: "wrong" },
      { REVIEW_PROFILE: "isolated-synthetic" },
      { PUBLIC_BASE_URL: "https://unrelated.example.test" },
      { TWILIO_PHONE_NUMBER: "+12025550199" },
      {
        DATABASE_URL: target.replace(
          "/practice_copy",
          "/yessenia_review_fixture"
        ),
      },
    ]) {
      const result = spawnSync(process.execPath, [entry], {
        env: { ...vars, ...patch },
        encoding: "utf8",
        timeout: 5000,
      });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Dashboard refused startup/);
    }
    console.log(
      "PASS refused missing opt-in, wrong host/service, review mode, wrong line and review database"
    );
    if (setup && !trial) {
      for (const [change, undo] of [
        [
          "ALTER TABLE business_settings ADD unexpected int",
          "ALTER TABLE business_settings DROP COLUMN unexpected",
        ],
        [
          "ALTER TABLE appointments MODIFY homework varchar(32)",
          "ALTER TABLE appointments MODIFY homework text",
        ],
        [
          "ALTER TABLE packages RENAME COLUMN sessionsTotal TO absent",
          "ALTER TABLE packages RENAME COLUMN absent TO sessionsTotal",
        ],
        [
          "CREATE TABLE __synthetic_review_guard(marker int)",
          "DROP TABLE __synthetic_review_guard",
        ],
        [
          "INSERT INTO business_settings(businessName) VALUES ('ambiguous')",
          "DELETE FROM business_settings WHERE businessName='ambiguous'",
        ],
      ]) {
        await rows(change);
        const result = spawnSync(
          process.execPath,
          ["--import", "./scripts/restored-admin-stubs.mjs", entry],
          { env: vars, encoding: "utf8", timeout: 5000 }
        );
        assert.equal(result.status, 1, change);
        assert.match(result.stderr, /Dashboard refused startup/);
        await rows(undo);
      }
      console.log(
        "PASS startup rejects extra, changed and missing fields, review marker and ambiguous settings"
      );
    }
    const before = await snapshot();
    await rows("SET GLOBAL log_output='TABLE'");
    await rows("SET GLOBAL general_log=ON");
    const writes = () =>
      rows(
        "SELECT LOWER(SUBSTRING_INDEX(TRIM(CONVERT(argument USING utf8mb4)),' ',1)) AS op FROM mysql.general_log WHERE command_type IN ('Query','Execute') AND TRIM(CONVERT(argument USING utf8mb4)) REGEXP '^(insert|delete|update|replace|alter|drop|create|truncate|rename)[[:space:]]' ORDER BY event_time"
      );
    browser = await chromium.launch({
      executablePath: process.argv.includes("--inbox-source")
        ? undefined
        : process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"],
    });
    const open = async who => {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      page.setDefaultTimeout(8500);
      const flow = [];
      page.on("response", response => {
        const { origin, pathname } = new URL(response.url());
        if (origin === base && ["/api/auth/google", "/api/auth/google/callback", "/account", "/settings", "/login"].includes(pathname))
          flow.push(pathname + " " + response.status());
      });
      await ctx.route("**/*", async r => {
        // Playwright may only intercept the first URL in a redirect chain.
        // Fetch the actual sign-in response once, retain its state cookie and
        // substitute the consent result before leaving the loopback origin.
        if (r.request().url() === base + "/api/auth/google" && who) {
          const redirect = await r.fetch({ maxRedirects: 0 });
          assert.equal(redirect.status(), 302);
          const url = new URL(redirect.headers().location);
          assert.equal(url.origin, "https://identity.example.test");
          assert(redirect.headers()["set-cookie"]?.startsWith("__Host-google_login_state="));
          flow.push("fixture consent");
          assert.equal(
            url.searchParams.get("redirect_uri"),
            base + "/api/auth/google/callback"
          );
          assert.equal(url.searchParams.get("scope"), "openid email profile");
          const state = url.searchParams.get("state");
          assert.match(state, /^[a-f0-9]{64}$/);
          return r.fulfill({
            response: redirect,
            headers: {
              ...redirect.headers(),
              location:
                base +
                "/api/auth/google/callback?state=" +
                (who === "invalid" ? "0".repeat(64) : state) +
                "&code=" +
                who,
            },
          });
        }
        if (new URL(r.request().url()).origin === base) return r.continue();
        return r.abort();
      });
      if (who) {
        await page.goto(base + "/");
        await page.getByRole("link", { name: "Sign In", exact: true }).first().click();
        await page.waitForURL(base + "/login");
        await page.getByRole("button", { name: "Sign in with Google" }).click();
        const fail = ["unverified", "unmanaged", "invalid"].includes(who);
        const expected = fail ? "/login?error=auth_failed"
          : ["owner", "delegate"].includes(who) ? "/settings" : "/account";
        try {
          await page.waitForURL(base + expected, { waitUntil: "commit" });
        } catch {
          throw Error("Synthetic sign-in failed for " + who + " at " + flow.join(", "));
        }
      }
      return page;
    };
    const post = (page, path, json, origin = base) =>
      page.request.post(base + "/api/trpc/" + path, {
        headers: { Origin: origin },
        data: { json },
      });
    const noJobs = () =>
      assert.doesNotMatch(
        logs(),
        /TEST |scheduler\.|\[Bootstrap\]|\[migrate\]|fake-refresh|fake-secret/
      );
    if (trial) {
      const { testTrial } = await import("./test-owner-trial.mjs");
      return await testTrial({ entry, vars, before, snapshot, rows, open, post, run, stop, base, noJobs, logs });
    }
    const start = () => run(entry, vars);
    await start();
    const guest = await open();
    await guest.goto(base + "/");
    await expect(
      guest.getByRole("link", { name: /Text to book/ }).first()
    ).toHaveAttribute("href", "sms:+12025550100");
    await guest
      .getByRole("link", { name: "Services", exact: true })
      .first()
      .click();
    await guest.waitForURL(base + "/services");
    await expect(guest.locator("body")).toContainText("Therapeutic Massage");
    await expect(guest.locator("body")).toContainText("$250");
    await guest.goto(base + "/book");
    await expect(
      guest.getByRole("heading", { name: "Request a session" })
    ).toBeVisible();
    await guest.goto(base + "/settings");
    await guest.waitForURL(base + "/login");
    assert.equal(
      (await guest.request.get(base + "/api/studio/visits")).status(),
      401
    );
    assert.equal(
      (await guest.request.get(base + "/api/trpc/settings.get")).status(),
      403
    );
    for (const who of ["invalid", "unverified", "unmanaged"]) {
      const bad = await open(who);
      assert.equal(
        (await bad.request.get(base + "/api/trpc/settings.get")).status(),
        403
      );
      await bad.context().close();
    }
    console.log(
      "PASS HTTPS public menu, text link, protected API, invalid state and disallowed Google identities"
    );
    for (const who of ["first", "second", "unlinked"]) {
      const client = await open(who);
      const visits = await (
        await client.request.get(base + "/api/studio/visits?clientId=1")
      ).json();
      if (who === "unlinked") assert.equal(visits.linked, false);
      else {
        const mine =
          (who === "first" ? "First" : "Second") + " fixture session";
        assert.deepEqual(
          visits.visits.map(v => v.serviceType),
          [mine]
        );
        await expect(client.locator("body")).toContainText(mine);
      }
      if (setup) {
        if (who !== "unlinked") {
          assert.deepEqual(
            visits.invoices.map(r => r.invoiceNumber),
            [who === "first" ? "A" : "B"]
          );
          assert.deepEqual(
            visits.packages.map(r => r.sessionsTotal - r.sessionsUsed),
            [who === "first" ? 4 : 1]
          );
        }
        assert.equal(
          (await client.request.get(base + "/api/studio/schedule")).status(),
          403
        );
        assert.equal(
          (
            await client.request.get(base + "/api/trpc/packages.adminList")
          ).status(),
          403
        );
        await client.goto(base + "/calendar");
        await client.waitForURL(base + "/account");
      }
      await client.goto(base + "/settings");
      await client.waitForURL(base + "/account");
      assert.equal(
        (
          await post(client, "settings.update", { businessName: "Denied" })
        ).status(),
        403
      );
      assert.equal(
        (await client.request.get(base + "/api/trpc/clients.list")).status(),
        setup ? 404 : 403
      );
      await client.context().close();
    }
    console.log(
      "PASS two isolated customers, stored admin without permission, unlinked identity and direct Settings denial"
    );
    const owner = await open("owner");
    await expect(owner.getByRole("tab", {name:"AI Agent"})).toBeDisabled();
    assert.equal((await post(owner,"settings.update",{agentMode:"handoff_all"})).status(),400);
    const name = owner.getByLabel("Business Name", { exact: true });
    await expect(name).toHaveValue("Synthetic practice");
    assert.equal(
      (
        await post(owner, "settings.update", { paymentMode: "stripe" })
      ).status(),
      400
    );
    assert.equal(
      (
        await post(
          owner,
          "settings.update",
          { businessName: "Denied" },
          "https://wrong.example.test"
        )
      ).status(),
      403
    );
    for (const path of [
      "integrations.checkCalendar",
      "appointments.create",
      "appointments.update",
      "messages.sendReply",
      "booking.create",
      "packages.recordSale",
      "campaigns.send",
      "clients.chargeFee",
      "seed.run",
      "seed.reset",
      "account.payInvoice",
    ]) {
      assert.equal((await post(owner, path, {})).status(), 404, path);
    }
    for (const path of [
      "/api/dev-login",
      "/api/webhooks/stripe",
      "/api/webhooks/twilio",
      "/api/auth/magic/request",
    ])
      assert.equal(
        (
          await owner.request.post(base + path, { headers: { origin: base } })
        ).status(),
        403
      );
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(await writes(), []);
    assert.deepEqual(await catalogs(), [0, 0, 0]);
    await name.fill("Edited practice");
    await owner.getByRole("button", { name: "Save Changes" }).click();
    await owner.getByText("Settings saved", { exact: true }).waitFor();
    await owner.getByRole("tab", { name: "Packages" }).click();
    await owner.getByRole("button", { name: "Add package" }).click();
    const editor = owner.locator("#package-management");
    await editor.getByLabel("Name", { exact: true }).fill("Fixture pair");
    await editor.getByLabel("Price (USD)", { exact: true }).fill("125");
    await editor.getByLabel("Number of sessions").fill("2");
    await editor.getByRole("button", { name: "Save package" }).click();
    await owner.getByText("Package saved", { exact: true }).waitFor();
    await expect(editor).toContainText("2 sessions");
    await stop();
    noJobs();
    await start();
    await owner.goto(base + "/login");
    await owner.waitForURL(base + "/settings");
    await expect(name).toHaveValue("Edited practice");
    await owner.getByRole("tab", { name: "Packages" }).click();
    await editor.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(editor.getByLabel("Number of sessions")).toHaveValue("2");
    const failures = [];
    owner.on("response", r => {
      if (r.url().includes("/api/trpc") && r.status() >= 400)
        failures.push(new URL(r.url()).pathname);
    });
    if (setup) {
      await editor.getByLabel("Number of sessions").fill("3");
      await editor.getByRole("button", { name: "Save package" }).click();
      await expect(editor).toContainText("3 sessions");
      await expect(editor).toContainText(
        "2 sessions · $125.00 · 6 months · Hidden"
      );
      for (const tab of ["Hours", "Services"]) {
        await owner.getByRole("tab", { name: tab, exact: true }).click();
        if (tab === "Services") {
          await owner
            .locator("summary")
            .filter({ hasText: "Review missing bodywork options" })
            .click();
          await owner
            .locator("details")
            .getByRole("button", { name: /^Add .*\$/ })
            .first()
            .click();
        }
        const saved = owner.waitForResponse(r =>
          r.url().includes("settings.update")
        );
        await owner.getByRole("button", { name: "Save Changes" }).click();
        assert.equal((await saved).status(), 200);
      }
      await owner.getByRole("button", { name: "Studio schedule" }).click();
      await expect(owner.locator("main")).toContainText("First customer");
      await expect(owner.locator("main")).toContainText("Second customer");
      await owner.getByRole("link", { name: "Back to Settings" }).click();
      await expect(name).toHaveValue("Edited practice");
      const settings = await (
        await owner.request.get(base + "/api/trpc/settings.get")
      ).text();
      assert.doesNotMatch(
        settings,
        /fake-refresh|googleCalendarId|googleRefreshToken/
      );
      assert.deepEqual(failures, []);
      await stop();
      noJobs();
      const after = await snapshot();
      assert.equal(after.business_settings[0].businessName, "Edited practice");
      assert.ok(Object.keys(after.business_settings[0].businessHours).length);
      assert.equal(after.business_settings[0].services.length, 1);
      for (const key of [
        "businessName",
        "businessHours",
        "services",
        "updatedAt",
      ])
        before.business_settings[0][key] = after.business_settings[0][key];
      assert.deepEqual(
        after.packages.map(p => [p.sessionsTotal, p.isActive]),
        [
          [2, 0],
          [3, 1],
        ]
      );
      before.packages = after.packages;
      assert.deepEqual(after, before);
      assert.deepEqual(
        (await writes()).map(x => x.op),
        ["update", "insert", "update", "insert", "update", "update"]
      );
      console.log(
        "PASS editable Business, versioned package counts across restart, Hours and Services saves, owner schedule, six requested writes only, journal and balances unchanged, no jobs or providers"
      );
      return;
    }
    for (const path of [
      "overview",
      "insights",
      "inbox",
      "clients",
      "clients/1",
      "forms",
      "calendar",
      "waitlist",
      "reviews",
      "referrals",
      "expenses",
      "invoices",
      "products",
      "marketing",
      "blog-admin",
      "analytics",
    ]) {
      await owner.goto(base + "/" + path, { waitUntil: "networkidle" });
      await expect(owner.locator("main")).toBeVisible();
    }
    assert.deepEqual(failures, []);
    await stop();
    noJobs();
    const after = await snapshot();
    assert.equal(after.business_settings[0].businessName, "Edited practice");
    for (const key of ["businessName", "updatedAt"])
      before.business_settings[0][key] = after.business_settings[0][key];
    assert.equal(after.packages.length, 1);
    assert.equal(after.packages[0].sessionsTotal, 2);
    before.packages = after.packages;
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(await writes(), [{ op: "update" }, { op: "insert" }]);
    const result = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        "./scripts/restored-admin-stubs.mjs",
        "scripts/test-dashboard-credits.ts",
      ],
      {
        env: {
          DATABASE_URL: target,
          TEST_MYSQL_PORT: env.TEST_MYSQL_PORT,
          RESTORED_FIXTURE: "local-only",
          AUTOMATED_MESSAGING_ENABLED: "false",
          DOTENV_CONFIG_PATH: "/dev/null",
        },
        timeout: 30000,
        encoding: "utf8",
      }
    );
    assert.doesNotMatch(result, /TEST |scheduler/);
    console.log(
      "PASS separate offline booking and sale routes, two credits → one → one on retry → zero, cross-client denied"
    );
    console.log(
      "PASS owner Business save and two-session package persist, 16 dashboard routes, only requested writes, providers and jobs idle"
    );
  } finally {
    await browser?.close();
    proxy?.close();
    rmSync(temp, { recursive: true, force: true });
  }
}
