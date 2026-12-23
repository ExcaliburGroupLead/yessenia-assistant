// Disposable single-writer rehearsal. Runs outside the site in the local
// supervisor. Only the reader touches the source, never during recovery.
import { DatabaseSync } from "node:sqlite";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { existsSync } from "node:fs";

const tables = [
  "inbox_guard",
  "sms_receipts",
  "sms_opt_out",
  "sms_inquiries",
  "sms_removed",
];
const primary = [
  "version",
  "messageKey",
  "senderKey",
  "messageKey",
  "messageKey",
];
const ensure = ok => {
  if (!ok) throw Error("Unverified recovery state");
};
const mac = (key, value) =>
  createHmac("sha256", key).update(JSON.stringify(value)).digest("hex");
const binding = "sms-source-loss-v1";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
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

// Derive one transaction from a consistent post-commit read. Validate
// every untouched row too. A stale source must never replace history.
function delta(before, after, change, result) {
  const { ref, kind, proof, sender } = change;
  const additions = {};
  const expected = structuredClone(before);
  function add(table, key) {
    const row = after[table][key];
    ensure(row && !expected[table][key]);
    additions[table] = row;
    expected[table][key] = row;
  }
  if (kind === "remove") {
    if (before.sms_inquiries[ref]) {
      add("sms_removed", ref);
      delete expected.sms_inquiries[ref];
    }
    ensure(result === !!expected.sms_removed[ref]);
  } else {
    ensure(kind === "text" || kind === "stop");
    if (!before.sms_receipts[ref]) {
      add("sms_receipts", ref);
      ensure(expected.sms_receipts[ref].proof === proof);
      if (kind === "text") add("sms_inquiries", ref);
      else if (!before.sms_opt_out[sender]) add("sms_opt_out", sender);
    }
    if (expected.sms_receipts[ref].proof !== proof)
      ensure(result === "conflict");
    else {
      ensure(result === "accepted");
      if (kind === "stop") ensure(expected.sms_opt_out[sender]);
      else
        ensure(
          expected.sms_inquiries[ref]?.senderKey === sender ||
            expected.sms_removed[ref]
        );
    }
  }
  ensure(isDeepStrictEqual(expected, after));
  return additions;
}

function apply(state, additions) {
  for (const [table, row] of Object.entries(additions)) {
    const id = row[primary[tables.indexOf(table)]];
    ensure(!state[table][id]);
    state[table][id] = row;
    if (table === "sms_removed") delete state.sms_inquiries[id];
  }
}

function seal(key, index, previous, data) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify([binding, index, previous])));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(data)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

function open(key, index, previous, bytes) {
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(JSON.stringify([binding, index, previous])));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      cipher.update(bytes.subarray(28)),
      cipher.final(),
    ]).toString()
  );
}

// Separate files and keys. SQLite rollback journals (not WAL) make the
// frame and authenticated witness one durable attached-database commit.
// The witness is trusted against rollback independently of the archive.
export function journal({ archive, witness, archiveKey, witnessKey }, initial) {
  ensure(
    archive !== witness &&
      archiveKey.length === 32 &&
      witnessKey.length === 32 &&
      !archiveKey.equals(witnessKey)
  );
  ensure([archive, witness].every(path => existsSync(path) === !initial));
  const db = new DatabaseSync(archive);
  function atomic(run) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const out = run();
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
    if (initial)
      atomic(() => {
        db.exec(
          "CREATE TABLE frames(seq INTEGER PRIMARY KEY, bytes BLOB NOT NULL); CREATE TABLE guard.head(id INTEGER PRIMARY KEY CHECK(id=1),seq INTEGER,link TEXT,pending TEXT,tag TEXT)"
        );
        append(0, binding, initial);
      });
    verify();
  } catch {
    db.close();
    throw Error("Invalid recovery archive");
  }
  return {
    close: () => db.close(),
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
        db.exec("DELETE FROM frames");
        append(head.seq + 1, binding, state);
      }),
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
        return verify().state;
      }),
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
      }),
    finish: (change, result, current) =>
      atomic(() => {
        const { head, state } = verify();
        ensure(head.pending === mac(witnessKey, ["pending", change]));
        const changes = delta(state, current, change, result);
        if (Object.keys(changes).length)
          append(head.seq + 1, head.link, changes);
        else checkpoint(head.seq, head.link, null);
        ensure(isDeepStrictEqual(verify().state, current));
      }),
  };
}

// No default expiry. A policy for active content, if approved, must be
// supplied by the restore operator. Recovery never needs the source DB.
export async function restore(
  conn,
  store,
  { now, contentMs, expectedBinding }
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
    const age = now - Date.parse(row.receivedAt.replace(" ", "T") + "Z");
    ensure(Number.isFinite(age) && age >= 0);
    if (age >= contentMs) {
      expired.push({
        messageKey,
        removedAt:
          new Date(now).toISOString().slice(0, -1).replace("T", " ") + "000",
      });
    }
  }
  const empty = await snapshot(conn);
  ensure(tables.every(t => !Object.keys(empty[t]).length));
  const state = store.expire(sequence, expired);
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
