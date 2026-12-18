// Deliberately no dotenv or application import before the environment is isolated.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type mysql from "mysql2/promise";
import { openReviewDatabase } from "./database";
import { disableReviewHttp } from "./outbound";
import { reviewConfig, markReviewPrepared, ReviewInputError } from "./gate";

// Untrusted driver messages can contain secrets. Only fixed stages and
// known connection error codes belong in the service log.
let phase = "configuration";
const safeCodes = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ECONNRESET",
  "ER_ACCESS_DENIED_ERROR",
  "ER_DBACCESS_DENIED_ERROR",
  "ER_BAD_DB_ERROR",
  "ER_TABLEACCESS_DENIED_ERROR",
  "ER_NOT_SUPPORTED_AUTH_MODE",
  "ER_SECURE_TRANSPORT_REQUIRED",
  "AUTH_SWITCH_PLUGIN_ERROR",
  "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED",
  "PROTOCOL_CONNECTION_LOST",
]);

async function main() {
  const config = reviewConfig(process.env);
  if (!config.existingTarget)
    throw new Error("This image is only for the authorized test site.");
  {
    // Deployment branch: every launch requires the isolated Docker artifact.
    phase = "image";
    const artifact = JSON.parse(
      readFileSync(new URL("./review-build.json", import.meta.url), "utf8")
    );
    if (artifact.profile !== "isolated-docker-review-v1")
      throw new Error("Isolated review build required");
  }
  const retained = Object.fromEntries(
    [
      "PATH",
      "PORT",
      "RAILWAY_GIT_COMMIT_SHA",
      "RAILWAY_PROJECT_ID",
      "RAILWAY_ENVIRONMENT_ID",
      "RAILWAY_SERVICE_ID",
      "RAILWAY_ENVIRONMENT_NAME",
      "REVIEW_EXISTING_TEST_SITE",
    ].flatMap(key => (process.env[key] ? [[key, process.env[key]!]] : []))
  );
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, retained, {
    NODE_ENV: "production",
    REVIEW_PROFILE: "isolated-synthetic",
    REVIEW_DATABASE_URL: config.database,
    REVIEW_DATABASE_ACK: "isolated-synthetic-only",
    REVIEW_OWNER_PASSWORD: config.owner,
    REVIEW_CUSTOMER_PASSWORD: config.customer,
    REVIEW_JWT_SECRET: config.secret,
    REVIEW_PUBLIC_URL: config.origin,
    DATABASE_URL: config.database,
    JWT_SECRET: config.secret,
    OWNER_OPEN_ID: "review_owner",
    PUBLIC_BASE_URL: config.origin,
    DOTENV_CONFIG_PATH: "/dev/null",
  });
  phase = "connect";
  const { connection, runtimeUrl, exchanged } =
    await openReviewDatabase(config);
  process.env.DATABASE_URL = runtimeUrl;
  if (exchanged)
    console.log(JSON.stringify({ event: "review.private-auth.ready" }));
  try {
    phase = "inspect";
    const [tables] =
      await connection.query<mysql.RowDataPacket[]>("SHOW TABLES");
    const marker = createHash("sha256").update(config.secret).digest("hex");
    phase = "database-marker";
    if (tables.length) {
      if (
        !tables.some(row =>
          Object.values(row).includes("__synthetic_review_guard")
        )
      )
        throw new Error("Nonempty unmarked database refused");
      const [rows] = await connection.query<mysql.RowDataPacket[]>(
        "SELECT marker FROM __synthetic_review_guard"
      );
      if (rows.length !== 1 || rows[0].marker !== marker)
        throw new Error("Review database identity mismatch");
    } else {
      await connection.query(
        "CREATE TABLE __synthetic_review_guard (marker varchar(64) NOT NULL)"
      );
      await connection.query(
        "INSERT INTO __synthetic_review_guard (marker) VALUES (?)",
        [marker]
      );
    }
  } finally {
    await connection.end();
  }
  phase = "migrate";
  const migration = spawnSync(process.execPath, ["dist/migrate.js"], {
    env: process.env,
    stdio: "ignore",
  });
  if (migration.status !== 0)
    throw new Error("Review migrations failed; server not started");
  // No outbound HTTP, even if a future review path tries an unauthenticated send.
  phase = "prepare";
  disableReviewHttp();
  await import("./prepare").then(m => m.prepareReview());
  markReviewPrepared();
  phase = "serve";
  await import("../_core/index");
}
main().catch((error: unknown) => {
  const stage = error instanceof ReviewInputError ? error.field : phase;
  const code = (error as { code?: unknown } | null)?.code;
  const reason =
    typeof code === "string" && safeCodes.has(code) ? code : undefined;
  console.error(
    JSON.stringify({
      event: "review.startup.refused",
      message: "Private review startup refused",
      stage,
      reason,
    })
  );
  process.exit(1);
});
