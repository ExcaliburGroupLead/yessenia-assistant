// Opt-in standalone build. No normal entry, review launcher or dotenv.
import { createHash, createHmac } from "node:crypto";
import { restrictHttp } from "./outbound";
import { preflight } from "../restored/preflight";
import { studioTextLine } from "../visitPayment";

async function start() {
  const env = process.env;
  const trial =
    process.argv[2] === "--owner-trial" ||
    process.argv[2] === "--prepare-owner-trial";
  const preparing = process.argv[2] === "--prepare-owner-trial";
  const db = new URL(env.DATABASE_URL ?? "");
  const line = studioTextLine(env.TWILIO_PHONE_NUMBER ?? null);
  const origin = env.PUBLIC_BASE_URL;
  const port = Number(env.PORT || 8080);
  const local =
    env.DASHBOARD_MODE === "local-synthetic" && !env.RAILWAY_PROJECT_ID;
  const hosted =
    env.DASHBOARD_MODE === "studio-test-data" &&
    // Pin the authorized project, environment and app service together.
    createHash("sha256")
      .update(
        [
          env.RAILWAY_PROJECT_ID,
          env.RAILWAY_ENVIRONMENT_ID,
          env.RAILWAY_SERVICE_ID,
        ].join("/")
      )
      .digest("hex") ===
      "f1e439e23f1c9bfac8c3b4725a6dbc17ce8ad5d546257967ae8c05d97a24d2ba" &&
    env.RAILWAY_PUBLIC_DOMAIN ===
      "yessenia-assistant-production.up.railway.app";
  if (
    env.REVIEW_PROFILE ||
    (!local && !hosted) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    db.protocol !== "mysql:" ||
    db.search ||
    db.hash ||
    !/^\/[a-zA-Z0-9_]+$/.test(db.pathname) ||
    db.pathname.startsWith("/yessenia_review_") ||
    !line ||
    !env.OWNER_EMAIL?.trim() ||
    !env.JWT_SECRET ||
    !env.GOOGLE_CLIENT_ID ||
    !env.GOOGLE_CLIENT_SECRET ||
    (local
      ? db.hostname !== "127.0.0.1" ||
        db.pathname !== "/practice_copy" ||
        !/^https:\/\/localhost:\d+$/.test(origin ?? "") ||
        line !== "+12025550100"
      : db.hostname !== "mysql.railway.internal" ||
        origin !== "https://yessenia-assistant-production.up.railway.app" ||
        createHash("sha256").update(line).digest("hex") !==
          "dadd8e305c2c487d02d456c1b1e3f52b17eeac148e374b8ad7958325f230f3cd")
  )
    throw Error();
  const target = trial
    ? (await import("../trial/database")).trialTarget(
        db,
        env.DASHBOARD_ORIGINAL_DATABASE
      )
    : db;
  // Same Google-only allowlist and session namespace as the public release.
  const isolated = {
    NODE_ENV: "production",
    DOTENV_CONFIG_PATH: "/dev/null",
    AUTOMATED_MESSAGING_ENABLED: "false",
    DATABASE_URL: target.href,
    ...(trial ? { STUDIO_OWNER_TRIAL: "1" } : {}),
    OWNER_EMAIL: env.OWNER_EMAIL,
    PUBLIC_BASE_URL: origin!,
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    JWT_SECRET: createHmac("sha256", env.JWT_SECRET)
      .update("studio-public-v1")
      .digest("hex"),
  };
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, isolated);
  restrictHttp();
  if (trial) {
    const { prepareTrial, checkTrial } = await import("../trial/database");
    if (preparing) {
      console.log(
        (await prepareTrial(target))
          ? "Fresh owner trial ready"
          : "Existing owner trial verified"
      );
      process.exit(0);
    }
    await checkTrial(target);
  } else await preflight(db.href);
  const { listen } = await import("./http");
  await listen(
    port,
    local ? "127.0.0.1" : "0.0.0.0",
    isolated.PUBLIC_BASE_URL,
    line,
    trial
  );
}
start().catch(() => {
  console.error(
    "Dashboard refused startup. Verify target, public configuration and separate migration checks."
  );
  process.exit(1);
});
