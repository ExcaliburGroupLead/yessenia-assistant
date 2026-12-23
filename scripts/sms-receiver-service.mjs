// A private synthetic HTTPS adapter, with no live switch or owner API.
import { createServer } from "node:https";
import express from "express";
import mysql from "mysql2/promise";
import { checkInboxRole } from "../server/inbox/access.ts";
import { retainedInbox } from "../server/inbox/store.ts";
import { serialRecoveryGate } from "../server/inbox/durability.ts";
import { signedSmsWebhook } from "../server/trial/inboundSms.ts";
import { bridgeClient, fingerprint } from "./sms-bridge.mjs";
import {
  configuration,
  identity,
  listen,
  material,
  sql,
  verify,
  workerHost,
} from "./sms-service-config.mjs";

async function start() {
  const { local, input } = configuration("receiver", [
    "tls",
    "driverPin",
    "bridge",
    "workerPin",
    "workerPort",
    "writer",
    "master",
    "token",
  ]);
  const line = "+12025550100";
  const master = material(input.master);
  material(input.token);
  material(input.driverPin);
  verify(input.token !== input.master && (local || input.workerPort === 9443));
  const remote = bridgeClient({
    identity: identity(input.bridge),
    workerPin: input.workerPin,
    port: input.workerPort,
    host: workerHost(local),
    servername: local ? "localhost" : workerHost(local),
  });
  const rx = mysql.createPool({
    ...sql(local, input.writer, "studio_sms_rx"),
    connectionLimit: 2,
    queueLimit: 4,
  });
  await checkInboxRole(rx, "studio_sms_rx", master, line);
  const { receive } = retainedInbox(
    { rx },
    master,
    line,
    serialRecoveryGate(remote)
  );
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (
      !req.socket.authorized ||
      fingerprint(req.socket.getPeerCertificate().raw) !== input.driverPin
    )
      return res.status(403).end();
    next();
  });
  signedSmsWebhook(
    {
      origin: "https://localhost:8443",
      account: "AC" + "0".repeat(32),
      line,
      token: input.token,
      synthetic: true,
    },
    receive
  )(app);
  app.use((_req, res) => res.status(404).end());
  app.use((_error, _req, res, _next) => res.status(503).end());
  const service = createServer(
    {
      ...identity(input.tls),
      requestCert: true,
      rejectUnauthorized: true,
      minVersion: "TLSv1.3",
      handshakeTimeout: 3000,
      requestTimeout: 12000,
      headersTimeout: 4000,
    },
    app
  );
  service.maxConnections = 8;
  await listen(service, local, 8443);
  process.once("SIGTERM", () =>
    service.close(async () => {
      await rx.end();
      process.exit(0);
    })
  );
}
start().catch(() => process.exit(1));
