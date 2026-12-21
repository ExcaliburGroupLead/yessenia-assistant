// Only a newly created local, disposable MySQL 9 container is allowed.
import {
  versions,
  indices,
  history,
  snapshot,
  preserved,
  reference,
  historyRecords,
  checkDefaults,
  checkLinks,
} from "./studio-history-fixture.mjs";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { moduleSource } from "./studio-schema-report.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  copyFile,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import {
  at,
  sha,
  shape,
  fingerprint,
  prepare,
} from "../dashboard/schema-check.mjs";
assert(
  !process.env.DATABASE_URL &&
    !process.env.RAILWAY_PROJECT_ID &&
    !process.env.DOCKER_HOST
);
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.match(
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
  /^unix:\/\//
);
const [cfg] = JSON.parse(docker("inspect", "yess-gate-342f"));
assert.equal(cfg.Config.Image, "mysql:9");
assert(cfg.HostConfig.Tmpfs["/var/lib/mysql"]);
assert(cfg.Config.Cmd.includes("--event-scheduler=OFF"));
const [port] = cfg.NetworkSettings.Ports["3306/tcp"];
assert.equal(port.HostIp, "127.0.0.1");
const db = await mysql.createConnection({
  host: port.HostIp,
  port: Number(port.HostPort),
  user: "root",
});
const temp = await mkdtemp(join(tmpdir(), "dashboard-schema-"));
const journal = JSON.parse(
  await readFile("drizzle/meta/_journal.json", "utf8")
);
await mkdir(join(temp, "meta"));
for (const entry of journal.entries)
  await copyFile(
    "drizzle/" + entry.tag + ".sql",
    join(temp, entry.tag + ".sql")
  );
const create = async () => {
  const name = "synthetic_" + randomBytes(8).toString("hex");
  await db.query("CREATE DATABASE " + name);
  await db.changeUser({ database: name });
  return name;
};
async function apply(n) {
  await writeFile(
    join(temp, "meta/_journal.json"),
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, n) })
  );
  await migrate(drizzle(db), { migrationsFolder: temp });
}
try {
  await create();
  const manifest = { fingerprint, steps: {} };
  let previous = {};
  let finalFields;
  for (let n = 17; n <= 28; n++) {
    await apply(n);
    const details = {};
    const current = await shape(db, details);
    if (n === 28) finalFields = details;
    if (n === 18) manifest.legacyFields = details;
    manifest.steps[n] = Object.fromEntries(
      Object.entries(current).filter(([t, h]) => previous[t] !== h)
    );
    previous = current;
  }
  const raw = JSON.stringify(manifest, null, 2) + "\n";
  if (process.argv[2] === "--generate")
    await writeFile("dashboard/schema.json", raw);
  else assert.equal(await readFile("dashboard/schema.json", "utf8"), raw);
  for (let n = 17; n <= 28; n++) {
    await create();
    await apply(n);
    await db.query(
      "INSERT INTO business_settings (requireIntakeSigned) VALUES(true)"
    );
    await db.query(
      "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,sessionsUsed,amountCents) VALUES (1,1,'Synthetic',6,2,50000)"
    );
    const log = [];
    for (let i = 0; i < 2; i++) await prepare(db, manifest, s => log.push(s));
    assert.equal(log[0].shape, n);
    assert.equal(log.at(-1).shape, 28);
    assert.equal(
      (
        await db.query(
          "SELECT sessionsTotal-sessionsUsed AS remaining FROM client_packages"
        )
      )[0][0].remaining,
      4
    );
    console.log("PASS verified prefix", n, "to 28, preservation and rerun");
  }
  // Same canonical timestamps and schema but a wrong second hash. Create the
  // malformed fixture in one pass, never modify a recorded migration.
  const source17 = await create();
  await apply(17);
  async function emptyCopy(source, tables, entries) {
    const name = await create();
    for (const table of Object.keys(tables))
      await db.query("CREATE TABLE ?? LIKE ??.??", [table, source, table]);
    await db.query(
      "INSERT INTO __drizzle_migrations (created_at,hash) VALUES ?",
      [entries]
    );
    return name;
  }
  const badPrefix = versions.slice(0, 17);
  badPrefix[1] = [badPrefix[1][0], sha("synthetic invalid hash")];
  await emptyCopy(source17, at(manifest, 17), badPrefix);
  await assert.rejects(
    prepare(db, manifest, () => {}),
    /history diverges/
  );
  assert.deepEqual(await shape(db), at(manifest, 17));
  console.log(
    "PASS wrong hash refused with canonical 17 timestamps and schema"
  );

  const control = await create();
  await reference(db, apply, manifest);
  const legacy = at(manifest, 18);
  const final = at(manifest, 28);
  const anchor = sha(JSON.stringify(history));
  const suffix = versions.slice(18);
  const sidecar = "__studio_additions";
  const readHistory = async table =>
    (
      await db.query(
        "SELECT created_at,hash FROM " + db.escapeId(table) + " ORDER BY id"
      )
    )[0].map(e => [Number(e.created_at), e.hash]);

  // Construct a new empty schema from the local control's definitions only.
  // Initialize a synthetic history once. No deletes or edits of journal rows.
  async function twin(entries = history) {
    const name = await emptyCopy(control, legacy, entries);
    await db.query("ALTER TABLE appointments MODIFY homework text FIRST");
    await db.query(
      "ALTER TABLE business_settings MODIFY paymentMode enum('stripe','zelle') DEFAULT 'zelle' NOT NULL FIRST"
    );
    await historyRecords(db);
    return name;
  }

  const target = await twin();
  const before = await snapshot(db, legacy);
  const diagnostics = [];
  await assert.rejects(
    prepare(db, manifest, s => diagnostics.push(s)),
    /history diverges/
  );
  assert.deepEqual(diagnostics[0], {
    entries: 16,
    prefix: 1,
    shape: null,
    different: ["appointments", "business_settings", "campaigns"],
    extra: 3,
  });
  assert.deepEqual(diagnostics[1], {
    assessment: "historical-0017",
    normalized: ["appointments", "business_settings"].map(t => ({
      t,
      changed: [],
      extra: 0,
    })),
    unexpected: 0,
    ledger: anchor,
    sqlMatches: indices,
    timeMatches: indices,
    beforeSuffix: true,
  });
  assert.deepEqual(
    Object.keys(legacy).filter(t => !Object.hasOwn(at(manifest, 17), t)),
    ["blog_posts", "media_uploads", "time_blocks"]
  );
  const source = moduleSource();
  assert.doesNotMatch(
    source,
    /\b(ALTER|DELETE|INSERT|DROP|TRUNCATE|UPDATE|CREATE DATABASE)\s/i
  );
  const probe = source.replace(
    "await run();",
    "export const dryRun=db=>report(db,expected,known,versions);"
  );
  const { dryRun } = await import(
    "data:text/javascript;base64," + Buffer.from(probe).toString("base64")
  );
  const queries = [];
  const observed = await dryRun({
    escapeId: mysql.escapeId,
    query(sql) {
      assert.match(
        sql,
        /^(START TRANSACTION READ ONLY$|ROLLBACK$|SELECT [^;]+ FROM (?:information_schema\.|__drizzle_migrations )|SHOW CREATE TABLE `\w+`$)/
      );
      queries.push(sql);
      return db.query(sql);
    },
  });
  assert.equal(queries[0], "START TRANSACTION READ ONLY");
  assert.equal(queries.at(-1), "ROLLBACK");
  assert.equal(observed.entries, 16);
  assert.equal(observed.ledger, diagnostics[1].ledger);
  assert.deepEqual(observed.changes, diagnostics[1].normalized);
  assert.equal(observed.extraTables, 0);
  assert(!JSON.stringify(observed).includes("Synthetic"));
  assert.deepEqual(observed.sqlMatches, indices);
  assert.deepEqual(observed.timeMatches, indices);
  assert.equal(observed.beforeSuffix, true);
  assert.deepEqual(await snapshot(db, legacy), before);
  console.log(
    "PASS standalone read-only probe and production gate reproduce both index vectors, campaigns, three later tables and two order differences"
  );

  // Generate through the actual CLI using a synthetic pin on stdin. Replace
  // only the final invocation to inject the loopback test connection.
  assert.throws(() => moduleSource(""), /fingerprint/);
  const handoff = execFileSync(
    process.execPath,
    ["scripts/studio-schema-report.mjs", "--integrity"],
    { input: anchor, encoding: "utf8" }
  ).trim();
  assert.equal(handoff, moduleSource(anchor));
  assert(!handoff.includes(anchor));
  assert.doesNotMatch(source, /identityReview|FROM invoices/);
  assert.doesNotMatch(
    handoff,
    /\b(ALTER|DELETE|INSERT|DROP|TRUNCATE|UPDATE|CREATE DATABASE)\s/i
  );
  const bound = handoff.replace(
    "await run(inspect);",
    "export const compare=db=>report(db,expected,known,versions,inspect);"
  );
  const { compare } = await import(
    "data:text/javascript;base64," + Buffer.from(bound).toString("base64")
  );
  const audit = async expectRead => {
    const sqls = [];
    try {
      return await compare({
        escapeId: mysql.escapeId,
        query(sql) {
          assert.match(
            sql,
            /^(START TRANSACTION READ ONLY$|ROLLBACK$|SELECT [^;]+ FROM (?:information_schema\.|__drizzle_migrations )|SHOW CREATE TABLE `\w+`$|SELECT\s+\(SELECT COUNT\(\*\) FROM business_settings\)[^;]+$)/
          );
          sqls.push(sql);
          return db.query(sql);
        },
      });
    } finally {
      assert.equal(sqls[0], "START TRANSACTION READ ONLY");
      assert.equal(sqls.at(-1), "ROLLBACK");
      assert.equal(
        sqls.filter(sql => sql.includes(" AS identityReview")).length,
        expectRead ? 1 : 0
      );
    }
  };
  const proof = await audit(true);
  assert.deepEqual(proof, {
    secondFingerprint: sha(JSON.stringify(history[1])),
    needsReview: false,
    counts: {
      settings: 1,
      zelle: 0,
      stripe: 1,
      usersCount: 3,
      clientsCount: 2,
      visits: 5,
      invoicesCount: 2,
      intakes: 1,
      purchases: 2,
      legacyPurchases: 1,
      identityReview: 0,
      visitReview: 0,
      invoiceReview: 0,
      creditReview: 0,
      oldCreditReview: 0,
    },
  });
  assert.deepEqual(await snapshot(db, legacy), before);
  console.log(
    "PASS optional aggregate probe, private pin, single read-only transaction, exact output allowlist and rollback"
  );

  // Keep the exact target check intact. Outside the repo there is no mysql2
  // install. Test the embedded driver's real connection against the same
  // disposable database by injecting the fixture at the final invocation.
  const packed = execFileSync(
    process.execPath,
    ["scripts/studio-integrity-verifier.mjs"],
    {
      input: anchor,
      encoding: "utf8",
      maxBuffer: 4000000,
    }
  ).trim();
  assert(Buffer.byteLength(JSON.stringify(packed)) < 1000000);
  assert(packed.includes(handoff.slice(0, -"await run(inspect);".length)));
  assert(!packed.includes(anchor));
  const runBundled = (input, env = {}) =>
    spawnSync(process.execPath, ["--input-type=module"], {
      cwd: temp,
      input,
      encoding: "utf8",
      timeout: 20000,
      env,
    });
  for (const env of [
    {},
    {
      DATABASE_URL:
        "mysql://fixture@mysql.railway.internal/yessenia_review_synthetic",
    },
    { DATABASE_URL: "mysql://fixture@127.0.0.1/synthetic" },
    { STUDIO_RECORDS_URL: "mysql://fixture@mysql.railway.internal/synthetic" },
  ]) {
    const denied = runBundled(packed, env);
    assert.equal(denied.status, 1);
    assert.equal(denied.stdout, "");
    assert.equal(
      denied.stderr.trim(),
      "Studio metadata report unavailable at target"
    );
  }
  const fixture = packed.replace(
    "await run(inspect,loadMysql2);",
    `
    const db=await loadMysql2().createConnection(${JSON.stringify({ host: "127.0.0.1", port: Number(port.HostPort), user: "root", database: target })});
    try {
      console.log(JSON.stringify(await report(db,expected,known,versions,inspect)));
    } finally {await db.end();}
  `
  );
  const result = runBundled(fixture);
  assert.equal(result.status, 0, result.stderr.slice(-600));
  assert.equal(result.stderr, "");
  assert.deepEqual(JSON.parse(result.stdout), proof);
  assert.deepEqual(await snapshot(db, legacy), before);
  console.log(
    "PASS standalone mysql2 driver outside app, private target denials, identical synthetic aggregate and preserved data"
  );

  function accountChecks() {
    const output = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--import",
        "./scripts/restored-admin-stubs.mjs",
        "scripts/test-studio-identities.mjs",
      ],
      {
        encoding: "utf8",
        timeout: 20000,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "production",
          DOTENV_CONFIG_PATH: "/dev/null",
          RESTORED_FIXTURE: "local-only",
          TEST_MYSQL_PORT: port.HostPort,
          AUTOMATED_MESSAGING_ENABLED: "false",
          OWNER_EMAIL: "owner@example.test",
          DATABASE_URL:
            "mysql://root@127.0.0.1:" + port.HostPort + "/" + target,
        },
      }
    );
    assert.doesNotMatch(output, /TEST /);
    assert.match(output, /PASS closed startup/);
  }
  accountChecks();

  // This experiment is scoped to the synthetic history, never a generic
  // 16-row exception. Accept only the complete before or complete after state.
  async function stage() {
    const fields = {};
    const tables = await shape(db, fields);
    assert.equal(
      sha(JSON.stringify(await readHistory("__drizzle_migrations"))),
      anchor,
      "unknown ledger"
    );
    const done = Object.hasOwn(tables, sidecar);
    if (done) {
      const [definition] = (
        await db.query("SHOW CREATE TABLE __studio_additions")
      )[0];
      const ddl = definition["Create Table"]
        .replace(/ AUTO_INCREMENT=\d+\b/g, "")
        .replace(
          "CREATE TABLE `__studio_additions`",
          "CREATE TABLE `__drizzle_migrations`"
        );
      assert.equal(sha(ddl), legacy.__drizzle_migrations);
      assert.deepEqual(await readHistory(sidecar), suffix, "incomplete suffix");
      delete tables[sidecar];
    }
    const expected = done ? final : legacy;
    for (const t of ["appointments", "business_settings"]) {
      assert.deepEqual(
        fields[t],
        (done ? finalFields : manifest.legacyFields)[t],
        "changed definition"
      );
      tables[t] = expected[t];
    }
    assert.deepEqual(tables, expected, "unexpected schema");
    await checkLinks(db);
    return done;
  }
  const config = { migrationsFolder: temp, migrationsTable: sidecar };
  await writeFile(
    join(temp, "meta/_journal.json"),
    JSON.stringify({ ...journal, entries: journal.entries.slice(18) })
  );
  assert.deepEqual(
    readMigrationFiles(config).map(m => [m.folderMillis, m.hash]),
    suffix
  );
  assert.equal(manifest.fingerprint, sha(JSON.stringify(versions)));
  assert.equal(suffix.length, 10);
  async function rehearse() {
    if (await stage()) return "already complete";
    assert.equal((await db.query("SELECT DATABASE() AS n"))[0][0].n, target);
    assert.deepEqual(await snapshot(db, legacy), before);
    await migrate(drizzle(db), config);
    assert.equal(await stage(), true);
    return "applied";
  }
  assert.equal(await rehearse(), "applied");
  const after = await snapshot(db, { ...final, [sidecar]: true });
  preserved(before, after);
  checkDefaults(before, after);
  assert.equal(await rehearse(), "already complete");
  await assert.rejects(
    prepare(db, manifest, () => {}),
    /history diverges/
  );
  accountChecks();
  assert.deepEqual(await snapshot(db, { ...final, [sidecar]: true }), after);
  console.log(
    "PASS isolated 0018–0027 journal, preserved all",
    Object.keys(before).length,
    "original tables, guards, credits, visits, identities, no outbound, repeat unchanged and launch still denied"
  );

  for (const invalid of [
    "INSERT INTO business_settings (businessName) VALUES ('Duplicate')",
    "UPDATE users SET clientId=2 WHERE openId='google_first'",
    "UPDATE appointments SET clientPackageId=2 WHERE id=1",
    "UPDATE client_packages SET sessionsUsed=7 WHERE id=1",
    "UPDATE client_packages_legacy SET sessionsRemaining=-1 WHERE id=1",
  ]) {
    await db.beginTransaction();
    try {
      await db.query(invalid);
      await assert.rejects(stage(), /review fixture links and credits/);
    } finally {
      await db.rollback();
    }
  }
  assert.deepEqual(await snapshot(db, { ...final, [sidecar]: true }), after);
  console.log(
    "PASS ambiguous settings, wrong identity and visit links, invalid current and legacy balances flagged for review"
  );

  await twin();
  for (const sql of [
    "INSERT INTO business_settings (businessName) VALUES ('Duplicate')",
    "UPDATE users SET clientId=2 WHERE openId='google_first'",
    "UPDATE appointments SET clientPackageId=2 WHERE id=1",
    "UPDATE invoices SET appointmentId=5 WHERE id=1",
    "UPDATE client_packages SET sessionsUsed=7 WHERE id=1",
    "UPDATE client_packages_legacy SET sessionsRemaining=-1 WHERE id=1",
  ])
    await db.query(sql);
  const flagged = await audit(true);
  assert.equal(flagged.needsReview, true);
  assert.deepEqual(flagged.counts, {
    ...proof.counts,
    settings: 2,
    zelle: 1,
    identityReview: 1,
    visitReview: 1,
    invoiceReview: 1,
    creditReview: 1,
    oldCreditReview: 1,
  });
  console.log(
    "PASS aggregate probe flags ambiguous settings, identity, visit, invoice and both credit faults"
  );
  const other = history.map(([ts, h], i) =>
    i === 1 ? [ts, sha("different synthetic row")] : [ts, h]
  );
  await twin(other);
  const lookalike = await dryRun(db);
  assert.deepEqual(lookalike.sqlMatches, indices);
  assert.deepEqual(lookalike.timeMatches, indices);
  assert.notEqual(lookalike.ledger, anchor);
  await assert.rejects(audit(false), error => error.constructor === Error);
  await assert.rejects(rehearse(), /unknown ledger/);
  await twin();
  await db.query(
    "ALTER TABLE business_settings MODIFY paymentMode enum('stripe','zelle') DEFAULT 'stripe' NOT NULL"
  );
  await assert.rejects(audit(false), error => error.constructor === Error);
  const drift = await dryRun(db);
  assert(
    drift.changes.some(
      c => c.t === "business_settings" && c.changed.includes("paymentMode")
    )
  );
  await assert.rejects(rehearse(), /changed definition/);
  await twin();
  await db.query(
    "ALTER TABLE appointments ADD packageSessionReturnedAt timestamp"
  );
  await assert.rejects(rehearse(), /changed definition/);
  await twin();
  await db.query("CREATE TABLE __studio_additions LIKE __drizzle_migrations");
  await db.query("INSERT INTO __studio_additions (created_at,hash) VALUES ?", [
    suffix.slice(0, 1),
  ]);
  await assert.rejects(rehearse(), /incomplete suffix/);
  console.log(
    "PASS identical indices with different unknown hash, changed default, partial DDL and incomplete independent journal refused"
  );
  for (const [change, expected] of [
    ["ALTER TABLE appointments ADD homework text", /schema diverges/],
    ["CREATE TABLE __synthetic_review_guard (marker int)", /review marker/],
  ]) {
    await create();
    await apply(17);
    await db.query(change);
    await assert.rejects(
      prepare(db, manifest, () => {}),
      expected
    );
    assert.equal(
      (await db.query("SELECT count(*) AS n FROM __drizzle_migrations"))[0][0]
        .n,
      17
    );
  }
  console.log("PASS partial DDL and review marker stopped");
} finally {
  await db.end();
}
