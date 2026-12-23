// No provider or hosted connections. Only the synthetic supervisor owns
// the archive and witness. The app child receives neither path nor key.
import assert from "node:assert/strict";
import {
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  copyFileSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { journal, snapshot, restore } from "./sms-recovery.mjs";
import { schema } from "./retained-sms-fixture.mjs";

import {
  canary,
  importFixture,
  publishFixture,
} from "./sms-drill-transfer.mjs";

export async function supervisor(db, fixture) {
  const dir = mkdtempSync("dist/inbox-drill-");
  const vault = join(dir, "archive");
  const guard = join(dir, "guard");
  mkdirSync(vault, { mode: 0o700 });
  mkdirSync(guard, { mode: 0o700 });
  const files = {
    archive: join(vault, "frames"),
    witness: join(guard, "head"),
    archiveKey: fixture?.archiveKey ?? randomBytes(32),
    witnessKey: fixture?.witnessKey ?? randomBytes(32),
  };
  const read = () => snapshot(db.archiveReader);
  let store = journal(files, await read());
  let failure;
  return {
    restart() {
      store.close();
      store = journal(files);
    },
    fault(where) {
      failure = where;
    },
    blockArchive(blocked) {
      const db = new DatabaseSync(files.archive);
      try {
        db.exec(
          blocked
            ? "CREATE TRIGGER block_frame BEFORE INSERT ON frames BEGIN SELECT RAISE(ABORT,'fixture'); END"
            : "DROP TRIGGER block_frame"
        );
      } finally {
        db.close();
      }
    },
    sequence() {
      return store.recover().sequence;
    },
    async base() {
      store.snapshot(await read());
      copyFileSync(files.archive, join(dir, "old"));
    },
    async request({ operation, change, result }) {
      if (operation === "check")
        return isDeepStrictEqual(store.recover().state, await read());
      if (operation === "begin") {
        store.begin(change, await read());
        return true;
      }
      if (operation !== "finish") return false;
      if (failure === "afterSQL") {
        failure = undefined;
        return false;
      }
      store.finish(change, result, await read());
      if (failure === "afterArchive") {
        failure = undefined;
        return false;
      }
      return true;
    },
    async seal(canary, removed) {
      assert(isDeepStrictEqual(store.recover().state, await read()));
      store.close();
      assert(!readFileSync(files.archive).includes(canary));
      if (fixture) {
        return () => {
          try {
            publishFixture(files, fixture, removed);
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        };
      }
      return independentRecovery(
        files,
        dir,
        db.expectedBinding,
        db.options.SMS_INBOX_MASTER_KEY,
        canary,
        removed
      );
    },
    discard() {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

// The restore job only has the two synthetic outputs. No connection or
// generated SQL identity is transferred from the first runner.
export async function restoreHandoff(bootstrap, port) {
  const dir = mkdtempSync("dist/inbox-restore-");
  try {
    const archive = join(dir, "frames"),
      witness = join(dir, "head");
    const { archiveKey, witnessKey, master, removed } = importFixture(
      archive,
      witness
    );
    const binding = createHmac("sha256", Buffer.from(master, "hex"))
      .update("studio-inbox-v1/+12025550100")
      .digest("hex");
    const files = { archive, witness, archiveKey, witnessKey };
    // Reconstruct the stale-snapshot negative control without uploading an
    // old copy. The first encrypted frame contains the last full snapshot.
    const old = join(dir, "old");
    copyFileSync(archive, old);
    const db = new DatabaseSync(old);
    try {
      db.exec("DELETE FROM frames WHERE seq > (SELECT min(seq) FROM frames)");
    } finally {
      db.close();
    }
    await independentRecovery(
      files,
      dir,
      binding,
      master,
      canary,
      removed
    )(bootstrap, port);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function negativeChecks(files, dir) {
  function refused(change) {
    assert.throws(() => journal({ ...files, ...change }));
  }
  refused({ archiveKey: randomBytes(32) });
  refused({ witnessKey: randomBytes(32) });
  refused({ archive: join(dir, "old") });
  refused({ witness: join(dir, "missing") });
  for (const [key, sql] of [
    ["archive", "DELETE FROM frames WHERE seq=(SELECT min(seq)+1 FROM frames)"],
    ["archive", "DELETE FROM frames WHERE seq=(SELECT max(seq) FROM frames)"],
    [
      "archive",
      "UPDATE frames SET bytes=zeroblob(length(bytes)) WHERE seq=(SELECT max(seq) FROM frames)",
    ],
    ["witness", "UPDATE head SET seq=seq-1"],
  ]) {
    const file = join(dir, "damaged");
    copyFileSync(files[key], file);
    const damaged = new DatabaseSync(file);
    damaged.exec(sql);
    damaged.close();
    refused({ [key]: file });
  }
}

// Created in a separate scope with only file paths, independent keys and
// expected synthetic canaries. No source connection or rows survive here.
function independentRecovery(
  files,
  dir,
  expectedBinding,
  master,
  canary,
  removed
) {
  return async (bootstrap, port) => {
    let store, target;
    try {
      negativeChecks(files, dir);
      console.log(
        "PASS wrong keys, missing/altered witness, stale snapshot, gap, truncation and corrupted frame refused"
      );
      store = journal(files);
      const { state, sequence } = store.recover();
      assert.equal(Object.keys(state.sms_opt_out).length, 1);
      assert(state.sms_removed[removed] && !state.sms_inquiries[removed]);
      assert.equal(Object.keys(state.sms_inquiries).length, 27);
      assert.equal(Object.keys(state.sms_receipts).length, 31);
      await bootstrap.query("CREATE DATABASE isolated_restore");
      await bootstrap.query("USE isolated_restore");
      for (const statement of schema.trim().split(";"))
        if (statement.trim()) await bootstrap.query(statement);
      const user = "studio_sms_import";
      const password = randomBytes(32).toString("hex");
      await bootstrap.query("CREATE USER ?@'%' IDENTIFIED BY ?", [
        user,
        password,
      ]);
      for (const name of [
        "inbox_guard",
        "sms_receipts",
        "sms_inquiries",
        "sms_removed",
        "sms_opt_out",
      ])
        await bootstrap.query(
          "GRANT SELECT,INSERT ON isolated_restore." + name + " TO ?@'%' ",
          [user]
        );
      const [[{ Value: serverPublicKey }]] = await bootstrap.query(
        "SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key'"
      );
      target = await mysql.createConnection({
        host: "127.0.0.1",
        port: Number(port),
        user,
        password,
        database: "isolated_restore",
        dateStrings: true,
        supportBigNumbers: true,
        bigNumberStrings: true,
        serverPublicKey,
      });
      for (const denied of [
        "DELETE FROM sms_inquiries WHERE 0",
        "CREATE TABLE forbidden(id INT)",
        "SELECT 1 FROM mysql.user WHERE 0",
      ])
        await assert.rejects(target.query(denied), {
          code: "ER_TABLEACCESS_DENIED_ERROR",
        });
      // Choose the exact expiry boundary of the next-oldest synthetic
      // text. No duration becomes a product default.
      const times = Object.values(state.sms_inquiries)
        .map(row => Date.parse(row.receivedAt.replace(" ", "T") + "Z"))
        .sort((a, b) => b - a);
      assert(times[0] > times[1]);
      const policy = {
        now: times[0] + 1000,
        contentMs: times[0] + 1000 - times[1],
        expectedBinding,
      };
      await assert.rejects(
        restore(target, store, { ...policy, contentMs: undefined })
      );
      await assert.rejects(
        restore(target, store, { ...policy, expectedBinding: "wrong" })
      );
      await bootstrap.query(
        "CREATE TRIGGER restore_fault BEFORE INSERT ON sms_removed FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fault'"
      );
      await assert.rejects(restore(target, store, policy));
      assert(
        Object.values(await snapshot(target)).every(
          rows => !Object.keys(rows).length
        )
      );
      await bootstrap.query("DROP TRIGGER restore_fault");
      store.close();
      store = journal(files);
      assert.equal(store.recover().sequence, sequence + 26);
      // A longer age limit on a second restoration must not revive texts.
      await restore(target, store, {
        ...policy,
        contentMs: policy.contentMs * 10,
      });
      await assert.rejects(restore(target, store, policy));
      const saved = await snapshot(target);
      assert(isDeepStrictEqual(saved, store.recover().state));
      assert(isDeepStrictEqual(saved.sms_opt_out, state.sms_opt_out));
      assert(isDeepStrictEqual(saved.sms_receipts, state.sms_receipts));
      assert.equal(Object.keys(saved.sms_removed).length, 27);
      assert.equal(Object.keys(saved.sms_inquiries).length, 1);
      const [last] = Object.values(saved.sms_inquiries);
      assert(saved.sms_opt_out[last.senderKey]);
      const bytes = Buffer.from(last.sealed, "hex");
      const key = hkdfSync(
        "sha256",
        Buffer.from(master, "hex"),
        "+12025550100",
        "inbox-content-v1",
        32
      );
      const cipher = createDecipheriv(
        "aes-256-gcm",
        key,
        bytes.subarray(0, 12)
      );
      cipher.setAuthTag(bytes.subarray(12, 28));
      cipher.setAAD(Buffer.from(last.messageKey + last.senderKey, "hex"));
      const clear = Buffer.concat([
        cipher.update(bytes.subarray(28)),
        cipher.final(),
      ]);
      assert(JSON.parse(clear.toString()).body === canary);
      console.log(
        "PASS source container removed, empty second MySQL 9, failed import rolled back, 31 receipts, 1 STOP, 1 deletion + 26 expiries, 1 readable canary"
      );
    } finally {
      await target?.end();
      store?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
