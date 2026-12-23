// Loaded only in disposable test children, never by either launcher.
import { google } from "googleapis";
import { Socket } from "node:net";
import { syncBuiltinESMExports } from "node:module";
import timers from "node:timers";
import http from "node:http";
import https from "node:https";

const port = Number(process.env.TEST_MYSQL_PORT);
if (!port || process.env.RESTORED_FIXTURE !== "local-only")
  throw Error("Fixture required");
const deny = () => {
  console.log("TEST unexpected outbound");
  throw Error("Provider access forbidden");
};
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const [first, host] = Array.isArray(args[0]) ? args[0] : args;
  const destination = typeof first === "object" ? first : { port: first, host };
  if (destination.host !== "127.0.0.1" || Number(destination.port) !== port)
    return deny();
  return connect.apply(this, args);
};
const fakeStripe = process.env.TRIAL_STRIPE_KEY === "sk_test_fixture" && process.env.DASHBOARD_MODE === "local-synthetic";
const hasEndpoint = process.env.FIXTURE_ENDPOINT === "installed";
const studioHook = process.env.PUBLIC_BASE_URL + "/api/webhooks/stripe";
const fakeModel = process.env.TRIAL_DRAFT_KEY === "model-fixture" && process.env.DASHBOARD_MODE === "local-synthetic";
let generations = 0;
globalThis.fetch = async (url, init) => {
  if (fakeModel && url === "https://api.openai.com/v1/chat/completions") {
    console.log("fixture generation requested");
    const data = JSON.parse(init.body);
    if (new Headers(init.headers).get("authorization") !== "Bearer model-fixture" ||
        init.method !== "POST" || init.redirect !== "error" ||
        data.messages.length !== 2 || data.store !== false || data.max_completion_tokens !== 100 ||
        !init.body.includes("8:30 AM to 6:00 PM Central") || !init.body.includes("$51") ||
        /Synthetic Studio|Private example|@|fake-secret|clientId|messageId/.test(init.body)) return deny();
    if (++generations === 2) return Response.json({error:{message:"private provider detail"}},{status:429});
    return Response.json({choices:[{finish_reason:"stop",message:{content:
      "Our 30-minute Assisted Stretching session costs $51. Monday hours are 8:30 AM to 6:00 PM Central."
    }}]});
  }
  if (!fakeStripe || new Headers(init?.headers).get("authorization") !== "Bearer sk_test_fixture" || init.redirect !== "error") return deny();
  const endpoint = {url:studioHook,status:"enabled",id:"we_fixture",enabled_events:["checkout.session.completed","payment_intent.succeeded"],livemode:false};
  if (init.method === "GET") {
    if(url==="https://api.stripe.com/v1/balance") return Response.json({object:"balance",livemode:false});
    if(url==="https://api.stripe.com/v1/webhook_endpoints?limit=100") return Response.json({object:"list",has_more:false,data:hasEndpoint?[endpoint]:[]});
    if(url==="https://api.stripe.com/v1/payment_intents/pi_fixture") return Response.json({id:"pi_fixture",object:"payment_intent",livemode:false,status:"succeeded",currency:"usd",amount_received:100,amount:100,metadata:{purpose:"studio_sandbox_only"}});
  }
  if (init.method==="POST" && !hasEndpoint && url==="https://api.stripe.com/v1/webhook_endpoints" && init.body.get("url")===studioHook && init.body.getAll("enabled_events[]").join()===endpoint.enabled_events.join() && init.headers["Idempotency-Key"]) {
    return Response.json({...endpoint,secret:"whsec_fixture"});
  }
  return deny();
};
http.get = http.request = https.get = https.request = deny;
const interval = timers.setInterval;
globalThis.setInterval = timers.setInterval = function (fn, ms, ...args) {
  if (ms === 3600000) console.log("TEST hourly timer");
  return interval(fn, ms, ...args);
};
syncBuiltinESMExports();
google.calendar = () => {
  console.log("TEST calendar client");
  return {
    events: {
      get: async ({ calendarId, eventId }) => {
        if (
          calendarId !== "synthetic@example.test" ||
          eventId !== "fixture-event"
        )
          return deny();
        console.log("TEST calendar lookup");
        return { data: { status: "confirmed" } };
      },
      insert: deny,
      patch: deny,
      delete: deny,
      list: deny,
    },
    freebusy: { query: deny },
  };
};
if (process.env.DASHBOARD_MODE === "local-synthetic") {
  // Keep the SDK-built parameters, but even a missed interception must
  // never navigate a synthetic identity to an actual sign-in provider.
  const authorize = google.auth.OAuth2.prototype.generateAuthUrl;
  google.auth.OAuth2.prototype.generateAuthUrl = function (options) {
    const url = new URL(authorize.call(this, options));
    if (url.origin !== "https://accounts.google.com") return deny();
    url.hostname = "identity.example.test";
    return url.href;
  };
  google.auth.OAuth2.prototype.getToken = async function (code) {
    if (
      ![
        "owner",
        "delegate",
        "first",
        "second",
        "unlinked",
        "unverified",
        "unmanaged",
      ].includes(code)
    )
      return deny();
    return { tokens: { id_token: code } };
  };
  google.auth.OAuth2.prototype.verifyIdToken = async function ({
    idToken,
    audience,
  }) {
    if (audience !== "fake-id") return deny();
    return {
      getPayload: () => ({
        sub: idToken,
        email: idToken + "@example.test",
        hd: ["owner", "delegate"].includes(idToken) ? "example.test" : undefined,
        email_verified: idToken !== "unverified",
        name: idToken,
      }),
    };
  };
}
