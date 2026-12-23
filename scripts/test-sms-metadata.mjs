// Exercise the one-file operator check in a new process with fake variables and no network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const digest = s => createHash("sha256").update(s).digest("hex");
const original = readFileSync(
  new URL("./verify-sms-metadata.mjs", import.meta.url),
  "utf8"
);
const pin = readFileSync(
  new URL("../server/dashboard/start.ts", import.meta.url),
  "utf8"
).match(/update\(line\)\.digest\("hex"\)\s*!==\s*"([a-f0-9]{64})"/)?.[1];
assert(pin && original.includes(pin));
const line = "+12025550100";
const account = "AC" + "0".repeat(32);
const phone = "PN" + "a".repeat(32);
const service = "MG" + "1".repeat(32);
const app = "AP" + "2".repeat(32);
const host = "yessenia-assistant-production.up.railway.app";
const path = "/api/webhooks/twilio/inbound";
const number = {
  account_sid: account,
  phone_number: line,
  sid: phone,
  type: "local",
  capabilities: { sms: true },
  sms_url: "https://" + host + path,
  sms_method: "POST",
  sms_application_sid: null,
};
const mg = {
  sid: service,
  account_sid: account,
  use_inbound_webhook_on_number: true,
  us_app_to_person_registered: true,
};
const member = {
  sid: phone,
  account_sid: account,
  phone_number: line,
  service_sid: service,
};
const api = "https://api.twilio.com/2010-04-01/Accounts/" + account;
const services = "https://messaging.twilio.com/v1/Services";
const nums = (n = number) => [
  api + "/IncomingPhoneNumbers.json?PageSize=1&PhoneNumber=%2B12025550100",
  { incoming_phone_numbers: [n], next_page_uri: null },
];
const list = (...values) => [
  services + "?PageSize=1&SenderSidQuery=" + phone,
  { services: values, meta: { next_page_url: null } },
];
const match = [services + "/" + service + "/PhoneNumbers/" + phone, member];
function test(data, pass = false, configured = line) {
  const fake = `
const calls=${JSON.stringify(data)};
globalThis.fetch=async (url,init)=>{
 const [expected,json]=calls.shift()??[];
 if(url!==expected || init.method!=="GET" || init.redirect!=="error" || init.body!==undefined ||
 init.headers.Authorization!=="Basic "+Buffer.from("${account}:private-test-token").toString("base64"))
 throw Error("unexpected request");
 return json===403 ? new Response("unreported error",{status:403}) : Response.json(json);
};
process.on("exit",()=>{if(calls.length)process.exitCode=2});
`;
  const out = spawnSync(process.execPath, ["--input-type=module"], {
    input: fake + original.replace(pin, digest(line)),
    env: {
      TWILIO_ACCOUNT_SID: account,
      TWILIO_PHONE_NUMBER: configured,
      TWILIO_AUTH_TOKEN: "private-test-token",
    },
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(out.status, pass ? 0 : 1);
  assert.equal(out.stdout, "");
  assert.doesNotMatch(
    out.stderr,
    /private|unreported|202555|[a-f\d]{24}|authorization|password|@|\?|#/i
  );
  const result = JSON.parse(out.stderr);
  assert.deepEqual(Object.keys(result), ["sender", "registration", "route"]);
  return result;
}
assert.equal(
  test([nums(), list(mg), match], true).route,
  "POST " + host + path
);
assert.equal(test([], false, "+12025550101").sender, "unsupported");
assert.equal(
  test([nums({ ...number, phone_number: "+12025550101" })]).sender,
  "unsupported"
);
assert.equal(
  test([nums(), list()]).registration,
  "no associated service, number unverified"
);
assert.equal(
  test([nums(), list({ ...mg, us_app_to_person_registered: false }), match])
    .registration,
  "campaign not registered, number unverified"
);
assert.equal(
  test([nums(), list(mg), [match[0], { ...member, sid: "other" }]]).route,
  "unsupported"
);
assert.equal(test([[nums()[0], 403]]).route, "permission unavailable");
assert.equal(
  test([
    nums(),
    list({
      ...mg,
      use_inbound_webhook_on_number: false,
      inbound_method: "POST",
      inbound_request_url:
        "https://private:password@private.invalid/private/123456789?token=private#private",
    }),
    match,
  ]).route,
  "POST [redacted]/[redacted] [noncanonical]"
);
assert.equal(
  test([
    nums(),
    list({
      ...mg,
      use_inbound_webhook_on_number: false,
      inbound_request_url: null,
    }),
    match,
  ]).route,
  "no primary webhook"
);
assert.equal(
  test([
    nums({ ...number, sms_application_sid: app }),
    list(),
    [
      api + "/Applications/" + app + ".json",
      {
        sid: app,
        account_sid: account,
        sms_method: "GET",
        sms_url: "https://demo.twilio.com/welcome/sms/reply",
      },
    ],
  ]).route,
  "GET demo.twilio.com/welcome/sms/reply"
);
assert.equal(
  test([nums({ ...number, capabilities: { sms: false } }), list(mg), match])
    .sender,
  "local SMS unconfirmed"
);
console.log(
  "PASS 11 synthetic cases for exact sender, campaign, route precedence, permission and redaction"
);
