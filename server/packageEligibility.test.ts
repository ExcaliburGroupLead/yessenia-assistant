import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { packageRedemptionIssue } from "../shared/packageEligibility";
import { consumeLockedPackage, type PackageTransaction } from "./packageTransactions";
import { clientPackages } from "../drizzle/schema";

const now = new Date("2027-01-04T18:00:00.000Z");
const base = { status: "active", expiresAt: null as Date | string | null, sessionsUsed: 0, sessionsTotal: 3 };
const cases: Array<{ name: string; patch: Partial<typeof base>; issue: "inactive" | "exhausted" | null }> = [
  { name: "unexpired credit with no expiry", patch: {}, issue: null },
  { name: "one millisecond before expiry", patch: { expiresAt: new Date(+now + 1) }, issue: null },
  { name: "exact expiry instant", patch: { expiresAt: now }, issue: "inactive" },
  { name: "already expired", patch: { expiresAt: new Date(+now - 1) }, issue: "inactive" },
  { name: "serialized future expiry", patch: { expiresAt: new Date(+now + 1).toISOString() }, issue: null },
  { name: "serialized exact expiry", patch: { expiresAt: now.toISOString() }, issue: "inactive" },
  { name: "completed status with remaining balance", patch: { status: "completed" }, issue: "inactive" },
  { name: "expired status with remaining balance", patch: { status: "expired" }, issue: "inactive" },
  { name: "cancelled status with remaining balance", patch: { status: "cancelled" }, issue: "inactive" },
  { name: "exact exhausted balance", patch: { sessionsUsed: 3 }, issue: "exhausted" },
  { name: "overdrawn balance", patch: { sessionsUsed: 4 }, issue: "exhausted" },
  { name: "zero total and zero used", patch: { sessionsTotal: 0 }, issue: "exhausted" },
  { name: "one remaining credit", patch: { sessionsUsed: 2 }, issue: null },
  { name: "inactive takes precedence over exhausted", patch: { status: "completed", sessionsUsed: 3 }, issue: "inactive" },
  { name: "expiry takes precedence over exhausted", patch: { expiresAt: now, sessionsUsed: 3 }, issue: "inactive" },
  // Preserve existing comparisons; validation/reconciliation policy is outside this extraction.
  { name: "historical negative used with zero total", patch: { sessionsUsed: -1, sessionsTotal: 0 }, issue: null },
  { name: "historical negative used and total", patch: { sessionsUsed: -2, sessionsTotal: -1 }, issue: null },
  { name: "historical equal negative balance", patch: { sessionsUsed: -1, sessionsTotal: -1 }, issue: "exhausted" },
];

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });

describe("shared package redemption eligibility", () => {
  it.each(cases)("$name", ({ patch, issue }) => {
    const pkg = { ...base, ...patch };
    expect(packageRedemptionIssue(pkg, now)).toBe(issue);
    expect(packageRedemptionIssue(pkg)).toBe(issue);
  });
});

function transaction() {
  const where = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn().mockReturnValue({ where });
  const update = vi.fn().mockReturnValue({ set });
  return { tx: { update } as unknown as PackageTransaction, update, set, where };
}
function databasePackage(patch: Partial<typeof base>) {
  const pkg = { ...base, ...patch };
  return { id: 41, clientId: 7, packageId: 2, name: "Synthetic package", amountCents: 30000,
    purchasedAt: new Date("2026-12-01T18:00:00Z"), stripePaymentIntentId: null,
    ...pkg, expiresAt: typeof pkg.expiresAt === "string" ? new Date(pkg.expiresAt) : pkg.expiresAt,
  } as typeof clientPackages.$inferSelect;
}

describe("consumeLockedPackage preserves existing accounting semantics", () => {
  it.each(cases.filter(c => c.issue !== null))("$name rejects without an update", async ({ patch, issue }) => {
    const mock = transaction();
    const pkg = databasePackage(patch), before = { ...pkg };
    await expect(consumeLockedPackage(mock.tx, pkg)).rejects.toMatchObject({
      message: issue === "inactive" ? "That package is no longer active." : "That package has no sessions left.",
    });
    expect(mock.update).not.toHaveBeenCalled();
    expect(mock.set).not.toHaveBeenCalled();
    expect(mock.where).not.toHaveBeenCalled();
    expect(pkg).toEqual(before);
  });
  it.each([
    { name: "ordinary credit", used: 0, total: 3, nextUsed: 1, nextStatus: "active" },
    { name: "last credit", used: 2, total: 3, nextUsed: 3, nextStatus: "completed" },
    { name: "historical negative used", used: -1, total: 0, nextUsed: 0, nextStatus: "completed" },
    { name: "historical negative total", used: -2, total: -1, nextUsed: -1, nextStatus: "completed" },
  ])("$name changes balance once and preserves completion rule", async ({ used,total,nextUsed,nextStatus }) => {
    const mock = transaction();
    await consumeLockedPackage(mock.tx, databasePackage({ sessionsUsed: used, sessionsTotal: total }));
    expect(mock.update).toHaveBeenCalledTimes(1);
    expect(mock.update).toHaveBeenCalledWith(clientPackages);
    expect(mock.set).toHaveBeenCalledTimes(1);
    expect(mock.set).toHaveBeenCalledWith({ sessionsUsed: nextUsed, status: nextStatus });
    expect(mock.where).toHaveBeenCalledTimes(1);
  });
});
