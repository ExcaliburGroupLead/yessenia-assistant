import { expect, it } from "vitest";
import { receivedAt } from "./manualPayment";
const now = new Date("2027-01-01T05:00:00Z");
it("interprets payment dates in Chicago, preserving today's receipt time", () => {
  expect(receivedAt("2026-12-31", now)).toEqual(now);
  expect(receivedAt("2026-01-02", now).toISOString()).toBe(
    "2026-01-02T18:00:00.000Z"
  );
  expect(receivedAt("2026-07-02", now).toISOString()).toBe(
    "2026-07-02T17:00:00.000Z"
  );
  expect(receivedAt("2026-03-08", now).toISOString()).toBe(
    "2026-03-08T17:00:00.000Z"
  );
  expect(receivedAt("2026-11-01", now).toISOString()).toBe(
    "2026-11-01T18:00:00.000Z"
  );
});
it.each(["2026-02-30", "1969-12-31", "2027-01-01", "bad"])(
  "rejects unsupported, invalid or future day %s",
  day => {
    expect(() => receivedAt(day, now)).toThrow();
  }
);
