import { createNotification, updateAppointment } from "./db";
import {
  calendarSyncEnabled,
  cancelCalendarEvent,
  createCalendarEvent,
  updateCalendarEvent,
} from "./integrations/googleCalendar";

type Destination =
  | {
      googleRefreshToken?: string | null;
      googleCalendarId?: string | null;
    }
  | undefined
  | null;

type Change =
  | { kind: "cancel"; eventId: string }
  | {
      kind: "create" | "move";
      eventId?: string | null;
      startTime: Date;
      endTime: Date;
    };

// The studio appointment is already committed. Never undo it, replace an
// uncertain event, or ask a client to book again after a provider error.
export async function mirrorVisit(
  settings: Destination,
  appointmentId: number,
  change: Change
) {
  if (!calendarSyncEnabled()) return;
  const token = settings?.googleRefreshToken ?? null;
  const id = settings?.googleCalendarId ?? null;
  try {
    if (change.kind === "cancel") {
      if ((await cancelCalendarEvent(token, id, change.eventId)).success)
        return;
    } else {
      const times = { startTime: change.startTime, endTime: change.endTime };
      if (change.eventId) {
        if (
          (await updateCalendarEvent(token, id, change.eventId, times)).success
        )
          return;
      } else if (change.kind === "create") {
        const event = await createCalendarEvent(token, id, times);
        if (event.success && event.eventId) {
          await updateAppointment(appointmentId, {
            googleEventId: event.eventId,
          });
          return;
        }
      }
    }
  } catch {
    // Do not log raw provider responses, names or notes.
  }
  console.warn("[Calendar] Check the saved visit against its calendar block");
  await createNotification({
    recipient: "yessenia",
    channel: "push",
    status: "failed",
    type: "custom",
    deliveryStatus: "calendar_unverified",
    clientId: null,
    messageId: null,
    appointmentId,
    sentAt: null,
    body: `Calendar ${change.kind} unverified for visit #${appointmentId}. Check the original block before retrying.`,
  }).catch(() => console.warn("[Calendar] Could not record the sync issue"));
}
