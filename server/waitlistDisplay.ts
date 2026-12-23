import { businessWallInput } from "../shared/businessTime";

/** Read-time active view only. Past requests retain their stored status/history;
 * an undated or same-Central-day request is still active if its status is open.
 * Capture one civil date for the whole read, independent of the host timezone.
 */
export function activeWaitlistEntries<T extends { status: string; preferredDate: string | null }>(
  rows: T[], now: Date = new Date(),
): T[] {
  const today = businessWallInput(now).date;
  return rows.filter(row =>
    (row.status === "waiting" || row.status === "notified") &&
    (row.preferredDate === null || row.preferredDate >= today));
}
