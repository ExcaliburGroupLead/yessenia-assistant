import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { NOT_ADMIN_ERR_MSG } from "../shared/const";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function makeCtx(role: "user" | "admin" | null): TrpcContext {
  const user: AuthenticatedUser | null = role
    ? {
        id: role === "admin" ? 1 : 2,
        openId: `test-${role}`,
        email: `${role}@example.com`,
        name: `Test ${role}`,
        loginMethod: "google",
        role,
        clientId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSignedIn: new Date(),
      }
    : null;

  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

// The dashboard API must be admin-only: a customer Google login (role=user)
// passing auth must NOT be able to read the CRM or mutate business data.
describe("admin gate on dashboard routers", () => {
  const customer = appRouter.createCaller(makeCtx("user"));
  const admin = appRouter.createCaller(makeCtx("admin"));
  const anon = appRouter.createCaller(makeCtx(null));

  it("blocks customers from the client CRM", async () => {
    await expect(customer.clients.list()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
  });

  it("blocks customers from the inbox and settings", async () => {
    await expect(customer.messages.inbox()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(customer.settings.get()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
  });

  it("blocks customers from destructive seed operations", async () => {
    await expect(customer.seed.reset()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
  });

  it("blocks customers from the audit log and appointments admin API", async () => {
    await expect(customer.analytics.auditLog()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(customer.appointments.list()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
  });

  it("blocks anonymous callers too", async () => {
    await expect(anon.clients.list()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
  });

  it("still allows admins through", async () => {
    // No DATABASE_URL in the test env, so these return empty results — the
    // point is they do not throw FORBIDDEN.
    await expect(admin.clients.list()).resolves.toEqual([]);
    await expect(admin.messages.inbox()).resolves.toEqual([]);
  });

  it("keeps the public booking API public", async () => {
    // booking.info returns null without a DB, but must not require auth.
    await expect(anon.booking.info()).resolves.toBeNull();
  });

  it("lets customers use the account API (their own data only)", async () => {
    const me = await customer.account.me();
    expect(me.user.role).toBe("user");
    expect(me.client).toBeNull(); // no DB in tests → no linked client
    await expect(customer.account.appointments()).resolves.toEqual({
      upcoming: [],
      past: [],
      annualSummary: { year: expect.any(Number), completedVisits: 0, scheduledMinutes: 0 },
    });
    await expect(customer.account.orders()).resolves.toEqual([]);
    await expect(customer.account.intakeForms()).resolves.toEqual([]);
    // Profile updates and intake links require a linked client record
    await expect(customer.account.updateProfile({ name: "New Name" })).rejects.toThrow(
      /No client profile/
    );
    await expect(customer.account.getIntakeLink()).rejects.toThrow(/No client profile/);
    await expect(customer.account.cancelAppointment({ appointmentId: 1 })).rejects.toThrow(
      /No client profile/
    );
  });

  it("blocks anonymous callers from the account API", async () => {
    await expect(anon.account.me()).rejects.toThrow();
  });

  it("keeps the public shop API public but gates shop admin", async () => {
    await expect(anon.shop.products()).resolves.toEqual([]);
    await expect(customer.shop.adminProducts()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(customer.shop.orders()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(admin.shop.adminProducts()).resolves.toEqual([]);
  });

  it("gates fee charging to admins and card setup degrades without Stripe", async () => {
    await expect(
      customer.clients.chargeFee({ clientId: 1, amountCents: 2500, reason: "no_show" })
    ).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    // Admin path exists but Stripe is off in tests → clean failure, no throw
    await expect(
      admin.clients.chargeFee({ clientId: 1, amountCents: 2500, reason: "no_show" })
    ).resolves.toMatchObject({ success: false });
    // Customer card setup: Stripe off → graceful not_configured
    await expect(customer.account.getCardSetupLink()).resolves.toMatchObject({
      success: false,
      reason: "not_configured",
    });
  });

  it("gates waitlist admin but allows public join and own management", async () => {
    // Admin-only management
    await expect(customer.waitlist.list()).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(customer.waitlist.remove({ id: 1 })).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(customer.waitlist.notifyDate({ date: "2026-07-10" })).rejects.toThrow(NOT_ADMIN_ERR_MSG);
    await expect(admin.waitlist.list()).resolves.toEqual([]);
    // Customer sees only their own (empty w/o DB link) and anon can't
    await expect(customer.account.waitlist()).resolves.toEqual([]);
    await expect(anon.account.waitlist()).rejects.toThrow();
  });

  it("shop checkout degrades gracefully when Stripe is not configured", async () => {
    // Default payment mode is now "zelle" (no DB in the test env → settings
    // undefined → zelle default): checkout is refused with the zelle reason
    // before any Stripe or DB touch. Product 1 doesn't exist here, so the
    // not_found guard answers once past the mode gate.
    await expect(anon.shop.checkout({ productId: 1 })).resolves.toEqual({
      success: false,
      reason: "not_found",
      url: null,
    });
  });
});
