import { readMigrationFiles } from "drizzle-orm/migrator";
import mysql from "mysql2/promise";

// Verify only. Even an empty or partially migrated target must never bootstrap.
export async function preflight(url: string) {
  const db = await mysql.createConnection(url);
  try {
    const rows = async (sql: string) =>
      (await db.query<mysql.RowDataPacket[]>(sql))[0];
    await db.query("START TRANSACTION READ ONLY");
    const journal = await rows(
      "SELECT created_at, hash FROM __drizzle_migrations ORDER BY id"
    );
    const expected = readMigrationFiles({ migrationsFolder: "./drizzle" });
    if (
      !expected.length ||
      journal.length !== expected.length ||
      expected.some(
        (m, i) =>
          m.folderMillis !== Number(journal[i].created_at) ||
          m.hash !== journal[i].hash
      ) ||
      (await rows("SELECT id FROM business_settings LIMIT 2")).length !== 1 ||
      (await rows("SELECT id FROM schedule_guard WHERE id=1")).length !== 1 ||
      (
        await rows(
          "SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='__synthetic_review_guard'"
        )
      ).length
    )
      throw new Error("Unprepared database");
  } finally {
    await db.end();
  }
}
