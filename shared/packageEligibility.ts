/** Existing redemption rules shared by the Account offer and locked booking check.
 * This is an offer-time hint only; the transaction rechecks using its own clock.
 * Do not infer eligibility from a stored active status alone or change count policy.
 */
export function packageRedemptionIssue(
  pkg: { status: string; expiresAt: Date | string | null; sessionsUsed: number; sessionsTotal: number },
  now: Date = new Date(),
): "inactive" | "exhausted" | null {
  if (pkg.status !== "active" || (pkg.expiresAt && new Date(pkg.expiresAt).getTime() <= now.getTime())) return "inactive";
  if (pkg.sessionsUsed >= pkg.sessionsTotal) return "exhausted";
  return null;
}
