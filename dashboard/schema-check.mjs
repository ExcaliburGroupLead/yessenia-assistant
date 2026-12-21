// Only schema hashes and known object names leave the comparison. Never log
// SQL, connection options, database names, unknown object names or records.
import { createHash } from "node:crypto";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";

export const sha = text => createHash("sha256").update(text).digest("hex");
export const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
export const fingerprint = sha(
  JSON.stringify(migrations.map(m => [m.folderMillis, m.hash]))
);
const rows = async (db, sql) => (await db.query(sql))[0];
const check = (ok, message) => {
  if (!ok) throw new GateError(message);
};
export class GateError extends Error {}

// MySQL emits one definition per line. Compare column/index definitions
// independently of ordering, preserving each key's component order.
export function describeTable(ddl) {
  const lines = ddl.split("\n");
  const fields = {};
  fields.table = sha(lines[0] + lines.at(-1));
  for (const line of lines.slice(1, -1)) {
    const content = line.trim().replace(/,$/, "");
    const name =
      content.match(/^(?:(?:UNIQUE )?KEY )?`(\w+)`/)?.[1] ??
      (content.startsWith("PRIMARY KEY") ? "PRIMARY" : null);
    check(name && !Object.hasOwn(fields, name), "unknown table definition");
    fields[name] = sha(content);
  }
  return fields;
}

export async function shape(db, details = {}) {
  const tables = await rows(
    db,
    "SELECT TABLE_NAME AS t, ENGINE AS engine FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME"
  );
  check(
    tables.every(r => r.engine === "InnoDB" && /^\w+$/.test(r.t)),
    "unexpected object"
  );
  check(!tables.some(r => r.t === "__synthetic_review_guard"), "review marker");
  for (const [kind, field] of [
    ["triggers", "TRIGGER_SCHEMA"],
    ["events", "EVENT_SCHEMA"],
    ["routines", "ROUTINE_SCHEMA"],
  ]) {
    check(
      !(
        await rows(
          db,
          `SELECT 1 FROM information_schema.${kind} WHERE ${field}=DATABASE() LIMIT 1`
        )
      ).length,
      "unexpected database automation"
    );
  }
  const result = {};
  for (const { t } of tables) {
    const [definition] = await rows(db, "SHOW CREATE TABLE " + db.escapeId(t));
    const ddl = definition["Create Table"].replace(
      / AUTO_INCREMENT=\d+\b/g,
      ""
    );
    result[t] = sha(ddl);
    if (
      [
        "appointments",
        "business_settings",
        "campaigns",
        "media_uploads",
        "blog_posts",
        "time_blocks",
      ].includes(t)
    )
      details[t] = describeTable(ddl);
  }
  return result;
}

export function at(manifest, n) {
  const result = {};
  for (let i = 17; i <= n; i++) Object.assign(result, manifest.steps[i]);
  return result;
}

export async function inspect(db, manifest, report) {
  check(
    fingerprint === manifest.fingerprint && migrations.length === 28,
    "migration files changed"
  );
  await db.query("START TRANSACTION READ ONLY");
  try {
    const details = {};
    const current = await shape(db, details);
    const entries = current.__drizzle_migrations
      ? await rows(
          db,
          "SELECT created_at,hash FROM __drizzle_migrations ORDER BY id"
        )
      : [];
    const n = entries.length;
    let prefix = 0;
    while (
      prefix < n &&
      migrations[prefix] &&
      entries[prefix].hash === migrations[prefix].hash &&
      Number(entries[prefix].created_at) === migrations[prefix].folderMillis
    )
      prefix++;
    const diff = k => {
      const expected = at(manifest, k);
      return {
        different: Object.keys(expected).filter(
          t => expected[t] !== current[t]
        ),
        extra: Object.keys(current).filter(t => !Object.hasOwn(expected, t))
          .length,
      };
    };
    const comparison = diff(Math.min(Math.max(n, 17), 28));
    const match = k => !diff(k).different.length && !diff(k).extra;
    report({
      entries: n,
      prefix,
      shape: [...Array(12)].map((_, i) => i + 17).find(match) ?? null,
      ...comparison,
    });
    if (n === 16 && prefix === 1) {
      const expected = at(manifest, 18);
      const normalized = [];
      for (const t of Object.keys(expected)) {
        if (current[t] === expected[t]) continue;
        const ref = manifest.legacyFields[t];
        if (!ref || !details[t]) {
          normalized.push({ t, unrecognized: true });
          continue;
        }
        const changed = Object.keys(ref).filter(k => ref[k] !== details[t][k]);
        const extra = Object.keys(details[t]).filter(
          k => !Object.hasOwn(ref, k)
        ).length;
        normalized.push({ t, changed, extra });
      }
      report({
        assessment: "historical-0017",
        normalized,
        unexpected: diff(18).extra,
        ledger: sha(
          JSON.stringify(entries.map(e => [Number(e.created_at), e.hash]))
        ),
        sqlMatches: entries.map(e =>
          migrations.findIndex(m => m.hash === e.hash)
        ),
        timeMatches: entries.map(e =>
          migrations.findIndex(m => m.folderMillis === Number(e.created_at))
        ),
        beforeSuffix: entries.every(
          e => Number(e.created_at) < migrations[18].folderMillis
        ),
      });
    }
    check(n >= 17 && prefix === n, "history diverges");
    check(match(n), "schema diverges");
    check(
      (await rows(db, "SELECT 1 FROM business_settings LIMIT 2")).length === 1,
      "settings count"
    );
    for (const t of ["schedule_guard", "outbox_guard", "gmail_sync_state"]) {
      if (current[t])
        check(
          (await rows(db, "SELECT 1 FROM " + db.escapeId(t) + " WHERE id=1"))
            .length === 1,
          "guard missing"
        );
    }
    const counts = {};
    for (const t of Object.keys(current))
      if (t !== "__drizzle_migrations") {
        counts[t] = (
          await rows(db, "SELECT COUNT(*) AS n FROM " + db.escapeId(t))
        )[0].n;
      }
    return { n, counts };
  } finally {
    await db.rollback();
  }
}

// The release task is independent of application starts. Only the exact
// rehearsed additive suffix 0017..0027 may run. No inferred journal entries.
export async function prepare(db, manifest, report) {
  await db.query("SET SESSION lock_wait_timeout = 12");
  const [lock] = await rows(
    db,
    "SELECT GET_LOCK('studio_dashboard_342f270', 0) AS taken"
  );
  check(lock.taken === 1, "another release is running");
  try {
    const before = await inspect(db, manifest, report);
    if (before.n === 28) return;
    await migrate(drizzle(db), { migrationsFolder: "./drizzle" });
    const after = await inspect(db, manifest, report);
    check(
      after.n === 28 &&
        Object.keys(before.counts).every(
          t => before.counts[t] === after.counts[t]
        ),
      "postcheck failed"
    );
  } finally {
    await db.query("SELECT RELEASE_LOCK('studio_dashboard_342f270')");
  }
}
