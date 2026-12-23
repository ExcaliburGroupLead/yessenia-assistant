// Synthetic MySQL bootstrap. Run only on the port chosen by the existing
// tmpfs test harness. No database URL or provider settings from the shell.
import assert from "node:assert/strict";

import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

export const schema = readFileSync(
  new URL("../server/inbox/schema.sql", import.meta.url),
  "utf8"
);
const trial = "yessie_owner_trial_v1";
const inbox = "yessie_sms_v1";

export async function provision(port, line, fixture) {
  assert.match(port, /^\d{1,5}$/);
  assert.equal(line, "+12025550100");
  assert(
    !process.env.DATABASE_URL &&
      !process.env.RAILWAY_PROJECT_ID &&
      !process.env.DOCKER_HOST
  );
  const host = "127.0.0.1:" + port;
  const root = await mysql.createConnection({
    uri: "mysql://root@" + host + "/" + trial,
    dateStrings: true,
  });
  const rows = async (sql, args = []) => (await root.execute(sql, args))[0];
  const key = () => randomBytes(32).toString("hex");
  const master = fixture?.master ?? key();
  const user = async (name, db, grants) => {
    const secret = key();
    await root.query("CREATE USER ?@'%' IDENTIFIED BY ?", [name, secret]);
    for (const [table, permissions] of Object.entries(grants))
      await root.query(
        "GRANT " + permissions + " ON " + db + "." + table + " TO ?@'%'",
        [name]
      );
    return "mysql://" + name + ":" + secret + "@" + host + "/" + db;
  };
  const create = async name => {
    await root.query("CREATE DATABASE " + name);
    await root.query("USE " + name);
    for (const statement of schema.trim().split(";"))
      if (statement.trim()) await root.query(statement);
  };
  try {
    assert.deepEqual(await rows("SELECT version FROM studio_trial_guard"), [
      { version: 1 },
    ]);
    await create(inbox);
    const binding = createHmac("sha256", Buffer.from(master, "hex"))
      .update("studio-inbox-v1/" + line)
      .digest();
    await rows("INSERT INTO inbox_guard VALUES (1,?)", [binding]);
    const app = await user("studio_trial_app", trial, {
      "*": "SELECT,INSERT,UPDATE,DELETE",
    });
    const writer = await user("studio_sms_rx", inbox, {
      inbox_guard: "SELECT",
      sms_receipts: "INSERT,SELECT",
      sms_inquiries: "INSERT",
      sms_opt_out: "INSERT",
    });
    const owner = await user("studio_sms_owner", inbox, {
      inbox_guard: "SELECT",
      sms_inquiries: "SELECT,DELETE",
      sms_opt_out: "SELECT",
      sms_removed: "INSERT,SELECT",
    });

    const reader = await user("studio_sms_archive", inbox, {
      inbox_guard: "SELECT",
      sms_receipts: "SELECT",
      sms_inquiries: "SELECT",
      sms_opt_out: "SELECT",
      sms_removed: "SELECT",
    });
    // Pin the generated tmpfs server's public key for each synthetic
    // account's first connection, without enabling dynamic key retrieval.
    const [[{ Value: serverPublicKey }]] = await root.query(
      "SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key'"
    );
    assert(serverPublicKey);
    // Negative controls on the actual grants, including access in reverse.
    for (const [uri, forbidden] of [
      [
        reader,
        [
          "SELECT * FROM yessie_owner_trial_v1.clients",
          "DELETE FROM sms_inquiries WHERE 0",
          "UPDATE sms_receipts SET proof=proof WHERE 0",
          "DELETE FROM sms_removed WHERE 0",
          "DELETE FROM sms_opt_out WHERE 0",
        ],
      ],
      [
        app,
        [
          "SELECT * FROM yessie_sms_v1.sms_inquiries",
          "DELETE FROM yessie_sms_v1.sms_receipts WHERE 0",
        ],
      ],
      [
        writer,
        [
          "SELECT * FROM sms_inquiries",
          "DELETE FROM sms_opt_out WHERE 0",
          "SELECT * FROM yessie_owner_trial_v1.clients",
        ],
      ],
      [
        owner,
        [
          "DELETE FROM sms_opt_out WHERE 0",
          "DELETE FROM sms_removed WHERE 0",
          "SELECT * FROM sms_receipts",
          "SELECT * FROM yessie_owner_trial_v1.clients",
        ],
      ],
    ]) {
      const conn = await mysql.createConnection({ uri, serverPublicKey });
      try {
        for (const sql of forbidden)
          await assert.rejects(conn.query(sql), {
            code: "ER_TABLEACCESS_DENIED_ERROR",
          });
      } finally {
        await conn.end();
      }
    }
    const archiveReader = await mysql.createConnection({
      uri: reader,
      serverPublicKey,
      dateStrings: true,
      bigNumberStrings: true,
      supportBigNumbers: true,
    });
    return {
      archiveReader,
      expectedBinding: binding.toString("hex"),
      options: {
        DATABASE_URL: app.replace("/" + trial, "/practice_copy"),
        SMS_INBOX_WRITER_URL: writer,
        SMS_INBOX_OWNER_URL: owner,
        SMS_INBOX_MASTER_KEY: master,
      },
      rows,
      query: async sql => (await root.query(sql))[0],
      close: () => Promise.all([archiveReader.end(), root.end()]),
    };
  } catch {
    await root.end();
    throw Error("Disposable SMS grants or schema failed");
  }
}
