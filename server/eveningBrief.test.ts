import { afterEach, expect, it, vi } from "vitest";
import { briefWindow, formatBrief, maybeSendDailyDigest } from "./eveningBrief";
import { centralWallClock } from "./_core/time";

afterEach(() => vi.unstubAllEnvs());

it.each([
  [3, 7, 167],
  [10, 31, 169],
  [12, 31, 168],
])("uses seven local dates after %i/%i", (m, d, hours) => {
  const w = briefWindow(centralWallClock(2026, m, d, 19));
  expect((+w.until - +w.from) / 3600000).toBe(hours);
  expect(new Set(w.days.map(Number)).size).toBe(7);
});
it("separates pending from confirmed, with no private information in the summary", () => {
  const now = centralWallClock(2026, 12, 31, 19);
  const { days, until } = briefWindow(now);
  const text = formatBrief(
    now,
    [
      { status: "scheduled", startTime: centralWallClock(2027, 1, 1, 16) },
      { status: "confirmed", startTime: centralWallClock(2027, 1, 1, 9) },
      { status: "cancelled", startTime: days[0] },
      { status: "no_show", startTime: days[1] },
      { status: "completed", startTime: days[1] },
      { status: "confirmed", startTime: days[6] },
      { status: "scheduled", startTime: until },
    ],
    3,
    2,
    1
  );
  expect(text).toContain("9:00 AM, 4:00 PM pending");
  expect(text).toContain(
    "3 visits · Fri 2, Sat 0, Sun 0, Mon 0, Tue 0, Wed 0, Thu 1"
  );
  expect(text).toContain("2 messages");
  expect(text).toContain("1 failed");
});
it("respects the automation hold and never runs the morning or overnight job", async () => {
  vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "false");
  expect(await maybeSendDailyDigest(centralWallClock(2026, 1, 1, 19))).toBe(
    false
  );
  vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "true");
  for (const hour of [0, 8, 18, 21, 23])
    expect(await maybeSendDailyDigest(centralWallClock(2026, 1, 1, hour))).toBe(
      false
    );
});

it("separates moved visits and calendar issues from failed messages", () => {
  const text = formatBrief(centralWallClock(2027, 1, 1, 19), [], 0, 0, 0, 2, 1);
  expect(text).toContain("2 rescheduled visits");
  expect(text).toContain("1 calendar update to verify in Overview");
  expect(text).not.toContain("failed deliver");
});
