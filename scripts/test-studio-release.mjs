// Only a newly created local, disposable MySQL 9 container is allowed.
import { moduleSource } from "./studio-schema-report.mjs";
import { execFileSync } from "node:child_process";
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
import { shape, fingerprint, prepare } from "../dashboard/schema-check.mjs";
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
  for (let n = 17; n <= 28; n++) {
    await apply(n);
    const details = {};
    const current = await shape(db, details);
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
  await create();
  await apply(18);
  await db.query("DELETE FROM __drizzle_migrations WHERE id>16");
  await db.query(
    "UPDATE __drizzle_migrations SET created_at=created_at+1 WHERE id>1"
  );
  await db.query("ALTER TABLE appointments MODIFY homework text FIRST");
  const diagnostics = [];
  await assert.rejects(
    prepare(db, manifest, s => diagnostics.push(s)),
    /history diverges/
  );
  assert.equal(diagnostics[0].prefix, 1);
  assert.deepEqual(diagnostics[1].normalized, [
    { t: "appointments", changed: [], extra: 0 },
  ]);
  assert.equal(
    (await db.query("SELECT count(*) AS n FROM __drizzle_migrations"))[0][0].n,
    16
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
  await db.query(
    "ALTER TABLE business_settings MODIFY paymentMode enum('stripe','zelle') DEFAULT 'stripe' NOT NULL"
  );
  const drift = await dryRun(db);
  assert(
    drift.changes.some(
      c => c.t === "business_settings" && c.changed.includes("paymentMode")
    )
  );
  console.log(
    "PASS standalone read-only schema report, preserved history and detected default drift"
  );
  console.log(
    "PASS legacy diagnostic reports order-only difference without accepting history"
  );
  for (const [change, expected] of [
    ["ALTER TABLE appointments ADD homework text", /schema diverges/],
    [
      "UPDATE __drizzle_migrations SET hash='fixture' WHERE id=2",
      /history diverges/,
    ],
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
  console.log("PASS partial DDL, wrong journal and review marker stopped");
} finally {
  await db.end();
}
