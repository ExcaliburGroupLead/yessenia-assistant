// Private protocol. One bounded request per mutually authenticated TLS
// connection. Nothing here can initialize, restore, sweep or export a store.
import { X509Certificate } from "node:crypto";
import { connect, createServer, createSecureContext } from "node:tls";

const protocol = "studio-recovery-v1";
const hex = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const unavailable = () => Error("Recovery unavailable");
function requireValid(ok) {
  if (!ok) throw unavailable();
}
function exact(value, fields) {
  requireValid(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === fields.length &&
      fields.every(k => Object.hasOwn(value, k))
  );
}
function authorize(role, packet) {
  const { operation, change, result } = packet;
  if (operation === "check") {
    requireValid(role === "owner");
    exact(packet, ["operation"]);
    return;
  }
  const finish = operation === "finish";
  requireValid(operation === "begin" || finish);
  exact(
    packet,
    finish ? ["operation", "change", "result"] : ["operation", "change"]
  );
  requireValid(hex(change?.ref));
  if (role === "owner") {
    exact(change, ["kind", "ref"]);
    requireValid(
      change.kind === "remove" && (!finish || typeof result === "boolean")
    );
  } else {
    exact(change, ["kind", "ref", "sender", "proof"]);
    requireValid(
      role === "receiver" &&
        ["stop", "text"].includes(change.kind) &&
        hex(change.sender) &&
        hex(change.proof) &&
        (!finish || ["accepted", "conflict"].includes(result))
    );
  }
}

export function fingerprint(cert) {
  return new X509Certificate(cert).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
}
function tls({ ca, cert, key }, pins) {
  requireValid(
    ca &&
      cert &&
      key &&
      pins.every(hex) &&
      new Set([fingerprint(cert), ...pins]).size === pins.length + 1
  );
  const options = {
    ca,
    cert,
    key,
    minVersion: "TLSv1.3",
    rejectUnauthorized: true,
    ALPNProtocols: [protocol],
  };
  createSecureContext(options); // reject malformed mounts and mismatched key before binding
  return options;
}
function peer(socket) {
  requireValid(
    socket.authorized &&
      socket.alpnProtocol === protocol &&
      !socket.isSessionReused()
  );
  return fingerprint(socket.getPeerCertificate().raw);
}
// Public correlation tag derived from this completed TLS handshake only.
// Never use this as an encryption key. A replay on a fresh socket fails
// across process restarts without a second, fallible nonce database.
export function channel(socket) {
  return socket
    .exportKeyingMaterial(32, "EXPORTER-studio-recovery-v1")
    .toString("hex");
}
const encode = value => JSON.stringify(value) + "\n";
function receive(socket, handler) {
  let bytes = Buffer.alloc(0);
  function consume(chunk) {
    try {
      requireValid(bytes.length + chunk.length <= 1024);
      bytes = Buffer.concat([bytes, chunk]);
      if (!bytes.includes(10)) return;
      socket.off("data", consume);
      socket.once("data", () => socket.destroy());
      const frame = JSON.parse(bytes.toString("utf8"));
      requireValid(bytes.equals(Buffer.from(encode(frame))));
      void handler(frame).catch(() => socket.destroy());
    } catch {
      socket.destroy();
    }
  }
  socket.on("data", consume);
}

export function workerBridge({ identity, receiverPin, ownerPin }, request) {
  const options = tls(identity, [receiverPin, ownerPin]);
  let outstanding = 0;
  const service = createServer(
    { ...options, requestCert: true, handshakeTimeout: 3000 },
    socket => {
      socket.on("error", () => socket.destroy());
      const timer = setTimeout(() => socket.destroy(), 5000);
      socket.once("close", () => clearTimeout(timer));
      try {
        const pin = peer(socket);
        requireValid(pin === receiverPin || pin === ownerPin);
        const role = pin === receiverPin ? "receiver" : "owner";
        const id = channel(socket);
        receive(socket, async frame => {
          exact(frame, ["id", "packet"]);
          requireValid(frame.id === id && outstanding < 8);
          authorize(role, frame.packet);
          outstanding++;
          try {
            const ok = await request(frame.packet);
            if (!socket.destroyed && ok === true)
              socket.end(encode({ id, ok: true }));
            else socket.destroy();
          } finally {
            outstanding--;
          }
        });
      } catch {
        socket.destroy();
      }
    }
  );
  service.maxConnections = 16;
  return service;
}

export function bridgeClient({
  identity,
  workerPin,
  host,
  port,
  servername,
  timeout = 4000,
}) {
  const options = tls(identity, [workerPin]);
  requireValid(
    servername &&
      host &&
      Number.isInteger(port) &&
      port > 0 &&
      port <= 65535 &&
      Number.isInteger(timeout) &&
      timeout > 0 &&
      timeout <= 4500
  );
  return (operation, change, result) =>
    new Promise((resolve, reject) => {
      let socket;
      const timer = setTimeout(() => done(false), timeout);
      let settled = false;
      function done(ok) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket?.destroy();
        if (ok) resolve();
        else reject(unavailable());
      }
      try {
        socket = connect({ ...options, host, port, servername }, () => {
          try {
            requireValid(peer(socket) === workerPin);
            const id = channel(socket);
            const payload = encode({
              id,
              packet: { operation, change, result },
            });
            requireValid(Buffer.byteLength(payload) <= 1024);
            receive(socket, async frame => {
              exact(frame, ["id", "ok"]);
              done(frame.id === id && frame.ok === true);
            });
            socket.write(payload);
          } catch {
            done(false);
          }
        });
        socket.once("error", () => done(false));
        socket.once("close", () => done(false));
      } catch {
        done(false);
      }
    });
}
