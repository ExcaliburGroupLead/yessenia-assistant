// Separate entry point. Do not import dotenv or the normal/review server here.
import { preflight } from "./preflight";
import { disableReviewHttp } from "../review/outbound";

function restoredConfig() {
  const env = process.env;
  const database = new URL(env.RESTORED_DATABASE_URL ?? "");
  const secret = env.RESTORED_JWT_SECRET ?? "";
  const port = Number(env.PORT || 3000);
  const owner = env.OWNER_EMAIL?.trim() || "";
  const ownerId = env.OWNER_OPEN_ID?.trim() || "";
  const origin = new URL(env.PUBLIC_BASE_URL ?? "");
  const local = (host: string) => ["localhost", "127.0.0.1"].includes(host);
  if (
    env.RESTORED_ADMIN_MODE !== "isolated" ||
    env.REVIEW_PROFILE ||
    env.RAILWAY_PROJECT_ID ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !local(origin.hostname) ||
    !["https:", "http:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/" ||
    !local(database.hostname) ||
    database.protocol !== "mysql:" ||
    database.search ||
    database.hash ||
    !/^\/[a-zA-Z0-9_]+$/.test(database.pathname) ||
    database.pathname.startsWith("/yessenia_review_") ||
    secret.length < 32 ||
    secret === env.JWT_SECRET ||
    (!owner && !ownerId)
  )
    throw new Error("Invalid rehearsal configuration");
  if (env.DATABASE_URL) {
    const other = new URL(env.DATABASE_URL);
    if (
      local(other.hostname) &&
      (other.port || "3306") === (database.port || "3306") &&
      decodeURIComponent(other.pathname) === database.pathname
    )
      throw new Error("Original database cannot be the rehearsal target");
  }
  return {
    database: database.href,
    secret,
    port,
    owner,
    ownerId,
    origin: origin.origin,
  };
}

async function main() {
  const config = restoredConfig();
  for (const name of Object.keys(process.env)) delete process.env[name];
  Object.assign(process.env, {
    NODE_ENV: "production",
    DOTENV_CONFIG_PATH: "/dev/null",
    AUTOMATED_MESSAGING_ENABLED: "false",
    DATABASE_URL: config.database,
    JWT_SECRET: config.secret,
    OWNER_EMAIL: config.owner,
    OWNER_OPEN_ID: config.ownerId,
    PUBLIC_BASE_URL: config.origin,
  });
  // Reuse only the outbound network block. No review identities or preparation.
  disableReviewHttp();
  await preflight(config.database);
  const { listen } = await import("./server");
  await listen(config.port, config.origin);
}

main().catch(() => {
  console.error(
    "Restored admin startup refused. Check isolated configuration and migrated copy."
  );
  process.exit(1);
});
