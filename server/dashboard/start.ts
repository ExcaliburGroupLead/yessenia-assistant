// Opt-in standalone build. No normal entry, review launcher or dotenv.
import { createHash, createHmac } from "node:crypto";
import { restrictHttp } from "./outbound";
import { preflight } from "../restored/preflight";
import { studioDestination } from "../inbox/destination";
import { studioTextLine } from "../visitPayment";

async function start() {
  const env = process.env;
  const provision = process.argv[2] === "--prepare-owner-receipts";
  const trial =
    provision ||
    process.argv[2] === "--owner-trial" ||
    process.argv[2] === "--prepare-owner-trial";
  const preparing = provision || process.argv[2] === "--prepare-owner-trial";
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
        !studioDestination(origin, line))
  )
    throw Error();
  const target = trial
    ? (await import("../trial/database")).trialTarget(
        db,
        env.DASHBOARD_ORIGINAL_DATABASE
      )
    : db;
  // Retained intake is not a side effect of configuring the Twilio check.
  // The hosted shell passes none of these inputs. No hosted activation here.
  let sms: import("../trial/inboundSms").SmsReceiver | undefined;
  const token = env.LOCAL_SMS_FIXTURE_KEY;
  const master = env.SMS_INBOX_MASTER_KEY;
  if (
    token !== undefined ||
    Object.keys(env).some(k => k.startsWith("SMS_INBOX_"))
  ) {
    if (
      !local ||
      !trial ||
      preparing ||
      env.RESTORED_FIXTURE !== "local-only" ||
      !token ||
      !master ||
      master === token ||
      master === env.JWT_SECRET ||
      !/^[a-f0-9]{64}$/.test(master)
    )
      throw Error();
    const ownerSubject = env.SMS_INBOX_OWNER_SUBJECT;
    if (!ownerSubject || !/^google_[A-Za-z0-9_-]{1,128}$/.test(ownerSubject))
      throw Error();
    const { openStorage } = await import("../inbox/access");
    const { retainedInbox } = await import("../inbox/store");
    const { signedSmsWebhook } = await import("../trial/inboundSms");
    const root = Buffer.from(master, "hex");
    const pools = await openStorage(
      target,
      new URL(env.SMS_INBOX_WRITER_URL ?? ""),
      new URL(env.SMS_INBOX_OWNER_URL ?? ""),
      root,
      line
    );
    const { localRecoveryGate } = await import("../inbox/durability");
    const inbox = retainedInbox(pools, root, line, localRecoveryGate());
    sms = {
      ownerSubject,
      webhook: signedSmsWebhook(
        {
          origin: origin!,
          line,
          account: "AC" + "0".repeat(32),
          token,
          synthetic: true,
        },
        inbox.receive
      ),
      owner: { page: inbox.page, remove: inbox.remove },
    };
  }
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
  // Only the trial's fixed provider checks get these capabilities. The app
  // itself keeps the sign-in-only HTTP guard and no provider environment.
  const checks = trial
    ? (await import("../trial/connections")).trialChecks(
        {
          origin: isolated.PUBLIC_BASE_URL,
          line,
          modelKey: !preparing ? env.TRIAL_DRAFT_KEY : undefined,
          calendar: env.TRIAL_CALENDAR,
          serviceKey: env.TRIAL_CALENDAR_KEY,
          stripe: env.TRIAL_STRIPE_KEY,
          sid: env.TRIAL_SMS_ACCOUNT,
          token: env.TRIAL_SMS_TOKEN,
          emailKey: env.TRIAL_EMAIL_KEY_SET === "yes",
          sender: env.TRIAL_SENDER_SET,
        },
        globalThis.fetch
      )
    : undefined;
  const receipts = trial
    ? (await import("../trial/receipts")).receiver(
        target,
        isolated.PUBLIC_BASE_URL,
        env.JWT_SECRET!,
        env.TRIAL_STRIPE_KEY,
        globalThis.fetch
      )
    : undefined;
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, isolated);
  restrictHttp();
  if (trial) {
    const { prepareTrial, checkTrial } = await import("../trial/database");
    if (preparing) {
      const fresh = await prepareTrial(target);
      console.log(
        fresh ? "Fresh owner trial ready" : "Existing owner trial verified"
      );
      // One read-only provisioning receipt. Never on ordinary startup.
      // check() returns bounded status codes only, never provider payloads.
      if (fresh && checks) {
        const snapshot = await Promise.race([
          checks.check(),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 16000)),
        ]);
        console.log(JSON.stringify({ event: "trial.connections", snapshot }));
      }
      const setup = await receipts!.prepare(provision);
      console.log(JSON.stringify({ event: "trial.sandbox", status: setup }));
      process.exit(0);
    }
    await checkTrial(target);
    await receipts!.load();
  } else await preflight(db.href);
  const { listen } = await import("./http");
  await listen(
    port,
    local ? "127.0.0.1" : "0.0.0.0",
    isolated.PUBLIC_BASE_URL,
    line,
    checks,
    receipts,
    sms
  );
}
start().catch(() => {
  console.error(
    "Dashboard refused startup. Verify target, public configuration and separate migration checks."
  );
  process.exit(1);
});
