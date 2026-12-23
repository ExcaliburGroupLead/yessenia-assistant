// Fictional single-writer fixture. No provider, application connection,
// recipient, user input, actual message or persistent keys.
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  apply,
  binding,
  delta,
  ensure,
  hash,
  mac,
  open,
  seal,
  tables,
} from "./sms-frames.mjs";

const day = 86400000;
const now = Date.UTC(2030, 0, 31);

function disposable(Database) {
  const db = new Database(":memory:");
  db.exec(
    "CREATE TABLE fixture (id INTEGER PRIMARY KEY CHECK (id=1), payload TEXT NOT NULL)"
  );
  return {
    save: state =>
      db
        .prepare("INSERT OR REPLACE INTO fixture VALUES (1,?)")
        .run(JSON.stringify(state)),
    read: () =>
      JSON.parse(
        db.prepare("SELECT payload FROM fixture").get()?.payload ?? "null"
      ),
    close: () => db.close(),
  };
}

async function mustRefuse(fn) {
  try {
    await fn();
  } catch {
    return;
  }
  throw Error("Expected refusal");
}

export async function drill(Database, bucket, stage = () => {}) {
  const archiveKey = randomBytes(32);
  const witnessKey = randomBytes(32);
  ensure(!archiveKey.equals(witnessKey));
  const prefix = "fiction-" + randomBytes(12).toString("hex") + "/";
  const objects = new Set();
  let puts = 0,
    gets = 0,
    deletes = 0,
    uploaded = 0;
  const read = async name => {
    ensure(objects.has(name) && ++gets <= 32);
    const bytes = Buffer.from(await bucket.read(name));
    ensure(bytes.length <= 8192);
    return bytes;
  };
  const remove = async name => {
    ensure(objects.has(name) && ++deletes <= 7);
    await bucket.remove(name);
    objects.delete(name);
  };

  // The supervisor retains only a keyed high-water mark outside the
  // bucket and both databases. It must survive the source loss in this
  // exercise. A process restart loses it and both keys.
  let witness;
  function mark(start, seq, link, pending) {
    const tag = mac(witnessKey, [prefix, start, seq, link, pending]);
    witness = { start, seq, link, pending, tag };
  }
  function checked() {
    const { start, seq, link, pending, tag } = witness;
    ensure(tag === mac(witnessKey, [prefix, start, seq, link, pending]));
    return witness;
  }
  const nameAt = seq => prefix + "frame-" + seq;
  async function recover() {
    const head = checked();
    ensure(!head.pending);
    let previous = binding,
      state;
    for (let i = head.start; i <= head.seq; i++) {
      const bytes = await read(nameAt(i));
      const data = open(archiveKey, i, previous, bytes);
      if (i === head.start) state = data;
      else apply(state, data);
      previous = hash(bytes);
    }
    ensure(
      previous === head.link &&
        head === witness &&
        state?.inbox_guard?.[1]?.binding === binding
    );
    return state;
  }

  async function commit(data, { snapshot = false, loseReply = false } = {}) {
    const head = checked();
    ensure(head.pending);
    const seq = head.seq + 1;
    const start = snapshot ? seq : head.start;
    const prior = snapshot ? binding : head.link;
    const bytes = seal(archiveKey, seq, prior, data);
    const name = nameAt(seq);
    uploaded += bytes.length;
    ensure(
      bytes.length <= 8192 &&
        uploaded <= 32768 &&
        ++puts <= 7 &&
        !objects.has(name)
    );
    objects.add(name);
    await bucket.put(name, bytes);
    if (loseReply) {
      // Simulated missing acknowledgement after PUT. No second PUT.
      await mustRefuse(recover);
      ensure(checked() === head);
    }
    const stored = await read(name);
    ensure(
      stored.equals(bytes) &&
        isDeepStrictEqual(open(archiveKey, seq, prior, stored), data)
    );
    mark(start, seq, hash(stored), false);
  }
  const source = disposable(Database);
  let sourceClosed = false;
  const target = disposable(Database);
  try {
    stage("snapshot");
    const initial = Object.fromEntries(tables.map(t => [t, {}]));
    initial.inbox_guard[1] = { version: 1, binding };
    source.save(initial);
    mark(0, -1, binding, true);
    await commit(source.read(), { snapshot: true });

    async function change(kind, ref, age = 0, loseReply = false) {
      const head = checked();
      ensure(!head.pending);
      const before = source.read();
      const after = structuredClone(before);
      const sender = "fictional-shared-sender";
      const proof = hash(kind + ref);
      const removed = { messageKey: ref, removedAt: now };
      if (kind === "remove") {
        ensure(after.sms_inquiries[ref]);
        delete after.sms_inquiries[ref];
        after.sms_removed[ref] = removed;
      } else if (!after.sms_receipts[ref]) {
        after.sms_receipts[ref] = { messageKey: ref, proof };
        if (kind === "stop") after.sms_opt_out[sender] = { senderKey: sender };
        else
          after.sms_inquiries[ref] = {
            messageKey: ref,
            senderKey: sender,
            receivedAt: now - age,
            sealed: randomBytes(32).toString("hex"),
          };
      }
      mark(head.start, head.seq, head.link, true);
      source.save(after);
      const updates = delta(
        before,
        source.read(),
        { kind, ref, sender, proof },
        kind === "remove" ? true : "accepted"
      );
      if (Object.keys(updates).length) await commit(updates, { loseReply });
      else {
        ensure(isDeepStrictEqual(before, after));
        mark(head.start, head.seq, head.link, false);
      }
    }
    stage("changes");
    await change("text", "owner-removed");
    await change("text", "aged", 30 * day);
    await change("text", "fresh", 30 * day - 1);
    await change("stop", "stop", 0, true);
    const beforeRetry = puts;
    await change("stop", "stop");
    ensure(puts === beforeRetry);
    await change("remove", "owner-removed");
    for (const row of Object.values(source.read().sms_inquiries)) {
      if (now - row.receivedAt >= 30 * day)
        await change("remove", row.messageKey);
    }
    const fingerprint = hash(JSON.stringify(source.read()));
    source.close();
    sourceClosed = true;
    stage("restore");
    ensure(target.read() === null);
    const final = checked();
    witness = { ...final, seq: final.seq - 1 };
    await mustRefuse(recover);
    witness = final;
    const restored = await recover();
    ensure(hash(JSON.stringify(restored)) === fingerprint);
    target.save(restored);
    const data = target.read();
    ensure(
      Object.keys(data.sms_receipts).length === 4 &&
        Object.keys(data.sms_opt_out).length === 1 &&
        data.sms_opt_out["fictional-shared-sender"] &&
        Object.keys(data.sms_inquiries).length === 1 &&
        data.sms_inquiries.fresh &&
        data.sms_removed.aged &&
        data.sms_removed["owner-removed"]
    );
    stage("gap");
    // Delete only our intermediate ciphertext after a verified restore.
    // Require actual missing-object evidence rather than a network error.
    const gap = nameAt(2);
    ensure(++deletes <= 7);
    await bucket.remove(gap);
    try {
      await mustRefuse(recover);
      ensure(bucket.missingConfirmed(gap));
    } finally {
      objects.delete(gap);
    }
    ensure(checked() === final);
  } finally {
    if (!sourceClosed) source.close();
    target.close();
    archiveKey.fill(0);
    witnessKey.fill(0);
    let failed = false;
    for (const name of objects) {
      try {
        await remove(name);
      } catch {
        failed = true;
      }
    }
    ensure(!failed && !objects.size);
  }
  return { puts, gets, deletes, uploaded };
}
