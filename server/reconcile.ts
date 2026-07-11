/**
 * Pre-deploy reconciliation for the LIVE database (Railway).
 *
 * The site that went live in April 2026 was built on a fork whose
 * `client_packages` table has a different shape (packageName /
 * applicableServices / sessionsRemaining / pricePaid) than the current
 * schema (name / sessionsUsed / amountCents / status). Letting drizzle-kit
 * push "alter" between those shapes would destroy purchase data, so before
 * the schema sync runs we move the old table aside to
 * `client_packages_legacy`, where it stays untouched and queryable.
 *
 * The fork's other private tables (`service_packages`, `client_sessions`)
 * aren't in the current schema, so drizzle-kit push leaves them alone — no
 * action needed here. On a fresh or already-reconciled database this script
 * is a no-op. It runs before every boot:  node dist/reconcile.js
 */
import mysql from "mysql2/promise";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log("[Reconcile] DATABASE_URL not set — skipping.");
    return;
  }
  const conn = await mysql.createConnection(url);
  try {
    const [cols] = await conn.query<any[]>(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_packages'`,
    );
    if (cols.length === 0) {
      console.log("[Reconcile] client_packages absent — nothing to do.");
      return;
    }
    const names = cols.map((c) => c.COLUMN_NAME);
    if (!names.includes("packageName")) {
      console.log("[Reconcile] client_packages already in current shape — nothing to do.");
      return;
    }
    const [legacy] = await conn.query<any[]>(
      `SELECT TABLE_NAME FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_packages_legacy'`,
    );
    if (legacy.length > 0) {
      throw new Error(
        "client_packages has the legacy shape AND client_packages_legacy already exists — manual attention needed.",
      );
    }
    await conn.query(`RENAME TABLE client_packages TO client_packages_legacy`);
    const [[{ n }]] = (await conn.query(
      `SELECT COUNT(*) AS n FROM client_packages_legacy`,
    )) as any;
    console.log(
      `[Reconcile] Renamed legacy client_packages → client_packages_legacy (${n} row(s) preserved).`,
    );
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("[Reconcile] FAILED — aborting deploy so the previous build keeps serving:", err);
  process.exit(1);
});
