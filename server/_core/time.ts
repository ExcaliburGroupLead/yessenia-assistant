/**
 * Timezone helpers. The practice is in Houston, TX (America/Chicago).
 * Rule: instants are stored in UTC; everything human-facing renders in
 * BUSINESS_TIMEZONE. Wall-clock → instant conversion uses @date-fns/tz's TZDate
 * so DST transitions (e.g. the Nov 2 2025 / Nov 1 2026 fall-back) are correct.
 */
import { TZDate } from "@date-fns/tz";
import { BUSINESS_TIMEZONE } from "@shared/const";

export { BUSINESS_TIMEZONE };

/**
 * Build the UTC instant for a given wall-clock time in BUSINESS_TIMEZONE.
 * month is 1-based (1 = January).
 */
export function centralWallClock(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  const tz = new TZDate(year, month - 1, day, hour, minute, second, ms, BUSINESS_TIMEZONE);
  return new Date(tz.getTime());
}

/** Weekday name (lowercased, e.g. "monday") for an instant, in BUSINESS_TIMEZONE. */
export function centralWeekday(date: Date): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: BUSINESS_TIMEZONE })
    .format(date)
    .toLowerCase();
}

/** e.g. "Monday, June 15" */
export function formatCentralDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  }).format(date);
}

/** e.g. "Monday, June 15, 2026" */
export function formatCentralDateLong(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  }).format(date);
}

/** e.g. "2:30 PM" */
export function formatCentralTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: BUSINESS_TIMEZONE,
  }).format(date);
}

/** YYYY-MM-DD key for an instant in BUSINESS_TIMEZONE (for "same Central day" checks). */
export function centralDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: BUSINESS_TIMEZONE,
  }).format(date);
}

/** Hour-of-day (0–23) for an instant, in BUSINESS_TIMEZONE. */
export function centralHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: BUSINESS_TIMEZONE,
  }).formatToParts(date);
  return parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
}

// Quiet hours: no non-immediate (scheduled) messages before 8 AM or at/after 9 PM Central.
export const QUIET_HOURS_START = 21; // 9 PM
export const QUIET_HOURS_END = 8; // 8 AM

/** True when `now` (Central) is inside the quiet window — suppress scheduled sends. */
export function isQuietHours(now: Date = new Date()): boolean {
  const h = centralHour(now);
  return h < QUIET_HOURS_END || h >= QUIET_HOURS_START;
}
