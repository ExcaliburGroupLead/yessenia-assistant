// No web server, ORM application code, review launchers, jobs or provider clients.
import mysql from "mysql2/promise";
import manifest from "./schema.json" with { type: "json" };
import { GateError, prepare, sha } from "./schema-check.mjs";

const log = status => console.log("studio.cutover " + JSON.stringify(status));
const env = process.env;
let stage = "configuration";
let connection;
try {
  const url = new URL(env.DATABASE_URL);
  const phone = env.TWILIO_PHONE_NUMBER.replace(/\D/g, "");
  const domain = "yessenia-assistant-production.up.railway.app";
  if (
    process.argv[2] !== "--prepare-342f270" ||
    env.DASHBOARD_MODE !== "studio-test-data" ||
    env.REVIEW_PROFILE ||
    sha(
      [
        env.RAILWAY_PROJECT_ID,
        env.RAILWAY_ENVIRONMENT_ID,
        env.RAILWAY_SERVICE_ID,
      ].join("/")
    ) !== "f1e439e23f1c9bfac8c3b4725a6dbc17ce8ad5d546257967ae8c05d97a24d2ba" ||
    env.RAILWAY_PUBLIC_DOMAIN !== domain ||
    env.PUBLIC_BASE_URL !== "https://" + domain ||
    !/^[+() .\d-]+$/.test(env.TWILIO_PHONE_NUMBER) ||
    sha((phone.length === 10 ? "+1" : "+") + phone) !==
      "dadd8e305c2c487d02d456c1b1e3f52b17eeac148e374b8ad7958325f230f3cd"
  )
    throw new GateError("service configuration mismatch");
  stage = "private target";
  if (
    url.protocol !== "mysql:" ||
    url.hostname !== "mysql.railway.internal" ||
    (url.port && url.port !== "3306") ||
    url.search ||
    url.hash ||
    !env.DASHBOARD_ORIGINAL_DATABASE ||
    url.pathname !== "/" + env.DASHBOARD_ORIGINAL_DATABASE ||
    !/^\/[a-zA-Z0-9_]+$/.test(url.pathname) ||
    url.pathname.startsWith("/yessenia_review_")
  )
    throw new GateError("database binding mismatch");
  stage = "connect";
  connection = await mysql.createConnection({
    uri: url.href,
    connectTimeout: 8000,
  });
  stage = "check";
  await prepare(connection, manifest, status => {
    log({ stage, ...status });
    stage = "forward and verify";
  });
  log({ ready: true });
} catch (err) {
  log({
    ready: false,
    stage,
    reason: err instanceof GateError ? err.message : "check failed",
  });
  process.exitCode = 1;
} finally {
  if (connection)
    await connection.end().catch(() => {
      process.exitCode = 1;
    });
}
