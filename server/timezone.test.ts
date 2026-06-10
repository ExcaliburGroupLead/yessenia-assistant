import { describe, it, expect } from "vitest";
import {
  centralWallClock,
  formatCentralTime,
  formatCentralDate,
  centralWeekday,
  centralHour,
  isQuietHours,
} from "./_core/time";
import { generateDaySlots } from "./_core/availability";

describe("timezone helpers (America/Chicago)", () => {
  it("converts a summer (CDT, UTC-5) wall-clock to the right UTC instant", () => {
    // 2:30 PM CDT on Wed Jul 15 2026 → 19:30 UTC
    expect(centralWallClock(2026, 7, 15, 14, 30).toISOString()).toBe(
      "2026-07-15T19:30:00.000Z",
    );
  });

  it("converts a winter (CST, UTC-6) wall-clock to the right UTC instant", () => {
    // 9:00 AM CST on Jan 15 2026 → 15:00 UTC
    expect(centralWallClock(2026, 1, 15, 9, 0).toISOString()).toBe(
      "2026-01-15T15:00:00.000Z",
    );
  });

  it("handles the DST fall-back boundary (Nov 1 2026)", () => {
    // 12:30 AM is still CDT (UTC-5) before the 2 AM fall-back → 05:30 UTC
    expect(centralWallClock(2026, 11, 1, 0, 30).toISOString()).toBe(
      "2026-11-01T05:30:00.000Z",
    );
    // 3:00 AM is CST (UTC-6) after the fall-back → 09:00 UTC
    expect(centralWallClock(2026, 11, 1, 3, 0).toISOString()).toBe(
      "2026-11-01T09:00:00.000Z",
    );
  });

  it("formats instants in Central wall-clock", () => {
    const inst = centralWallClock(2026, 7, 15, 14, 30); // 2:30 PM CDT
    expect(formatCentralTime(inst)).toBe("2:30 PM");
    expect(centralWeekday(inst)).toBe("wednesday");
    expect(formatCentralDate(inst)).toBe("Wednesday, July 15");
  });
});

describe("quiet hours (8am–9pm Central)", () => {
  it("reports the Central hour of an instant", () => {
    expect(centralHour(centralWallClock(2026, 7, 15, 14, 30))).toBe(14);
    expect(centralHour(centralWallClock(2026, 7, 15, 0, 5))).toBe(0);
  });

  it("is quiet before 8am and at/after 9pm", () => {
    expect(isQuietHours(centralWallClock(2026, 7, 15, 6, 0))).toBe(true); // 6 AM
    expect(isQuietHours(centralWallClock(2026, 7, 15, 23, 0))).toBe(true); // 11 PM
    expect(isQuietHours(centralWallClock(2026, 7, 15, 21, 0))).toBe(true); // 9 PM
  });

  it("is open between 8am and 9pm", () => {
    expect(isQuietHours(centralWallClock(2026, 7, 15, 8, 0))).toBe(false); // 8 AM
    expect(isQuietHours(centralWallClock(2026, 7, 15, 14, 30))).toBe(false); // 2:30 PM
    expect(isQuietHours(centralWallClock(2026, 7, 15, 20, 59))).toBe(false); // 8:59 PM
  });
});

describe("generateDaySlots", () => {
  const hours = { wednesday: { open: "09:00", close: "12:00", enabled: true } };
  const farPast = new Date("2026-01-01T00:00:00Z");

  it("anchors slots to Central and stores correct UTC instants", () => {
    const slots = generateDaySlots({
      dateStr: "2026-07-15", // Wednesday
      durationMinutes: 60,
      bufferMinutes: 0,
      businessHours: hours,
      busy: [],
      now: farPast,
    });
    expect(slots.map((s) => s.display)).toEqual([
      "9:00 AM",
      "9:30 AM",
      "10:00 AM",
      "10:30 AM",
      "11:00 AM",
    ]);
    // 9:00 AM CDT → 14:00 UTC
    expect(slots[0].time).toBe("2026-07-15T14:00:00.000Z");
  });

  it("returns no slots on a disabled weekday", () => {
    const slots = generateDaySlots({
      dateStr: "2026-07-18", // Saturday — not in the hours map
      durationMinutes: 60,
      bufferMinutes: 0,
      businessHours: hours,
      busy: [],
      now: farPast,
    });
    expect(slots).toEqual([]);
  });

  it("excludes slots that conflict with an existing appointment plus buffer", () => {
    const slots = generateDaySlots({
      dateStr: "2026-07-15",
      durationMinutes: 60,
      bufferMinutes: 15,
      businessHours: hours,
      // 9:00–10:00 CDT busy (14:00–15:00 UTC)
      busy: [{ startTime: "2026-07-15T14:00:00.000Z", endTime: "2026-07-15T15:00:00.000Z" }],
      now: farPast,
    });
    // 9:00 / 9:30 / 10:00 all collide with the appt+15m buffer (free at 10:15)
    expect(slots.map((s) => s.display)).toEqual(["10:30 AM", "11:00 AM"]);
  });
});
