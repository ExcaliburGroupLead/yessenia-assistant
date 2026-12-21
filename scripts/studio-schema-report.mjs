// Generate the reviewed, read-only module for an existing service shell.
// No remote connection, credentials, or arbitrary SQL arguments here.
import { readFileSync } from "node:fs";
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

// Optional verifier handoff. Never load application records into JS. The
// existing metadata-only module is generated without these queries.
async function integrity(db, summary, journal, pin) {
  const indices = [0, -1, ...Array.from({ length: 14 }, (_, i) => i + 1)];
  const ordered = summary.changes.map(c => c.t).sort();
  check(
    sha(summary.ledger) === pin &&
      summary.beforeSuffix &&
      JSON.stringify(summary.sqlMatches) === JSON.stringify(indices) &&
      JSON.stringify(summary.timeMatches) === JSON.stringify(indices) &&
      summary.extraTables === 0 &&
      ordered.join(",") === "appointments,business_settings" &&
      summary.changes.every(c => c.extra === 0 && c.changed.length === 0)
  );
  const second = journal[1];
  const secondFingerprint = sha(
    JSON.stringify([Number(second.created_at), second.hash])
  );
  const [record] = await rows(
    db,
    `SELECT
    (SELECT COUNT(*) FROM business_settings) AS settings,
    (SELECT COUNT(*) FROM business_settings WHERE paymentMode='zelle') AS zelle,
    (SELECT COUNT(*) FROM business_settings WHERE paymentMode='stripe') AS stripe,
    (SELECT COUNT(*) FROM users) AS usersCount,
    (SELECT COUNT(*) FROM clients) AS clientsCount,
    (SELECT COUNT(*) FROM appointments) AS visits,
    (SELECT COUNT(*) FROM invoices) AS invoicesCount,
    (SELECT COUNT(*) FROM intake_submissions) AS intakes,
    (SELECT COUNT(*) FROM client_packages) AS purchases,
    (SELECT COUNT(*) FROM client_packages_legacy) AS legacyPurchases,
    (SELECT COUNT(*) FROM users u LEFT JOIN clients c ON c.id=u.clientId
      WHERE u.clientId IS NOT NULL AND (c.id IS NULL OR
      NULLIF(TRIM(u.email),'') IS NULL OR c.email IS NULL OR
      CAST(LOWER(TRIM(u.email)) AS BINARY)<>CAST(LOWER(TRIM(c.email)) AS BINARY))) AS identityReview,
    (SELECT COUNT(*) FROM appointments a LEFT JOIN clients c ON c.id=a.clientId
      LEFT JOIN client_packages p ON p.id=a.clientPackageId
      WHERE c.id IS NULL OR (a.clientPackageId IS NOT NULL AND
      (p.id IS NULL OR p.clientId<>a.clientId))) AS visitReview,
    (SELECT COUNT(*) FROM invoices i LEFT JOIN clients c ON c.id=i.clientId
      LEFT JOIN appointments a ON a.id=i.appointmentId
      WHERE c.id IS NULL OR (i.appointmentId IS NOT NULL AND
      (a.id IS NULL OR a.clientId<>i.clientId))) AS invoiceReview,
    (SELECT COUNT(*) FROM client_packages p LEFT JOIN clients c ON c.id=p.clientId
      WHERE c.id IS NULL OR p.sessionsUsed<0 OR p.sessionsUsed>p.sessionsTotal) AS creditReview,
    (SELECT COUNT(*) FROM client_packages_legacy p LEFT JOIN clients c ON c.id=p.clientId
      WHERE c.id IS NULL OR p.sessionsRemaining<0 OR p.sessionsRemaining>p.sessionsTotal) AS oldCreditReview`
  );
  const counts = {};
  for (const key of [
    "settings",
    "zelle",
    "stripe",
    "usersCount",
    "clientsCount",
    "visits",
    "invoicesCount",
    "intakes",
    "purchases",
    "legacyPurchases",
    "identityReview",
    "visitReview",
    "invoiceReview",
    "creditReview",
    "oldCreditReview",
  ]) {
    const n = Number(record[key]);
    check(record[key] != null && Number.isSafeInteger(n) && n >= 0);
    counts[key] = n;
  }
  const needsReview =
    counts.settings !== 1 ||
    counts.zelle + counts.stripe !== 1 ||
    Object.keys(counts).some(k => k.endsWith("Review") && counts[k] !== 0);
  return { secondFingerprint, counts, needsReview };
}

async function report(db, expected, known, versions, inspect) {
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
    const summary = {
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
    return inspect ? await inspect(db, summary, journal) : summary;
  } finally {
    await db.query("ROLLBACK");
  }
}

async function run(inspect, bundledMysql) {
  let db;
  let stage = "target";
  try {
    const url = new URL(
      process.env.DATABASE_URL ??
        (inspect ? undefined : process.env.STUDIO_RECORDS_URL)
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
    if (!bundledMysql && globalThis.Bun?.SQL) {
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
      const mysql = bundledMysql
        ? bundledMysql()
        : createRequire(import.meta.url)("mysql2/promise");
      stage = "connect";
      db = await mysql.createConnection({
        uri: url.href,
        connectTimeout: 8000,
      });
    }
    stage = "metadata";
    const result = await report(db, expected, known, versions, inspect);
    console.log(JSON.stringify(result));
    if (inspect) {
      if (result.needsReview) process.exitCode = 1;
    } else if (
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
export function moduleSource(ledger) {
  if (ledger !== undefined && !/^[0-9a-f]{64}$/.test(ledger))
    throw new Error("Expected one private ledger fingerprint on stdin");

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
    ...(ledger === undefined
      ? ["await run();"]
      : [
          integrity.toString(),
          "const inspect=(db,summary,journal)=>integrity(db,summary,journal," +
            JSON.stringify(sha(ledger)) +
            ");",
          "await run(inspect);",
        ]),
  ].join("\n");
}
if (process.argv[1]?.endsWith("/studio-schema-report.mjs")) {
  if (process.argv.length === 2) console.log(moduleSource());
  else if (process.argv.length === 3 && process.argv[2] === "--integrity")
    console.log(moduleSource(readFileSync(0, "utf8").trim()));
  else throw Error("Expected no options or --integrity");
}
