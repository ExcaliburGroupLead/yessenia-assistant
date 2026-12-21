// Run only inside the authorized studio app service. No database, primary
// calendar fallback, event-list access, incoming request or credential export.
import { google } from "googleapis";
import { TZDate } from "@date-fns/tz";
import { pathToFileURL } from "node:url";

export async function busyWindow(env, now = new Date(), api = google) {
  const zone = "America/Chicago";
  const id = env.GOOGLE_CALENDAR_ID?.trim();
  if (!id || id.toLowerCase() === "primary")
    return { error: "Explicit studio calendar ID required" };
  let auth;
  try {
    const raw = env.GOOGLE_SERVICE_ACCOUNT_KEY.trim();
    const key = JSON.parse(
      raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")
    );
    if (!key.client_email || !key.private_key) throw Error();
    auth = new api.auth.JWT({
      email: key.client_email,
      key: key.private_key,
      scopes: ["https://www.googleapis.com/auth/calendar.events.freebusy"],
    });
  } catch {
    return { error: "Service account configuration unavailable or invalid" };
  }
  const start = new TZDate(now, zone);
  const end = new TZDate(now, zone);
  end.setDate(end.getDate() + 7);
  const window = { from: start.toISOString(), until: end.toISOString(), zone };
  try {
    const { data } = await api.calendar({ version: "v3", auth }).freebusy.query(
      {
        requestBody: {
          timeMin: window.from,
          timeMax: window.until,
          timeZone: zone,
          items: [{ id }],
        },
      },
      { timeout: 10000, retry: false }
    );
    const cal = data.calendars?.[id];
    if (!Array.isArray(cal?.busy) || cal.errors?.length)
      return {
        error: "Studio calendar unavailable or not shared for free/busy",
      };
    return { ...window, busy: cal.busy.length > 0 };
  } catch (e) {
    return {
      error: [401, 403].includes(e?.response?.status)
        ? "Free/busy access denied"
        : "Free/busy request unsuccessful",
    };
  }
}

if (
  !process.argv[1] ||
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  busyWindow(process.env)
    .then(result => {
      console.log(JSON.stringify(result));
      if (result.error) process.exitCode = 1;
    })
    .catch(() => {
      console.error("Unable to check availability");
      process.exitCode = 1;
    });
}
