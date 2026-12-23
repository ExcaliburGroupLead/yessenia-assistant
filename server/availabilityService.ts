import { and, gt, lt } from "drizzle-orm";
import { appointments, type Appointment } from "../drizzle/schema";
import { getDb, getBusinessSettings, listTimeBlocksForRange } from "./db";
import {
  getCalendarBusyTimes,
  isCalendarConfigured,
} from "./integrations/googleCalendar";
import { schedulingRange, schedulingSlots } from "./scheduling";

/** Public booking and owned rescheduling share the same local slot policy. */
export async function queryOpenSlots(options: {
  date: string;
  durationMinutes: number;
  excludeAppointment?: Appointment;
  strictCalendar?: boolean;
}) {
  const settings = await getBusinessSettings();
  const db = await getDb();
  if (!settings || !db) return [];
  const range = schedulingRange(
    options.date,
    settings.bookingBufferMinutes ?? 15
  );
  const rows = await db
    .select()
    .from(appointments)
    .where(
      and(
        lt(appointments.startTime, range.to),
        gt(appointments.endTime, range.from)
      )
    );
  const blocks = await listTimeBlocksForRange(range.from, range.to);
  const external = isCalendarConfigured(settings.googleRefreshToken)
    ? await getCalendarBusyTimes(
        settings.googleRefreshToken ?? null,
        settings.googleCalendarId ?? null,
        range.from,
        range.to,
        {
          strict: options.strictCalendar ?? false,
          excludeEventId:
            options.excludeAppointment?.googleEventId ?? undefined,
        }
      )
    : [];
  return schedulingSlots({
    ...options,
    settings,
    appointments: rows,
    blocks,
    excludeAppointmentId: options.excludeAppointment?.id,
    externalBusy: external.map(b => ({ startTime: b.start, endTime: b.end })),
  });
}
