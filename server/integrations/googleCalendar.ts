/**
 * Google Calendar Integration
 * ───────────────────────────
 * Preferred auth is a SERVICE ACCOUNT (locked decision #4): set
 * GOOGLE_SERVICE_ACCOUNT_KEY (base64 of the JSON key) and GOOGLE_CALENDAR_ID,
 * and share that calendar with the service-account email. No token expiry, no
 * verification. Falls back to the (deferred) user OAuth refresh token if a
 * service account isn't configured. With neither, calendar sync is simply off.
 */

import { google, calendar_v3 } from "googleapis";
import { createOAuth2Client, isGoogleConfigured } from "./gmail";
import { BUSINESS_TIMEZONE } from "@shared/const";

// ─── Auth (service account preferred, OAuth fallback) ─────────────────────────

function getServiceAccountAuth() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) return null;
  try {
    const json = JSON.parse(Buffer.from(raw, "base64").toString("utf-8"));
    return new google.auth.JWT({
      email: json.client_email,
      key: json.private_key,
      scopes: ["https://www.googleapis.com/auth/calendar"],
    });
  } catch (err) {
    console.error("[Calendar] Invalid GOOGLE_SERVICE_ACCOUNT_KEY:", err);
    return null;
  }
}

export function isServiceAccountConfigured(): boolean {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_KEY);
}

/** True if the calendar can be reached via service account or stored OAuth token. */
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

function resolveCalendarId(calendarId: string | null): string {
  return calendarId || process.env.GOOGLE_CALENDAR_ID || "primary";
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

    const attendees: calendar_v3.Schema$EventAttendee[] = [];
    if (event.attendeeEmail) {
      attendees.push({
        email: event.attendeeEmail,
        displayName: event.attendeeName,
        responseStatus: "needsAction",
      });
    }

    const res = await calendar.events.insert({
      calendarId: targetCalendar,
      sendUpdates: event.attendeeEmail ? "all" : "none",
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
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
    }
    if (updates.endTime) {
      requestBody.end = {
        dateTime: updates.endTime.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };
    }

    const res = await calendar.events.patch({
      calendarId: targetCalendar,
      eventId,
      sendUpdates: "all",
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
      sendUpdates: "all",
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
export async function getCalendarBusyTimes(
  refreshToken: string | null,
  calendarId: string | null,
  timeMin: Date,
  timeMax: Date
): Promise<BusySlot[]> {
  const calendar = getCalendarClient(refreshToken);
  if (!calendar) return [];

  try {
    const targetCalendar = resolveCalendarId(calendarId);

    const res = await calendar.freebusy.query({
      requestBody: {
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        items: [{ id: targetCalendar }],
      },
    });

    const busySlots = res.data.calendars?.[targetCalendar]?.busy ?? [];
    return busySlots
      .filter((slot): slot is { start: string; end: string } =>
        typeof slot.start === "string" && typeof slot.end === "string"
      );
  } catch (err: unknown) {
    console.error("[Calendar] Failed to get busy times:", err);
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
