// Deliberately no dotenv or application import before the environment is isolated.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import mysql from "mysql2/promise";
import { disableReviewHttp } from "./outbound";
import { reviewConfig, markReviewPrepared } from "./gate";

async function main() {
  const config = reviewConfig(process.env);
  if (!config.existingTarget)
    throw new Error("This image is only for the authorized test site.");
  {
    // Deployment branch: every launch requires the isolated Docker artifact.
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
  const connection = await mysql.createConnection(config.database);
  try {
    const [tables] =
      await connection.query<mysql.RowDataPacket[]>("SHOW TABLES");
    const marker = createHash("sha256").update(config.secret).digest("hex");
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
  const migration = spawnSync(process.execPath, ["dist/migrate.js"], {
    env: process.env,
    stdio: "inherit",
  });
  if (migration.status !== 0)
    throw new Error("Review migrations failed; server not started");
  // No outbound HTTP, even if a future review path tries an unauthenticated send.
  disableReviewHttp();
  await import("./prepare").then(m => m.prepareReview());
  markReviewPrepared();
  await import("../_core/index");
}
main().catch(() => {
  console.error(
    "Private review startup refused. Check isolated target, secrets, migration and configuration."
  );
  process.exit(1);
});
