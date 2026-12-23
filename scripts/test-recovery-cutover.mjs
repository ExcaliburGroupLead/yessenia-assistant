// Synthetic-only proof, never a live backup program. No external target, file,
// credential or archive input. The temporary key dies with this process.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/mysql2/migrator";

const container = "yessenia-recovery-mysql";
const url = "mysql://root@127.0.0.1:3307/";
assert(
  !process.env.DATABASE_URL &&
    !process.env.RAILWAY_PROJECT_ID &&
    !process.env.DOCKER_HOST
);
assert.notEqual(process.env.NODE_ENV, "production");
const inspect = field =>
  JSON.parse(
    execFileSync(
      "docker",
      ["inspect", "--format", "{{json ." + field + "}}", container],
      { encoding: "utf8" }
    )
  );
assert.equal(inspect("Config.Image"), "mysql:9");
assert(inspect("HostConfig.Tmpfs")["/var/lib/mysql"]);
assert.deepEqual(inspect("NetworkSettings.Ports")["3306/tcp"], [
  { HostIp: "127.0.0.1", HostPort: "3307" },
]);
const expected = readMigrationFiles({ migrationsFolder: "./drizzle" }).map(
  m => [m.folderMillis, m.hash]
);
function checkJournal(data, count) {
  assert.equal(data.__drizzle_migrations.length, count);
  assert.deepEqual(
    data.__drizzle_migrations.map(r => [Number(r.created_at), r.hash]),
    expected.slice(0, count)
  );
}
const db = await mysql.createConnection(url);
const rows = async sql => (await db.query(sql))[0];
const prefix = "rehearsal_" + randomBytes(8).toString("hex");
const schema = label => prefix + "_" + label;
const use = async label => db.changeUser({ database: schema(label) });
async function fresh(label) {
  await db.query("CREATE DATABASE " + schema(label));
  await use(label);
  assert.equal((await rows("SHOW TABLES")).length, 0);
}
async function snapshot() {
  const tables = await rows(
    "SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME"
  );
  const contents = {};
  for (const { name, engine } of tables) {
    assert.match(name, /^\w+$/);
    assert.equal(engine, "InnoDB");
    contents[name] = await rows(
      "SELECT * FROM " + mysql.escapeId(name) + " ORDER BY 1"
    );
  }
  return contents;
}
function migrateCopy(label, expectDuplicate = false) {
  const result = spawnSync(process.execPath, ["dist/migrate.js"], {
    encoding: "utf8",
    env: { DATABASE_URL: url + schema(label), TZ: "UTC" },
  });
  if (expectDuplicate) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Duplicate column name 'manualSaleId'/);
  } else assert.equal(result.status, 0, result.stderr);
}

let app;
try {
  assert.equal(
    (await rows("SELECT @@event_scheduler AS scheduler"))[0].scheduler,
    "OFF"
  );
  const journal = JSON.parse(
    await readFile("drizzle/meta/_journal.json", "utf8")
  );
  const baseline = await mkdtemp(join(tmpdir(), "synthetic-0016-"));
  const entries = journal.entries.slice(0, 17);
  await mkdir(join(baseline, "meta"));
  await writeFile(
    join(baseline, "meta/_journal.json"),
    JSON.stringify({ ...journal, entries })
  );
  for (const entry of entries)
    await copyFile(
      "drizzle/" + entry.tag + ".sql",
      join(baseline, entry.tag + ".sql")
    );
  await fresh("original");
  await migrate(drizzle(db), { migrationsFolder: baseline });
  for (const sql of [
    "INSERT INTO clients (name,email) VALUES ('Synthetic','test@example.test')",
    "INSERT INTO clients (name,email) VALUES ('Historical','prior@example.test')",
    "INSERT INTO users (openId,clientId,email) VALUES ('google_synthetic',1,'test@example.test')",
    "INSERT INTO client_notes (clientId,note) VALUES (1,'Synthetic private note')",
    "INSERT INTO packages (name,priceCents,sessionsTotal) VALUES ('Synthetic',50000,6)",
    "INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,sessionsUsed,amountCents) VALUES (1,1,'Synthetic',6,2,50000)",
    "INSERT INTO appointments (clientId,serviceType,startTime,endTime,clientPackageId) VALUES (1,'Synthetic',NOW()+INTERVAL 7 DAY,NOW()+INTERVAL 169 HOUR,1)",
    "INSERT INTO invoices (clientId,appointmentId,invoiceNumber,lineItems,subtotal,total,status) VALUES (1,1,'SYN1',JSON_ARRAY(),40,40,'paid')",
    "INSERT INTO intake_form_templates (name,category,fields) VALUES ('Synthetic waiver','waiver',JSON_ARRAY(JSON_OBJECT('id','signature','type','signature','label','Signature','required',true)))",
    "INSERT INTO intake_submissions (clientId,templateId,responses,signedAt) VALUES (2,1,JSON_OBJECT('signature','Synthetic prior signer'),NOW())",
    "INSERT INTO intake_tokens (clientId,appointmentId,token,expiresAt) VALUES (1,1,'synthetic',NOW()+INTERVAL 1 DAY)",
    "INSERT INTO business_settings (requireIntakeSigned) VALUES (true)",
  ])
    await db.query(sql);
  const before = await snapshot();
  checkJournal(before, 17);
  // Bounded in-memory synthetic dump. Production requires a reviewed streaming
  // archive and independent custody, never this script or this ephemeral key.
  const dump = execFileSync("docker", [
    "exec",
    container,
    "mysqldump",
    "-uroot",
    "--single-transaction",
    "--quick",
    "--no-tablespaces",
    "--set-gtid-purged=OFF",
    "--routines",
    "--events",
    "--triggers",
    "--hex-blob",
    "--skip-add-drop-table",
    "--skip-add-locks",
    "--skip-lock-tables",
    schema("original"),
  ]);
  const key = randomBytes(32),
    nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const archive = Buffer.concat([cipher.update(dump), cipher.final()]);
  dump.fill(0);
  const tag = cipher.getAuthTag();
  function authenticate(data, secret = key) {
    const reader = createDecipheriv("aes-256-gcm", secret, nonce);
    reader.setAuthTag(tag);
    return Buffer.concat([reader.update(data), reader.final()]);
  }
  const bad = Buffer.from(archive);
  bad[0] ^= 1;
  assert.throws(() => authenticate(bad));
  assert.throws(() => authenticate(archive, randomBytes(32)));
  assert.throws(() => authenticate(archive.subarray(0, -1)));
  console.log(
    "PASS authenticated synthetic dump rejects changed bytes, wrong key and truncation before restore"
  );

  async function restore(label) {
    const verified = authenticate(archive);
    try {
      await fresh(label);
      execFileSync(
        "docker",
        ["exec", "-i", container, "mysql", "-uroot", schema(label)],
        { input: verified }
      );
    } finally {
      verified.fill(0);
    }
    assert.deepEqual(await snapshot(), before);
  }
  await restore("partial");
  await db.query("ALTER TABLE client_packages ADD manualSaleId varchar(36)");
  migrateCopy("partial", true);
  assert.equal(
    (await rows("SHOW COLUMNS FROM invoices LIKE 'invoiceDate'")).length,
    1
  );
  assert.equal(
    (await rows("SELECT COUNT(*) n FROM __drizzle_migrations"))[0].n,
    27
  );
  await use("original");
  assert.deepEqual(await snapshot(), before);
  console.log(
    "PASS late 0027 failure leaves earlier DDL committed only on the rejected copy"
  );
  await restore("candidate");
  key.fill(0);
  migrateCopy("candidate");
  const after = await snapshot();
  checkJournal(after, journal.entries.length);
  for (const [name, oldRows] of Object.entries(before)) {
    if (name !== "__drizzle_migrations")
      assert.equal(after[name].length, oldRows.length);
    oldRows.forEach((row, i) => {
      for (const [col, value] of Object.entries(row))
        assert.deepEqual(after[name][i][col], value, name + "." + col);
    });
  }
  assert.equal(after.client_notes[0].sharedWithClient, 0);
  assert.equal(after.clients[0].marketingSmsAt, null);
  assert.equal(after.intake_form_templates[0].recurrence, "once");
  assert.equal(after.intake_submissions[0].appointmentId, null);
  assert.equal(after.business_settings[0].paymentMode, "zelle");
  migrateCopy("candidate");
  assert.deepEqual(await snapshot(), after);
  console.log(
    "PASS clean restore, all original fields and journal preserved, repeat unchanged",
    Object.keys(before).length,
    "to",
    Object.keys(after).length,
    "tables"
  );

  process.env.DATABASE_URL = url + schema("candidate");
  app = await import("../server/db");
  const { submitIntakeAtomically } = await import("../server/intakeSubmission");
  const intake = () =>
    submitIntakeAtomically({
      token: "synthetic",
      templateId: 1,
      responses: { signature: "Synthetic signer" },
    });
  await Promise.all([intake(), intake()]);
  assert.equal(
    (await rows("SELECT * FROM intake_submissions WHERE clientId=1")).length,
    1
  );
  assert.equal(
    (await rows("SELECT status FROM appointments WHERE id=1"))[0].status,
    "confirmed"
  );
  const request = {
    clientId: 1,
    clientPackageId: 1,
    bookingRequestId: randomUUID(),
    startTime: new Date("2037-05-05T15:00Z"),
    endTime: new Date("2037-05-05T16:00Z"),
    serviceType: "Synthetic",
    durationMinutes: 60,
    price: 0,
    status: "scheduled",
  };
  const bookings = await Promise.all([
    app.createAppointmentChecked(request),
    app.createAppointmentChecked(request),
  ]);
  assert.equal(bookings[0].insertId, bookings[1].insertId);
  assert.equal(
    (await rows("SELECT sessionsUsed FROM client_packages"))[0].sessionsUsed,
    3
  );
  assert.equal((await rows("SELECT status FROM invoices"))[0].status, "paid");
  assert.equal((await rows("SELECT * FROM appointments")).length, 2);
  const { createPublicBooking } = await import("../server/publicBooking");
  const guest = {
    requestId: randomUUID(),
    name: "Synthetic guest",
    phone: "+17135550122",
    email: "guest@example.test",
    smsConsent: false,
    serviceType: "Synthetic guest visit",
    durationMinutes: 60,
    price: 95,
    startTime: new Date("2037-05-06T15:00Z"),
    endTime: new Date("2037-05-06T16:00Z"),
  };
  const guestBookings = await Promise.all([
    createPublicBooking(guest),
    createPublicBooking(guest),
  ]);
  assert.equal(
    guestBookings[0].appointment.id,
    guestBookings[1].appointment.id
  );
  assert.equal((await rows("SELECT * FROM public_booking_requests")).length, 1);
  assert.equal((await rows("SELECT * FROM appointments")).length, 3);
  assert.deepEqual(
    await rows("SELECT * FROM intake_submissions WHERE clientId=2"),
    after.intake_submissions
  );
  assert((await rows("SELECT * FROM appointment_outbox")).length > 0);
  assert.equal(
    (await rows("SELECT * FROM appointment_outbox WHERE state <> 'held'"))
      .length,
    0
  );
  await use("original");
  assert.deepEqual(await snapshot(), before);
  console.log(
    "PASS recovered intake, guest and package booking retries commit once, paid status retained and original unchanged"
  );
} finally {
  await db.end();
  if (app) await (await app.getDb())?.$client.end();
}
