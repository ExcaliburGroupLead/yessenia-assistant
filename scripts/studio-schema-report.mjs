// Generate the reviewed, read-only module for an existing service shell.
// No remote connection, credentials, or arbitrary SQL arguments here.
import {
  at,
  migrations,
  describeTable,
  shape,
  sha,
} from "../dashboard/schema-check.mjs";
import manifest from "../dashboard/schema.json" with { type: "json" };
const expected = at(manifest, 18);
const known = manifest.legacyFields;
const versions = migrations.map(m => [m.folderMillis, m.hash]);

async function report(db, expected, known, versions) {
  await db.query("START TRANSACTION READ ONLY");
  try {
    const details = {};
    const actual = await shape(db, details);
    const changes = [];
    for (const t of Object.keys(expected)) {
      if (actual[t] === expected[t]) continue;
      if (!known[t] || !details[t]) {
        changes.push({ t, other: true });
        continue;
      }
      const changed = Object.keys(known[t]).filter(
        k => known[t][k] !== details[t][k]
      );
      const extra = Object.keys(details[t]).filter(
        k => !Object.hasOwn(known[t], k)
      ).length;
      changes.push({ t, changed, extra });
    }
    const journal = await rows(
      db,
      "SELECT created_at,hash FROM __drizzle_migrations ORDER BY id"
    );
    return {
      entries: journal.length,
      ledger: sha(
        JSON.stringify(journal.map(e => [Number(e.created_at), e.hash]))
      ),
      sqlMatches: journal.map(e => versions.findIndex(m => m[1] === e.hash)),
      timeMatches: journal.map(e =>
        versions.findIndex(m => m[0] === Number(e.created_at))
      ),
      beforeSuffix: journal.every(e => Number(e.created_at) < versions[18][0]),
      changes,
      extraTables: Object.keys(actual).filter(t => !Object.hasOwn(expected, t))
        .length,
    };
  } finally {
    await db.query("ROLLBACK");
  }
}

async function run() {
  let db;
  let stage = "target";
  try {
    const url = new URL(
      process.env.DATABASE_URL ?? process.env.STUDIO_RECORDS_URL
    );
    if (
      url.protocol !== "mysql:" ||
      url.hostname !== "mysql.railway.internal" ||
      (url.port && url.port !== "3306") ||
      url.search ||
      url.hash ||
      !/^\/[a-zA-Z0-9_]+$/.test(url.pathname) ||
      url.pathname.startsWith("/yessenia_review_")
    )
      throw Error();
    stage = "driver";
    if (globalThis.Bun?.SQL) {
      const pool = new globalThis.Bun.SQL(url.href);
      stage = "connect";
      const reserved = await pool.reserve();
      db = {
        escapeId(t) {
          if (!/^\w+$/.test(t)) throw Error();
          return "`" + t + "`";
        },
        query: async sql => [await reserved.unsafe(sql)],
        end: async () => {
          await reserved.release();
          await pool.close();
        },
      };
    } else {
      const mysql = createRequire(import.meta.url)("mysql2/promise");
      stage = "connect";
      db = await mysql.createConnection({
        uri: url.href,
        connectTimeout: 8000,
      });
    }
    stage = "metadata";
    const result = await report(db, expected, known, versions);
    console.log(JSON.stringify(result));
    if (
      result.extraTables ||
      result.changes.some(t => t.other || t.extra || t.changed?.length)
    ) {
      console.error("Definitions differ from 0017");
      process.exitCode = 1;
    }
  } catch {
    console.error("Studio metadata report unavailable at " + stage);
    process.exitCode = 1;
  } finally {
    if (db)
      await db.end().catch(() => {
        process.exitCode = 1;
      });
  }
}
const rows = async (db, sql) => (await db.query(sql))[0];
const check = ok => {
  if (!ok) throw Error();
};
export function moduleSource() {
  return [
    'import { createHash } from "node:crypto";',
    'import { createRequire } from "node:module";',
    "const expected=" + JSON.stringify(expected) + ";",
    "const known=" + JSON.stringify(known) + ";",
    "const versions=" + JSON.stringify(versions) + ";",
    "const sha=" + sha.toString() + ";",
    "const rows=" + rows.toString() + ";",
    "const check=" + check.toString() + ";",
    describeTable.toString(),
    shape.toString(),
    report.toString(),
    run.toString(),
    "await run();",
  ].join("\n");
}
if (process.argv[1]?.endsWith("/studio-schema-report.mjs"))
  console.log(moduleSource());
