// Single-file Railway verifier. Only GETs to Twilio. Never follow a webhook.
import { createHash } from "node:crypto";

const site = "yessenia-assistant-production.up.railway.app";
const path = "/api/webhooks/twilio/inbound";
const {
  TWILIO_ACCOUNT_SID: account,
  TWILIO_AUTH_TOKEN: token,
  TWILIO_PHONE_NUMBER: number,
} = process.env;
const line =
  "+" + (number || "").replace(/\D/g, "").replace(/^(?=\d{10}$)/, "1");
const api = "https://api.twilio.com/2010-04-01/Accounts/" + account;
const services = "https://messaging.twilio.com/v1/Services";
const unsupported = "unsupported";
const result = {
  sender: unsupported,
  registration: unsupported,
  route: unsupported,
};
const requireMatch = value => {
  if (!value) throw Error();
};

async function get(url) {
  const r = await fetch(url, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
    headers: {
      Authorization:
        "Basic " + Buffer.from(account + ":" + token).toString("base64"),
    },
  });
  if (r.status === 401 || r.status === 403) throw Error("permission");
  requireMatch(r.ok);
  return r.json();
}

function route(raw, method) {
  if (raw === null || raw === "") return "no primary webhook";
  const u = new URL(raw);
  const host = [
    site,
    "demo.twilio.com",
    "handler.twilio.com",
    "webhooks.twilio.com",
  ].includes(u.hostname)
    ? u.hostname
    : "[redacted]";
  const p = [
    path,
    path + "/",
    "/welcome/sms/reply",
    "/welcome/sms/reply/",
    "/sms/reply",
    "/sms",
    "/",
  ].includes(u.pathname)
    ? u.pathname
    : "/[redacted]";
  const verb = ["GET", "POST"].includes(method) ? method : "?";
  const clean = raw === "https://" + u.hostname + u.pathname;
  return verb + " " + host + p + (clean ? "" : " [noncanonical]");
}

try {
  requireMatch(
    /^AC[0-9a-f]{32}$/i.test(account) &&
      token &&
      createHash("sha256").update(line).digest("hex") ===
        "dadd8e305c2c487d02d456c1b1e3f52b17eeac148e374b8ad7958325f230f3cd"
  );
  const numbers = await get(
    api +
      "/IncomingPhoneNumbers.json?PageSize=1&PhoneNumber=" +
      encodeURIComponent(line)
  );
  const [n] = numbers.incoming_phone_numbers;
  requireMatch(
    numbers.incoming_phone_numbers.length === 1 &&
      !numbers.next_page_uri &&
      n.account_sid === account &&
      n.phone_number === line &&
      /^PN[0-9a-f]{32}$/i.test(n.sid)
  );
  const type = ["local", "mobile", "tollfree", "toll-free"].includes(n.type)
    ? n.type
    : unsupported;
  result.sender =
    type + (n.capabilities?.sms === true ? " SMS" : " SMS unconfirmed");
  const list = await get(services + "?PageSize=1&SenderSidQuery=" + n.sid);
  requireMatch(
    Array.isArray(list.services) &&
      list.services.length <= 1 &&
      list.meta?.next_page_url === null
  );
  const [service] = list.services;
  if (service) {
    requireMatch(
      service.account_sid === account && /^MG[0-9a-f]{32}$/i.test(service.sid)
    );
    const match = await get(
      services + "/" + service.sid + "/PhoneNumbers/" + n.sid
    );
    requireMatch(
      match.sid === n.sid &&
        match.phone_number === line &&
        match.account_sid === account &&
        match.service_sid === service.sid
    );
    if (typeof service.us_app_to_person_registered === "boolean") {
      result.registration = service.us_app_to_person_registered
        ? "campaign registered, number unverified"
        : "campaign not registered, number unverified";
    }
    requireMatch(typeof service.use_inbound_webhook_on_number === "boolean");
  } else result.registration = "no associated service, number unverified";

  if (service && !service.use_inbound_webhook_on_number) {
    result.route = route(service.inbound_request_url, service.inbound_method);
  } else if (n.sms_application_sid) {
    requireMatch(/^AP[0-9a-f]{32}$/i.test(n.sms_application_sid));
    const app = await get(
      api + "/Applications/" + n.sms_application_sid + ".json"
    );
    requireMatch(
      app.sid === n.sms_application_sid && app.account_sid === account
    );
    result.route = route(app.sms_url, app.sms_method);
  } else {
    requireMatch(
      n.sms_application_sid === null || n.sms_application_sid === ""
    );
    result.route = route(n.sms_url, n.sms_method);
  }
} catch (e) {
  if (e?.message === "permission") result.route = "permission unavailable";
}
const pass =
  result.sender === "local SMS" &&
  result.registration === "campaign registered, number unverified" &&
  result.route === "POST " + site + path;
console.error(JSON.stringify(result));
if (!pass) process.exitCode = 1;
