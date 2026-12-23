import mysql from "mysql2/promise";
import { createHmac } from "node:crypto";

const schema = "yessie_sms_v1";
const grants = {
  studio_sms_rx: {
    inbox_guard: "SELECT",
    sms_receipts: "INSERT,SELECT",
    sms_inquiries: "INSERT",
    sms_opt_out: "INSERT",
  },
  studio_sms_owner: {
    inbox_guard: "SELECT",
    sms_inquiries: "DELETE,SELECT",
    sms_opt_out: "SELECT",
    sms_removed: "INSERT,SELECT",
  },
};

// Require explicit object grants. Reject globally privileged, inherited,
// wildcard and grant-option identities, including an overprivileged trial app.
async function checkGrants(db: mysql.Pool, expected: Record<string, string>) {
  const [rows] = await db.query<mysql.RowDataPacket[]>("SHOW GRANTS");
  const found = new Map();
  for (const row of rows) {
    const value = String(Object.values(row)[0])
      .replaceAll("`", "")
      .replaceAll("\\_", "_");
    if (/^GRANT USAGE ON \*\.\* TO [^ ]+$/.test(value)) continue;
    const match =
      /^GRANT ([A-Z, ]+) ON ([a-z_0-9]+)\.([a-z_0-9*]+) TO [^ ]+$/.exec(value);
    if (!match) throw Error("Unexpected grants");
    const rights = match[1].split(/, */).sort().join(",");
    const table = match[2] + "." + match[3];
    if (expected[table] !== rights) throw Error("Unexpected privileges");
    found.set(table, rights);
  }
  if (found.size !== Object.keys(expected).length)
    throw Error("Missing privileges");
}

export async function openStorage(
  trial: URL,
  writer: URL,
  owner: URL,
  master: Buffer,
  line: string
) {
  if (
    trial.username !== "studio_trial_app" ||
    trial.pathname !== "/yessie_owner_trial_v1" ||
    !trial.password ||
    !["127.0.0.1", "mysql.railway.internal"].includes(trial.hostname) ||
    master.length !== 32 ||
    new Set([trial.password, writer.password, owner.password]).size !== 3
  )
    throw Error("Invalid inbox isolation");

  for (const [url, user] of [
    [writer, "studio_sms_rx"],
    [owner, "studio_sms_owner"],
  ] as const) {
    if (
      url.protocol !== "mysql:" ||
      url.host !== trial.host ||
      url.username !== user ||
      url.pathname !== "/" + schema ||
      !url.password ||
      url.hash ||
      url.search
    )
      throw Error("Invalid inbox access");
  }
  const pool = (url: URL) =>
    mysql.createPool({
      uri: url.href,
      connectionLimit: 4,
      queueLimit: 8,
      connectTimeout: 3000,
    });
  const app = pool(trial),
    rx = pool(writer),
    review = pool(owner);
  try {
    await checkGrants(app, {
      "yessie_owner_trial_v1.*": "DELETE,INSERT,SELECT,UPDATE",
    });
    await checkInboxRole(rx, "studio_sms_rx", master, line);
    await checkInboxRole(review, "studio_sms_owner", master, line);
    return { rx, review };
  } catch {
    await Promise.allSettled([rx.end(), review.end()]);
    throw Error("Retained inbox preflight failed");
  } finally {
    await app.end();
  }
}

// A dedicated receiver must be able to verify its own grants and binding
// without having either owner access or a trial database credential.
export async function checkInboxRole(
  db: mysql.Pool,
  role: keyof typeof grants,
  master: Buffer,
  line: string
) {
  if (master.length !== 32) throw Error("Invalid inbox key");
  const binding = createHmac("sha256", master)
    .update("studio-inbox-v1/" + line)
    .digest();
  const required = Object.entries(grants[role]);
  await checkGrants(
    db,
    Object.fromEntries(
      required.map(([name, rights]) => [schema + "." + name, rights])
    )
  );
  const [guard] = await db.query<mysql.RowDataPacket[]>(
    "SELECT version,binding FROM inbox_guard"
  );
  if (
    guard.length !== 1 ||
    guard[0].version !== 1 ||
    !binding.equals(guard[0].binding)
  )
    throw Error("Wrong inbox key or line");
  const [tables] = await db.query<mysql.RowDataPacket[]>(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND ENGINE='InnoDB'"
  );
  if (!required.every(([name]) => tables.some(row => row.TABLE_NAME === name)))
    throw Error("Nontransactional inbox");
  const [indexes] = await db.query<mysql.RowDataPacket[]>(
    "SELECT TABLE_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND NON_UNIQUE=0 AND SUB_PART IS NULL GROUP BY TABLE_NAME,INDEX_NAME"
  );
  for (const [table] of required) {
    const column =
      table === "inbox_guard"
        ? "version"
        : table === "sms_opt_out"
          ? "senderKey"
          : "messageKey";
    if (!indexes.some(row => row.TABLE_NAME === table && row.cols === column))
      throw Error("Missing unique inbox key");
  }
}
