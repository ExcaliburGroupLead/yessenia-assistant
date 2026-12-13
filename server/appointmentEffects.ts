import { eq } from "drizzle-orm";
import {
  appointments,
  appointmentOutbox,
  type Appointment,
} from "../drizzle/schema";
import type { PackageTransaction } from "./packageTransactions";

type Reason =
  | "created"
  | "customer_moved"
  | "customer_cancelled"
  | "admin_changed"
  | "confirmed"
  // A public web booking's Stripe checkout expired unpaid and its hold was released.
  | "payment_expired";
type Kind = typeof appointmentOutbox.$inferInsert.kind;

/** Caller already owns the appointment row (or inserted it in this transaction).
 * These immutable records are held observations, not executable copies of legacy
 * inline calls. Never promote them automatically when a future dispatcher ships.
 * No clinical notes, answers, contact details or payment credentials are copied. */
export async function recordAppointmentEffects(
  tx: PackageTransaction,
  previous: Appointment | null,
  next: Appointment,
  reason: Reason,
  occurredAt = new Date()
) {
  const revision =
    (previous?.effectRevision ?? 0) + (reason === "confirmed" ? 0 : 1);
  await tx
    .update(appointments)
    .set({ effectRevision: revision })
    .where(eq(appointments.id, next.id));
  // Gate confirmation sends nothing; retain its revision so pending booking effects survive.
  const kinds: Kind[] = [
    reason === "confirmed" ? "confirmation_observation" : "state_observation",
  ];
  if (reason === "created")
    kinds.push("calendar_sync", "booking_notice", "owner_notice");
  if (reason === "customer_moved") kinds.push("calendar_sync", "owner_notice");
  // No client change notice or waitlist outreach: the booking never completed.
  if (reason === "payment_expired") kinds.push("calendar_sync", "owner_notice");
  if (reason === "admin_changed") {
    kinds.push("calendar_sync");
    const cancelledFuture =
      next.status === "cancelled" &&
      previous?.status !== "cancelled" &&
      previous!.startTime > occurredAt;
    const moved =
      previous &&
      (next.startTime.getTime() !== previous.startTime.getTime() ||
        next.endTime.getTime() !== previous.endTime.getTime());
    if (cancelledFuture) kinds.push("waitlist_notice");
    if (cancelledFuture || moved) kinds.push("change_notice");
  }
  const withinFreeWindow =
    next.startTime.getTime() - occurredAt.getTime() >= 48 * 3_600_000;
  if (reason === "customer_cancelled") {
    kinds.push("calendar_sync", "owner_notice", "waitlist_notice");
    if (
      withinFreeWindow &&
      next.depositStatus === "paid" &&
      next.stripePaymentIntentId
    )
      kinds.push("refund_review");
  }
  const payload = {
    reason,
    occurredAt: occurredAt.toISOString(),
    clientId: next.clientId,
    startTime: next.startTime.toISOString(),
    endTime: next.endTime.toISOString(),
    status: next.status,
    previousStartTime: previous?.startTime.toISOString() ?? null,
    previousEndTime: previous?.endTime.toISOString() ?? null,
    previousStatus: previous?.status ?? null,
    ...(reason === "customer_cancelled"
      ? { withinFreeWindow, refundAuthority: "review_only" }
      : {}),
  };
  await tx.insert(appointmentOutbox).values(
    kinds.map(kind => ({
      appointmentId: next.id,
      revision,
      kind,
      payload,
      executionMode: "record_only" as const,
      state: "held" as const,
    }))
  );
  return revision;
}

export function appointmentLifecycleChanged(
  previous: Appointment,
  next: Appointment
): boolean {
  return (
    previous.status !== next.status ||
    previous.startTime.getTime() !== next.startTime.getTime() ||
    previous.endTime.getTime() !== next.endTime.getTime() ||
    previous.serviceType !== next.serviceType ||
    previous.durationMinutes !== next.durationMinutes
  );
}
