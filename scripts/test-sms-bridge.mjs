import assert from "node:assert/strict";
import { connect, createServer } from "node:tls";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { bridgeClient, workerBridge, channel } from "./sms-bridge.mjs";
import { identities } from "./sms-bridge-fixture.mjs";

const { service, receiver, owner, other, client } = identities();
const wrong = identities();
let executed = 0;
let mode = "accept";
const serve = () =>
  workerBridge(service, async () => {
    executed++;
    if (mode === "fail") throw Error("synthetic internal SQL failure");
    if (mode === "slow") await delay(350);
    return mode !== "deny";
  });
const listen = async (server, port = 0) => {
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
};
const close = server => new Promise(resolve => server.close(resolve));
const tag = () => randomBytes(32).toString("hex");
const change = { kind: "stop", ref: tag(), sender: tag(), proof: tag() };
const remove = { kind: "remove", ref: tag() };
let server = serve();
const port = await listen(server);
const rx = bridgeClient(client(receiver, port)),
  review = bridgeClient(client(owner, port));
const denied = promise =>
  assert.rejects(promise, { message: "Recovery unavailable" });
// Capture a valid plaintext frame as the authorized caller and replay it
// on a second authenticated channel before and after a worker restart.
let saved;
async function raw(tamper) {
  const socket = connect({
    ...receiver,
    host: "127.0.0.1",
    port,
    servername: "localhost",
    ALPNProtocols: ["studio-recovery-v1"],
    minVersion: "TLSv1.3",
  });
  socket.on("error", () => socket.destroy());
  socket.setTimeout(2000, () => socket.destroy());
  let data = "";
  socket.on("data", chunk => (data += chunk));
  const ended = new Promise(resolve => socket.once("close", resolve));
  await once(socket, "secureConnect");
  const id = channel(socket);
  const wire =
    JSON.stringify({ id, packet: { operation: "begin", change } }) + "\n";
  if (!saved) saved = wire;
  socket.write(tamper(wire));
  await ended;
  return { id, data };
}
try {
  await rx("begin", change);
  await rx("finish", change, "accepted");
  await review("check");
  await review("begin", remove);
  await review("finish", remove, true);
  await denied(rx("check"));
  await denied(rx("begin", remove));
  await denied(review("finish", change, "accepted"));
  await denied(rx("finish", change, true));
  await denied(review("restore"));
  await denied(rx("begin", { ...change, body: "synthetic" }));
  await denied(rx("begin", { ...change, proof: "x".repeat(1500) }));
  for (const patch of [
    { identity: other },
    { workerPin: tag() },
    { servername: "wrong.invalid" },
    { identity: { ...wrong.owner, ca: owner.ca } },
  ]) {
    await denied(bridgeClient({ ...client(owner, port), ...patch })("check"));
  }
  assert.throws(() =>
    workerBridge({ ...service, ownerPin: service.receiverPin }, () => true)
  );
  assert.equal(executed, 5);
  console.log(
    "PASS distinct mTLS roles, untrusted CA, unknown peer, server name and pin, invalid verbs and oversized data denied"
  );
  const first = await raw(wire => wire);
  assert.deepEqual(JSON.parse(first.data), { id: first.id, ok: true });
  assert.equal((await raw(() => saved)).data, "");
  assert.equal((await raw(wire => wire + wire)).data, "");
  await close(server);
  await denied(review("check"));
  server = serve();
  await listen(server, port);
  assert.equal((await raw(() => saved)).data, "");
  assert.equal(executed, 6);
  await rx("begin", change);
  console.log(
    "PASS stale packet refused before and after restart, fresh logical retry accepted"
  );
  mode = "fail";
  await denied(review("check"));
  mode = "deny";
  await denied(rx("finish", change, "accepted"));
  mode = "slow";
  await denied(
    bridgeClient({ ...client(receiver, port), timeout: 120 })("begin", change)
  );
  assert.equal(executed, 10);
  await delay(400);
  await close(server);
  for (const reply of [first.data, "", JSON.stringify({ ok: true }) + "\n"]) {
    server = createServer(
      {
        ...service.identity,
        requestCert: true,
        rejectUnauthorized: true,
        ALPNProtocols: ["studio-recovery-v1"],
      },
      s => {
        s.on("error", () => s.destroy());
        s.once("data", () => s.end(reply));
      }
    );
    await listen(server, port);
    await denied(review("check"));
    await close(server);
  }
  console.log(
    "PASS thrown and negative commits, timeout, dropped reply, unbound or replayed acknowledgment fail closed"
  );
} finally {
  if (server.listening) await close(server);
}
