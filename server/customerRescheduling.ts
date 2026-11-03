import { recordAppointmentEffects } from "./appointmentEffects";
import { createHash } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import {
  appointments,
  businessSettings,
  rescheduleRequests,
  timeBlocks,
} from "../drizzle/schema";
import {
  getDb,
  getAppointmentById,
  getBusinessSettings,
  assertScheduleSlotFree,
} from "./db";
import {
  dateKey,
  lockSchedule,
  schedulingRange,
  schedulingSlots,
} from "./scheduling";
import {
  getCalendarBusyTimes,
  isCalendarConfigured,
} from "./integrations/googleCalendar";
import type { PackageTransaction } from "./packageTransactions";
import type { Appointment } from "../drizzle/schema";
import type { BusyInterval } from "./_core/availability";

export async function rescheduleCustomer(
  input: {
    clientId: number;
    appointmentId: number;
    requestId: string;
    expectedStartTime: string;
    startTime: string;
  },
  readBusy?: () => Promise<BusyInterval[]>
) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const start = new Date(input.startTime),
    expected = new Date(input.expectedStartTime);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(expected.getTime()))
    throw new Error("Please pick a valid future time.");
  if (!/^[0-9a-f-]{36}$/i.test(input.requestId))
    throw new Error("A reschedule request ID is required.");
  const hash = createHash("sha256")
    .update(
      JSON.stringify([
        input.appointmentId,
        expected.toISOString(),
        start.toISOString(),
      ])
    )
    .digest("hex");
  const replay = async (
    tx: PackageTransaction | NonNullable<Awaited<ReturnType<typeof getDb>>>,
    appt: Appointment
  ) => {
    const [receipt] = await tx
      .select()
      .from(rescheduleRequests)
      .where(
        and(
          eq(rescheduleRequests.clientId, input.clientId),
          eq(rescheduleRequests.requestId, input.requestId)
        )
      );
    if (!receipt) return false;
    if (receipt.requestHash !== hash)
      throw new Error("This request was already used with different details.");
    if (
      appt.startTime.getTime() !== receipt.startTime.getTime() ||
      ["cancelled", "completed", "no_show"].includes(appt.status)
    )
      throw new Error(
        "The appointment changed after this request. Refresh your appointments."
      );
    return true;
  };
  const snapshot = await getAppointmentById(input.appointmentId);
  if (!snapshot || snapshot.clientId !== input.clientId)
    throw new Error("Appointment not found");
  // A committed retry does not depend on an external provider being available.
  if (await replay(db, snapshot))
    return { previousAppointment: snapshot, replayed: true };
  const settings = await getBusinessSettings();
  if (!settings) throw new Error("Scheduling settings unavailable");
  const range = schedulingRange(
    dateKey(start),
    settings.bookingBufferMinutes ?? 15
  );
  const externalBusy = readBusy
    ? await readBusy()
    : isCalendarConfigured(settings.googleRefreshToken)
      ? (
          await getCalendarBusyTimes(
            settings.googleRefreshToken ?? null,
            settings.googleCalendarId ?? null,
            range.from,
            range.to,
            {
              strict: true,
              excludeEventId: snapshot.googleEventId ?? undefined,
            }
          )
        ).map(b => ({ startTime: b.start, endTime: b.end }))
      : [];
  return db.transaction(async tx => {
    await lockSchedule(tx);
    const [appt] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, input.appointmentId))
      .for("update");
    if (!appt || appt.clientId !== input.clientId)
      throw new Error("Appointment not found");
    if (await replay(tx, appt))
      return { previousAppointment: appt, replayed: true };
    if (
      ["cancelled", "completed", "no_show"].includes(appt.status) ||
      appt.startTime.getTime() <= Date.now()
    )
      throw new Error("This appointment can no longer be rescheduled online.");
    if (appt.startTime.getTime() !== expected.getTime())
      throw new Error(
        "The appointment changed. Refresh your appointments before moving it."
      );
    const [currentSettings] = await tx.select().from(businessSettings).limit(1);
    if (
      !currentSettings ||
      JSON.stringify(currentSettings) !== JSON.stringify(settings) ||
      appt.googleEventId !== snapshot.googleEventId ||
      appt.durationMinutes !== snapshot.durationMinutes
    )
      throw new Error("Scheduling changed. Please refresh and try again.");
    const slots = schedulingSlots({
      date: dateKey(start),
      durationMinutes: appt.durationMinutes,
      settings: currentSettings,
      appointments: await tx
        .select()
        .from(appointments)
        .where(
          and(
            lt(appointments.startTime, range.to),
            gt(appointments.endTime, range.from)
          )
        ),
      blocks: await tx.select().from(timeBlocks),
      externalBusy,
      excludeAppointmentId: appt.id,
    });
    if (!slots.some(s => new Date(s.time).getTime() === start.getTime()))
      throw new Error(
        "That time is unavailable. Please choose another offered slot."
      );
    const end = new Date(start.getTime() + appt.durationMinutes * 60_000);
    await assertScheduleSlotFree(tx, start, end, appt.id);
    await tx
      .update(appointments)
      .set({ startTime: start, endTime: end, reminderSentAt: null })
      .where(eq(appointments.id, appt.id));
    if (appt.startTime.getTime() !== start.getTime()) {
      await recordAppointmentEffects(tx, appt, { ...appt, startTime: start, endTime: end }, "customer_moved");
    }
    await tx
      .insert(rescheduleRequests)
      .values({
        clientId: input.clientId,
        appointmentId: appt.id,
        requestId: input.requestId,
        requestHash: hash,
        previousStartTime: appt.startTime,
        startTime: start,
        endTime: end,
      });
    return { previousAppointment: appt, replayed: false };
  });
}
