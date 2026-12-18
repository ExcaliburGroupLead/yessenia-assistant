// Local-only exact-target rehearsal. Browser traffic stays on localhost TLS;
// the proxy projects the expected scheme, Host and Origin. No deployed Railway page is requested.
import mysql from "mysql2/promise";
import { randomBytes } from "node:crypto";
import { writeFileSync, openSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createServer as tcpServer } from "node:net";
import assert from "node:assert/strict";
const image = "yessenia-private-review:3ca4ab71";
const target = "https://yessenia-assistant-production.up.railway.app";
const credentials = {
  owner: randomBytes(32).toString("hex"),
  customer: randomBytes(32).toString("hex"),
};
const database = `mysql://root@127.0.0.1:3307/yessenia_review_exact_${Date.now()}`;
const db = await mysql.createConnection("mysql://root@127.0.0.1:3307/");
await db.query(`CREATE DATABASE ${new URL(database).pathname.slice(1)}`);
await db.end();
const env = {
  PORT: "3000",
  REVIEW_PROFILE: "isolated-synthetic",
  REVIEW_DATABASE_ACK: "isolated-synthetic-only",
  REVIEW_DATABASE_URL: database,
  REVIEW_OWNER_PASSWORD: credentials.owner,
  REVIEW_CUSTOMER_PASSWORD: credentials.customer,
  REVIEW_JWT_SECRET: randomBytes(48).toString("hex"),
  REVIEW_PUBLIC_URL: target,
  REVIEW_EXISTING_TEST_SITE: "hfc-test-one-week",
  RAILWAY_PROJECT_ID: "4298b741-8b04-4e97-8b05-3a68b034d90c",
  RAILWAY_ENVIRONMENT_ID: "b8a68353-02e6-4cc8-a671-f33b6bead1e3",
  RAILWAY_SERVICE_ID: "40cfcf09-3f3a-4357-978d-b384ff709f4c",
  RAILWAY_ENVIRONMENT_NAME: "production",
  DATABASE_URL: "mysql://root@127.0.0.1:3339/old_database_must_not_connect",
  NODE_OPTIONS: "--require /must-not-load-inherited-preload.js",
  STRIPE_SECRET_KEY: "synthetic-must-be-stripped",
  RESEND_API_KEY: "synthetic-must-be-stripped",
  OPENAI_API_KEY: "synthetic-must-be-stripped",
  TWILIO_VOICE_ENABLED: "true",
  TWILIO_FORWARD_TO: "+17135550133",
  TWILIO_PHONE_NUMBER: "+17135550134",
  ZELLE_RECIPIENT_PHONE: "+17135550135",
  ZELLE_RECIPIENT_NAME: "Synthetic Must Be Stripped",
};
const envFile = "/tmp/yessenia-exact-review.env";
const save = value =>
  writeFileSync(
    envFile,
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
    { mode: 0o600 }
  );
let connections = 0;
const trap = tcpServer(socket => {
  connections++;
  socket.destroy();
});
await new Promise(r => trap.listen(3339, "127.0.0.1", r));
// One disposable container runs the refusal matrix; its modified marker is discarded.
save({
  ...env,
  REVIEW_DATABASE_URL: "mysql://root@127.0.0.1:3339/yessenia_review_trap",
});
const driver = spawn(
  "docker",
  [
    "run",
    "--rm",
    "--network=host",
    "--env-file",
    envFile,
    "--mount",
    `type=bind,src=${process.cwd()}/scripts/review-refusal-driver.mjs,dst=/tmp/review-refusal-driver.mjs,readonly`,
    "--entrypoint",
    "/bin/sh",
    image,
    "-c",
    "unset NODE_OPTIONS; exec node /tmp/review-refusal-driver.mjs",
  ],
  { stdio: ["ignore", "inherit", "inherit"] }
);
assert.equal(await new Promise(r => driver.on("exit", r)), 0);
assert.equal(connections, 0);
console.log("PASS: all rejected boots made zero DB connections.");
save(env);
writeFileSync(
  "/tmp/yessenia-review-test-access.json",
  JSON.stringify({ credentials, database, env }),
  { mode: 0o600 }
);
const cert = "/tmp/yessenia-exact-review.crt",
  key = "/tmp/yessenia-exact-review.key";
assert.equal(
  spawnSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=yessenia-assistant-production.up.railway.app",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "ignore" }
  ).status,
  0
);
const { startLocalReviewTls } = await import("./review-local-tls.mjs");
const proxy = await startLocalReviewTls();
const log = openSync("/tmp/exact-review-runtime.log", "w");
const child = spawn(
  "docker",
  [
    "run",
    "--rm",
    "--network=host",
    "--name",
    "yessenia-exact-review-local",
    "--env-file",
    envFile,
    image,
  ],
  { stdio: ["ignore", log, log] }
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    spawnSync("docker", ["stop", "yessenia-exact-review-local"], {
      stdio: "ignore",
    });
    proxy.close();
    trap.close();
    process.exit(0);
  });
child.on("exit", code => {
  assert.equal(connections, 0);
  proxy.close();
  trap.close();
  process.exit(code ?? 1);
});
console.log("Local exact-target TLS fixture starting; no request to Railway.");
