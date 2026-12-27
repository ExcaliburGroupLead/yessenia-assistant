/** Anonymous booking receipts require the complete original normalized request. */
import { createHash } from "node:crypto";
import { eq, or, sql, inArray } from "drizzle-orm";
import { appointments, clients, publicBookingRequests } from "../drizzle/schema";
import { getDb, insertIdOf, assertScheduleSlotFree } from "./db";
import { lockSchedule } from "./scheduling";
import { normalizePhone } from "./phone";
import { packageBookingRequestHash, type PackageTransaction } from "./packageTransactions";
import { recordAppointmentEffects } from "./appointmentEffects";

export interface PublicBookingInput {
  requestId: string; name: string; phone: string; email: string; smsConsent: boolean; ref?: string;
  serviceType: string; durationMinutes: number; price: number; startTime: Date; endTime: Date; notes?: string | null;
}
function normalized(input: PublicBookingInput) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)) throw new Error("Please reload the booking page before booking.");
  const phone = normalizePhone(input.phone), email = input.email.trim().toLowerCase(), name = input.name.trim().replace(/\s+/g, " ");
  if (!phone || !email || !name || !Number.isFinite(input.startTime.getTime()) || !Number.isFinite(input.endTime.getTime())) throw new Error("Please check your booking details.");
  return { ...input, phone, email, name, notes: input.notes ?? null, ref: input.ref?.trim().toUpperCase() ?? null };
}
function fingerprint(input: ReturnType<typeof normalized>) {
  return createHash("sha256").update(JSON.stringify({
    name: input.name.toLowerCase(), phone: input.phone, email: input.email, smsConsent: input.smsConsent, ref: input.ref,
    serviceType: input.serviceType, durationMinutes: input.durationMinutes, price: input.price,
    startTime: input.startTime.toISOString(), endTime: input.endTime.toISOString(), notes: input.notes,
  })).digest("hex");
}
async function replay(tx: PackageTransaction, input: ReturnType<typeof normalized>) {
  const [receipt] = await tx.select().from(publicBookingRequests).where(eq(publicBookingRequests.requestId, input.requestId));
  if (!receipt) return undefined;
  if (receipt.requestHash !== fingerprint(input)) throw new Error("This booking attempt has different details. Check your booking before starting again.");
  const [appointment] = await tx.select().from(appointments).where(eq(appointments.id, receipt.appointmentId)).for("update");
  if (!appointment || appointment.clientId !== receipt.clientId || appointment.clientPackageId ||
    !["scheduled", "confirmed"].includes(appointment.status) || packageBookingRequestHash(appointment) !== appointment.bookingRequestHash) {
    throw new Error("This booking has already changed or ended. Check your booking before starting again.");
  }
  return appointment;
}
export async function findPublicBookingReplay(raw: PublicBookingInput) {
  const input = normalized(raw), db = await getDb();
  if (!db) throw new Error("DB unavailable");
  return db.transaction(async tx => { await lockSchedule(tx); return replay(tx, input); });
}
export async function createPublicBooking(raw: PublicBookingInput) {
  const input = normalized(raw), db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const attempt = () => db.transaction(async tx => {
    // This guard precedes receipt/contact resolution: concurrent anonymous first
    // requests cannot create separate clients before discovering the same receipt.
    await lockSchedule(tx);
    const existing = await replay(tx, input);
    if (existing) return { appointment: existing, replayed: true, createdClient: false };
    await assertScheduleSlotFree(tx, input.startTime, input.endTime);
    const matches = await tx.select().from(clients).where(or(
      sql`LOWER(TRIM(${clients.email})) = ${input.email}`,
      inArray(sql`REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${clients.phone}, ' ', ''), '-', ''), '(', ''), ')', ''), '+', '')`,
        input.phone.startsWith("+1") && input.phone.length === 12 ? [input.phone.slice(1), input.phone.slice(2)] : [input.phone.slice(1)]),
    ));
    if (matches.length > 1 || matches.some(client => client.email?.trim().toLowerCase() !== input.email || normalizePhone(client.phone) !== input.phone)) {
      throw new Error("Please sign in or contact us to confirm your contact details before booking.");
    }
    let clientId: number;
    const client = matches[0];
    if (client) {
      clientId = client.id;
      // Public input is not proof of account ownership. Existing contact/name
      // data is not overwritten. A recorded opt-out (STOP) is never cleared from
      // this anonymous form: anyone who knows the email and phone could
      // otherwise re-subscribe someone. They resubscribe by texting START or
      // from their signed-in Account.
      if (input.smsConsent && !client.smsOptOutAt) await tx.update(clients).set({ smsConsent: true, smsConsentAt: new Date() }).where(eq(clients.id, clientId));
    } else {
      // Fresh guests choose email-only unless they affirmatively request texts.
      // Unchecked requests above retain existing channels and opt-out settings.
      clientId = insertIdOf(await tx.insert(clients).values({ name: input.name, email: input.email, phone: input.phone,
        channel: input.smsConsent ? "both" : "email", status: "active", summary: `New client booked online: ${input.serviceType}`, lastMessages: [],
        smsConsent: input.smsConsent, smsConsentAt: input.smsConsent ? new Date() : null,
      }));
    }
    const data = { clientId, clientPackageId: null, bookingRequestId: input.requestId, serviceType: input.serviceType,
      durationMinutes: input.durationMinutes, price: input.price, startTime: input.startTime, endTime: input.endTime,
      notes: input.notes, status: "scheduled" as const };
    const id = insertIdOf(await tx.insert(appointments).values({ ...data, bookingRequestHash: packageBookingRequestHash(data) }));
    const [appointment] = await tx.select().from(appointments).where(eq(appointments.id, id));
    await recordAppointmentEffects(tx, null, appointment, "created");
    await tx.insert(publicBookingRequests).values({ requestId: input.requestId, requestHash: fingerprint(input), clientId, appointmentId: id });
    return { appointment, replayed: false, createdClient: !client };
  });
  try { return await attempt(); }
  catch (error) {
    const code = (error as any)?.code ?? (error as any)?.cause?.code;
    if (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT") return attempt();
    throw error;
  }
}
