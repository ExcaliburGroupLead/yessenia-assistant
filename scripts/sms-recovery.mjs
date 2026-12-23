// Single-writer journal. The private worker also requires the independent
// append-only anchor. The two-file format remains for synthetic CI vectors.
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import {
  tables,
  primary,
  ensure,
  mac,
  binding,
  hash,
  delta,
  apply,
  seal,
  open,
} from "./sms-frames.mjs";
import { existsSync } from "node:fs";

function micros(timestamp) {
  const match = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)(?:\.(\d{1,6}))?$/.exec(
    timestamp
  );
  ensure(match);
  const value =
    Date.parse(match[1].replace(" ", "T") + "Z") * 1000 +
    Number((match[2] ?? "").padEnd(6, "0"));
  ensure(Number.isSafeInteger(value));
  return value;
}

const encode = row =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k,
      Buffer.isBuffer(v) ? v.toString("hex") : v,
    ])
  );
const decode = row =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k,
      ["binding", "messageKey", "senderKey", "sealed", "proof"].includes(k)
        ? Buffer.from(v, "hex")
        : v,
    ])
  );

// mysql2 must use dateStrings and bigNumberStrings. No plaintext sender
// or message can be selected. The stored inquiry is still sealed.
export async function snapshot(conn) {
  const state = {};
  await conn.query("SET SESSION time_zone='+00:00'");
  await conn.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
  try {
    for (const [i, name] of tables.entries()) {
      const [rows] = await conn.query("SELECT * FROM " + name);
      const map = {};
      for (const row of rows) {
        const item = encode(row);
        const ref = item[primary[i]];
        ensure(!Object.hasOwn(map, ref));
        map[ref] = item;
      }
      state[name] = map;
    }
    await conn.commit();
    return state;
  } catch {
    await conn.rollback();
    throw Error("Recovery read failed");
  }
}

// Separate files and keys. SQLite rollback journals (not WAL) make the
// frame and authenticated witness one durable attached-database commit.
// The witness is trusted against rollback independently of the archive.
export function journal(
  { archive, witness, archiveKey, witnessKey, anchorKey },
  initial
) {
  if (anchorKey)
    ensure(
      anchorKey.length === 32 &&
        !anchorKey.equals(archiveKey) &&
        !anchorKey.equals(witnessKey)
    );
  ensure(
    archive !== witness &&
      archiveKey.length === 32 &&
      witnessKey.length === 32 &&
      !archiveKey.equals(witnessKey)
  );
  ensure([archive, witness].every(path => existsSync(path) === !initial));
  const db = new DatabaseSync(archive);
  // The worker sends only an opaque chained commitment to the independent
  // authority. An interrupted append can publish this exact next row on
  // restart. Never infer a new starting point from an empty authority.
  function cursor() {
    const point = db
      .prepare("SELECT revision,prior,tip FROM guard.anchor WHERE id=1")
      .get();
    const { tag } = db.prepare("SELECT tag FROM guard.head WHERE id=1").get();
    ensure(
      point &&
        point.tip ===
          mac(anchorKey, ["anchor-v1", point.revision, point.prior, tag])
    );
    return point;
  }
  function advance(last) {
    const revision = last ? last.revision + 1 : 1;
    const prior = last?.tip ?? "0".repeat(64);
    const { tag } = db.prepare("SELECT tag FROM guard.head WHERE id=1").get();
    const tip = mac(anchorKey, ["anchor-v1", revision, prior, tag]);
    db.prepare("INSERT OR REPLACE INTO guard.anchor VALUES(1,?,?,?)").run(
      revision,
      prior,
      tip
    );
  }
  function atomic(run, mutation = false) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const last = anchorKey && mutation ? cursor() : null;
      const out = run();
      if (last) advance(last);
      db.exec("COMMIT");
      return out;
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
  }
  function checkpoint(seq, link, pending) {
    const tag = mac(witnessKey, [binding, seq, link, pending]);
    db.prepare("INSERT OR REPLACE INTO guard.head VALUES (1,?,?,?,?)").run(
      seq,
      link,
      pending,
      tag
    );
  }
  function append(seq, prior, payload) {
    const bytes = seal(archiveKey, seq, prior, payload);
    db.prepare("INSERT INTO frames VALUES (?,?)").run(seq, bytes);
    checkpoint(seq, hash(bytes), null);
  }
  function compact(seq, state) {
    db.exec("DELETE FROM frames");
    append(seq, binding, state);
  }
  function verify() {
    const head = db.prepare("SELECT * FROM guard.head WHERE id=1").get();
    ensure(
      head &&
        head.tag ===
          mac(witnessKey, [binding, head.seq, head.link, head.pending])
    );
    let previous = binding,
      seq,
      state;
    for (const frame of db
      .prepare("SELECT * FROM frames ORDER BY seq")
      .iterate()) {
      if (seq === undefined) seq = frame.seq;
      ensure(frame.seq === seq);
      const packet = open(archiveKey, seq, previous, frame.bytes);
      if (!state) state = packet;
      else apply(state, packet);
      previous = hash(frame.bytes);
      seq++;
    }
    ensure(
      seq === head.seq + 1 && previous === head.link && state?.inbox_guard?.[1]
    );
    return { state, head };
  }
  try {
    db.prepare("ATTACH DATABASE ? AS guard").run(witness);
    for (const name of ["main", "guard"]) {
      db.exec(
        "PRAGMA " +
          name +
          ".journal_mode=DELETE; PRAGMA " +
          name +
          ".synchronous=EXTRA"
      );
      ensure(
        db.prepare("PRAGMA " + name + ".journal_mode").get().journal_mode ===
          "delete"
      );
      ensure(
        db.prepare("PRAGMA " + name + ".synchronous").get().synchronous === 3
      );
    }
    if (anchorKey) {
      db.exec("PRAGMA main.secure_delete=ON");
      ensure(db.prepare("PRAGMA main.secure_delete").get().secure_delete === 1);
    }
    if (initial)
      atomic(() => {
        db.exec(
          "CREATE TABLE frames(seq INTEGER PRIMARY KEY, bytes BLOB NOT NULL); CREATE TABLE guard.head(id INTEGER PRIMARY KEY CHECK(id=1),seq INTEGER,link TEXT,pending TEXT,tag TEXT)"
        );
        append(0, binding, initial);
        if (anchorKey) {
          db.exec(
            "CREATE TABLE guard.anchor(id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER, prior TEXT, tip TEXT)"
          );
          advance(null);
        }
      });
    verify();
    if (anchorKey) cursor();
    else
      ensure(
        !db
          .prepare("SELECT 1 FROM guard.sqlite_master WHERE name='anchor'")
          .get()
      );
  } catch {
    db.close();
    throw Error("Invalid recovery archive");
  }
  return {
    close: () => db.close(),
    cursor: () =>
      atomic(() => {
        ensure(anchorKey);
        verify();
        return cursor();
      }),
    due: now =>
      atomic(() => {
        const { head, state } = verify();
        const due = Object.values(state.sms_inquiries)
          .filter(row => micros(row.receivedAt) + 30 * 86400000000 <= now)
          .map(row => ({ kind: "remove", ref: row.messageKey, expired: true }));
        if (!head.pending) return due;
        // Maintenance can resume its own committed DELETE after a crash.
        // Never complete a human removal or a provider event on its behalf.
        return due.filter(
          change => mac(witnessKey, ["pending", change]) === head.pending
        );
      }),
    recover: () =>
      atomic(() => {
        const { head, state } = verify();
        ensure(head.pending === null);
        return { state, sequence: head.seq };
      }),
    snapshot: current =>
      atomic(() => {
        const { head, state } = verify();
        ensure(head.pending === null && isDeepStrictEqual(state, current));
        compact(head.seq + 1, state);
      }, true),
    expire: (expectedSequence, removed) =>
      atomic(() => {
        const { head, state } = verify();
        ensure(!head.pending && head.seq === expectedSequence);
        let { seq, link } = head;
        for (const row of removed) {
          ensure(state.sms_inquiries[row.messageKey]);
          append(++seq, link, { sms_removed: row });
          link = db.prepare("SELECT link FROM guard.head").get().link;
        }
        const next = verify().state;
        if (anchorKey && removed.length) compact(seq, next);
        return next;
      }, removed.length > 0),
    begin: (change, current) =>
      atomic(() => {
        const { head, state } = verify();
        const token = mac(witnessKey, ["pending", change]);
        if (head.pending === null) ensure(isDeepStrictEqual(state, current));
        else {
          ensure(head.pending === token);
          // A retry can observe the same pre-state or exactly its own
          // committed change. Reject drift before allowing another SQL call.
          if (!isDeepStrictEqual(state, current))
            delta(
              state,
              current,
              change,
              change.kind === "remove" ? true : "accepted"
            );
        }
        checkpoint(head.seq, head.link, token);
      }, true),
    finish: (change, result, current) =>
      atomic(() => {
        const { head, state } = verify();
        ensure(head.pending === mac(witnessKey, ["pending", change]));
        const changes = delta(state, current, change, result);
        if (anchorKey && changes.sms_removed) compact(head.seq + 1, current);
        else if (Object.keys(changes).length)
          append(head.seq + 1, head.link, changes);
        else checkpoint(head.seq, head.link, null);
        ensure(isDeepStrictEqual(verify().state, current));
      }, true),
  };
}

// No default expiry. A policy for active content, if approved, must be
// supplied by the restore operator. Recovery never needs the source DB.
export async function restore(
  conn,
  store,
  { now, contentMs, expectedBinding, nowMicros }
) {
  ensure(
    Number.isSafeInteger(now) &&
      Number.isSafeInteger(contentMs) &&
      contentMs > 0
  );
  const { state: prior, sequence } = store.recover();
  ensure(prior.inbox_guard[1].binding === expectedBinding);
  const expired = [];
  for (const [messageKey, row] of Object.entries(prior.sms_inquiries)) {
    const age =
      nowMicros === undefined
        ? (now - Math.floor(micros(row.receivedAt) / 1000)) * 1000
        : nowMicros - micros(row.receivedAt);
    ensure(Number.isSafeInteger(age) && age >= 0);
    if (age >= contentMs * 1000) {
      expired.push({
        messageKey,
        removedAt:
          new Date(now).toISOString().slice(0, -1).replace("T", " ") + "000",
      });
    }
  }
  const empty = await snapshot(conn);
  ensure(tables.every(t => !Object.keys(empty[t]).length));
  const state = await store.expire(sequence, expired);
  await conn.beginTransaction();
  try {
    for (const t of tables)
      for (const row of Object.values(state[t]))
        await conn.query("INSERT INTO " + t + " SET ?", [decode(row)]);
    await conn.commit();
  } catch {
    await conn.rollback();
    throw Error("Recovery import failed");
  }
  ensure(isDeepStrictEqual(await snapshot(conn), state));
}
