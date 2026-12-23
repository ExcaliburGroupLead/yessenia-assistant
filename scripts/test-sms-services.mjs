// Called by the tmpfs MySQL harness. Separate child processes run the actual
// role bundles. Their synthetic credentials never cross the IPC control pipe.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:https";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import twilio from "twilio";
import { identities } from "./sms-bridge-fixture.mjs";
import { bridgeClient, fingerprint } from "./sms-bridge.mjs";
import { retainedInbox } from "../server/inbox/store.ts";
import { serialRecoveryGate } from "../server/inbox/durability.ts";

export async function exerciseServices({
  temp,
  setup,
  db,
  ledger,
  rows,
  review,
  token,
  form,
}) {
  const wire = identities(),
    endpoint = identities();
  const profile = "synthetic-only-v1";
  const { reader, expiry, anchor, expectedBinding: binding } = setup;
  const keys = Object.fromEntries(
    Object.entries(setup.keyFiles).map(([name, path]) => [
      name,
      readFileSync(path, "hex"),
    ])
  );
  const worker = {
    profile,
    role: "worker",
    tls: wire.service,
    directory: temp,
    keys,
    binding,
    reader,
    expiry,
    anchor,
    initialize: true,
  };
  const uri = new URL(db.options.SMS_INBOX_WRITER_URL);
  const writer = { ...reader, user: uri.username, password: uri.password };
  const receiver = {
    profile,
    role: "receiver",
    tls: endpoint.service.identity,
    driverPin: fingerprint(endpoint.other.cert),
    bridge: wire.receiver,
    workerPin: fingerprint(worker.tls.identity.cert),
    writer,
    token,
    master: db.options.SMS_INBOX_MASTER_KEY,
  };
  const active = new Map();
  let output = "";
  const launch = async (config, denied = false, extra = {}) => {
    const path = join(temp, randomUUID());
    writeFileSync(path, JSON.stringify(config), { mode: 0o600 });
    const proc = fork(
      "dist/inbox-services/" + config.role + "/service.cjs",
      ["--local", path],
      {
        env: { ...extra },
        execArgv: [],
        stdio: ["ignore", "pipe", "pipe", "ipc"],
      }
    );
    for (const stream of [proc.stdout, proc.stderr])
      stream.on("data", chunk => (output += chunk));
    const exited = once(proc, "close");
    active.set(proc, exited);
    if (config.role === "probe") {
      const [code] = await exited;
      rmSync(path);
      assert.equal(code, denied ? 1 : 0);
      return;
    }
    const signal = AbortSignal.timeout(10000);
    const port = await Promise.race([
      once(proc, "message", { signal }).then(([r]) => r.port),
      exited.then(() => 0),
    ]);
    rmSync(path);
    if (denied) assert.equal(port, 0);
    else assert(port > 0, config.role + " service startup");
    return port;
  };
  async function kill() {
    for (const [proc, exited] of active) {
      if (proc.exitCode === null) proc.kill("SIGKILL");
      await exited;
    }
    active.clear();
    for (const value of [
      reader.password,
      anchor.password,
      receiver.master,
      token,
      form.From,
      form.Body,
      form.MessageSid,
      "PRIVATE KEY",
    ])
      assert(!output.includes(value));
    output = "";
  }
  let port;
  const url = "https://localhost:8443/api/webhooks/twilio/inbound";
  const signature = twilio.getExpectedTwilioSignature(token, url, form);
  const post = (
    status,
    identity = endpoint.other,
    auth = signature,
    path = new URL(url).pathname
  ) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          ...identity,
          host: "127.0.0.1",
          port,
          servername: "localhost",
          agent: false,
          signal: AbortSignal.timeout(12000),
          method: "POST",
          path,
          headers: {
            Host: new URL(url).host,
            "X-Twilio-Signature": auth,
            "Content-Type": "application/x-www-form-urlencoded",
          },
        },
        res => {
          let body = "";
          res.on("data", chunk => (body += chunk));
          res.on("end", () => {
            try {
              assert.equal(res.statusCode, status);
              assert.equal(body, status === 200 ? "<Response></Response>" : "");
              resolve();
            } catch (error) {
              reject(error);
            }
          });
        }
      );
      req.on("error", reject);
      req.end(new URLSearchParams(form).toString());
    });
  const probe = () => ({
    role: "probe",
    profile,
    token,
    tls: endpoint.other,
    receiverPort: port,
    receiverPin: fingerprint(receiver.tls.cert),
    sid: form.MessageSid.substring(2),
    kind: "text",
  });
  const openOwner = () =>
    retainedInbox(
      { review },
      Buffer.from(receiver.master, "hex"),
      form.To,
      serialRecoveryGate(
        bridgeClient(wire.client(wire.owner, receiver.workerPort))
      )
    );
  try {
    await launch({ ...worker, master: receiver.master }, true);
    await launch(worker, true, { DATABASE_URL: "unused" });
    receiver.workerPort = await launch(worker);
    worker.initialize = false;
    await launch({ ...receiver, writer: reader }, true);
    await launch({ ...receiver, anchor }, true);
    await launch({ ...receiver, master: keys.anchorKey }, true);
    await launch(
      { ...receiver, writer: { ...writer, host: "unapproved.invalid" } },
      true
    );
    port = await launch(receiver);
    await launch({ ...probe(), receiverPin: receiver.workerPin }, true);
    await launch({ ...probe(), kind: "custom" }, true);
    await post(403, endpoint.owner);
    await post(403, endpoint.other, "bad");
    await post(404, endpoint.other, signature, "/api/studio/inbox/sms");
    assert.equal(await rows(), 0);
    await ledger.query(
      "CREATE TRIGGER deny_first BEFORE INSERT ON sms_sequence FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='blocked'"
    );
    await post(503);
    assert.equal(await rows(), 0);
    await ledger.query("DROP TRIGGER deny_first");
    // The first retry completes the pending append, then writes the new
    // begin. Fail only the third append, after SQL.
    const blocked =
      Number(
        (
          await ledger.query("SELECT MAX(revision) AS n FROM sms_sequence")
        )[0][0].n
      ) + 3;
    await ledger.query(
      "CREATE TRIGGER service_fault BEFORE INSERT ON sms_sequence FOR EACH ROW BEGIN IF NEW.revision=" +
        blocked +
        " THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='blocked'; END IF; END"
    );
    await post(503);
    assert.equal(await rows(), 1);
    await assert.rejects(openOwner().page());
    await launch(probe(), true);
    await post(503);
    await kill();
    await launch(worker, true); // authority is still refusing the pending append
    await ledger.query("DROP TRIGGER service_fault");
    receiver.workerPort = await launch(worker);
    port = await launch(receiver);
    await launch(probe());
    await Promise.all([post(200), post(200)]);
    assert.equal(await rows(), 1);
    const items = (await openOwner().page()).items;
    assert.equal(items.length, 1);
    assert.equal(items[0].body, form.Body);
    const [[processWorker]] = [...active].filter(([p]) => p.exitCode === null);
    processWorker.kill("SIGKILL");
    await active.get(processWorker);
    await post(503);
    console.log(
      "PASS separate bundles and pinned one-shot probe, signed synthetic HTTPS, wrong driver/config denied, failed final archive 503, restart, one receipt on retry, scoped owner read and worker loss"
    );
  } finally {
    await kill();
  }
}
