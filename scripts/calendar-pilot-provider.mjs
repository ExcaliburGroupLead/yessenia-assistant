// One-shot script capability. No website, inbox, app DB, calendar discovery,
// OAuth fallback or change to the configured studio destination.
import { SignJWT, importPKCS8 } from "jose";
import { exercisePilot } from "./calendar-pilot.mjs";

const apiBase = "https://www.googleapis.com/calendar/v3";
const tokenUrl = "https://oauth2.googleapis.com/token";
const partial = { redirect: "error" };

async function googleToken(key, write, request) {
  const now = Math.floor(Date.now() / 1000);
  const scope = [
    "calendar.calendars.readonly",
    "calendar.acls.readonly",
    "calendar.events.freebusy",
    write ? "calendar.events" : "calendar.events.readonly",
  ]
    .map(name => "https://www.googleapis.com/auth/" + name)
    .join(" ");
  const assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(key.client_email)
    .setAudience(tokenUrl)
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(await importPKCS8(key.private_key, "RS256"));
  const response = await request(tokenUrl, {
    ...partial,
    method: "POST",
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw Error();
  const token = (await response.json()).access_token;
  if (!token || typeof token !== "string") throw Error();
  return token;
}

function serviceKey(raw) {
  const value = raw.trim();
  const key = JSON.parse(
    value.startsWith("{") ? value : Buffer.from(value, "base64").toString()
  );
  if (
    !/^[a-z0-9.-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/.test(
      key.client_email
    ) ||
    !key.private_key
  )
    throw Error();
  return key;
}

// Both the test destination and the operator's independent approval are
// per-run inputs. Never fall back to primary or the studio calendar.
export async function runPilot(
  env,
  plan,
  request = fetch,
  tokenFor = googleToken
) {
  const studio = env.GOOGLE_CALENDAR_ID?.trim();
  const { target, approved, action, eventId } = plan;
  const write = action === "exercise";
  if (
    !studio ||
    studio.toLowerCase() === "primary" ||
    typeof target !== "string" ||
    !/^[a-z0-9_-]+@group\.calendar\.google\.com$/.test(target) ||
    target !== approved ||
    target === studio.toLowerCase() ||
    (!write && action !== "check") ||
    (write && !/^[a-f0-9]{32}$/.test(eventId))
  ) {
    throw Error(
      "An explicit, separate approved test calendar and valid operation are required"
    );
  }
  let stage = "service authorization";
  try {
    const key = serviceKey(env.GOOGLE_SERVICE_ACCOUNT_KEY);
    const token = await tokenFor(key, write, request);
    const calendar = id => "/calendars/" + encodeURIComponent(id);
    const dest = calendar(target);
    const events = dest + "/events";
    const event = events + "/" + eventId;
    async function call(path, params, method = "GET", body, etag) {
      // Even a changed runtime destination cannot redirect a write.
      if (
        method !== "GET" &&
        path !== "/freeBusy" &&
        (!write ||
          ![event, events].includes(path) ||
          params.sendUpdates !== "none" ||
          (method !== "POST" && !etag))
      )
        throw Error();
      const url = new URL(apiBase + path);
      url.search = new URLSearchParams(params).toString();
      const r = await request(url.href, {
        ...partial,
        signal: AbortSignal.timeout(8000),
        method,
        headers: {
          Authorization: "Bearer " + token,
          ...(body && { "Content-Type": "application/json" }),
          ...(etag && { "If-Match": etag }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      if (!r.ok)
        throw Object.assign(Error(), { response: { status: r.status } });
      return r.status === 204 ? undefined : r.json();
    }

    stage = "studio and secondary calendar ownership";
    const source = await call(calendar(studio), { fields: "id,dataOwner" });
    const secondary = await call(dest, { fields: "id,dataOwner" });
    if (
      source.id !== studio ||
      secondary.id !== target ||
      !secondary.dataOwner ||
      secondary.dataOwner !== (source.dataOwner || source.id) ||
      secondary.dataOwner === key.client_email
    )
      throw Error();

    stage = "private sharing";
    const acl = await call(dest + "/acl", {
      fields: "nextPageToken,items(role,scope(type,value))",
      showDeleted: "false",
    });
    const rules = acl.items?.filter(r => r.role !== "none");
    if (
      acl.nextPageToken ||
      rules?.length !== 2 ||
      !rules.every(r => r.scope?.type === "user") ||
      !rules.some(
        r => r.role === "owner" && r.scope.value === secondary.dataOwner
      ) ||
      !rules.some(
        r => r.role === "writer" && r.scope.value === key.client_email
      )
    )
      throw Error();

    stage = "edit permission and empty calendar";
    // kind is a constant resource type. No appointment IDs, text or dates.
    const access = await call(events, {
      fields: "accessRole,nextPageToken,items(kind)",
      maxResults: "1",
      showDeleted: "false",
    });
    if (
      access.accessRole !== "writer" ||
      access.nextPageToken ||
      (access.items !== undefined &&
        (!Array.isArray(access.items) || access.items.length))
    )
      throw Error();
    if (!write)
      return "Verified separate, owner-matched private test calendar with edit access. No event changes.";

    // Pin both IDs. An unrelated calendar or a changed event must never be
    // patched or deleted. Only the generated probe is read in detail.
    let version;
    const adapter = {};
    for (const op of ["get", "insert", "patch", "delete"]) {
      adapter[op] = async (req, opts) => {
        stage = "test event " + op;
        if (
          req.calendarId !== target ||
          opts.retry !== false ||
          (op === "insert" ? req.requestBody.id : req.eventId) !== eventId
        )
          throw Error();
        if (op === "get") {
          const data = await call(event, {
            fields: version ? req.fields : "id",
          });
          if (
            !version ||
            (data.status !== "cancelled" && data.etag !== version)
          )
            throw Error();
          return { data };
        }
        if (
          op === "insert"
            ? version
            : !version || opts.headers["If-Match"] !== version
        )
          throw Error();
        const result = await call(
          op === "insert" ? events : event,
          {
            sendUpdates: req.sendUpdates,
            ...(op !== "delete" && { fields: "id,etag" }),
          },
          { insert: "POST", patch: "PATCH", delete: "DELETE" }[op],
          req.requestBody,
          version
        );
        if (op !== "delete") {
          if (result?.id !== eventId || !result.etag) throw Error();
          version = result.etag;
        }
      };
    }
    async function verifyWindows(first, moved, expected) {
      stage = "busy intervals after " + expected;
      const data = await call(
        "/freeBusy",
        {
          fields: "calendars",
        },
        "POST",
        {
          timeMin: first.start.dateTime,
          timeMax: moved.end.dateTime,
          timeZone: "America/Chicago",
          items: [{ id: target }],
        }
      );
      const result = data?.calendars?.[target];
      const window =
        expected === "create" ? first : expected === "move" ? moved : null;
      if (
        result?.errors?.length ||
        !Array.isArray(result?.busy) ||
        result.busy.length !== Number(!!window) ||
        (window &&
          ["start", "end"].some(
            k =>
              Date.parse(result.busy[0][k]) !== Date.parse(window[k].dateTime)
          ))
      )
        throw Error();
    }
    const now = new Date(Math.ceil(Date.now() / 60000) * 60000);
    await exercisePilot(
      { events: adapter },
      target,
      approved,
      eventId,
      now,
      verifyWindows
    );
    return "Verified private Busy block, move, release of original time and cancellation.";
  } catch {
    // Never print token, identity, calendar ID, event body or raw API errors.
    throw Error(
      "Calendar pilot stopped at " +
        stage +
        ". Do not replay an uncertain write."
    );
  }
}
