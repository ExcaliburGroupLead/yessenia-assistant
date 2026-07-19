import { describe, expect, it } from "vitest";
import { priceSelectionCents } from "./pricing";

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
});
