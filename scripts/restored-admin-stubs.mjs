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
globalThis.fetch = async () => deny();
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
  google.auth.OAuth2.prototype.getToken = async function (code) {
    if (
      ![
        "owner",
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
        email:
          idToken + "@" + (idToken === "owner" ? "gmail.com" : "example.test"),
        email_verified: idToken !== "unverified",
        name: idToken,
      }),
    };
  };
}
