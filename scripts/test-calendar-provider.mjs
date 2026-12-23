import assert from "node:assert/strict";
import { build } from "esbuild";
import { generateKeyPair, exportPKCS8, jwtVerify } from "jose";
import { runPilot } from "./calendar-pilot-provider.mjs";

const studio = "working@group.calendar.google.com";
const target = "empty@group.calendar.google.com";
const other = "different@group.calendar.google.com";
const owner = "owner@example.test";
const identity = "fixture@project.iam.gserviceaccount.com";
const env = {
  GOOGLE_CALENDAR_ID: studio,
  GOOGLE_SERVICE_ACCOUNT_KEY: JSON.stringify({
    client_email: identity,
    private_key: "unused-fixture",
  }),
};
const plan = {
  target,
  approved: target,
  action: "exercise",
  eventId: "d".repeat(32),
};
function fixture(conditions = {}) {
  let event, old, token;
  const writes = [],
    probes = [],
    calls = [];
  const config = { ...env },
    selected = { ...plan };
  const path = "/calendar/v3/calendars/" + target;
  const readRole = { role: "writer", scope: { type: "user", value: identity } };
  const tokenFor = async (key, write) => {
    assert.equal(key.client_email, identity);
    token = write ? "exercise" : "read";
    return token;
  };
  const request = async (url, init) => {
    const { origin, pathname, searchParams: params } = new URL(url);
    const route = decodeURIComponent(pathname);
    const method = init.method;
    const data = init.body ? JSON.parse(init.body) : undefined;
    calls.push([method, route]);
    assert.equal(origin, "https://www.googleapis.com");
    assert.equal(init.headers.Authorization, "Bearer " + token);
    assert.equal(init.redirect, "error");
    assert(init.signal);
    if (route === "/calendar/v3/calendars/" + studio) {
      assert.equal(method, "GET");
      assert.equal(params.get("fields"), "id,dataOwner");
      return Response.json({ id: studio, dataOwner: owner });
    }
    if (route === path)
      return Response.json({
        id: conditions.alias ? studio : target,
        dataOwner: conditions.foreignOwner ? "wrong@example.test" : owner,
      });
    if (route === path + "/acl")
      return Response.json({
        ...(conditions.truncated && { nextPageToken: "more" }),
        items: [
          { role: "owner", scope: { type: "user", value: owner } },
          conditions.restricted
            ? { ...readRole, role: "writerWithoutPrivateAccess" }
            : readRole,
          ...(conditions.shared
            ? [{ scope: { type: conditions.shared }, role: "reader" }]
            : []),
        ],
      });
    if (route === path + "/events" && method === "GET") {
      assert.equal(
        params.get("fields"),
        "accessRole,nextPageToken,items(kind)"
      );
      return Response.json({
        accessRole: conditions.role ?? "writer",
        items: conditions.nonempty ? [{ kind: "calendar#event" }] : [],
      });
    }
    if (route === "/calendar/v3/freeBusy") {
      assert.deepEqual(data.items, [{ id: target }]);
      assert.equal(data.timeZone, "America/Chicago");
      const span = event
        ? [{ start: event.start.dateTime, end: event.end.dateTime }]
        : [];
      if (conditions.stale && event?.etag === "v2") span.push(old);
      probes.push(span);
      return Response.json({
        calendars: {
          [target]: conditions.noAccess ? { errors: [{}] } : { busy: span },
        },
      });
    }
    if (route === path + "/events/" + plan.eventId && method === "GET") {
      if (!event)
        return conditions.occupied
          ? Response.json({ id: plan.eventId })
          : new Response(null, { status: 404 });
      return Response.json({
        ...event,
        ...(conditions.edited ? { etag: "v3" } : {}),
        ...(conditions.notes ? { description: "private" } : {}),
      });
    }
    assert.equal(token, "exercise");
    assert.equal(params.get("sendUpdates"), "none");
    writes.push(method);
    if (method === "POST") {
      assert.equal(route, path + "/events");
      assert.equal(data.id, plan.eventId);
      assert.equal(data.visibility, "private");
      assert.equal(data.transparency, "opaque");
      assert.equal(data.summary, "Busy");
      assert.deepEqual(data.reminders, { useDefault: false });
      assert.deepEqual(Object.keys(data).sort(), [
        "end",
        "id",
        "reminders",
        "start",
        "summary",
        "transparency",
        "visibility",
      ]);
      assert.equal(
        Date.parse(data.end.dateTime) - Date.parse(data.start.dateTime),
        1800000
      );
      event = { ...data, etag: "v1" };
      old = { start: event.start.dateTime, end: event.end.dateTime };
      // Switching both the selected test ID and studio binding must not
      // redirect a later read, patch, deletion or availability check.
      selected.target = other;
      config.GOOGLE_CALENDAR_ID = other;
      if (conditions.lost) throw Error("fixture with private information");
      return Response.json({ id: event.id, etag: event.etag });
    }
    assert.equal(route, path + "/events/" + plan.eventId);
    assert.equal(init.headers["If-Match"], event.etag);
    if (method === "PATCH") {
      assert.deepEqual(Object.keys(data).sort(), ["end", "start"]);
      assert.equal(
        Date.parse(data.start.dateTime) - Date.parse(old.start),
        86400000
      );
      if (conditions.conflict) return new Response("private", { status: 412 });
      event = { ...event, ...data, etag: "v2" };
      return Response.json({ id: event.id, etag: event.etag });
    }
    assert.equal(method, "DELETE");
    assert.equal(event.etag, "v2");
    event = undefined;
    return new Response(null, { status: 204 });
  };
  return {
    calls,
    request,
    tokenFor,
    writes,
    probes,
    config,
    selected,
    run: async (args = {}) =>
      runPilot(config, Object.assign(selected, args), request, tokenFor),
  };
}

for (const bad of [
  { target: studio, approved: studio },
  { approved: other },
  { target: "primary", approved: "primary" },
  { eventId: "short" },
  { action: "change" },
]) {
  const f = fixture();
  await assert.rejects(f.run(bad), /separate approved/);
  assert.deepEqual(f.calls, []);
}
const check = fixture();
assert.match(await check.run({ action: "check" }), /No event changes/);
assert(check.calls.every(([method]) => method === "GET"));
assert.equal(check.calls.length, 4);
for (const bad of [
  { alias: true },
  { foreignOwner: true },
  { restricted: true },
  { truncated: true },
  { role: "reader" },
  { role: "writerWithoutPrivateAccess" },
  { shared: "default" },
  { shared: "domain" },
  { shared: "group" },
  { shared: "user" },
  { nonempty: true },
  { noAccess: true },
  { occupied: true },
]) {
  const f = fixture(bad);
  await assert.rejects(f.run(), /Calendar pilot stopped/);
  assert.deepEqual(f.writes, []);
}
for (const [bad, writes] of [
  [{ edited: true }, ["POST"]],
  [{ notes: true }, ["POST"]],
  [{ lost: true }, ["POST"]],
  [{ stale: true }, ["POST", "PATCH"]],
  [{ conflict: true }, ["POST", "PATCH"]],
]) {
  const f = fixture(bad);
  await assert.rejects(
    f.run(),
    error =>
      /Calendar pilot stopped/.test(error.message) &&
      !error.message.includes("private information")
  );
  assert.deepEqual(f.writes, writes);
}
const good = fixture();
assert.match(await good.run(), /Verified private Busy/);
assert.deepEqual(good.writes, ["POST", "PATCH", "DELETE"]);
assert.deepEqual(
  good.probes.map(x => x.length),
  [0, 1, 1, 0]
);
assert.notEqual(good.probes[1][0].start, good.probes[2][0].start);
assert(good.calls.every(([, route]) => !route.includes(other)));
console.log(
  "PASS mocked secondary ownership, ACL, ID, private payload, destination switch, busy/release intervals and uncertain outcomes"
);

// Exercise the actual single-file runner with an ephemeral test-only key.
// The process has no provider access. Neither the key nor the assertion
// is written to disk, included in the bundle or sent over a network.
const { outputFiles } = await build({
  entryPoints: ["scripts/run-calendar-pilot.mjs"],
  bundle: true,
  platform: "node",
  format: "esm",
  minify: true,
  write: false,
});
const { privateKey, publicKey } = await generateKeyPair("RS256", {
  extractable: true,
});
const fake = {
  client_email: identity,
  private_key: await exportPKCS8(privateKey),
};
for (const action of ["check", "exercise"]) {
  const test = fixture();
  const nativeFetch = globalThis.fetch;
  const nativeEnv = process.env;
  try {
    process.env = {
      GOOGLE_CALENDAR_ID: studio,
      GOOGLE_SERVICE_ACCOUNT_KEY: Buffer.from(JSON.stringify(fake)).toString(
        "base64"
      ),
      PILOT_APPROVED_ID: target,
      PILOT_CALENDAR_ID: target,
      ...(action === "exercise" && {
        PILOT_ACTION: action,
        PILOT_EVENT_ID: plan.eventId,
      }),
    };
    globalThis.fetch = async (url, init) => {
      if (url !== "https://oauth2.googleapis.com/token")
        return test.request(url, init);
      assert.equal(init.redirect, "error");
      const { payload } = await jwtVerify(
        init.body.get("assertion"),
        publicKey,
        { issuer: identity, audience: url }
      );
      assert.equal(payload.sub, undefined);
      assert.equal(
        payload.scope
          .split(" ")
          .includes("https://www.googleapis.com/auth/calendar.events"),
        action === "exercise"
      );
      return Response.json({
        access_token: await test.tokenFor(fake, action === "exercise"),
      });
    };
    await import(
      "data:text/javascript;base64," +
        Buffer.from(outputFiles[0].contents).toString("base64") +
        "#" +
        action
    );
    assert.deepEqual(
      test.writes,
      action === "exercise" ? ["POST", "PATCH", "DELETE"] : []
    );
  } finally {
    process.env = nativeEnv;
    globalThis.fetch = nativeFetch;
  }
}
console.log(
  "PASS bundled entry with mocked Google transport, read-only default and explicit lifecycle"
);
