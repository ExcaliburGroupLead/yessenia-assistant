import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "vitest";
import { journal } from "../../scripts/sms-recovery.mjs";

const original = {
  inbox_guard: { 1: { version: 1, binding: "synthetic" } },
  sms_receipts: { sms1: { messageKey: "sms1", proof: "one" } },
  sms_inquiries: {
    sms1: { messageKey: "sms1", senderKey: "shared", sealed: "fixture" },
  },
  sms_removed: {},
  sms_opt_out: {},
};
const remove = { kind: "remove", ref: "sms1" };
const deleted = {
  ...original,
  sms_inquiries: {},
  sms_removed: { sms1: { messageKey: "sms1", removedAt: "test" } },
};
const stop = { kind: "stop", ref: "sms2", proof: "two", sender: "shared" };
const stopped = {
  ...deleted,
  sms_receipts: {
    ...deleted.sms_receipts,
    sms2: { messageKey: "sms2", proof: "two" },
  },
  sms_opt_out: { shared: { senderKey: "shared", stoppedAt: "test" } },
};

function setup(cleanup: (callback: () => void) => void) {
  const dir = mkdtempSync(join(tmpdir(), "synthetic-inbox-"));
  const config = {
    archive: join(dir, "journal"),
    witness: join(dir, "witness"),
    archiveKey: randomBytes(32),
    witnessKey: randomBytes(32),
  };
  let store = journal(config, original);
  cleanup(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    get store() {
      return store;
    },
    restart() {
      store.close();
      store = journal(config);
    },
    config,
  };
}

test("an unconfirmed removal locks recovery until the same operation proves its tombstone", ({
  onTestFinished,
}) => {
  const fixture = setup(onTestFinished);
  fixture.store.begin(remove, original);
  fixture.restart();
  const { store } = fixture;
  expect(() => store.recover()).toThrow();
  expect(() => store.snapshot(original)).toThrow();
  expect(() => store.begin(stop, original)).toThrow();
  expect(() =>
    store.finish(remove, true, { ...original, sms_inquiries: {} })
  ).toThrow();
  expect(() => store.recover()).toThrow();
  store.begin(remove, deleted);
  store.finish(remove, true, deleted);
  store.begin(remove, deleted);
  store.finish(remove, true, deleted);
  expect(store.recover()).toEqual({ state: deleted, sequence: 1 });
});

test("a partial STOP, extra SQL mutations or rolled back files cannot produce an acknowledgment", ({
  onTestFinished,
}) => {
  const { store, config } = setup(onTestFinished);
  const old = config.archive + ".old";
  store.begin(remove, original);
  store.finish(remove, true, deleted);
  store.snapshot(deleted);
  copyFileSync(config.archive, old);
  store.begin(stop, deleted);
  expect(() =>
    store.finish(stop, "accepted", { ...stopped, sms_opt_out: {} })
  ).toThrow();
  expect(() =>
    store.finish(stop, "accepted", {
      ...stopped,
      sms_inquiries: original.sms_inquiries,
    })
  ).toThrow();
  store.finish(stop, "accepted", stopped);
  store.begin(stop, stopped);
  store.finish(stop, "accepted", stopped);
  expect(store.recover()).toEqual({ state: stopped, sequence: 3 });
  expect(() => journal({ ...config, archive: old })).toThrow();
  expect(() => journal({ ...config, witnessKey: config.archiveKey })).toThrow();
});

test("a stale source cannot start new work or roll the archive back during retry", ({
  onTestFinished,
}) => {
  const { store } = setup(onTestFinished);
  store.begin(remove, original);
  store.finish(remove, true, deleted);
  expect(() => store.begin(stop, original)).toThrow();
  expect(store.recover().state).toEqual(deleted);
  store.begin(stop, deleted);
  expect(() => store.begin(stop, original)).toThrow();
  expect(() => store.recover()).toThrow();
  store.begin(stop, stopped);
  store.finish(stop, "accepted", stopped);
  expect(store.recover().state).toEqual(stopped);
});
