import { describe, expect, it } from "vitest";
import { MAX_TIP_CENTS, tipCentsFor } from "@shared/tips";

describe("tip choices on a balance payment", () => {
  it("applies percent presets to the balance, rounded to the cent", () => {
    expect(tipCentsFor(95, 20)).toBe(1900);
    expect(tipCentsFor(95, 15)).toBe(1425);
    expect(tipCentsFor(33.33, 25)).toBe(833);
  });

  it("reads custom dollar amounts leniently", () => {
    expect(tipCentsFor(95, "custom", "10")).toBe(1000);
    expect(tipCentsFor(95, "custom", "$12.50")).toBe(1250);
    expect(tipCentsFor(95, "custom", " 1,000 ")).toBe(MAX_TIP_CENTS);
  });

  it("treats no tip, blanks, junk and negatives as zero", () => {
    expect(tipCentsFor(95, "none")).toBe(0);
    expect(tipCentsFor(95, "custom", "")).toBe(0);
    expect(tipCentsFor(95, "custom", "abc")).toBe(0);
    expect(tipCentsFor(95, "custom", "-5")).toBe(0);
  });
});
