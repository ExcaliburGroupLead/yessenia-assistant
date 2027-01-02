/**
 * Production migration entrypoint.
 *
 * Applies the committed SQL migrations in ./drizzle using drizzle-orm's runtime
 * migrator (which depends only on production packages — drizzle-orm + mysql2 —
 * so it keeps working even if devDependencies are pruned from the deploy image).
 *
 * Run on every Railway deploy before the server starts:
 *   node dist/migrate.js && pnpm start
 *
 * Locally (TypeScript, via tsx):
 *   pnpm db:migrate
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";

async function main() {
  if (process.env.DASHBOARD_MODE) throw new Error("Use the separate studio dashboard profile");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required to run migrations");

  console.log("[migrate] connecting to database…");
  const connection = await mysql.createConnection(url);
  try {
    const [legacy] = await connection.query<mysql.RowDataPacket[]>(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_packages'
       AND COLUMN_NAME = 'packageName'`,
    );
    if (legacy.length) {
      throw new Error("Legacy client_packages detected. Stop and rehearse an explicit cutover on a restored copy; no tables were renamed.");
    }
    // MySQL DDL can commit before a later statement fails. A duplicate is
    // schema drift or a partial migration, NOT proof the entire run succeeded.
    // Preserve the journal and fail closed for operator reconciliation.
    console.log("[migrate] applying migrations from ./drizzle …");
    const db = drizzle(connection);
    await migrate(db, { migrationsFolder: "./drizzle" });
    // The full app needs both waitlist and inbound SMS receipts. Studio
    // and trial profiles keep their separate pinned migration history.
    await migrate(db, {
      migrationsFolder: "./drizzle/full",
      migrationsTable: "__drizzle_full_migrations",
    });
  } finally {
    await connection.end();
  }
  console.log("[migrate] done");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[migrate] failed:", err);
    process.exit(1);
  });
