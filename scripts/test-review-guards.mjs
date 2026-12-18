import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
const { env, database, credentials } = JSON.parse(
  readFileSync("/tmp/yessenia-review-test-access.json", "utf8")
);
const url = new URL(database);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.port, "3307");
assert.match(url.pathname, /^\/yessenia_review_gate_\d+$/);
const db = await mysql.createConnection(database);
const [before] = await db.query("SELECT COUNT(*) AS n FROM appointments");
const badName = `yessenia_review_unmarked_${Date.now()}`;
await db.query(`CREATE DATABASE ${badName}`);
await db.query(`CREATE TABLE ${badName}.sentinel (id int)`);
const fail = overrides => {
  const result = spawnSync(process.execPath, ["dist/review.js"], {
    env: { ...env, ...overrides },
    encoding: "utf8",
    timeout: 30000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Private review startup refused/);
};
fail({ REVIEW_DATABASE_URL: `mysql://root@127.0.0.1:3307/${badName}` });
const [tables] = await db.query(`SHOW TABLES FROM ${badName}`);
assert.equal(tables.length, 1);
fail({ REVIEW_JWT_SECRET: "different-synthetic-marker-secret-".repeat(3) });
fail({ RAILWAY_ENVIRONMENT_NAME: "production" });
const child = spawn(process.execPath, ["dist/review.js"], {
  env,
  stdio: "ignore",
});
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error("Review restart failed");
    try {
      if (
        (await fetch("http://localhost:3000/__review_health")).status === 200
      ) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  assert(ready);
  const response = await fetch("http://localhost:3000/api/trpc/auth.me", {
    headers: {
      authorization: `Basic ${Buffer.from(`customer:${credentials.customer}`).toString("base64")}`,
    },
  });
  assert.equal((await response.json()).result.data.json.role, "user");
  const [after] = await db.query("SELECT COUNT(*) AS n FROM appointments");
  assert.equal(after[0].n, before[0].n);
  assert(after[0].n > 0);
  const [settings] = await db.query(
    "SELECT agentMode,paymentMode,requireDeposit FROM business_settings"
  );
  assert.equal(settings[0].agentMode, "paused");
  assert.equal(settings[0].paymentMode, "zelle");
  assert.equal(settings[0].requireDeposit, 0);
  const [notices] = await db.query(
    "SELECT COUNT(*) AS n FROM notification_log WHERE status='sent' AND channel IN ('sms','email')"
  );
  assert.equal(notices[0].n, 0);
  const info = await fetch("http://localhost:3000/api/trpc/booking.info", {
    headers: {
      authorization: `Basic ${Buffer.from(`customer:${credentials.customer}`).toString("base64")}`,
    },
  });
  assert.equal((await info.json()).result.data.json.paymentMode, "zelle");
  console.log(
    "PASS: unmarked DB, marker mismatch and production-name refusal; same-DB restart preserves visit; paused/Zelle and zero sent external SMS/email notices."
  );
} finally {
  child.kill("SIGTERM");
  await db.end();
}
