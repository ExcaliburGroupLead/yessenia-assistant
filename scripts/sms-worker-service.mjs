import {
  mkdtempSync,
  writeFileSync,
  rmSync,
  statfsSync,
  lstatSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { privateWorker } from "./sms-private-worker.mjs";
import { workerBridge } from "./sms-bridge.mjs";
import {
  configuration,
  fields,
  identity,
  listen,
  material,
  sql,
  verify,
} from "./sms-service-config.mjs";

async function start() {
  const { local, input } = configuration("worker", [
    "tls",
    "keys",
    "binding",
    "reader",
    "expiry",
    "anchor",
    "initialize",
    ...(process.argv[2] === "--local" ? ["directory"] : []),
  ]);
  fields(input.tls, ["identity", "receiverPin", "ownerPin"]);
  identity(input.tls.identity);
  fields(input.keys, ["archiveKey", "witnessKey", "anchorKey"]);
  verify(typeof input.initialize === "boolean");
  material(input.binding);
  const directory = local ? input.directory : "/journal/private";
  if (!local) {
    const dir = lstatSync(directory);
    verify(
      process.env.RAILWAY_VOLUME_MOUNT_PATH === "/journal" &&
        lstatSync("/journal").isDirectory() &&
        dir.isDirectory() &&
        dir.uid === process.getuid() &&
        !(dir.mode & 0o077) &&
        dir.dev === statSync("/journal").dev &&
        dir.dev !== statSync("/").dev
    );
  }
  const bridge = workerBridge(input.tls, packet => worker.request(packet));
  const reader = sql(local, input.reader, "sms_audit");
  const expiry = sql(local, input.expiry, "sms_expirer");
  const anchor = sql(local, input.anchor, "custody", true);
  verify(
    new Set([reader.password, expiry.password, anchor.password]).size === 3
  );
  const connect = async options => {
    const db = await mysql.createConnection({
      ...options,
      dateStrings: true,
      bigNumberStrings: true,
      supportBigNumbers: true,
    });
    db.on("error", () => process.exit(1));
    return db;
  };
  // Existing worker checks the UID, file permissions, distinct key
  // material and sequence. Keep temporary mount adapters off the volume.
  verify(statfsSync("/dev/shm").type === 0x01021994);
  const mount = mkdtempSync("/dev/shm/inbox-");
  let worker;
  try {
    const keyFiles = {};
    for (const [name, hex] of Object.entries(input.keys)) {
      keyFiles[name] = join(mount, name);
      const secret = material(hex);
      writeFileSync(keyFiles[name], secret, { flag: "wx", mode: 0o600 });
      secret.fill(0);
    }
    worker = await privateWorker({
      files: {
        archive: join(directory, "archive"),
        witness: join(directory, "head"),
      },
      keyFiles,
      expectedBinding: input.binding,
      initialize: input.initialize,
      reader: await connect(reader),
      expiry: await connect(expiry),
      anchor: await connect(anchor),
    });
  } finally {
    rmSync(mount, { recursive: true, force: true });
  }
  await listen(bridge, local, 9443);
  process.once("SIGTERM", () =>
    bridge.close(async () => {
      await worker.close();
      process.exit(0);
    })
  );
}
start().catch(() => process.exit(1));
