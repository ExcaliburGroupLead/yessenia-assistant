import { eq } from "drizzle-orm";
import {
  scheduleGuard,
  type Appointment,
  type BusinessSettings,
  type TimeBlock,
} from "../drizzle/schema";
import type { PackageTransaction } from "./packageTransactions";
import { centralWallClock } from "./_core/time";
import {
  generateDaySlots,
  type BusyInterval,
  type DayHours,
} from "./_core/availability";
import { expandTimeBlocks } from "./timeBlocks";

/** All local slot writers use this row, including booking, moves and block edits. */
export async function lockSchedule(tx: PackageTransaction): Promise<void> {
  const [guard] = await tx
    .select()
    .from(scheduleGuard)
    .where(eq(scheduleGuard.id, 1))
    .for("update");
  if (!guard)
    throw new Error(
      "Schedule migration is incomplete; scheduling is unavailable."
    );
}
export function dateKey(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}
export function schedulingRange(date: string, bufferMinutes: number) {
  const [y, m, d] = date.split("-").map(Number);
  const buffer = bufferMinutes * 60_000;
  return {
    from: new Date(centralWallClock(y, m, d, 0).getTime() - buffer),
    to: new Date(centralWallClock(y, m, d + 1, 0).getTime() + buffer),
  };
}
export function schedulingSlots(options: {
  date: string;
  durationMinutes: number;
  settings: BusinessSettings;
  appointments: Appointment[];
  blocks: TimeBlock[];
  externalBusy: BusyInterval[];
  excludeAppointmentId?: number;
  now?: Date;
}) {
  const { settings } = options;
  const bufferMinutes = settings.bookingBufferMinutes ?? 15;
  const range = schedulingRange(options.date, bufferMinutes);
  const busy: BusyInterval[] = options.appointments
    .filter(
      a => a.id !== options.excludeAppointmentId && a.status !== "cancelled"
    )
    .map(a => ({ startTime: a.startTime, endTime: a.endTime }));
  busy.push(...expandTimeBlocks(options.blocks, range.from, range.to));
  busy.push(...options.externalBusy);
  const businessHours =
    typeof settings.businessHours === "string"
      ? JSON.parse(settings.businessHours)
      : settings.businessHours;
  return generateDaySlots({
    dateStr: options.date,
    durationMinutes: options.durationMinutes,
    bufferMinutes,
    businessHours: businessHours as Record<string, DayHours>,
    busy,
    now: options.now,
  });
}
