/** Local-only range-filter regression; retains its synthetic database for review. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { expandTimeBlocks } from "../server/timeBlocks";

async function main() {
const target = new URL(process.env.TIME_BLOCK_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
assert.notEqual(process.env.NODE_ENV, "production");
const admin = await mysql.createConnection(target.toString());
const name = `yessenia_blocks_${Date.now()}`;
await admin.query(`CREATE DATABASE \`${name}\``);
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
const connection = await mysql.createConnection(target.toString());
const { getDb, listTimeBlocksForRange } = await import("../server/db");
try {
  await migrate(drizzle(connection), { migrationsFolder: "./drizzle" });
  for (const fixture of [
    { start: "2026-03-02T05:30:00Z", end: "2026-03-02T07:30:00Z", until: "2026-03-09T04:59:59Z", from: "2026-03-09T05:00:00Z", to: "2026-03-09T07:00:00Z", expectedStart: "2026-03-09T04:30:00.000Z", expectedEnd: "2026-03-09T06:30:00.000Z" },
    { start: "2026-10-26T04:30:00Z", end: "2026-10-26T06:30:00Z", until: "2026-11-02T05:59:59Z", from: "2026-11-02T06:00:00Z", to: "2026-11-02T08:00:00Z", expectedStart: "2026-11-02T05:30:00.000Z", expectedEnd: "2026-11-02T07:30:00.000Z" },
  ]) {
    await connection.execute("INSERT INTO time_blocks (title,startTime,endTime,recurrence,recurrenceUntil) VALUES ('Synthetic midnight overlap',?,?,'weekly',?)", [new Date(fixture.start), new Date(fixture.end), new Date(fixture.until)]);
    const from = new Date(fixture.from), to = new Date(fixture.to);
    const rows = await listTimeBlocksForRange(from, to);
    assert.equal(rows.length, 1, "Coarse DB filter must retain the final occurrence's overlapping tail");
    const [instance] = expandTimeBlocks(rows, from, to);
    assert.equal(instance.startTime.toISOString(), fixture.expectedStart);
    assert.equal(instance.endTime.toISOString(), fixture.expectedEnd);
    assert.equal(instance.endTime.getTime() - instance.startTime.getTime(), 2 * 3600000);
    assert.equal(expandTimeBlocks(await listTimeBlocksForRange(new Date(fixture.expectedEnd), to), new Date(fixture.expectedEnd), to).length, 0);
    const nextWeek = new Date(from.getTime() + 7 * 86400000);
    assert.equal((await listTimeBlocksForRange(nextWeek, new Date(nextWeek.getTime() + 3600000))).length, 0);
  }
  console.log("PASS real DB filtering retains final weekly midnight overlap across spring and fall DST; exclusive end and recurrence cutoff remain intact");
  console.log(`Synthetic database retained: ${name}`);
} finally {
  await (await getDb() as any)?.$client?.end();
  await connection.end();
  await admin.end();
}

}
main().catch(() => { console.error("Time-block database regression failed"); process.exitCode = 1; });
