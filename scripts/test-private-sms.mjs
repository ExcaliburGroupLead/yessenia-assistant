// Loopback-only integration with disposable MySQL instances. Only the test
// supervisor provisions fixtures. The archive process has no provider access.
import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  openSync,
  closeSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { createServer, request } from "node:http";
import express from "express";
import twilio from "twilio";
import mysql from "mysql2/promise";
import { retainedInbox } from "../server/inbox/store.ts";
import { serialRecoveryGate } from "../server/inbox/durability.ts";
import { signedSmsWebhook } from "../server/trial/inboundSms.ts";
import { privateWorker } from "./sms-private-worker.mjs";
import { exerciseServices } from "./test-sms-services.mjs";
import { provision, schema } from "./retained-sms-fixture.mjs";

assert(
  !process.env.DOCKER_HOST &&
    !process.env.DATABASE_URL &&
    !process.env.RAILWAY_PROJECT_ID &&
    process.env.NODE_ENV !== "production"
);
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.match(
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
  /^unix:\/\//
);
const temp = mkdtempSync(join(tmpdir(), "sms-synthetic-"));
const containers = new Set();
const secret = () => randomBytes(32).toString("hex");
const files = { archive: join(temp, "archive"), witness: join(temp, "head") };
const keyFiles = {};
for (const name of ["archiveKey", "witnessKey", "anchorKey"]) {
  keyFiles[name] = join(temp, name);
  writeFileSync(keyFiles[name], randomBytes(32), { mode: 0o600 });
}
const ddl = name =>
  readFileSync(
    new URL("../server/inbox/" + name + ".sql", import.meta.url),
    "utf8"
  );
const fixtureTime = Date.UTC(2030, 0, 1) / 1000;
const month = 30 * 86400;
const line = "+12025550100";
const from = "+12025550191";
const tables = [
  "inbox_guard",
  "sms_receipts",
  "sms_opt_out",
  "sms_inquiries",
  "sms_removed",
];
const options = {
  dateStrings: true,
  bigNumberStrings: true,
  supportBigNumbers: true,
};
function destroy(id) {
  assert(containers.has(id));
  docker("rm", "-f", id);
  assert.equal(docker("ps", "-aq", "--filter", "id=" + id), "");
  containers.delete(id);
}
async function create() {
  const id = docker(
    "run",
    "--rm",
    "-d",
    "--tmpfs",
    "/var/lib/mysql:rw,nosuid",
    "-p",
    "127.0.0.1::3306",
    "-e",
    "MYSQL_ALLOW_EMPTY_PASSWORD=yes",
    "--pull=never",
    "mysql:9",
    "--event-scheduler=OFF"
  );
  assert.match(id, /^[a-f0-9]{64}$/);
  containers.add(id);
  const [binding] = JSON.parse(
    docker(
      "inspect",
      "--format",
      '{{json (index .NetworkSettings.Ports "3306/tcp")}}',
      id
    )
  );
  assert.equal(binding.HostIp, "127.0.0.1");
  const local = { host: "127.0.0.1", port: Number(binding.HostPort) };
  for (let attempt = 0; attempt < 120; attempt++) {
    let sql;
    try {
      sql = await mysql.createConnection({
        ...local,
        user: "root",
        ...options,
      });
    } catch {
      await delay(250);
      continue;
    }
    const [[{ Value: serverPublicKey }]] = await sql.query(
      "SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key'"
    );
    assert(serverPublicKey);
    const role = async (user, database, grants) => {
      const password = secret();
      await sql.query("CREATE USER ?@'%' IDENTIFIED BY ?", [user, password]);
      for (const rule of grants)
        await sql.query("GRANT " + rule + " TO ?@'%' ", [user]);
      return { ...local, user, database, password, serverPublicKey };
    };
    return { id, sql, role, local, serverPublicKey };
  }
  throw Error("Local MySQL readiness timeout");
}
const connect = config => mysql.createConnection({ ...config, ...options });
const count = async (db, table) =>
  Number((await db.query("SELECT COUNT(*) AS n FROM " + table))[0][0].n);
const clock = (db, time) => db.query("SET timestamp=" + time);
const dateForNext = (db, time) =>
  db.query("SET GLOBAL init_connect=? ", ["SET timestamp=" + time]);
const proc = "EXECUTE ON PROCEDURE yessie_sms_v1.expire_sms";
const forbidden = async (db, commands) => {
  for (const cmd of commands)
    await assert.rejects(db.query(cmd), e =>
      [
        "ER_TABLEACCESS_DENIED_ERROR",
        "ER_DBACCESS_DENIED_ERROR",
        "ER_PROCACCESS_DENIED_ERROR",
      ].includes(e.code)
    );
};
let child, server, db, rx, review, source, authority, target, restoreWorker;
let setup;
async function start(initialize = false, config = setup, refused = false) {
  const path = join(temp, "bootstrap");
  writeFileSync(path, JSON.stringify({ ...config, initialize }), {
    mode: 0o600,
  });
  const fd = openSync(path, "r");
  const processWorker = fork(
    new URL("./sms-worker-process.mjs", import.meta.url),
    [],
    {
      env: {},
      execArgv: [],
      stdio: ["ignore", "pipe", "pipe", "ipc", fd],
    }
  );
  closeSync(fd);
  rmSync(path);
  let output = "";
  for (const stream of [processWorker.stdout, processWorker.stderr])
    stream.on("data", chunk => {
      output += chunk;
    });
  const exited = once(processWorker, "close");
  const ready = await Promise.race([
    exited.then(() => false),
    once(processWorker, "message").then(([response]) => response.ready),
  ]);
  assert(!output.includes("fictional body"));
  assert(!output.includes(setup.anchor.password));
  if (refused) {
    if (ready) processWorker.kill("SIGKILL");
    assert.equal(ready, false);
    return;
  }
  assert.equal(ready, true, "private startup");
  child = { proc: processWorker, exited };
}
async function stop() {
  if (!child) return;
  child.proc.kill("SIGKILL");
  await child.exited;
  child = null;
}
async function send(packet) {
  const id = randomUUID();
  const proc = child.proc;
  const response = once(proc, "message", { signal: AbortSignal.timeout(5000) });
  proc.send({ id, ...packet });
  const [reply] = await response;
  assert.deepEqual(Object.keys(reply).sort(), ["id", "ok"]);
  assert.equal(id, reply.id);
  if (!reply.ok) throw Error("Private gate unavailable");
}
let interrupt;
const gate = serialRecoveryGate(async (operation, change, result) => {
  if (operation === "finish" && interrupt === "afterSQL") {
    interrupt = undefined;
    await stop();
    throw Error("lost worker");
  }
  await send({ operation, change, result });
  if (operation === "finish" && interrupt === "afterConfirmation") {
    interrupt = undefined;
    throw Error("lost response");
  }
});
const url = "https://localhost:8443/api/webhooks/twilio/inbound";
const token = secret();
const account = "AC" + "0".repeat(32);
const sid = () => "SM" + randomBytes(16).toString("hex");
const fields = body => ({
  AccountSid: account,
  MessageSid: sid(),
  From: from,
  To: line,
  NumMedia: "0",
  Body: body,
});
function deliver(form, status = 200) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: server.address().port,
        path: new URL(url).pathname,
        method: "POST",
        headers: {
          Host: new URL(url).host,
          "X-Forwarded-Proto": "https",
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": twilio.getExpectedTwilioSignature(
            token,
            url,
            form
          ),
        },
      },
      res => {
        let body = "";
        res.on("data", b => (body += b));
        res.on("end", () => {
          try {
            assert.equal(res.statusCode, status);
            assert.equal(body, status === 200 ? "<Response></Response>" : "");
            resolve();
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on("error", reject);
    req.end(new URLSearchParams(form).toString());
  });
}
const save = () => {
  const old = {};
  for (const [k, path] of Object.entries(files)) {
    old[k] = path + "-old";
    copyFileSync(path, old[k]);
  }
  return old;
};
try {
  [source, authority] = await Promise.all([create(), create()]);
  const ledger = authority.sql;
  await ledger.query("CREATE DATABASE inbox_authority");
  await ledger.query("USE inbox_authority");
  await ledger.query(ddl("sequence"));
  const anchor = await authority.role("custody", "inbox_authority", [
    "SELECT,INSERT ON inbox_authority.sms_sequence",
  ]);
  const restricted = await connect(anchor);
  await forbidden(restricted, [
    "DELETE FROM sms_sequence WHERE 0",
    "UPDATE sms_sequence SET tip=tip WHERE 0",
    "DROP TABLE sms_sequence",
    "CREATE TABLE scratch (i INT)",
  ]);
  await restricted.end();
  await source.sql.query("CREATE DATABASE yessie_owner_trial_v1");
  await source.sql.query(
    "CREATE TABLE yessie_owner_trial_v1.studio_trial_guard (version INT PRIMARY KEY)"
  );
  await source.sql.query(
    "INSERT INTO yessie_owner_trial_v1.studio_trial_guard VALUES(1)"
  );
  db = await provision(String(source.local.port), line);
  await source.sql.query("USE yessie_sms_v1");
  const name = "yessie_sms_v1";
  await source.role("sms_expiry_definer", name, [
    "SELECT, DELETE ON yessie_sms_v1.sms_inquiries",
    "INSERT ON yessie_sms_v1.sms_removed",
  ]);
  await source.sql.query("ALTER USER 'sms_expiry_definer'@'%' ACCOUNT LOCK");
  await source.sql.query(
    ddl("expiry").replace(
      "CREATE PROCEDURE",
      "CREATE DEFINER='sms_expiry_definer'@'%' PROCEDURE"
    )
  );
  const expiry = await source.role("sms_expirer", name, [proc]);
  const reader = await source.role(
    "sms_audit",
    name,
    tables.map(t => "SELECT ON yessie_sms_v1." + t)
  );
  const check = await connect(expiry);
  await forbidden(check, [
    "SELECT * FROM sms_inquiries",
    "DELETE FROM sms_inquiries WHERE 0",
    "INSERT INTO sms_removed (messageKey) VALUES (0)",
  ]);
  await check.end();
  const expectedBinding = db.expectedBinding;
  setup = { files, keyFiles, expectedBinding, reader, expiry, anchor };
  await dateForNext(source.sql, fixtureTime);
  const pool = uri =>
    mysql.createPool({
      uri,
      serverPublicKey: source.serverPublicKey,
      connectionLimit: 1,
    });
  rx = pool(db.options.SMS_INBOX_WRITER_URL);
  review = pool(db.options.SMS_INBOX_OWNER_URL);
  const master = Buffer.from(db.options.SMS_INBOX_MASTER_KEY, "hex");
  const text = fields("fictional body");
  await exerciseServices({
    temp,
    setup,
    db,
    ledger,
    rows: () => count(source.sql, "sms_receipts"),
    review,
    token,
    form: text,
  });
  await start();
  await start(false, setup, true); // second worker cannot acquire the lease
  for (const operation of [
    "reset",
    "restore",
    "delete",
    "sweep",
    "snapshot",
    "export",
    "sql",
  ])
    await assert.rejects(send({ operation }));
  await assert.rejects(
    send({
      operation: "begin",
      change: { kind: "remove", ref: secret(), expired: true },
    })
  );
  const inbox = retainedInbox({ rx, review }, master, line, gate);
  const app = express();
  app.set("trust proxy", "loopback");
  signedSmsWebhook(
    { origin: new URL(url).origin, line, account, token, synthetic: true },
    inbox.receive
  )(app);
  server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  console.log(
    "PASS scoped grants, expiry-only procedure, private IPC and second writer denial"
  );
  const stopForm = fields("STOP");
  const fresh = fields("fictional survivor");
  const aged = fields("fictional aged");
  const deny = () =>
    ledger.query(
      "CREATE TRIGGER fault BEFORE INSERT ON sms_sequence FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='blocked'"
    );
  const allow = () => ledger.query("DROP TRIGGER fault");
  await deny();
  await deliver(text, 503);
  assert.equal(await count(source.sql, "sms_receipts"), 1);
  assert.equal(await count(source.sql, "sms_opt_out"), 0);
  await allow();
  await Promise.all([deliver(text), deliver(text)]);
  assert.equal(await count(source.sql, "sms_receipts"), 1);
  const first = (await inbox.page()).items[0];
  assert.equal(first.body, text.Body);
  await stop();
  const old = save();
  await start();
  interrupt = "afterSQL";
  await deliver(stopForm, 503);
  assert.equal(await count(source.sql, "sms_opt_out"), 1);
  await start();
  await assert.rejects(inbox.page());
  await deliver(aged, 503);
  interrupt = "afterConfirmation";
  await deliver(stopForm, 503);
  await stop();
  await start();
  await Promise.all([deliver(stopForm), deliver(stopForm)]);
  assert.equal(await count(source.sql, "sms_opt_out"), 1);
  assert(await inbox.suppressed(from));
  assert(!(await inbox.suppressed("+12025550192")));
  await deliver({ ...stopForm, Body: "changed" }, 409);
  console.log(
    "PASS durable-before-ack, concurrent duplicate, process kill after SQL, lost response, exact STOP replay"
  );
  assert.equal(await inbox.remove(first.ref), true);
  await deliver(text);
  assert.deepEqual((await inbox.page()).items, []);
  // A remote append fails on the final confirmation, after SQL and
  // local fsync. No ACK. Reopen the local outbox and retry the same SID.
  const blocked = 2 + (await count(ledger, "sms_sequence"));
  await ledger.query(
    "CREATE TRIGGER fault BEFORE INSERT ON sms_sequence FOR EACH ROW BEGIN IF NEW.revision=" +
      blocked +
      " THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='blocked'; END IF; END"
  );
  await deliver(aged, 503);
  assert.equal(await count(source.sql, "sms_receipts"), 3);
  await deliver(aged, 503);
  await stop();
  await allow();
  await start();
  await deliver(aged);
  assert.equal(await count(source.sql, "sms_receipts"), 3);
  console.log(
    "PASS failed final checkpoint and duplicate both 503, confirmed once across restart"
  );
  await clock(rx, fixtureTime + 1);
  await deliver(fresh);
  const survivor = fields("fictional future canary");
  await clock(rx, fixtureTime + 2);
  await deliver(survivor);
  await clock(review, fixtureTime + month - 1 + ".999999");
  assert.equal((await inbox.page()).items.length, 3);
  await clock(review, fixtureTime + month);
  assert.deepEqual(
    (await inbox.page()).items.map(item => item.body),
    [survivor.Body, fresh.Body]
  );
  await stop();
  await start(false, { ...setup, files: old }, true);
  await start(
    false,
    { ...setup, keyFiles: { ...keyFiles, anchorKey: keyFiles.archiveKey } },
    true
  );
  chmodSync(keyFiles.witnessKey, 0o644);
  await start(false, setup, true);
  chmodSync(keyFiles.witnessKey, 0o600);
  await dateForNext(source.sql, fixtureTime + month - 1 + ".999999");
  await start();
  assert.equal(await count(source.sql, "sms_inquiries"), 3);
  await stop();
  await dateForNext(source.sql, fixtureTime + month);
  // A missing definer privilege interrupts maintenance. It may retry
  // only its own pending operation, even on a cold start.
  await start(false, setup, true);
  assert.equal(await count(source.sql, "sms_inquiries"), 3);
  await source.sql.query(
    "GRANT EXECUTE ON PROCEDURE yessie_sms_v1.expire_sms TO 'sms_expiry_definer'@'%'"
  );
  await start();
  assert.equal(await count(source.sql, "sms_inquiries"), 2);
  assert.equal(await count(source.sql, "sms_removed"), 2);
  await deliver(aged);
  assert.equal(await count(source.sql, "sms_inquiries"), 2);
  await stop();
  const archive = new DatabaseSync(files.archive, { readOnly: true });
  assert.equal(archive.prepare("SELECT count(*) n FROM frames").get().n, 1);
  archive.close();
  assert(!readFileSync(files.archive).includes(text.Body));
  console.log(
    "PASS paired rollback and key refusal, immediate removal compaction and exact 30-day SQL cutoff to the microsecond"
  );
  await Promise.all([source.sql.end(), rx.end(), review.end(), db.close()]);
  destroy(source.id);
  target = await create();
  await target.sql.query("CREATE DATABASE yessie_sms_v1");
  await target.sql.query("USE yessie_sms_v1");
  for (const statement of schema.trim().split(";"))
    if (statement.trim()) await target.sql.query(statement);
  const importer = await target.role(
    "sms_import",
    name,
    tables.map(t => "SELECT, INSERT ON yessie_sms_v1." + t)
  );
  const offline = async paths =>
    privateWorker({
      files: paths,
      keyFiles,
      expectedBinding,
      anchor: await connect(anchor),
    });
  await assert.rejects(offline(old));
  restoreWorker = await offline(files);
  const connection = await connect(importer);
  // A third text expires during downtime. A failed target import
  // must preserve the new tombstone even if the next clock is earlier.
  await clock(connection, fixtureTime + month + 1);
  await target.sql.query(
    "CREATE TRIGGER fail_target BEFORE INSERT ON sms_removed FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='blocked'"
  );
  await assert.rejects(restoreWorker.restore(connection));
  assert.equal(await count(connection, "sms_receipts"), 0);
  await target.sql.query("DROP TRIGGER fail_target");
  await restoreWorker.close();
  restoreWorker = await offline(files);
  await clock(connection, fixtureTime + month);
  await restoreWorker.restore(connection);
  await assert.rejects(restoreWorker.restore(connection));
  assert.equal(await count(connection, "sms_receipts"), 5);
  assert.equal(await count(connection, "sms_inquiries"), 1);
  assert.equal(await count(connection, "sms_removed"), 3);
  assert.equal(await count(connection, "sms_opt_out"), 1);
  const offlineInbox = retainedInbox({ review: connection }, master, line, {
    read: select => select(),
    write: () => assert.fail("offline verifier cannot mutate"),
  });
  const visible = (await offlineInbox.page()).items;
  assert.deepEqual(
    visible.map(item => item.body),
    [survivor.Body]
  );
  assert.equal(visible[0].stopped, true);
  await connection.end();
  await restoreWorker.close();
  restoreWorker = undefined;
  await target.sql.end();
  destroy(target.id);
  console.log(
    "PASS source destroyed, separate restricted restore, stale file pair blocked after source loss, 5 receipts, 1 readable survivor, 3 removals, 1 suppression"
  );
} catch (error) {
  // Raw MySQL errors can contain bound values. Print only fixture frames.
  console.error(
    "Private rehearsal failed",
    String(error.stack).match(
      /(?:test-private-sms|test-sms-services|sms-private-worker|sms-recovery)\.mjs:\d+/g
    )
  );
  process.exitCode = 1;
} finally {
  await stop();
  server?.close();
  await restoreWorker?.close();
  await Promise.allSettled([
    rx?.end(),
    review?.end(),
    db?.close(),
    source?.sql.end(),
    authority?.sql.end(),
    target?.sql.end(),
  ]);
  for (const id of containers) destroy(id);
  rmSync(temp, { recursive: true, force: true });
}
