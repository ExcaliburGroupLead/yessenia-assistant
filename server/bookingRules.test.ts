import { describe, expect, it } from "vitest";
import { isBookingConfirmable } from "./_core/bookingRules";

const base = {
  paymentMode: "stripe" as const,
  coveredByPackage: false,
  requireDeposit: true,
  stripeConfigured: true,
  depositStatus: "none",
  requireIntakeSigned: true,
  intakeComplete: false,
};

describe("isBookingConfirmable", () => {
  it.each([true, false])(
    "confirms Zelle after intake regardless of optional Stripe configuration (%s)",
    (stripeConfigured) => {
      const zelle = { ...base, paymentMode: "zelle" as const, stripeConfigured };
      expect(isBookingConfirmable(zelle)).toBe(false);
      expect(isBookingConfirmable({ ...zelle, intakeComplete: true })).toBe(true);
    },
  );

  it.each(["stripe", "zelle"] as const)(
    "a package-covered %s booking needs intake but no additional payment",
    (paymentMode) => {
      const covered = { ...base, paymentMode, coveredByPackage: true };
      expect(isBookingConfirmable(covered)).toBe(false);
      expect(isBookingConfirmable({ ...covered, intakeComplete: true })).toBe(true);
    },
  );

  it.each(["none", "pending", "failed", "refunded"])(
    "keeps an uncovered Stripe booking unconfirmed with deposit status %s",
    (depositStatus) => {
      expect(isBookingConfirmable({ ...base, intakeComplete: true, depositStatus })).toBe(false);
    },
  );

  it("blocks until both deposit and intake are satisfied", () => {
    expect(isBookingConfirmable(base)).toBe(false);
    expect(isBookingConfirmable({ ...base, depositStatus: "paid" })).toBe(false);
    expect(isBookingConfirmable({ ...base, intakeComplete: true })).toBe(false);
    expect(
      isBookingConfirmable({ ...base, depositStatus: "paid", intakeComplete: true })
    ).toBe(true);
  });

  it("waives the deposit gate when the toggle is off", () => {
    expect(
      isBookingConfirmable({ ...base, requireDeposit: false, intakeComplete: true })
    ).toBe(true);
  });

  it("waives the deposit gate while Stripe is not configured", () => {
    expect(
      isBookingConfirmable({ ...base, stripeConfigured: false, intakeComplete: true })
    ).toBe(true);
  });

  it("waives the intake gate when the toggle is off", () => {
    expect(
      isBookingConfirmable({ ...base, requireIntakeSigned: false, depositStatus: "paid" })
    ).toBe(true);
  });

  it("confirms immediately when both toggles are off", () => {
    expect(
      isBookingConfirmable({
        ...base,
        requireDeposit: false,
        requireIntakeSigned: false,
      })
    ).toBe(true);
  });
});
