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

// MySQL error codes that mean "the schema is already ahead of the journal"
// and are safe to ignore when re-running migrations on an already-migrated DB.
const IDEMPOTENT_ERROR_CODES = new Set([
  "ER_TABLE_EXISTS_ERROR", // 1050 — CREATE TABLE on an existing table
  "ER_DUP_FIELDNAME",      // 1060 — ADD COLUMN that already exists
  "ER_DUP_KEYNAME",        // 1061 — CREATE INDEX that already exists
  "ER_FK_DUP_NAME",        // 1826 — duplicate foreign key constraint
]);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required to run migrations");

  console.log("[migrate] connecting to database…");
  const connection = await mysql.createConnection(url);
  const db = drizzle(connection);

  console.log("[migrate] applying migrations from ./drizzle …");
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
  } catch (err: any) {
    const code = err?.code ?? err?.cause?.code;
    if (code && IDEMPOTENT_ERROR_CODES.has(code)) {
      console.warn(
        `[migrate] schema already ahead of journal (${code}); ` +
          "treating as already-migrated and continuing.",
      );
    } else {
      throw err;
    }
  }

  await connection.end();
  console.log("[migrate] done");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[migrate] failed:", err);
    process.exit(1);
  });
