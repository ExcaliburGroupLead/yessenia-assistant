// No provider or hosted connections. Only the synthetic supervisor owns
// the archive and witness. The app child receives neither path nor key.
import assert from "node:assert/strict";
import { createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  copyFileSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { journal, snapshot, restore } from "./sms-recovery.mjs";
import { schema } from "./retained-sms-fixture.mjs";

export async function supervisor(db) {
  const dir = mkdtempSync("dist/inbox-drill-");
  const vault = join(dir, "archive");
  const guard = join(dir, "guard");
  mkdirSync(vault, { mode: 0o700 });
  mkdirSync(guard, { mode: 0o700 });
  const files = {
    archive: join(vault, "frames"),
    witness: join(guard, "head"),
    archiveKey: randomBytes(32),
    witnessKey: randomBytes(32),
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
        store.begin(change);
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
  return async target => {
    let store;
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
      await target.query("CREATE DATABASE isolated_restore");
      await target.query("USE isolated_restore");
      for (const statement of schema.trim().split(";"))
        if (statement.trim()) await target.query(statement);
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
      await target.query(
        "CREATE TRIGGER restore_fault BEFORE INSERT ON sms_removed FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fault'"
      );
      await assert.rejects(restore(target, store, policy));
      assert(
        Object.values(await snapshot(target)).every(
          rows => !Object.keys(rows).length
        )
      );
      await target.query("DROP TRIGGER restore_fault");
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
      store?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
