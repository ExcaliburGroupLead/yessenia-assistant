import { queryOpenSlots } from "./availabilityService";
import { createAppointmentChecked } from "./db";

export type MenuEntry = {
  name: string;
  durationMinutes: number;
  price: number;
};

/** Open slots for a Central-time date, matching the public booking page. */
export async function computeOpenSlots(
  dateStr: string,
  durationMinutes: number
): Promise<Array<{ time: string; display: string }>> {
  return queryOpenSlots({ date: dateStr, durationMinutes });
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
 * Book a slot for a client message if (and only if) it is in the open list.
 * Returns the appointment id, or null when the slot wasn't actually open.
 */
export async function bookIfOpen(opts: {
  clientId: number;
  service: MenuEntry;
  startTime: Date;
  openSlots: Array<{ time: string }>;
}): Promise<number | null> {
  const startMs = opts.startTime.getTime();
  const isOpen = opts.openSlots.some(
    s => new Date(s.time).getTime() === startMs
  );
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
    });
    return result.insertId || null;
  } catch {
    console.warn("[aiBooking] reservation could not be verified");
    return null;
  }
}
