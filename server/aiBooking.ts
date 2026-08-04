/**
 * Real availability + booking powers for the SMS/email AI agent.
 *
 * The agent's first pass can only talk; when a client proposes a time it used
 * to stall with "I'll check and get back to you" — a promise nothing kept.
 * This module gives the pipeline the missing capability: compute the actual
 * open slots for a date (same math as the public booking page, including
 * Google Calendar busy blocks) and create the appointment when the model
 * confirms a slot that is genuinely open.
 */
import { generateDaySlots, type DayHours } from "./_core/availability";
import { centralWallClock } from "./_core/time";
import {
  createAppointmentChecked,
  getBusinessSettings,
  listAppointments,
  listTimeBlocksForRange,
} from "./db";
import { getCalendarBusyTimes, isCalendarConfigured } from "./integrations/googleCalendar";
import { expandTimeBlocks } from "./timeBlocks";

export type MenuEntry = { name: string; durationMinutes: number; price: number };

/** Loose menu match for the model's service_name ("deep tissue" → the entry). */
export function resolveMenuService(
  services: MenuEntry[],
  requested: string | null | undefined,
): MenuEntry | null {
  if (!requested) return null;
  const q = requested.toLowerCase();
  const exact = services.find((s) => s.name.toLowerCase() === q);
  if (exact) return exact;
  const contains = services
    .filter((s) => s.durationMinutes > 15)
    .find((s) => s.name.toLowerCase().includes(q) || q.includes(s.name.toLowerCase().split(" — ")[0]));
  if (contains) return contains;
  const words = q.split(/\s+/).filter((w) => w.length > 3);
  return (
    services
      .filter((s) => s.durationMinutes > 15)
      .find((s) => words.some((w) => s.name.toLowerCase().includes(w))) ?? null
  );
}

/** Open slots for a Central-time date, matching the public booking page. */
export async function computeOpenSlots(
  dateStr: string,
  durationMinutes: number,
): Promise<Array<{ time: string; display: string }>> {
  const settings = await getBusinessSettings();
  if (!settings) return [];
  const bufferMinutes = settings.bookingBufferMinutes ?? 15;
  const businessHours = settings.businessHours as Record<string, DayHours> | null;
  const [y, mo, d] = dateStr.split("-").map(Number);
  if (!y || !mo || !d) return [];
  const dayStart = centralWallClock(y, mo, d, 0, 0);
  const dayEnd = centralWallClock(y, mo, d, 23, 59, 59, 999);
  let busy: { startTime: Date | string; endTime: Date | string }[] = (
    await listAppointments({ from: dayStart, to: dayEnd })
  ).filter((a) => a.status !== "cancelled");
  // Owner's personal block-outs hide availability from the AI too.
  const blocks = await listTimeBlocksForRange(dayStart, dayEnd);
  busy = busy.concat(
    expandTimeBlocks(blocks, dayStart, dayEnd).map((b) => ({
      startTime: b.startTime,
      endTime: b.endTime,
    })),
  );
  if (isCalendarConfigured(settings.googleRefreshToken)) {
    try {
      const gbusy = await getCalendarBusyTimes(
        settings.googleRefreshToken ?? null,
        settings.googleCalendarId ?? null,
        dayStart,
        dayEnd,
      );
      busy = busy.concat(gbusy.map((b) => ({ startTime: b.start, endTime: b.end })));
    } catch (err) {
      console.error("[aiBooking] calendar busy fetch failed:", err);
    }
  }
  return generateDaySlots({
    dateStr,
    durationMinutes,
    bufferMinutes,
    businessHours,
    busy,
  });
}

/** Central-time YYYY-MM-DD for an instant. */
export function centralDateString(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/**
 * Book a slot for the AI flow if (and only if) it is in the open list.
 * Returns the appointment id, or null when the slot wasn't actually open.
 */
export async function bookIfOpen(opts: {
  clientId: number;
  service: MenuEntry;
  startTime: Date;
  openSlots: Array<{ time: string }>;
}): Promise<number | null> {
  const startMs = opts.startTime.getTime();
  const isOpen = opts.openSlots.some((s) => new Date(s.time).getTime() === startMs);
  if (!isOpen) return null;
  const endTime = new Date(startMs + opts.service.durationMinutes * 60_000);
  try {
    const result = await createAppointmentChecked({
      clientId: opts.clientId,
      serviceType: opts.service.name,
      durationMinutes: opts.service.durationMinutes,
      price: opts.service.price,
      startTime: opts.startTime,
      endTime,
      status: "scheduled",
      googleEventId: null,
      notes: "Booked by the AI assistant over messaging",
      reminderSentAt: null,
      confirmationSentAt: null,
      clientPackageId: null,
    } as never);
    return result.insertId || null;
  } catch (err) {
    console.warn("[aiBooking] slot taken at insert time:", err);
    return null;
  }
}
