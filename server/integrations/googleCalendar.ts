import { automaticMessagesEnabled } from "../automation";
/**
 * Google Calendar Integration
 * ───────────────────────────
 * Preferred auth is a SERVICE ACCOUNT (locked decision #4): set
 * GOOGLE_SERVICE_ACCOUNT_KEY (the JSON key file contents, raw or base64) and
 * GOOGLE_CALENDAR_ID,
 * and share that calendar with the service-account email. No token expiry, no
 * verification. Falls back to the (deferred) user OAuth refresh token if a
 * service account isn't configured. With neither, calendar sync is simply off.
 */

import { google, calendar_v3 } from "googleapis";
import { TZDate } from "@date-fns/tz";
import { createOAuth2Client, isGoogleConfigured } from "./gmail";
import { BUSINESS_TIMEZONE } from "@shared/const";

// ─── Auth (service account preferred, OAuth fallback) ─────────────────────────

/**
 * Parse the service-account key from either raw JSON (pasted straight from the
 * downloaded key file) or base64-encoded JSON. Both are accepted so the value
 * "just works" however it was set in the host's env UI.
 */
function parseServiceAccountKey(
  raw: string
): { client_email: string; private_key: string } | null {
  const valid = (v: unknown): v is { client_email: string; private_key: string } =>
    !!v &&
    typeof (v as { client_email?: unknown }).client_email === "string" &&
    typeof (v as { private_key?: unknown }).private_key === "string";

  const attempt = (s: string) => {
    try {
      const j = JSON.parse(s);
      return valid(j) ? j : null;
    } catch {
      return null;
    }
  };

  const trimmed = raw.trim();
  // Raw JSON first (starts with '{'), then base64-decoded JSON.
  const asJson = attempt(trimmed);
  if (asJson) return asJson;
  try {
    const decoded = attempt(Buffer.from(trimmed, "base64").toString("utf-8"));
    if (decoded) return decoded;
  } catch {
    /* fall through */
  }
  return null;
}

function getServiceAccountAuth() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) return null;
  const json = parseServiceAccountKey(raw);
  if (!json) {
    console.error(
      "[Calendar] GOOGLE_SERVICE_ACCOUNT_KEY is set but couldn't be parsed as JSON or base64-JSON with client_email + private_key. Paste the full contents of the downloaded key file."
    );
    return null;
  }
  return new google.auth.JWT({
    email: json.client_email,
    key: json.private_key,
    scopes: ["https://www.googleapis.com/auth/calendar"],
  });
}

export function isServiceAccountConfigured(): boolean {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_KEY);
}

/** Credentials present. This does not prove access to the selected calendar. */
export function isCalendarConfigured(refreshToken?: string | null): boolean {
  if (isServiceAccountConfigured()) return true;
  return Boolean(isGoogleConfigured() && refreshToken);
}

/** Resolve a calendar client, preferring the service account. */
function getCalendarClient(refreshToken?: string | null): calendar_v3.Calendar | null {
  const sa = getServiceAccountAuth();
  if (sa) return google.calendar({ version: "v3", auth: sa });
  if (refreshToken && isGoogleConfigured()) {
    const oauth2Client = createOAuth2Client();
    oauth2Client.setCredentials({ refresh_token: refreshToken });
    return google.calendar({ version: "v3", auth: oauth2Client });
  }
  return null;
}

export function resolveCalendarId(calendarId: string | null): string {
  return calendarId || process.env.GOOGLE_CALENDAR_ID || "primary";
}

/**
 * Read metadata only, with the same destination and credentials as appointment
 * sync. Never accept an arbitrary calendar selected by the caller for a probe.
 * A role is permission evidence only, not evidence that an event was saved.
 */
export async function checkCalendarAccess(
  refreshToken: string | null,
  calendarId: string | null,
  expectedId: string
) {
  const target = resolveCalendarId(calendarId);
  if (target !== expectedId) return "changed" as const;
  if (!target.trim() || target.toLowerCase() === "primary")
    return "explicit_id_required" as const;
  try {
    // Do not silently verify a different OAuth identity if a service key is invalid.
    const calendar = getCalendarClient(isServiceAccountConfigured() ? null : refreshToken);
    if (!calendar) return "unavailable" as const;
    const options = { timeout: 8000, retry: false };
    const metadata = await calendar.calendars.get(
      { calendarId: target, fields: "id" },
      options
    );
    if (metadata.data.id !== target) return "mismatch" as const;
    // A shared calendar need not have been added to the service account's
    // CalendarList. The partial response omits items and all event content.
    const access = await calendar.events.list(
      { calendarId: target, fields: "accessRole", maxResults: 1 },
      options
    );
    switch (access.data.accessRole) {
      case "owner":
      case "writer":
      case "writerWithoutPrivateAccess":
        return "write_access" as const;
      case "reader":
      case "freeBusyReader":
        return "read_only" as const;
      default:
        return "unavailable" as const;
    }
  } catch {
    // Provider errors can include credentials, emails and calendar identifiers.
    return "unavailable" as const;
  }
}

// ─── Types ──────────────────────────────────────────────────────────────────

export interface CalendarEventInput {
  summary: string;
  description?: string;
  startTime: Date;
  endTime: Date;
  attendeeEmail?: string;
  attendeeName?: string;
  location?: string;
  /** RFC 5545 recurrence rules, e.g. ["RRULE:FREQ=WEEKLY"]. */
  recurrence?: string[];
}

export interface CalendarEventResult {
  success: boolean;
  eventId?: string;
  htmlLink?: string;
  error?: string;
}

// ─── Create Event ───────────────────────────────────────────────────────────

/**
 * Creates a Google Calendar event for an appointment.
 */
export async function createCalendarEvent(
  refreshToken: string | null,
  calendarId: string | null,
  event: CalendarEventInput
): Promise<CalendarEventResult> {
  const calendar = getCalendarClient(refreshToken);
  if (!calendar) {
    return { success: false, error: "Calendar not configured" };
  }

  try {
    const targetCalendar = resolveCalendarId(calendarId);

    // A service account without domain-wide delegation cannot invite
    // attendees — Google rejects the whole insert with a 403. So only attach
    // the client as an attendee on the OAuth path; on the service-account path
    // the event still lands on the owner's calendar (the client gets their own
    // SMS/email confirmation separately).
    const canInvite = automaticMessagesEnabled() && !isServiceAccountConfigured();
    const attendees: calendar_v3.Schema$EventAttendee[] = [];
    if (event.attendeeEmail && canInvite) {
      attendees.push({
        email: event.attendeeEmail,
        displayName: event.attendeeName,
        responseStatus: "needsAction",
      });
    }

    const res = await calendar.events.insert({
      calendarId: targetCalendar,
      sendUpdates: attendees.length > 0 ? "all" : "none",
      requestBody: {
        summary: event.summary,
        description: event.description ?? "",
        start: {
          dateTime: event.startTime.toISOString(),
          timeZone: BUSINESS_TIMEZONE,
        },
        end: {
          dateTime: event.endTime.toISOString(),
          timeZone: BUSINESS_TIMEZONE,
        },
        attendees: attendees.length > 0 ? attendees : undefined,
        location: event.location,
        recurrence: event.recurrence,
        reminders: {
          useDefault: false,
          overrides: [
            { method: "popup", minutes: 60 },
            { method: "popup", minutes: 15 },
          ],
        },
        status: "confirmed",
        colorId: "2", // Sage green
      },
    });

    console.log(`[Calendar] Event created: ${res.data.id} — ${event.summary}`);
    return {
      success: true,
      eventId: res.data.id ?? undefined,
      htmlLink: res.data.htmlLink ?? undefined,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Calendar] Failed to create event:", message);
    return { success: false, error: message };
  }
}

// ─── Update Event ───────────────────────────────────────────────────────────

/**
 * Updates an existing Google Calendar event.
 */
export async function updateCalendarEvent(
  refreshToken: string | null,
  calendarId: string | null,
  eventId: string,
  updates: Partial<CalendarEventInput>
): Promise<CalendarEventResult> {
  const calendar = getCalendarClient(refreshToken);
  if (!calendar) {
    return { success: false, error: "Calendar not configured" };
  }

  try {
    const targetCalendar = resolveCalendarId(calendarId);

    const requestBody: calendar_v3.Schema$Event = {};

    if (updates.summary) requestBody.summary = updates.summary;
    if (updates.description !== undefined) requestBody.description = updates.description;
    if (updates.location !== undefined) requestBody.location = updates.location;

    if (updates.startTime) {
      requestBody.start = {
        dateTime: updates.startTime.toISOString(),
        timeZone: BUSINESS_TIMEZONE,
      };
    }
    if (updates.endTime) {
      requestBody.end = {
        dateTime: updates.endTime.toISOString(),
        timeZone: BUSINESS_TIMEZONE,
      };
    }

    const res = await calendar.events.patch({
      calendarId: targetCalendar,
      eventId,
      // Service accounts can't notify attendees; avoid the 403 on reschedules.
      sendUpdates: automaticMessagesEnabled() && !isServiceAccountConfigured() ? "all" : "none",
      requestBody,
    });

    console.log(`[Calendar] Event updated: ${eventId}`);
    return {
      success: true,
      eventId: res.data.id ?? undefined,
      htmlLink: res.data.htmlLink ?? undefined,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Calendar] Failed to update event:", message);
    return { success: false, error: message };
  }
}

// ─── Cancel Event ───────────────────────────────────────────────────────────

/**
 * Cancels (deletes) a Google Calendar event.
 */
export async function cancelCalendarEvent(
  refreshToken: string | null,
  calendarId: string | null,
  eventId: string
): Promise<CalendarEventResult> {
  const calendar = getCalendarClient(refreshToken);
  if (!calendar) {
    return { success: false, error: "Calendar not configured" };
  }

  try {
    const targetCalendar = resolveCalendarId(calendarId);

    await calendar.events.delete({
      calendarId: targetCalendar,
      eventId,
      sendUpdates: automaticMessagesEnabled() && !isServiceAccountConfigured() ? "all" : "none",
    });

    console.log(`[Calendar] Event cancelled: ${eventId}`);
    return { success: true, eventId };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Calendar] Failed to cancel event:", message);
    return { success: false, error: message };
  }
}

// ─── Get single event (for reconciliation) ──────────────────────────────────

export interface CalendarEventSnapshot {
  exists: boolean;
  status?: string;
  start?: string | null;
  end?: string | null;
}

/** Fetch one event's live state; exists=false when deleted/cancelled/404. */
export async function getCalendarEvent(
  refreshToken: string | null,
  calendarId: string | null,
  eventId: string
): Promise<CalendarEventSnapshot | null> {
  const calendar = getCalendarClient(refreshToken);
  if (!calendar) return null;
  try {
    const res = await calendar.events.get({
      calendarId: resolveCalendarId(calendarId),
      eventId,
    });
    const ev = res.data;
    if (!ev || ev.status === "cancelled") return { exists: false, status: ev?.status ?? undefined };
    return {
      exists: true,
      status: ev.status ?? undefined,
      start: ev.start?.dateTime ?? null,
      end: ev.end?.dateTime ?? null,
    };
  } catch (err: any) {
    if (err?.code === 404 || err?.response?.status === 404) {
      return { exists: false };
    }
    // Transient API failure — caller should skip, not alert.
    console.warn(`[Calendar] events.get failed for ${eventId}:`, err?.message ?? err);
    return null;
  }
}

// ─── Get Busy Times (for availability checking) ────────────────────────────

export interface BusySlot {
  start: string;
  end: string;
}

/**
 * Returns busy time ranges from Google Calendar for a given date range.
 * Useful for cross-referencing availability with external calendars.
 */
function eventBoundary(value: calendar_v3.Schema$EventDateTime | undefined, calendarZone?: string | null): string {
  if (value?.dateTime) {
    // RFC3339 offsets make the instant unambiguous. Reject offsetless provider
    // data rather than accidentally interpreting it in the server timezone.
    if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value.dateTime)) throw new Error("Invalid event timestamp");
    const date = new Date(value.dateTime);
    if (!Number.isFinite(date.getTime())) throw new Error("Invalid event timestamp");
    return date.toISOString();
  }
  if (!value?.date || !/^\d{4}-\d{2}-\d{2}$/.test(value.date) || !calendarZone) {
    throw new Error("Missing event boundary or calendar timezone");
  }
  new Intl.DateTimeFormat("en", { timeZone: calendarZone });
  const [year, month, day] = value.date.split("-").map(Number);
  const date = new TZDate(year, month - 1, day, 0, 0, 0, 0, calendarZone);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error("Invalid all-day date");
  }
  return new Date(date.getTime()).toISOString();
}

function validateBusySlot(start: unknown, end: unknown): BusySlot {
  if (typeof start !== "string" || typeof end !== "string" ||
      !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) ||
      Date.parse(end) <= Date.parse(start)) throw new Error("Invalid busy interval");
  return { start, end };
}

export async function getCalendarBusyTimes(
  refreshToken: string | null,
  calendarId: string | null,
  timeMin: Date,
  timeMax: Date,
  options: { excludeEventId?: string; strict?: boolean } = {},
): Promise<BusySlot[]> {
  try {
    const calendar = getCalendarClient(refreshToken);
    if (!calendar) {
      if (options.strict) throw new Error("Calendar not configured");
      return [];
    }
    const targetCalendar = resolveCalendarId(calendarId);
    if (options.excludeEventId) {
      // Free/busy merges overlapping ranges and cannot identify our event.
      // Expand recurring instances and exclude only the exact owned event ID.
      const slots: BusySlot[] = [];
      const seenPages = new Set<string>();
      let pageToken: string | undefined;
      do {
        const res = await calendar.events.list({
          calendarId: targetCalendar, timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString(),
          singleEvents: true, showDeleted: false, maxResults: 2500, pageToken,
        });
        if (!res.data || (res.data.items != null && !Array.isArray(res.data.items))) throw new Error("Invalid calendar response");
        for (const event of res.data.items ?? []) {
          if (!event || typeof event.id !== "string" || !event.id) throw new Error("Missing event identity");
          if (event.id === options.excludeEventId || event.status === "cancelled" || event.transparency === "transparent") continue;
          slots.push(validateBusySlot(eventBoundary(event.start, res.data.timeZone), eventBoundary(event.end, res.data.timeZone)));
        }
        const next = res.data.nextPageToken;
        if (next != null && (typeof next !== "string" || !next || seenPages.has(next))) throw new Error("Invalid calendar pagination");
        pageToken = next ?? undefined;
        if (pageToken) seenPages.add(pageToken);
      } while (pageToken);
      return slots;
    }
    const res = await calendar.freebusy.query({
      requestBody: { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString(), items: [{ id: targetCalendar }] },
    });
    const result = res.data.calendars?.[targetCalendar];
    if (options.strict) {
      if (!result || result.errors?.length || !Array.isArray(result.busy)) throw new Error("Calendar busy data unavailable");
      return result.busy.map(slot => validateBusySlot(slot.start, slot.end));
    }
    return (result?.busy ?? []).filter((slot): slot is { start: string; end: string } =>
      typeof slot.start === "string" && typeof slot.end === "string");
  } catch {
    // Do not expose provider errors (which can contain private event data).
    console.warn("[Calendar] Failed to verify busy times");
    if (options.strict) throw new Error("Calendar availability could not be verified. Please try again.");
    return [];
  }
}

// ─── Sync helper ────────────────────────────────────────────────────────────

/**
 * High-level helper: creates a calendar event for an appointment and returns the event ID.
 * Call this after creating an appointment to sync it to Google Calendar.
 */
export async function syncAppointmentToCalendar(opts: {
  refreshToken: string | null;
  calendarId: string | null;
  clientName: string;
  clientEmail?: string;
  serviceType: string;
  startTime: Date;
  endTime: Date;
  notes?: string;
  businessName: string;
}): Promise<string | null> {
  const result = await createCalendarEvent(opts.refreshToken, opts.calendarId, {
    summary: `${opts.serviceType} — ${opts.clientName}`,
    description: [
      `Client: ${opts.clientName}`,
      `Service: ${opts.serviceType}`,
      opts.notes ? `Notes: ${opts.notes}` : "",
      "",
      `Booked via ${opts.businessName}`,
    ]
      .filter(Boolean)
      .join("\n"),
    startTime: opts.startTime,
    endTime: opts.endTime,
    attendeeEmail: opts.clientEmail,
    attendeeName: opts.clientName,
  });

  return result.success ? (result.eventId ?? null) : null;
}
