import { expect, it } from "vitest";
import { hasCancellationNotice } from "../shared/cancellation";

it.each(["2027-03-14T12:00:00-05:00", "2027-11-07T12:00:00-06:00"])(
  "uses exactly 24 elapsed hours at the Central clock change on %s",
  iso => {
    const start = new Date(iso);
    const cutoff = start.getTime() - 86_400_000;
    expect(hasCancellationNotice(start, new Date(cutoff - 1))).toBe(true);
    expect(hasCancellationNotice(start, new Date(cutoff))).toBe(true);
    expect(hasCancellationNotice(start, new Date(cutoff + 1))).toBe(false);
  }
);
