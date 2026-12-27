/** Local-only MySQL migration regression suite. Creates isolated synthetic databases
 * and retains them for inspection. Never accepts a remote host or drops a database. */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { getTableConfig } from "drizzle-orm/mysql-core";
import { is, Table } from "drizzle-orm";
import * as schema from "../drizzle/schema";

const target = new URL(process.env.MIGRATION_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Migration tests require localhost");
assert.notEqual(process.env.NODE_ENV, "production", "Migration tests refuse production");
const admin = await mysql.createConnection(target.toString());
const prefix = `yessenia_migration_${Date.now()}`;
const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8"));
const baseline = await mkdtemp(join(tmpdir(), "yessenia-migrations-"));
await mkdir(join(baseline, "meta"));
await writeFile(join(baseline, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, 17) }));
for (const entry of journal.entries.slice(0, 17)) {
  await copyFile(`drizzle/${entry.tag}.sql`, join(baseline, `${entry.tag}.sql`));
}
async function database(suffix: string) {
  const name = `${prefix}_${suffix}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  const url = new URL(target);
  url.pathname = `/${name}`;
  return { connection: await mysql.createConnection(url.toString()), url: url.toString() };
}
function run(url: string, ok = true) {
  const result = spawnSync(process.execPath, ["--import", "tsx", "server/migrate.ts"], {
    cwd: resolve("."), env: { ...process.env, DATABASE_URL: url }, encoding: "utf8",
  });
  if (ok) assert.equal(result.status, 0, result.stderr);
  else assert.notEqual(result.status, 0, "Drift/legacy migration must fail closed");
  return result;
}
async function verifySchema(connection: mysql.Connection) {
  for (const value of Object.values(schema)) {
    if (!is(value, Table)) continue;
    const table = getTableConfig(value as Parameters<typeof getTableConfig>[0]);
    await connection.query(`SELECT ${table.columns.map(c => `\`${c.name}\``).join(",")} FROM \`${table.name}\` LIMIT 0`);
    const [indexes] = await connection.query<mysql.RowDataPacket[]>(`SHOW INDEX FROM \`${table.name}\``);
    for (const index of table.indexes) {
      assert(indexes.some(i => i.Key_name === index.config.name), `Missing index ${index.config.name}`);
    }
  }
}
try {
  const fresh = await database("fresh");
  try {
    run(fresh.url);
    await verifySchema(fresh.connection);
    const [before] = await fresh.connection.query("SELECT * FROM __drizzle_migrations");
    run(fresh.url);
    const [after] = await fresh.connection.query("SELECT * FROM __drizzle_migrations");
    assert.deepEqual(after, before, "Repeat migration must not rewrite journal");
    console.log("PASS fresh schema: all mapped columns/indexes; repeat run unchanged");
  } finally { await fresh.connection.end(); }

  // The studio profiles still consume only the pinned shared journal.
  const booking = await database("waitlist");
  try {
    const conn = booking.connection;
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    await conn.query("INSERT INTO waitlist_entries (name, serviceName, durationMinutes) VALUES ('Synthetic guest', 'Synthetic massage', 60)");
    const snapshot = async () => (await conn.query("SELECT * FROM waitlist_entries ORDER BY id"))[0];
    const shared = async () => (await conn.query("SELECT * FROM __drizzle_migrations ORDER BY id"))[0];
    const previous = await snapshot(), history = await shared();
    await assert.rejects(conn.query("SELECT * FROM waitlist_join_requests"), {code:"ER_NO_SUCH_TABLE"});
    run(booking.url);
    const [applied] = await conn.query("SELECT * FROM __drizzle_full_migrations ORDER BY id");
    assert.deepEqual((await conn.query("SELECT * FROM waitlist_join_requests"))[0], []);
    assert.deepEqual((await conn.query("SELECT * FROM inbound_sms_receipts"))[0], []);
    run(booking.url);
    assert.deepEqual((await conn.query("SELECT * FROM __drizzle_full_migrations ORDER BY id"))[0], applied);
    assert.deepEqual(await shared(), history);
    assert.deepEqual(await snapshot(), previous);
    console.log("PASS full-app waitlist migration and repeat preserve prior row and shared journal, no inferred receipts");
  } finally { await booking.connection.end(); }

  const upgrade = await database("upgrade");
  try {
    await migrate(drizzle(upgrade.connection), { migrationsFolder: baseline });
    await assert.rejects(upgrade.connection.query("SELECT paymentMode FROM business_settings"));
    await upgrade.connection.query("INSERT INTO clients (name,email) VALUES ('Synthetic preserved client','migration@example.com')");
    await upgrade.connection.query("INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,sessionsUsed,amountCents) VALUES (1,1,'Synthetic purchase',6,2,45000)");
    await upgrade.connection.query("INSERT INTO client_notes (clientId,note) VALUES (1,'Existing private note')");
    const [before] = await upgrade.connection.query<mysql.RowDataPacket[]>("SELECT * FROM client_packages");
    run(upgrade.url);
    await verifySchema(upgrade.connection);
    const [after] = await upgrade.connection.query("SELECT * FROM client_packages");
    assert.deepEqual(after, before.map(row => ({...row, manualSaleId: null})), "Upgrade must preserve purchases/balances");
    const [legacyNotes] = await upgrade.connection.query("SELECT note,sharedWithClient,deletedAt FROM client_notes");
    assert.deepEqual(legacyNotes, [{note:"Existing private note", sharedWithClient:0, deletedAt:null}]);
    const [consent] = await upgrade.connection.query("SELECT marketingSmsPhone,marketingSmsAt FROM clients");
    assert.deepEqual(consent, [{marketingSmsPhone:null,marketingSmsAt:null}]);
    console.log("PASS historical 0016 upgrade: missing column reproduced; purchase rows preserved");
  } finally { await upgrade.connection.end(); }

  const drift = await database("drift");
  try {
    await migrate(drizzle(drift.connection), { migrationsFolder: baseline });
    await drift.connection.query("CREATE TABLE blog_posts (id INT PRIMARY KEY, marker TEXT)");
    await drift.connection.query("INSERT INTO blog_posts VALUES (1,'preserve partial schema')");
    const result = run(drift.url, false);
    assert.match(result.stderr, /already exists|ER_TABLE_EXISTS_ERROR/);
    const [rows] = await drift.connection.query<mysql.RowDataPacket[]>("SELECT marker FROM blog_posts");
    assert.equal(rows[0].marker, "preserve partial schema");
    const [count] = await drift.connection.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM __drizzle_migrations");
    assert.equal(count[0].n, 17, "Failed migration must not be marked complete");
    console.log("PASS partial schema: nonzero exit, data and journal preserved");
  } finally { await drift.connection.end(); }

  for (const collision of [false, true]) {
    const legacy = await database(collision ? "legacy_collision" : "legacy");
    try {
      await legacy.connection.query("CREATE TABLE client_packages (id INT PRIMARY KEY, packageName TEXT, sessionsRemaining INT, pricePaid FLOAT)");
      await legacy.connection.query("INSERT INTO client_packages VALUES (1,'Synthetic legacy purchase',4,450)");
      if (collision) await legacy.connection.query("CREATE TABLE client_packages_legacy (marker TEXT)");
      const [before] = await legacy.connection.query("SELECT * FROM client_packages");
      const result = run(legacy.url, false);
      assert.match(result.stderr, /Legacy client_packages detected/);
      const [after] = await legacy.connection.query("SELECT * FROM client_packages");
      assert.deepEqual(after, before);
      console.log(`PASS legacy${collision ? ' collision' : ''}: refused before rename, purchase rows preserved`);
    } finally { await legacy.connection.end(); }
  }
  console.log(`Synthetic databases retained under ${prefix}_*`);
} finally { await admin.end(); }
