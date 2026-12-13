import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  appointment: vi.fn(),
  checkout: vi.fn(),
  update: vi.fn(),
}));
vi.mock("./db", () => ({
  getAppointmentById: mocks.appointment,
  getClientById: async () => ({
    id: 1,
    name: "Synthetic",
    phone: null,
    email: null,
  }),
  getBusinessSettings: async () => ({
    paymentMode: "stripe",
    services: [{ name: "Massage", durationMinutes: 60, price: 115 }],
  }),
  listIntakeTemplates: async () => [],
  hasClientCompletedTemplate: vi.fn(),
  createIntakeToken: vi.fn(),
  updateAppointment: mocks.update,
}));
vi.mock("./integrations/stripe", () => ({
  isStripeConfigured: () => true,
  createDepositCheckoutSession: mocks.checkout,
  // Deposit model (2026-12-12): the link charges the deposit, capped at the total.
  getBookingDepositCents: (totalCents: number) => Math.min(2000, totalCents),
}));
import { sendAppointmentConfirmation } from "./webhooks";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PUBLIC_BASE_URL", "https://synthetic.invalid");
  mocks.checkout.mockResolvedValue({
    sessionId: "synthetic",
    url: "https://synthetic.invalid/pay",
  });
});
describe("confirmation payment links", () => {
  it("never creates another charge for a package-covered appointment, even with a priced menu fallback", async () => {
    mocks.appointment.mockResolvedValue({
      id: 1,
      clientId: 1,
      clientPackageId: 7,
      price: 0,
      serviceType: "Massage",
      depositStatus: "none",
      status: "scheduled",
    });
    await sendAppointmentConfirmation(1);
    expect(mocks.checkout).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("still creates the requested Stripe deposit link for an uncovered appointment", async () => {
    mocks.appointment.mockResolvedValue({
      id: 1,
      clientId: 1,
      clientPackageId: null,
      price: 115,
      serviceType: "Massage",
      depositStatus: "none",
      status: "scheduled",
    });
    await sendAppointmentConfirmation(1);
    expect(mocks.checkout).toHaveBeenCalledWith(
      expect.objectContaining({ appointmentId: 1, amountCents: 2000 })
    );
    // Owner/agent-created links keep Stripe's 24-hour default: no auto-cancel hold.
    expect(mocks.checkout.mock.calls[0][0].holdMinutes).toBeUndefined();
    expect(mocks.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ depositStatus: "pending" })
    );
  });
});
