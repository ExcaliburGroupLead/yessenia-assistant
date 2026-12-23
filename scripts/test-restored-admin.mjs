// No connection string inputs. All writes, including the positive controls,
// go to a disposable MySQL container with its data directory in memory.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { SignJWT } from "jose";
import { chromium, expect } from "@playwright/test";
import mysql from "mysql2/promise";

assert(
  !process.env.DOCKER_HOST &&
    !process.env.RAILWAY_PROJECT_ID &&
    !process.env.DATABASE_URL &&
    !process.env.RESTORED_DATABASE_URL
);
assert.notEqual(process.env.NODE_ENV, "production");
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.match(
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
  /^unix:\/\//,
  "Use a local Docker socket"
);
const temporary = createServer().listen(0, "127.0.0.1");
await once(temporary, "listening");
const port = String(temporary.address().port);
await new Promise(resolve => temporary.close(resolve));
const origin = "http://127.0.0.1:" + port;
const secret = randomBytes(48).toString("hex");
const newMysql = () =>
  docker(
    "run",
    "--rm",
    "-d",
    "--tmpfs",
    "/var/lib/mysql:rw,nosuid",
    "-p",
    "127.0.0.1::3306",
    "-e",
    "MYSQL_ALLOW_EMPTY_PASSWORD=yes",
    "--pull=never",
    "mysql:9",
    "--event-scheduler=OFF"
  );
const sourceOnly = process.argv.includes("--inbox-source");
const restoreOnly = process.argv.includes("--inbox-restore");
if (sourceOnly || restoreOnly) {
  assert.equal(process.argv.length, 3);
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
  assert.equal(process.env.RUNNER_OS, "Linux");
}
const id = newMysql();
let browser, db, child, recover;
let output = "";
const stop = async () => {
  if (child && child.exitCode === null && !child.signalCode) {
    const closed = once(child, "close");
    child.kill();
    await closed;
  }
};
async function database(id, restore = false) {
  const [binding] = JSON.parse(
    docker(
      "inspect",
      "--format",
      '{{json (index .NetworkSettings.Ports "3306/tcp")}}',
      id
    )
  );
  assert.equal(binding.HostIp, "127.0.0.1");
  const dbURL = "mysql://root@127.0.0.1:" + binding.HostPort + "/";
  for (let n = 0; n < 120; n++) {
    try {
      const conn = await mysql.createConnection(
        restore
          ? {
              uri: dbURL,
              dateStrings: true,
              bigNumberStrings: true,
              supportBigNumbers: true,
            }
          : dbURL
      );
      return { conn, dbURL, binding };
    } catch {
      await sleep(500);
    }
  }
  throw Error("Disposable database did not start");
}
try {
  const { conn, dbURL, binding } = await database(id, restoreOnly);
  db = conn;
  const rows = async sql => (await db.query(sql))[0];
  const target = "practice_copy";
  const env = {
    NODE_ENV: "production",
    PORT: port,
    PUBLIC_BASE_URL: origin,
    DOTENV_CONFIG_PATH: "/dev/null",
    OWNER_EMAIL: "owner@example.test",
    JWT_SECRET: randomBytes(48).toString("hex"),
    RESTORED_FIXTURE: "local-only",
    TEST_MYSQL_PORT: binding.HostPort,
    GOOGLE_CLIENT_ID: "fake-id",
    GOOGLE_CLIENT_SECRET: "fake-secret",
    GOOGLE_CALENDAR_ID: "synthetic@example.test",
    GOOGLE_SERVICE_ACCOUNT_KEY: JSON.stringify({
      client_email: "fake@example.test",
      private_key: "fake",
    }),
    AUTOMATED_MESSAGING_ENABLED: "true",
    RESEND_API_KEY: "fake",
    TWILIO_ACCOUNT_SID: "AC00000000000000000000000000000000",
    TWILIO_AUTH_TOKEN: "fixture",
    TWILIO_PHONE_NUMBER: "+12025550100",
    STRIPE_SECRET_KEY: "sk_test_synthetic",
  };
  const config = {
    ...env,
    RESTORED_ADMIN_MODE: "isolated",
    RESTORED_DATABASE_URL: dbURL + target,
    RESTORED_JWT_SECRET: secret,
    DATABASE_URL: dbURL + "control",
  };
  const args = ["--import", "./scripts/restored-admin-stubs.mjs"];
  const restored = "dist/restored-admin.js";
  const trial = sourceOnly || process.argv.includes("--trial");
  const setup = trial || process.argv.includes("--setup");
  const prepare = async name => {
    await rows("CREATE DATABASE " + name);
    if (setup) {
      await rows("USE " + name);
      const { migrations, shape, at } = await import(
        "../dashboard/schema-check.mjs"
      );
      const { history } = await import("./studio-history-fixture.mjs");
      const { default: manifest } = await import("../dashboard/schema.json", {
        with: { type: "json" },
      });
      // Empty local container only. Initialize the synthetic journal once.
      await rows(
        "CREATE TABLE __drizzle_migrations (id serial primary key, hash text not null, created_at bigint)"
      );
      for (const migration of migrations.slice(0, 18))
        for (const sql of migration.sql) await rows(sql);
      await db.query(
        "INSERT INTO __drizzle_migrations (created_at,hash) VALUES ?",
        [history]
      );
      assert.deepEqual(await shape(db), at(manifest, 18));
      await rows("ALTER TABLE appointments MODIFY homework text FIRST");
      await rows(
        "ALTER TABLE business_settings MODIFY paymentMode enum('stripe','zelle') DEFAULT 'zelle' NOT NULL FIRST"
      );
      console.log(
        "PASS pinned 0017 fixture, two reordered definitions and illustrative 16-entry journal"
      );
    } else {
      const result = spawnSync(process.execPath, ["dist/migrate.js"], {
        env: { DATABASE_URL: dbURL + name, DOTENV_CONFIG_PATH: "/dev/null" },
        timeout: 60000,
      });
      assert.equal(result.status, 0, "Explicit migration failed");
    }
    await rows("USE " + name);
    for (const sql of [
      "INSERT INTO business_settings (businessName, ownerName, phone, email, googleCalendarId, googleRefreshToken, agentMode) VALUES ('Synthetic practice','Synthetic owner','+12025550101','desk@example.test','synthetic@example.test','fake-refresh','handoff_all')",
      "INSERT INTO clients (name,email) VALUES ('First customer','first@example.test'),('Second customer','second@example.test'),('No link','unlinked@example.test')",
      "INSERT INTO users (openId,clientId,email,role) VALUES ('google_owner',NULL,'owner@example.test','user'),('google_first',1,'first@example.test','admin'),('google_second',2,'second@example.test','user'),('google_unlinked',NULL,'unlinked@example.test','user')",
      "INSERT INTO appointments (clientId,serviceType,startTime,endTime,status,googleEventId) VALUES (1,'First fixture session',NOW()+INTERVAL 3 DAY,NOW()+INTERVAL 73 HOUR,'confirmed','fixture-event'),(2,'Second fixture session',NOW()+INTERVAL 11 DAY,NOW()+INTERVAL 265 HOUR,'confirmed',NULL)",
    ])
      await rows(sql);
  };
  const catalogs = async () =>
    Promise.all(
      ["packages", "intake_form_templates", "products"].map(
        async table => (await rows("SELECT COUNT(*) n FROM " + table))[0].n
      )
    );
  const snapshot = async () => {
    const data = {};
    for (const row of await rows("SHOW TABLES")) {
      const name = Object.values(row)[0];
      assert.match(name, /^[A-Za-z0-9_]+$/);
      data[name] = await rows("SELECT * FROM " + name);
    }
    return data;
  };
  const run = async (entry, variables, flags = [], recovery) => {
    output = "";
    child = spawn(process.execPath, [...args, entry, ...flags], {
      env: variables,
      stdio: recovery
        ? ["ignore", "pipe", "pipe", "ipc"]
        : ["ignore", "pipe", "pipe"],
    });
    if (recovery) {
      const current = child;
      current.on("message", async packet => {
        let ok = false;
        try {
          ok = await recovery(packet);
        } catch {
          /* never expose rows or raw errors */
        }
        if (current.connected) current.send({ id: packet.id, ok }, () => {});
      });
    }
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", chunk => {
        output += chunk;
      });
    for (let n = 0; n < 150; n++) {
      if (child.exitCode !== null) break;
      if (
        await fetch(origin + "/api/health")
          .then(r => r.ok)
          .catch(() => false)
      )
        return;
      await sleep(100);
    }
    throw Error("Test server did not reach its health check");
  };
  const refused = variables => {
    const result = spawnSync(process.execPath, [...args, restored], {
      env: variables,
      timeout: 10000,
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Restored admin startup refused/);
    assert.doesNotMatch(result.stdout, /TEST |listening/);
  };
  if (restoreOnly) {
    const { restoreHandoff } = await import("./test-sms-recovery.mjs");
    assert.deepEqual(
      await rows("SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT IN ('mysql','performance_schema','sys','information_schema')"),
      []
    );
    await restoreHandoff(db, binding.HostPort);
  } else if (setup || process.argv.includes("--dashboard")) {
    const { testDashboard } = await import("./test-dashboard.mjs");
    await prepare(target);
    if (setup) {
      await rows(
        "INSERT INTO invoices (clientId,appointmentId,invoiceNumber,lineItems,subtotal,total,status) VALUES (1,1,'A',JSON_ARRAY(),100,100,'paid'),(2,2,'B',JSON_ARRAY(),75,75,'sent')"
      );
      await rows(
        "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,sessionsUsed,amountCents) VALUES (1,99,'Older package',6,2,50000),(2,99,'Second package',6,5,50000)"
      );
      await rows(
        "INSERT INTO campaigns (name,body,status,scheduledAt) VALUES ('Synthetic','Hold','scheduled',NOW()-INTERVAL 1 DAY)"
      );
    }
    recover = await testDashboard({
      setup,
      trial,
      run,
      stop,
      snapshot,
      rows,
      catalogs,
      env,
      port,
      target: dbURL + target,
      logs: () => output,
    });
  } else {
    await prepare("control");
    assert.deepEqual(await catalogs(), [0, 0, 0]);
    await run("dist/index.js", {
      ...env,
      DATABASE_URL: dbURL + "control",
      AUTOMATED_MESSAGING_ENABLED: "false",
    });
    for (let n = 0; n < 120; n++) {
      if (
        output.includes("scheduler.completed") &&
        (await catalogs()).every(n => n > 0)
      )
        break;
      await sleep(100);
    }
    await stop();
    assert.match(output, /TEST hourly timer/);
    assert.match(output, /TEST calendar lookup/);
    assert.match(output, /scheduler.completed/);
    assert.doesNotMatch(output, /TEST unexpected outbound/);
    assert((await catalogs()).every(n => n > 0));
    console.log(
      "PASS ordinary startup control filled all three catalogs, ran jobs and reached the linked event stub"
    );
    // Use a known-good migrated target for configuration negatives. A missing
    // schema would mask a broken guard by failing at a later preflight check.
    await prepare(target);
    const before = await snapshot();
    assert.deepEqual(await catalogs(), [0, 0, 0]);
    await rows("CREATE DATABASE unprepared");
    refused({ ...config, RESTORED_ADMIN_MODE: "" });
    refused({ ...config, REVIEW_PROFILE: "isolated-synthetic" });
    refused({ ...config, RAILWAY_PROJECT_ID: "hosted" });
    refused({ ...config, RESTORED_JWT_SECRET: env.JWT_SECRET });
    refused({ ...config, PUBLIC_BASE_URL: "https://wrong.example.test" });
    refused({ ...config, RESTORED_DATABASE_URL: config.DATABASE_URL });
    refused({ ...config, RESTORED_DATABASE_URL: dbURL + "unprepared" });
    assert.equal((await rows("SHOW TABLES FROM unprepared")).length, 0);
    console.log(
      "PASS missing opt-in, mixed review mode, inherited target and empty database refused without migration"
    );
    // Exercise the database-level checks independently of flags and names.
    // Only mutate the spent positive control, never the copy under test.
    const control = {
      ...config,
      RESTORED_DATABASE_URL: dbURL + "control",
      DATABASE_URL: undefined,
    };
    await rows("USE control");
    await rows("CREATE TABLE __synthetic_review_guard (marker varchar(64))");
    refused(control);
    await rows("RENAME TABLE __synthetic_review_guard TO spent_guard");
    await rows(
      "UPDATE __drizzle_migrations SET hash='mismatch' ORDER BY id LIMIT 1"
    );
    refused(control);
    console.log(
      "PASS hosted, public origin, reused secret, marked review and mismatched journal refused"
    );
    await rows("USE " + target);
    assert.deepEqual(await snapshot(), before);
    // In this disposable container alone, count statements to catch even rolled
    // back or transient writes. Inspect only command classes, never log bodies.
    await rows("SET GLOBAL log_output='TABLE'");
    await rows("SET GLOBAL general_log=ON");
    const writes = () =>
      rows(
        "SELECT UPPER(SUBSTRING_INDEX(TRIM(CONVERT(argument USING utf8mb4)),' ',1)) AS op FROM mysql.general_log WHERE command_type IN ('Query','Execute') AND TRIM(CONVERT(argument USING utf8mb4)) REGEXP '^(insert|delete|update|replace|alter|drop|create|truncate|rename)[[:space:]]' ORDER BY event_time"
      );
    browser = await chromium.launch({
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/chromium",
    });
    const session = async who => {
      const context = await browser.newContext();
      await context.route("**/*", r =>
        new URL(r.request().url()).origin === origin ? r.continue() : r.abort()
      );
      if (who) {
        const value = await new SignJWT({
          openId: "google_" + who,
          name: who,
          email: who + "@example.test",
          googleVerified: true,
        })
          .setProtectedHeader({ alg: "HS256", typ: "JWT" })
          .setExpirationTime("10m")
          .sign(new TextEncoder().encode(secret));
        await context.addCookies([
          { name: "app_session_id", value, url: origin, httpOnly: true },
        ]);
      }
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      return page;
    };
    const post = (page, path, json) =>
      page.request.post(origin + "/api/trpc/" + path, {
        headers: { Origin: origin },
        data: { json },
      });
    const noJobs = () =>
      assert.doesNotMatch(
        output,
        /TEST |scheduler\.|\[Bootstrap\]|\[migrate\]|fake-refresh|fake-secret/
      );
    const owner = await session("owner");
    const name = owner.getByLabel("Business Name", { exact: true });
    for (let i = 0; i < 2; i++) {
      await run(restored, config);
      const expected = i ? "Edited practice" : "Synthetic practice";
      const fresh = await snapshot();
      assert.equal(fresh.business_settings[0].businessName, expected);
      await owner.goto(origin + "/login");
      await owner.waitForURL(origin + "/settings");
      await expect(name).toHaveValue(expected);
      const settings = await owner.request.get(
        origin + "/api/trpc/settings.get"
      );
      assert.equal(settings.status(), 200);
      assert.doesNotMatch(
        await settings.text(),
        /googleRefreshToken|fake-refresh/
      );
      const foreignSave = await owner.request.post(
        origin + "/api/trpc/settings.update",
        {
          headers: { Origin: "https://wrong.example.test" },
          data: { json: { businessName: "Denied" } },
        }
      );
      assert.equal(foreignSave.status(), 403);
      await owner.getByText(/Automatic messages are off/).waitFor();
      for (const who of ["first", "second"]) {
        const page = await session(who);
        await page.goto(origin + "/login");
        await page.waitForURL(origin + "/account");
        const mine = who === "first" ? "First" : "Second";
        await page
          .getByText(mine + " fixture session", { exact: false })
          .first()
          .waitFor();
        assert(
          !(await page.locator("body").innerText()).includes(
            (who === "first" ? "Second" : "First") + " fixture session"
          )
        );
        assert.equal(
          (
            await post(page, "settings.update", { businessName: "Denied" })
          ).status(),
          403
        );
        assert.equal(
          (await page.request.get(origin + "/api/trpc/settings.get")).status(),
          403
        );
        await page.goto(origin + "/settings");
        await page.waitForURL(origin + "/account");
        await page.context().close();
      }
      const guest = await session();
      assert.equal(
        (
          await post(guest, "settings.update", { businessName: "Denied" })
        ).status(),
        403
      );
      assert.equal(
        (await guest.request.get(origin + "/api/trpc/settings.get")).status(),
        403
      );
      assert.equal(
        (
          await guest.request.get(origin + "/api/trpc/account.appointments")
        ).status(),
        403
      );
      await guest.context().close();
      const unlinked = await session("unlinked");
      assert.equal(
        (await unlinked.request.get(origin + "/api/trpc/account.me")).status(),
        403
      );
      await unlinked.context().close();
      for (const path of [
        "integrations.checkCalendar",
        "seed.reset",
        "seed.run",
        "integrations.disconnectGmail",
        "account.cancelAppointment",
        "account.getIntakeLink",
        "booking.create",
        "integrations.testSms",
        "integrations.testEmail",
        "account.payInvoice",
      ])
        assert.equal((await post(owner, path, {})).status(), 404);
      assert.equal(
        (
          await owner.request.post(origin + "/api/webhooks/stripe", {
            headers: { Origin: origin },
          })
        ).status(),
        403
      );
      assert.equal(
        (await owner.request.get(origin + "/api/dev-login")).status(),
        403
      );
      assert.equal(
        (await owner.request.get(origin + "/api/auth/google")).status(),
        403
      );
      assert.deepEqual(await catalogs(), [0, 0, 0]);
      assert.deepEqual(await writes(), i ? [{ op: "UPDATE" }] : []);
      assert.deepEqual(await snapshot(), fresh);
      noJobs();
      if (!i) {
        await name.fill("Edited practice");
        await owner.getByRole("button", { name: "Save Changes" }).click();
        await owner.getByText("Settings saved", { exact: true }).waitFor();
      }
      await stop();
      noJobs();
      console.log(
        "PASS restored start",
        i + 1,
        "owner Settings, isolated Accounts, blocked integrations, no jobs or catalog writes"
      );
    }
    const after = await snapshot();
    assert.equal(after.business_settings[0].businessName, "Edited practice");
    for (const field of ["businessName", "updatedAt"])
      before.business_settings[0][field] = after.business_settings[0][field];
    assert.deepEqual(after, before);
    assert.deepEqual(await writes(), [{ op: "UPDATE" }]);
    console.log(
      "PASS only one requested UPDATE, persisted across restart.",
      Object.keys(after).length,
      "tables checked including",
      after.__drizzle_migrations.length,
      "migration records."
    );
  }
} finally {
  await stop();
  await browser?.close();
  await db?.end();
  docker("stop", "--timeout", "8", id);
}

if (sourceOnly || restoreOnly) {
  assert.equal(docker("ps", "-aq", "--filter", "id=" + id), "");
  if (sourceOnly) {
    await recover();
    console.log("PASS source tmpfs MySQL removed before publishing sealed fixture outputs");
  } else console.log("PASS clean restore VM, independent boot and target cleanup");
} else if (process.argv.includes("--trial")) {
  // The first container and its entire tmpfs are gone before restore.
  assert.equal(typeof recover, "function");
  const next = newMysql();
  let target;
  try {
    assert.notEqual(next, id);
    const { conn, binding } = await database(next, true);
    target = conn;
    await recover(target, binding.HostPort);
  } finally {
    await target?.end();
    docker("stop", "--timeout", "8", next);
  }
}
