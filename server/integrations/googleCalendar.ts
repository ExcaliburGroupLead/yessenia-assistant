/**
 * Google Calendar Integration
 * ───────────────────────────
 * Handles:
 *   - Creating calendar events when appointments are booked
 *   - Updating events when appointments are rescheduled
 *   - Cancelling events when appointments are cancelled
 *   - Checking calendar availability
 *
 * Uses the same Google OAuth2 credentials as Gmail integration.
 * The refresh token is stored in business_settings.googleRefreshToken.
 * The target calendar ID is in business_settings.googleCalendarId (defaults to "primary").
 */

import { google, calendar_v3 } from "googleapis";
import { createOAuth2Client, isGoogleConfigured } from "./gmail";

// ─── Calendar client factory ────────────────────────────────────────────────

function createCalendarClient(refreshToken: string): calendar_v3.Calendar {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return google.calendar({ version: "v3", auth: oauth2Client });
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
  refreshToken: string,
  calendarId: string | null,
  event: CalendarEventInput
): Promise<CalendarEventResult> {
  if (!isGoogleConfigured()) {
    return { success: false, error: "Google OAuth not configured" };
  }

  try {
    const calendar = createCalendarClient(refreshToken);
    const targetCalendar = calendarId || "primary";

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
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        end: {
          dateTime: event.endTime.toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
  refreshToken: string,
  calendarId: string | null,
  eventId: string,
  updates: Partial<CalendarEventInput>
): Promise<CalendarEventResult> {
  if (!isGoogleConfigured()) {
    return { success: false, error: "Google OAuth not configured" };
  }

  try {
    const calendar = createCalendarClient(refreshToken);
    const targetCalendar = calendarId || "primary";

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
  refreshToken: string,
  calendarId: string | null,
  eventId: string
): Promise<CalendarEventResult> {
  if (!isGoogleConfigured()) {
    return { success: false, error: "Google OAuth not configured" };
  }

  try {
    const calendar = createCalendarClient(refreshToken);
    const targetCalendar = calendarId || "primary";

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
  refreshToken: string,
  calendarId: string | null,
  timeMin: Date,
  timeMax: Date
): Promise<BusySlot[]> {
  if (!isGoogleConfigured()) return [];

  try {
    const calendar = createCalendarClient(refreshToken);
    const targetCalendar = calendarId || "primary";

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
  refreshToken: string;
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
