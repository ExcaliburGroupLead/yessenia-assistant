// Pure frame codec shared by the MySQL and bucket recovery rehearsals.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import { isDeepStrictEqual } from "node:util";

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

export {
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
};
