// Local synthetic launcher harness. Creates ONLY a new named local database.
import mysql from "mysql2/promise";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { writeFileSync, openSync } from "node:fs";
const dbName = `yessenia_review_gate_${Date.now()}`;
const db = await mysql.createConnection("mysql://root@127.0.0.1:3307/");
await db.query(`CREATE DATABASE ${dbName}`);
await db.end();
const credentials = {
  owner: randomBytes(32).toString("hex"),
  customer: randomBytes(32).toString("hex"),
};
const env = {
  PATH: process.env.PATH,
  PORT: "3000",
  REVIEW_PROFILE: "isolated-synthetic",
  REVIEW_DATABASE_ACK: "isolated-synthetic-only",
  REVIEW_DATABASE_URL: `mysql://root@127.0.0.1:3307/${dbName}`,
  REVIEW_OWNER_PASSWORD: credentials.owner,
  REVIEW_CUSTOMER_PASSWORD: credentials.customer,
  REVIEW_JWT_SECRET: randomBytes(48).toString("hex"),
  REVIEW_PUBLIC_URL: "http://localhost:3000",
  STRIPE_SECRET_KEY: "must-be-stripped-synthetic",
  RESEND_API_KEY: "must-be-stripped-synthetic",
};
writeFileSync(
  "/tmp/yessenia-review-test-access.json",
  JSON.stringify({ credentials, database: env.REVIEW_DATABASE_URL, env }),
  { mode: 0o600 }
);
const log = openSync("/tmp/review-launch.log", "w");
const child = spawn(process.execPath, ["dist/review.js"], {
  env,
  stdio: ["ignore", log, log],
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    child.kill();
    process.exit(0);
  });
child.on("exit", code => process.exit(code ?? 1));
