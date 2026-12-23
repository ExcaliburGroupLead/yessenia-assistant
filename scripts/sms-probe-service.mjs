// One-shot synthetic driver. Only the private fixture receiver is reachable.
// No destination, user-supplied content, SQL, owner key or provider client.
import { request } from "node:https";
import { checkServerIdentity } from "node:tls";
import { getExpectedTwilioSignature } from "twilio/lib/webhooks/webhooks.js";
import {
  configuration,
  identity,
  material,
  verify,
} from "./sms-service-config.mjs";
import { fingerprint } from "./sms-bridge.mjs";

async function run() {
  const { local, input } = configuration("probe", [
    "tls",
    "receiverPin",
    "receiverPort",
    "token",
    "sid",
    "kind",
  ]);
  material(input.token);
  material(input.receiverPin);
  verify(
    /^[0-9a-f]{32}$/.test(input.sid) &&
      typeof input.sid === "string" &&
      ["text", "stop"].includes(input.kind) &&
      Number.isInteger(input.receiverPort) &&
      input.receiverPort > 0 &&
      input.receiverPort <= 65535 &&
      (local || input.receiverPort === 8443)
  );
  const host = local ? "127.0.0.1" : "inbox-fixture-receiver.railway.internal";
  const form = {
    AccountSid: "AC" + "0".repeat(32),
    MessageSid: "SM" + input.sid,
    From: "+12025550191",
    To: "+12025550100",
    NumMedia: "0",
    Body: input.kind === "stop" ? "STOP" : "fictional body",
  };
  const path = "/api/webhooks/twilio/inbound";
  const authority = "localhost:8443";
  const signature = getExpectedTwilioSignature(
    input.token,
    "https://" + authority + path,
    form
  );
  const signal = AbortSignal.timeout(12000);
  const submit = () =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          ...identity(input.tls),
          host,
          port: input.receiverPort,
          path,
          method: "POST",
          agent: false,
          signal,
          servername: local ? "localhost" : host,
          minVersion: "TLSv1.3",
          rejectUnauthorized: true,
          checkServerIdentity(name, peer) {
            return (
              checkServerIdentity(name, peer) ||
              (fingerprint(peer.raw) !== input.receiverPin
                ? Error("Wrong receiver")
                : undefined)
            );
          },
          headers: {
            Host: authority,
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Twilio-Signature": signature,
          },
        },
        res => {
          let body = "";
          res.on("data", chunk => {
            body += chunk;
            if (body.length > 64) res.destroy(Error("Invalid acknowledgment"));
          });
          res.on("error", reject);
          res.on("end", () =>
            resolve(res.statusCode === 200 && body === "<Response></Response>")
          );
        }
      );
      req.on("error", reject);
      req.end(new URLSearchParams(form).toString());
    });
  verify(await submit());
  verify(await submit());
  console.log(
    "PASS two synthetic acknowledgments. Verify unique receipt separately."
  );
}
run().catch(() => process.exit(1));
