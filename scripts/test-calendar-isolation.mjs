import assert from "node:assert/strict";
import { busyWindow } from "./calendar-busy.mjs";
import { exercisePilot } from "./calendar-pilot.mjs";
const testId = "fixture@group.calendar.google.com",
  id = "a".repeat(32);
const now = new Date("2027-03-12T18:00:00Z");
const env = {
  GOOGLE_CALENDAR_ID: "studio@example.test",
  GOOGLE_SERVICE_ACCOUNT_KEY: JSON.stringify({
    client_email: "fixture",
    private_key: "fake",
  }),
};
let data;
const google = {
  auth: {
    JWT: class {
      constructor({ scopes }) {
        assert.deepEqual(scopes, [
          "https://www.googleapis.com/auth/calendar.events.freebusy",
        ]);
      }
    },
  },
  calendar: () => ({
    freebusy: {
      query: async ({ requestBody: b }) => {
        assert.deepEqual(b.items, [{ id: env.GOOGLE_CALENDAR_ID }]);
        assert.equal(
          Date.parse(b.timeMax) - Date.parse(b.timeMin),
          167 * 3600000
        );
        return { data: { calendars: { [env.GOOGLE_CALENDAR_ID]: data } } };
      },
    },
  }),
};
for (const busy of [[], [{ start: "hidden", end: "hidden" }]]) {
  data = { busy };
  const result = await busyWindow(env, now, google);
  assert.equal(result.busy, !!busy.length);
  assert.deepEqual(Object.keys(result), ["from", "until", "zone", "busy"]);
}
data = { errors: [{ reason: "notFound" }], busy: [] };
assert.ok((await busyWindow(env, now, google)).error);
assert.ok(
  (await busyWindow({ ...env, GOOGLE_CALENDAR_ID: "primary" }, now, google))
    .error
);
const writes = [];
let event;
const api = { events: {} };
for (const op of ["get", "insert", "patch", "delete"])
  api.events[op] = async (req, opts) => {
    assert.equal(req.calendarId, testId);
    assert.equal(opts.retry, false);
    if (op === "get") {
      if (!event) throw { response: { status: 404 } };
      return { data: event };
    }
    writes.push(op);
    assert.equal(req.sendUpdates, "none");
    if (op === "insert") {
      assert.equal(event, undefined);
      assert.equal(req.requestBody.summary, "Busy");
      assert.deepEqual(Object.keys(req.requestBody).sort(), [
        "end",
        "id",
        "reminders",
        "start",
        "summary",
        "transparency",
        "visibility",
      ]);
      event = { ...req.requestBody, etag: "v1" };
    } else {
      assert.equal(opts.headers["If-Match"], event.etag);
      if (op === "patch") {
        assert.deepEqual(Object.keys(req.requestBody).sort(), ["end", "start"]);
        event = { ...event, ...req.requestBody, etag: "v2" };
      } else event = undefined;
    }
  };
await assert.rejects(
  exercisePilot(api, env.GOOGLE_CALENDAR_ID, testId, id, now)
);
await assert.rejects(exercisePilot(api, "primary", "primary", id, now));
const phases = [];
await exercisePilot(
  api,
  testId,
  testId,
  id,
  now,
  async (first, moved, step) => {
    phases.push(step);
    if (step === "create" || step === "move") {
      const slot = step === "create" ? first : moved;
      assert.deepEqual(event.start, slot.start);
      assert.deepEqual(event.end, slot.end);
    } else assert.equal(event, undefined);
  }
);
assert.deepEqual(phases, ["preflight", "create", "move", "cancel"]);
assert.deepEqual(writes, ["insert", "patch", "delete"]);
assert.equal(event, undefined);
console.log(
  "PASS mock busy, empty, unavailable and DST. Isolated busy block create, move and cancel twice produced exactly three writes."
);
