import { packageRedemptionIssue } from "../shared/packageEligibility";
import { and, eq } from "drizzle-orm";
import { appointments, clientPackages, type Appointment } from "../drizzle/schema";
import type { getDb } from "./db";
import { createHash } from "node:crypto";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type PackageTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type BookingData = typeof appointments.$inferInsert;

export async function lockOwnedPackage(tx: PackageTransaction, id: number, clientId: number) {
  const [pkg] = await tx.select().from(clientPackages).where(eq(clientPackages.id, id)).for("update");
  if (!pkg || pkg.clientId !== clientId) throw new Error("That package doesn't belong to this account.");
  return pkg;
}

export async function consumeLockedPackage(
  tx: PackageTransaction,
  pkg: typeof clientPackages.$inferSelect,
) {
  const issue = packageRedemptionIssue(pkg);
  if (issue === "inactive") {
    throw new Error("That package is no longer active.");
  }
  if (issue === "exhausted") throw new Error("That package has no sessions left.");
  const sessionsUsed = pkg.sessionsUsed + 1;
  await tx.update(clientPackages).set({
    sessionsUsed,
    status: sessionsUsed === pkg.sessionsTotal ? "completed" : "active",
  }).where(eq(clientPackages.id, pkg.id));
}

/** Canonical server-resolved booking payload; never changed by later edits. */
export function packageBookingRequestHash(data: BookingData): string {
  return createHash("sha256").update(JSON.stringify({
    clientId: data.clientId,
    clientPackageId: data.clientPackageId,
    serviceType: data.serviceType,
    durationMinutes: data.durationMinutes ?? 60,
    startTime: new Date(data.startTime).toISOString(),
    endTime: new Date(data.endTime).toISOString(),
    price: data.price ?? 0,
    notes: data.notes ?? null,
  })).digest("hex");
}

export function requirePackageBookingRequestId(data: BookingData): void {
  if (!data.bookingRequestId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.bookingRequestId)) {
    throw new Error("A valid booking request ID is required to redeem a package. Refresh the booking page and try again.");
  }
}

/** Request identity survives cancellation/rescheduling, so retries never re-debit. */
export async function findLockedPackageReplay(tx: PackageTransaction, data: BookingData) {
  if (!data.clientPackageId) return undefined;
  requirePackageBookingRequestId(data);
  const [existing] = await tx.select().from(appointments).where(and(
    eq(appointments.clientId, data.clientId),
    eq(appointments.bookingRequestId, data.bookingRequestId!),
  )).for("update");
  if (!existing) return undefined;
  if (existing.bookingRequestHash !== packageBookingRequestHash(data)) {
    throw new Error("This booking attempt was already used with different details. Check your appointments before starting a new booking.");
  }
  if (existing.status === "cancelled") {
    throw new Error("This booking was already cancelled. No new session was booked. Start a new booking if you want another appointment.");
  }
  if (!["scheduled", "confirmed"].includes(existing.status)) {
    throw new Error("This booking has already ended. No new session was booked. View your appointments before starting a new booking.");
  }
  if (existing.packageSessionReturnedAt || packageBookingRequestHash(existing) !== existing.bookingRequestHash) {
    throw new Error("This booking was rescheduled or changed. No new session was booked. View your appointments for the current details.");
  }
  return existing;
}

/** Caller holds the appointment lock; accounting and status commit together. */
export async function applyPackageStatusTransition(
  tx: PackageTransaction,
  current: Appointment,
  nextStatus: Appointment["status"],
): Promise<Date | null> {
  if (!current.clientPackageId || current.status === nextStatus) return current.packageSessionReturnedAt;
  if (nextStatus === "cancelled" && (current.status === "completed" || current.status === "no_show")) {
    throw new Error("Completed or no-show package sessions require owner reconciliation before cancellation; no session has been returned.");
  }
  if (nextStatus === "cancelled" && !current.packageSessionReturnedAt) {
    const pkg = await lockOwnedPackage(tx, current.clientPackageId, current.clientId);
    if (pkg.sessionsUsed <= 0) throw new Error("Package balance needs reconciliation before cancellation.");
    const status = pkg.status === "active" || pkg.status === "completed"
      ? (pkg.expiresAt && pkg.expiresAt <= new Date() ? "expired" : "active")
      : pkg.status;
    await tx.update(clientPackages).set({ sessionsUsed: pkg.sessionsUsed - 1, status })
      .where(eq(clientPackages.id, pkg.id));
    return new Date();
  }
  if (current.status === "cancelled" && nextStatus !== "cancelled") {
    // Historical cancellations have no receipt; do not guess whether their
    // session was returned by the former non-transactional implementation.
    if (!current.packageSessionReturnedAt) {
      throw new Error("Historical package cancellation needs reconciliation before reactivation.");
    }
    const pkg = await lockOwnedPackage(tx, current.clientPackageId, current.clientId);
    await consumeLockedPackage(tx, pkg);
    return null;
  }
  return current.packageSessionReturnedAt;
}
