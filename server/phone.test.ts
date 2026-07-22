import { describe, expect, it } from "vitest";
import { normalizePhone, phoneTail, samePhone } from "./phone";

describe("normalizePhone", () => {
  it("adds +1 to bare 10-digit US numbers", () => {
    expect(normalizePhone("8327552661")).toBe("+18327552661");
  });
  it("handles formatted numbers", () => {
    expect(normalizePhone("(832) 755-2661")).toBe("+18327552661");
    expect(normalizePhone("832-755-2661")).toBe("+18327552661");
  });
  it("handles 11-digit with country code", () => {
    expect(normalizePhone("18327552661")).toBe("+18327552661");
    expect(normalizePhone("+18327552661")).toBe("+18327552661");
  });
  it("empty and null are empty", () => {
    expect(normalizePhone("")).toBe("");
    expect(normalizePhone(null)).toBe("");
  });
});

describe("samePhone", () => {
  it("matches across formats", () => {
    expect(samePhone("8327552661", "+18327552661")).toBe(true);
    expect(samePhone("(832) 755-2661", "1 832 755 2661")).toBe(true);
  });
  it("rejects different numbers and short strings", () => {
    expect(samePhone("8327552661", "8327552662")).toBe(false);
    expect(samePhone("", "+18327552661")).toBe(false);
  });
});

describe("phoneTail", () => {
  it("returns last 10 digits", () => {
    expect(phoneTail("+18327552661")).toBe("8327552661");
  });
});
