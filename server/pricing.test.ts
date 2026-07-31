import { describe, expect, it } from "vitest";
import { priceSelectionCents, resolveSelection } from "./pricing";

const MENU = [
  { name: "Deep Tissue Massage — 60 Min", durationMinutes: 60, price: 115 },
  { name: "Deep Tissue Massage — 90 Min", durationMinutes: 90, price: 170 },
  { name: "Scraping/Cupping Therapy", durationMinutes: 60, price: 125 },
  { name: "Hemp Infusion", durationMinutes: 5, price: 25 },
  { name: "Hot Stones & Aromatherapy", durationMinutes: 10, price: 25 },
];

describe("priceSelectionCents", () => {
  it("prices a plain variant from the menu", () => {
    expect(priceSelectionCents(MENU, "Deep Tissue Massage — 60 Min")).toBe(11500);
  });
  it("prices a single-variant service", () => {
    expect(priceSelectionCents(MENU, "Scraping/Cupping Therapy")).toBe(12500);
  });
  it("adds enhancement prices", () => {
    expect(
      priceSelectionCents(MENU, "Deep Tissue Massage — 90 Min · + Hemp Infusion + Hot Stones & Aromatherapy"),
    ).toBe(22000);
  });
  it("rejects names not on the menu (tampered)", () => {
    expect(priceSelectionCents(MENU, "Deep Tissue Massage — 60 Min · + Free Upgrade")).toBeNull();
    expect(priceSelectionCents(MENU, "Totally Fake Service")).toBeNull();
  });
  it("accepts the booking page's composed form of a suffixless entry", () => {
    expect(priceSelectionCents(MENU, "Scraping/Cupping Therapy — 60 Min")).toBe(12500);
  });
  it("rejects a composed suffix whose minutes don't match the entry", () => {
    expect(priceSelectionCents(MENU, "Scraping/Cupping Therapy — 90 Min")).toBeNull();
  });
  it("rejects an enhancement smuggled in as the base service", () => {
    expect(priceSelectionCents(MENU, "Hemp Infusion")).toBeNull();
  });
  it("rejects a full service smuggled in as an add-on", () => {
    expect(
      priceSelectionCents(MENU, "Deep Tissue Massage — 60 Min · + Deep Tissue Massage — 90 Min"),
    ).toBeNull();
  });
});

describe("resolveSelection", () => {
  it("returns menu-derived duration and price", () => {
    const sel = resolveSelection(MENU, "Deep Tissue Massage — 90 Min · + Hemp Infusion");
    expect(sel).not.toBeNull();
    expect(sel!.totalMinutes).toBe(95);
    expect(sel!.totalPrice).toBe(195);
    expect(sel!.base.name).toBe("Deep Tissue Massage — 90 Min");
    expect(sel!.extras.map((e) => e.name)).toEqual(["Hemp Infusion"]);
  });
  it("resolves the suffixless single-variant service via its composed name", () => {
    const sel = resolveSelection(MENU, "Scraping/Cupping Therapy — 60 Min");
    expect(sel!.totalMinutes).toBe(60);
    expect(sel!.totalPrice).toBe(125);
  });
});
