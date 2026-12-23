import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { preflight } from "../restored/preflight";
import { missingBodyworkOptions } from "../../shared/bodywork";

// Fixed sibling on the existing instance. No SQL from the preparation step
// is issued against the setup schema. Do not use IF NOT EXISTS or adopt an
// incomplete/foreign schema after a failed first run.
const name = "yessie_owner_trial_v1";

export function trialTarget(source: URL, original: string | undefined) {
  if (
    !original ||
    source.pathname !== "/" + original ||
    !/^[a-zA-Z0-9_]+$/.test(original) ||
    original.toLowerCase() === name ||
    (source.hostname === "mysql.railway.internal" &&
      source.port &&
      source.port !== "3306")
  )
    throw Error("Unexpected source");
  const url = new URL(source);
  url.pathname = "/" + name;
  return url;
}

export async function checkTrial(url: URL) {
  if (url.pathname !== "/" + name) throw Error("Unexpected trial");
  await preflight(url.href);
  const db = await mysql.createConnection(url.href);
  try {
    const [rows] = await db.query<mysql.RowDataPacket[]>(
      "SELECT version FROM studio_trial_guard"
    );
    if (rows.length !== 1 || rows[0].version !== 1)
      throw Error("Unknown trial");
  } finally {
    await db.end();
  }
}

export async function prepareTrial(url: URL) {
  if (url.pathname !== "/" + name) throw Error("Unexpected target");
  const root = new URL(url);
  root.pathname = "/";
  const server = await mysql.createConnection(root.href);
  let created = false;
  try {
    const [existing] = await server.execute<mysql.RowDataPacket[]>(
      "SELECT 1 FROM information_schema.schemata WHERE schema_name = ?",
      [name]
    );
    if (!existing.length) {
      await server.query(
        "CREATE DATABASE yessie_owner_trial_v1 CHARACTER SET utf8mb4"
      );
      created = true;
    }
  } finally {
    await server.end();
  }
  if (created) {
    const db = await mysql.createConnection(url.href);
    try {
      await migrate(drizzle(db), { migrationsFolder: "./drizzle" });
      await db.execute(
        "INSERT INTO business_settings (businessName, services, agentMode, requireDeposit, paymentMode) VALUES (?, ?, 'handoff_all', 0, 'zelle')",
        ["Yessie's Bodywork", JSON.stringify(missingBodyworkOptions([]))]
      );
      // The studio settings row above prevents the default contact insert.
      // Only initial form/catalog definitions, never accounts or appointments.
      const { seedBusinessEssentials } = await import("../seed");
      if (
        process.env.DATABASE_URL !== url.href ||
        process.env.NODE_ENV !== "production"
      )
        throw Error();
      await seedBusinessEssentials();
      const [forms] = await db.query<mysql.RowDataPacket[]>(
        "SELECT id FROM intake_form_templates LIMIT 1"
      );
      if (!forms.length) throw Error("Missing forms");
      await db.query(
        "CREATE TABLE studio_trial_guard (version INT PRIMARY KEY)"
      );
      await db.query("INSERT INTO studio_trial_guard VALUES (1)");
    } finally {
      await db.end();
    }
  }
  await checkTrial(url);
  return created;
}
