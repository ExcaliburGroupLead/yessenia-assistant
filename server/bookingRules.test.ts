import { describe, expect, it } from "vitest";
import { isBookingConfirmable } from "./_core/bookingRules";

const base = {
  requireDeposit: true,
  stripeConfigured: true,
  depositStatus: "none",
  requireIntakeSigned: true,
  intakeComplete: false,
};

describe("isBookingConfirmable", () => {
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
