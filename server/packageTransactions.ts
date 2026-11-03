import { and, eq } from "drizzle-orm";
import { appointments, clientPackages, type Appointment } from "../drizzle/schema";
import type { getDb } from "./db";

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
  if (pkg.status !== "active" || (pkg.expiresAt && pkg.expiresAt <= new Date())) {
    throw new Error("That package is no longer active.");
  }
  if (pkg.sessionsUsed >= pkg.sessionsTotal) throw new Error("That package has no sessions left.");
  const sessionsUsed = pkg.sessionsUsed + 1;
  await tx.update(clientPackages).set({
    sessionsUsed,
    status: sessionsUsed === pkg.sessionsTotal ? "completed" : "active",
  }).where(eq(clientPackages.id, pkg.id));
}

/** The authenticated customer's exact retry, never a similar/new appointment. */
export async function findLockedPackageReplay(tx: PackageTransaction, data: BookingData) {
  if (!data.clientPackageId) return undefined;
  const candidates = await tx.select().from(appointments).where(and(
    eq(appointments.clientPackageId, data.clientPackageId),
    eq(appointments.clientId, data.clientId),
    eq(appointments.startTime, data.startTime),
  )).for("update");
  return candidates.find((a) =>
    (a.status === "scheduled" || a.status === "confirmed") &&
    a.packageSessionReturnedAt === null &&
    a.endTime.getTime() === new Date(data.endTime).getTime() &&
    a.serviceType === data.serviceType && a.durationMinutes === data.durationMinutes &&
    (a.notes ?? null) === (data.notes ?? null),
  );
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
