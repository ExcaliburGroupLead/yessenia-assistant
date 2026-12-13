/**
 * Optional tip on a balance-after-visit payment (owner decision 2026-12-12).
 * Shared by the customer Account page (choices) and the server (cap).
 */

/** Largest tip accepted on one balance payment, in cents ($500). */
export const MAX_TIP_CENTS = 50_000;

/** Percent presets offered on the Account page, applied to the balance. */
export const TIP_PERCENT_OPTIONS = [15, 20, 25] as const;

export type TipChoice = "none" | (typeof TIP_PERCENT_OPTIONS)[number] | "custom";

/**
 * Tip in whole cents for a balance (in dollars) and the customer's choice.
 * Custom amounts are typed in dollars; anything invalid or negative is no tip.
 */
export function tipCentsFor(balanceDollars: number, choice: TipChoice, customDollars = ""): number {
  let cents = 0;
  if (choice === "custom") {
    cents = Math.round(Number.parseFloat(customDollars.replace(/[$,\s]/g, "")) * 100);
  } else if (choice !== "none") {
    cents = Math.round(balanceDollars * choice);
  }
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  return Math.min(MAX_TIP_CENTS, cents);
}
