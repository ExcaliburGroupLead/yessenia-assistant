// Receiver for the tmpfs trial test only. No application launcher loads this.
// The parent supplies only a local port and disposable signing material.
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";

const { TEST_MYSQL_PORT: port, RESTORED_FIXTURE: mode } = process.env;
assert(process.send && mode === "local-only" && !process.env.DATABASE_URL);
assert(/^\d+$/.test(port) && Number(port) >= 1024 && Number(port) < 65536);
assert.equal(process.env.AUTOMATED_MESSAGING_ENABLED, "false");
assert.equal(process.env.NODE_ENV, "production");
assert.equal(process.env.TWILIO_PHONE_NUMBER, "+12025550100");
process.env.DATABASE_URL =
  "mysql://root@127.0.0.1:" + port + "/yessie_owner_trial_v1";
await import("./restored-admin-stubs.mjs"); // deny all provider requests and non-fixture sockets
const { registerWebhooks } = await import("../server/webhooks.ts");
const app = express();
app.use(express.urlencoded({ extended: false }));
app.use((req, res, next) => {
  if (
    req.method === "POST" &&
    req.url === "/api/webhooks/twilio/inbound" &&
    req.body?.From === "+12025550101" &&
    req.body.To === process.env.TWILIO_PHONE_NUMBER
  ) {
    return next();
  }
  res.sendStatus(404);
});
registerWebhooks(app);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
process.on("disconnect", () => process.exit(0));
process.send(server.address().port);
