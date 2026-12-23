// Private process only. No HTTP listener, hosted launcher, provider SDK,
// contact details, trial writes or ability to grant consent.
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
} from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { journal, restore, snapshot } from "./sms-recovery.mjs";
import { ensure } from "./sms-frames.mjs";

const hex = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const lock = "retained-sms-authority-v1";

function key(path) {
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  );
  try {
    const stat = fstatSync(fd);
    ensure(
      stat.isFile() &&
        stat.size === 32 &&
        stat.nlink === 1 &&
        stat.uid === process.getuid() &&
        !(stat.mode & 0o077)
    );
    const bytes = readFileSync(fd);
    ensure(bytes.length === 32 && !bytes.equals(Buffer.alloc(32)));
    return bytes;
  } finally {
    closeSync(fd);
  }
}

// Recover the three independent worker keys from private read-only mounts.
// The separate content key stays with the inbox service.
function keys(paths) {
  const result = {};
  try {
    for (const purpose of ["archiveKey", "witnessKey", "anchorKey"])
      result[purpose] = key(paths[purpose]);
    return result;
  } catch {
    for (const value of Object.values(result)) value.fill(0);
    throw Error("Recovery key unavailable");
  }
}

async function checkPrivileges(db, permissions) {
  const [grants] = await db.query("SHOW GRANTS");
  const found = grants.map(row =>
    String(Object.values(row)[0])
      .replaceAll("`", "")
      .replaceAll("\\_", "_")
      .replace(/^GRANT (.+) TO [^ ]+$/, "$1")
  );
  ensure(
    isDeepStrictEqual(found.sort(), ["USAGE ON *.*", ...permissions].sort())
  );
}

const tables = [
  "inbox_guard",
  "sms_receipts",
  "sms_inquiries",
  "sms_removed",
  "sms_opt_out",
];
// One dedicated MySQL connection, no pool or automatic reconnect. Each
// previous tip can be consumed just once. The web process has no grants.
async function authority(db) {
  const [[info]] = await db.query(
    "SELECT GET_LOCK('" +
      lock +
      "',0) AS held, @@server_uuid AS uuid, @@innodb_flush_log_at_trx_commit AS durable, @@autocommit AS autoCommit"
  );
  ensure(
    Number(info.held) === 1 &&
      Number(info.durable) === 1 &&
      Number(info.autoCommit) === 1
  );
  await checkPrivileges(db, ["SELECT, INSERT ON inbox_authority.sms_sequence"]);
  const [[table]] = await db.query(
    "SELECT ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sms_sequence'"
  );
  ensure(table?.engine === "InnoDB");
  async function latest() {
    const [[row]] = await db.query(
      "SELECT IS_USED_LOCK('" + lock + "')=CONNECTION_ID() AS held"
    );
    ensure(Number(row.held) === 1);
    const [[point]] = await db.query(
      "SELECT revision,prior,tip FROM sms_sequence ORDER BY revision DESC LIMIT 1"
    );
    return point;
  }
  return {
    uuid: info.uuid,
    latest,
    async confirm(point, initialize = false) {
      const { revision, prior, tip } = point;
      ensure(
        Number.isSafeInteger(revision) && revision > 0 && hex(prior) && hex(tip)
      );
      const current = await latest();
      if (initialize) ensure(!current && revision === 1);
      else ensure(current);
      if (current?.tip === tip) {
        ensure(
          Number(current.revision) === revision && current.prior === prior
        );
        return;
      }
      // Only the exact successor from the authenticated local outbox can
      // bridge a crash between SQLite commit and authority confirmation.
      ensure(
        initialize ||
          (Number(current.revision) + 1 === revision && current.tip === prior)
      );
      await db.execute(
        "INSERT INTO sms_sequence(revision,prior,tip) VALUES (?,?,?)",
        [revision, prior, tip]
      );
      const next = await latest();
      ensure(
        next.tip === tip &&
          Number(next.revision) === revision &&
          next.prior === prior
      );
    },
  };
}

function validate(change, result, finish) {
  ensure(change && typeof change === "object" && hex(change.ref));
  const remove = change.kind === "remove";
  ensure(
    remove
      ? Object.keys(change).length === 2
      : ["text", "stop"].includes(change.kind) &&
          Object.keys(change).length === 4 &&
          hex(change.sender) &&
          hex(change.proof)
  );
  if (finish)
    ensure(
      remove
        ? typeof result === "boolean"
        : ["accepted", "conflict"].includes(result)
    );
  else ensure(result === undefined);
}

export async function privateWorker({
  files,
  keyFiles,
  expectedBinding,
  anchor,
  reader,
  expiry,
  initialize = false,
}) {
  ensure(
    hex(expectedBinding) && !!reader === !!expiry && (!initialize || reader)
  );
  let material = {};
  let store, timer;
  let closed = false;
  let jobs = Promise.resolve();
  function serialize(run) {
    const job = jobs.then(() => {
      ensure(!closed);
      return run();
    });
    jobs = job.then(
      () => undefined,
      () => undefined
    );
    return job;
  }
  async function close() {
    clearInterval(timer);
    closed = true;
    await jobs;
    store?.close();
    for (const value of Object.values(material)) value.fill(0);
    await Promise.allSettled(
      [anchor, reader, expiry].filter(Boolean).map(c => c.end())
    );
  }
  try {
    material = keys(keyFiles);
    const witness = await authority(anchor);
    const read = async () => {
      const data = await snapshot(reader);
      ensure(data.inbox_guard[1]?.binding === expectedBinding);
      return data;
    };
    if (reader) {
      await checkPrivileges(
        reader,
        tables.map(name => "SELECT ON yessie_sms_v1." + name)
      );
      await checkPrivileges(expiry, [
        "EXECUTE ON PROCEDURE yessie_sms_v1.expire_sms",
      ]);
      const [[source]] = await reader.query("SELECT @@server_uuid AS uuid");
      const [[maintenance]] = await expiry.query(
        "SELECT @@server_uuid AS uuid"
      );
      ensure(source.uuid === maintenance.uuid && source.uuid !== witness.uuid);
    }
    const initial = initialize ? await read() : undefined;
    if (initial) {
      ensure(!(await witness.latest()));
      for (const [table, rows] of Object.entries(initial))
        ensure(Object.keys(rows).length === (table === "inbox_guard" ? 1 : 0));
    }
    store = journal(
      { archive: files.archive, witness: files.witness, ...material },
      initial
    );
    const confirm = () => witness.confirm(store.cursor());
    await witness.confirm(store.cursor(), initialize);

    // The only interface supplied to the receiver. No restore, initialization,
    // admin access, sequence edits, keys or row content cross this boundary.
    async function request({ operation, change, result }) {
      ensure(reader);
      await confirm();
      if (operation === "check") {
        ensure(!change && result === undefined);
        ensure(isDeepStrictEqual(store.recover().state, await read()));
      } else {
        ensure(operation === "begin" || operation === "finish");
        validate(change, result, operation === "finish");
        if (operation === "begin") store.begin(change, await read());
        else store.finish(change, result, await read());
      }
      await confirm();
      return true;
    }

    // Expire from the SQL clock even with no browser or inbound traffic.
    // The procedure independently checks age to microsecond precision.
    async function sweep() {
      ensure(reader);
      await confirm();
      const [[{ now }]] = await expiry.query(
        "SELECT FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(6))*1000000) AS now"
      );
      const due = store.due(Number(now));
      for (const change of due) {
        store.begin(change, await read());
        await confirm();
        await expiry.execute("CALL expire_sms(?)", [
          Buffer.from(change.ref, "hex"),
        ]);
        store.finish(change, true, await read());
        await confirm();
      }
      return due.length;
    }

    if (reader) {
      await sweep();
      let active = false;
      timer = setInterval(async () => {
        if (active) return;
        active = true;
        try {
          await serialize(sweep);
        } catch {
          console.error("Retained inbox sweep unavailable");
        } finally {
          active = false;
        }
      }, 60000);
      timer.unref();
    }

    return {
      request: packet => serialize(() => request(packet)),
      sweep: () => serialize(sweep),
      // Offline importer only. Check the remote tip before opening any
      // content, and commit new expiry tombstones before publishing rows.
      restore: target =>
        serialize(async () => {
          ensure(!reader);
          await confirm();
          await checkPrivileges(
            target,
            tables.map(name => "SELECT, INSERT ON yessie_sms_v1." + name)
          );
          const [[{ now, uuid }]] = await target.query(
            "SELECT FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(6))*1000000) AS now,@@server_uuid AS uuid"
          );
          ensure(uuid !== witness.uuid);
          await restore(
            target,
            {
              recover: store.recover,
              async expire(seq, removed) {
                const state = store.expire(seq, removed);
                await confirm();
                return state;
              },
            },
            {
              now: Math.floor(Number(now) / 1000),
              nowMicros: Number(now),
              contentMs: 30 * 86400000,
              expectedBinding,
            }
          );
          await confirm();
        }),
      close,
    };
  } catch {
    await close();
    throw Error("Private recovery unavailable");
  }
}
