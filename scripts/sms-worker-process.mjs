// Private, inherited descriptors only. The trusted supervisor opens an
// owner-readable bootstrap file on FD 4. The caller only gets IPC on FD 3.
// Never load dotenv, inherit a production web config, or log raw exceptions.
import { fstatSync, readFileSync, closeSync } from "node:fs";
import mysql from "mysql2/promise";
import { privateWorker } from "./sms-private-worker.mjs";
import { ensure } from "./sms-frames.mjs";

process.umask(0o077);
process.on("uncaughtException", () => process.exit(1));
process.on("unhandledRejection", () => process.exit(1));
try {
  ensure(process.connected && process.send);
  const stat = fstatSync(4);
  ensure(
    stat.isFile() &&
      stat.uid === process.getuid() &&
      !(stat.mode & 0o077) &&
      stat.size <= 32768
  );
  const options = JSON.parse(readFileSync(4, "utf8"));
  closeSync(4);
  const connect = async config => {
    const db = await mysql.createConnection({
      ...config,
      connectTimeout: 3000,
      multipleStatements: false,
      dateStrings: true,
      bigNumberStrings: true,
      supportBigNumbers: true,
    });
    db.on("error", () => process.exit(1));
    return db;
  };
  const worker = await privateWorker({
    files: options.files,
    keyFiles: options.keyFiles,
    expectedBinding: options.expectedBinding,
    initialize: options.initialize === true,
    anchor: await connect(options.anchor),
    reader: await connect(options.reader),
    expiry: await connect(options.expiry),
  });
  process.once("disconnect", async () => {
    await worker.close();
    process.exit(0);
  });
  process.on("message", async packet => {
    const id = packet?.id;
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) return;
    let ok = false;
    try {
      ensure(JSON.stringify(packet).length < 1024);
      ok = await worker.request(packet);
    } catch {
      /* no SQL, credential or content errors over IPC */
    }
    if (process.connected) process.send({ id, ok });
  });
  process.send({ ready: true });
} catch {
  process.exit(1);
}
