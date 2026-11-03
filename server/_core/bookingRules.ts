/**
 * Booking requirements — pure decision logic for when an appointment may move
 * from "scheduled" to "confirmed". Kept side-effect free so it's unit-testable;
 * webhooks.maybeConfirmAppointment() applies it against the DB.
 */
export interface ConfirmableArgs {
  /** Zelle is collected at the visit, so it never requires an online deposit. */
  paymentMode: "stripe" | "zelle";
  /** The booking already consumed a session from a purchased package. */
  coveredByPackage: boolean;
  /** Settings toggle: deposit must be paid before confirming. */
  requireDeposit: boolean;
  /** Deposit gating only applies while Stripe is actually configured. */
  stripeConfigured: boolean;
  /** appointments.depositStatus */
  depositStatus: string;
  /** Settings toggle: intake/consent forms must be signed before confirming. */
  requireIntakeSigned: boolean;
  /** Whether the client has completed every active intake template. */
  intakeComplete: boolean;
}

export function isBookingConfirmable(args: ConfirmableArgs): boolean {
  const depositOk =
    args.paymentMode === "zelle" ||
    args.coveredByPackage ||
    !args.requireDeposit ||
    !args.stripeConfigured ||
    args.depositStatus === "paid";
  const intakeOk = !args.requireIntakeSigned || args.intakeComplete;
  return depositOk && intakeOk;
}
