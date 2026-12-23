import { describe, expect, it } from "vitest";
import {
  areaLimit,
  displayService,
  groupBodywork,
  missingBodyworkOptions,
} from "../shared/bodywork";
import { priceSelectionCents } from "./pricing";

describe("bodywork menu", () => {
  it("prices all twelve starting options using the actual booking resolver", () => {
    const menu = missingBodyworkOptions([]);
    expect(menu).toHaveLength(12);
    for (const [name, entries] of Object.entries({
      "Assisted Stretching": [
        [30, 50],
        [60, 95],
        [90, 140],
      ],
      "Deep Tissue Massage": [
        [60, 115],
        [90, 170],
        [120, 230],
      ],
      "Sports Massage": [
        [60, 125],
        [90, 190],
        [120, 250],
      ],
      "Therapeutic Massage": [
        [60, 125],
        [90, 190],
        [120, 250],
      ],
    })) {
      for (const [minutes, price] of entries)
        expect(priceSelectionCents(menu, `${name} — ${minutes} Min`)).toBe(
          price * 100
        );
    }
    expect(missingBodyworkOptions(menu)).toEqual([]);
  });
  it("keeps a custom price, legacy name and unmapped service intact", () => {
    const old = "Pre/Post Event Assisted Stretching";
    const rows = [
      {
        name: old + " — 30 Min",
        price: 72,
        durationMinutes: 30,
        description: "Custom",
      },
      {
        name: "Sports Massage Plus",
        price: 125,
        durationMinutes: 60,
        description: "Example",
      },
    ];
    const additions = missingBodyworkOptions(rows);
    expect(additions).toHaveLength(11);
    expect(additions[0].name).toBe(old + " — 60 Min");
    expect(displayService(old)).toBe("Assisted Stretching");
    expect(priceSelectionCents([...rows, ...additions], rows[0].name)).toBe(
      7200
    );
    expect(groupBodywork([{ name: old }, rows[1]]).map(g => g.title)).toEqual([
      "Maintenance Bodywork",
      "Other services",
    ]);
  });
  it("only describes the listed targeted durations", () => {
    for (const name of ["Sports Massage", "Therapeutic Massage"])
      expect([60, 90, 120, 75].map(m => areaLimit(name, m))).toEqual([
        2,
        3,
        4,
        undefined,
      ]);
    expect(areaLimit("Deep Tissue Massage", 60)).toBeUndefined();
    expect(areaLimit("Sports Massage Plus", 60)).toBeUndefined();
  });
});
