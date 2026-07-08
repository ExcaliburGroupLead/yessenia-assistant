/**
 * Booking slot generation, anchored to BUSINESS_TIMEZONE so the instant we store
 * matches the Central wall-clock the client picked. Pure (no DB / no clock reads
 * except the injected `now`), so it is unit-testable across DST boundaries.
 */
import { centralWallClock, centralWeekday, formatCentralTime } from "./time";

export interface DayHours {
  open: string; // "HH:MM"
  close: string; // "HH:MM"
  enabled: boolean;
}

export interface BusyInterval {
  startTime: Date | string;
  endTime: Date | string;
}

export interface Slot {
  time: string; // ISO instant (UTC)
  display: string; // Central wall-clock label, e.g. "2:30 PM"
}

const SLOT_STEP_MIN = 30;

/**
 * Generate the available start slots for one calendar day.
 *
 * @param dateStr        YYYY-MM-DD (interpreted in BUSINESS_TIMEZONE)
 * @param durationMinutes appointment length
 * @param bufferMinutes  buffer required after each appointment
 * @param businessHours  weekday → hours map
 * @param busy           existing (non-cancelled) appointments to avoid
 * @param now            current instant (injected for testability)
 */
export function generateDaySlots(opts: {
  dateStr: string;
  durationMinutes: number;
  bufferMinutes: number;
  businessHours: Record<string, DayHours> | null | undefined;
  busy: BusyInterval[];
  now?: Date;
}): Slot[] {
  const { dateStr, durationMinutes, bufferMinutes, businessHours, busy } = opts;
  const now = opts.now ?? new Date();

  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return [];

  // Weekday in Central (noon avoids any midnight DST edge).
  const probe = centralWallClock(year, month, day, 12);
  const dayName = centralWeekday(probe);
  const dayHours = businessHours?.[dayName];
  if (!dayHours?.enabled) return [];

  const [openH, openM] = dayHours.open.split(":").map(Number);
  const [closeH, closeM] = dayHours.close.split(":").map(Number);

  let slotStartMs = centralWallClock(year, month, day, openH, openM).getTime();
  const dayEndMs = centralWallClock(year, month, day, closeH, closeM).getTime();

  // Don't offer past slots; round up to the next 30-min boundary.
  if (slotStartMs < now.getTime()) {
    const step = SLOT_STEP_MIN * 60 * 1000;
    slotStartMs = Math.ceil(now.getTime() / step) * step;
  }

  const busyMs = busy.map((b) => ({
    start: new Date(b.startTime).getTime(),
    end: new Date(b.endTime).getTime(),
  }));

  const slots: Slot[] = [];
  const durMs = durationMinutes * 60 * 1000;
  const bufMs = bufferMinutes * 60 * 1000;
  const stepMs = SLOT_STEP_MIN * 60 * 1000;

  while (slotStartMs + durMs <= dayEndMs) {
    const slotEndWithBuffer = slotStartMs + durMs + bufMs;
    const conflict = busyMs.some(
      (b) => slotStartMs < b.end + bufMs && slotEndWithBuffer > b.start,
    );
    if (!conflict) {
      slots.push({
        time: new Date(slotStartMs).toISOString(),
        display: formatCentralTime(new Date(slotStartMs)),
      });
    }
    slotStartMs += stepMs;
  }

  return slots;
}
