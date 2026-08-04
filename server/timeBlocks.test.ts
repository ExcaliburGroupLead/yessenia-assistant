import { describe, expect, it } from "vitest";
import type { TimeBlock } from "../drizzle/schema";
import { expandTimeBlocks } from "./timeBlocks";
import { centralWallClock, formatCentralTime } from "./_core/time";

const block = (over: Partial<TimeBlock>): TimeBlock =>
  ({
    id: 1,
    title: "Lunch",
    startTime: centralWallClock(2026, 8, 10, 12, 0), // Mon Aug 10, noon Central
    endTime: centralWallClock(2026, 8, 10, 13, 0),
    recurrence: "none",
    recurrenceUntil: null,
    googleEventId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  }) as TimeBlock;

describe("expandTimeBlocks", () => {
  it("returns a one-off block only inside its window", () => {
    const b = block({});
    const day = [centralWallClock(2026, 8, 10, 0, 0), centralWallClock(2026, 8, 10, 23, 59)] as const;
    expect(expandTimeBlocks([b], day[0], day[1])).toHaveLength(1);
    const nextDay = [centralWallClock(2026, 8, 11, 0, 0), centralWallClock(2026, 8, 11, 23, 59)] as const;
    expect(expandTimeBlocks([b], nextDay[0], nextDay[1])).toHaveLength(0);
  });

  it("repeats weekly on the same weekday", () => {
    const b = block({ recurrence: "weekly" });
    const nextMon = expandTimeBlocks(
      [b],
      centralWallClock(2026, 8, 17, 0, 0),
      centralWallClock(2026, 8, 17, 23, 59),
    );
    expect(nextMon).toHaveLength(1);
    expect(formatCentralTime(nextMon[0].startTime)).toBe(formatCentralTime(b.startTime));
    const tue = expandTimeBlocks(
      [b],
      centralWallClock(2026, 8, 18, 0, 0),
      centralWallClock(2026, 8, 18, 23, 59),
    );
    expect(tue).toHaveLength(0);
  });

  it("keeps the Central wall-clock time across the DST fall-back", () => {
    // First occurrence in CDT (UTC-5); Nov 2 2026 is after fall-back (CST, UTC-6).
    const b = block({
      startTime: centralWallClock(2026, 10, 12, 12, 0), // Mon Oct 12, noon CDT
      endTime: centralWallClock(2026, 10, 12, 13, 0),
      recurrence: "weekly",
    });
    const afterChange = expandTimeBlocks(
      [b],
      centralWallClock(2026, 11, 2, 0, 0),
      centralWallClock(2026, 11, 2, 23, 59),
    );
    expect(afterChange).toHaveLength(1);
    expect(formatCentralTime(afterChange[0].startTime)).toBe("12:00 PM");
    // Duration stays exactly one hour even across the change.
    expect(afterChange[0].endTime.getTime() - afterChange[0].startTime.getTime()).toBe(60 * 60 * 1000);
  });

  it("stops at recurrenceUntil", () => {
    const b = block({ recurrence: "weekly", recurrenceUntil: centralWallClock(2026, 8, 24, 23, 59) });
    const withinBound = expandTimeBlocks(
      [b],
      centralWallClock(2026, 8, 24, 0, 0),
      centralWallClock(2026, 8, 24, 23, 59),
    );
    expect(withinBound).toHaveLength(1);
    const pastBound = expandTimeBlocks(
      [b],
      centralWallClock(2026, 8, 31, 0, 0),
      centralWallClock(2026, 8, 31, 23, 59),
    );
    expect(pastBound).toHaveLength(0);
  });

  it("expands every weekly hit inside a month-long window", () => {
    const b = block({ recurrence: "weekly" });
    const month = expandTimeBlocks(
      [b],
      centralWallClock(2026, 8, 1, 0, 0),
      centralWallClock(2026, 8, 31, 23, 59),
    );
    // Mondays Aug 10, 17, 24, 31
    expect(month).toHaveLength(4);
  });
});
