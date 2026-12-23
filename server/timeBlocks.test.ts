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

describe("weekly block DST precision and established recurrence semantics", () => {
  it("preserves the authoritative later-fold first occurrence and sub-minute precision", () => {
    const b = block({ startTime: new Date("2026-11-01T07:30:12.345Z"), endTime: new Date("2026-11-01T08:30:12.345Z"), recurrence: "weekly" });
    const instances = expandTimeBlocks([b], new Date("2026-11-01T00:00:00Z"), new Date("2026-11-09T00:00:00Z"));
    expect(instances.map(i => i.startTime.toISOString())).toEqual(["2026-11-01T07:30:12.345Z", "2026-11-08T07:30:12.345Z"]);
    expect(instances.every(i => i.endTime.getTime() - i.startTime.getTime() === 3600000)).toBe(true);
  });

  it("keeps noon Central through spring forward without changing elapsed duration", () => {
    const b = block({ startTime: new Date("2026-03-01T18:00:00Z"), endTime: new Date("2026-03-01T19:00:00Z"), recurrence: "weekly" });
    const instances = expandTimeBlocks([b], new Date("2026-03-08T00:00:00Z"), new Date("2026-03-09T00:00:00Z"));
    expect(instances.map(i => [i.startTime.toISOString(), i.endTime.toISOString()])).toEqual([["2026-03-08T17:00:00.000Z", "2026-03-08T18:00:00.000Z"]]);
  });

  it("documents existing future spring-gap resolution without changing recurrence policy", () => {
    const b = block({ startTime: new Date("2026-03-01T08:30:00Z"), endTime: new Date("2026-03-01T09:30:00Z"), recurrence: "weekly" });
    const [instance] = expandTimeBlocks([b], new Date("2026-03-08T00:00:00Z"), new Date("2026-03-09T00:00:00Z"));
    // 02:30 is nonexistent this week; established TZDate behavior shifts to 03:30.
    expect(instance.startTime.toISOString()).toBe("2026-03-08T08:30:00.000Z");
    expect(instance.endTime.getTime() - instance.startTime.getTime()).toBe(3600000);
  });

  it("documents existing future repeated-hour resolution while preserving elapsed duration", () => {
    const b = block({ startTime: new Date("2026-10-25T06:30:00Z"), endTime: new Date("2026-10-25T07:30:00Z"), recurrence: "weekly" });
    const [instance] = expandTimeBlocks([b], new Date("2026-11-01T00:00:00Z"), new Date("2026-11-02T00:00:00Z"));
    expect(instance.startTime.toISOString()).toBe("2026-11-01T06:30:00.000Z"); // Earlier 01:30 CDT.
    expect(instance.endTime.toISOString()).toBe("2026-11-01T07:30:00.000Z"); // Later 01:30 CST.
  });

  it("includes the tail of the final recurrence across Central midnight", () => {
    const b = block({ startTime: new Date("2026-03-02T05:30:00Z"), endTime: new Date("2026-03-02T07:30:00Z"), recurrence: "weekly", recurrenceUntil: new Date("2026-03-09T04:59:59Z") });
    const instances = expandTimeBlocks([b], new Date("2026-03-09T05:00:00Z"), new Date("2026-03-09T07:00:00Z"));
    expect(instances.map(i => [i.startTime.toISOString(), i.endTime.toISOString()])).toEqual([["2026-03-09T04:30:00.000Z", "2026-03-09T06:30:00.000Z"]]);
    expect(expandTimeBlocks([b], new Date("2026-03-09T06:30:00Z"), new Date("2026-03-09T07:00:00Z"))).toEqual([]);
  });
});
