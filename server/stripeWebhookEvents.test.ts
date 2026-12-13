import { beforeEach, describe, expect, it, vi } from "vitest";

// Synthetic appointments/invoices only; every provider call is mocked.
const m = vi.hoisted(() => ({
  getAppointmentById: vi.fn(),
  getAppointmentByCheckoutSession: vi.fn(),
  updateAppointment: vi.fn(),
  createNotification: vi.fn(),
  releaseUnpaidCheckoutHold: vi.fn(),
  getInvoiceById: vi.fn(),
  updateInvoice: vi.fn(),
  confirmAppointmentIfScheduled: vi.fn(),
  updateClient: vi.fn(),
  notifyOwner: vi.fn(),
  cancelCalendarEvent: vi.fn(),
  getPaymentIntentPaymentMethod: vi.fn(),
}));

vi.mock("./db", () => ({
  getAppointmentById: m.getAppointmentById,
  getAppointmentByCheckoutSession: m.getAppointmentByCheckoutSession,
  updateAppointment: m.updateAppointment,
  createNotification: m.createNotification,
  releaseUnpaidCheckoutHold: m.releaseUnpaidCheckoutHold,
  getInvoiceById: m.getInvoiceById,
  updateInvoice: m.updateInvoice,
  confirmAppointmentIfScheduled: m.confirmAppointmentIfScheduled,
  updateClient: m.updateClient,
  getBusinessSettings: async () => ({ paymentMode: "stripe", googleRefreshToken: "synthetic", googleCalendarId: "cal" }),
  getClientById: async () => ({ id: 3, name: "Synthetic Client", phone: null, email: null, channel: "sms" }),
  listIntakeTemplates: async () => [],
  hasClientCompletedTemplate: async () => true,
  createIntakeToken: vi.fn(),
}));

vi.mock("./integrations/stripe", () => ({
  isStripeConfigured: () => true,
  getPaymentIntentPaymentMethod: m.getPaymentIntentPaymentMethod,
  getPaymentMethodDetails: async () => ({ brand: "visa", last4: "4242" }),
  createDepositCheckoutSession: vi.fn(),
  getBookingDepositCents: (total: number) => Math.min(2000, total),
  MAX_TIP_CENTS: 50_000,
}));

vi.mock("./_core/notification", () => ({ notifyOwner: m.notifyOwner }));

vi.mock("./integrations/googleCalendar", () => ({
  isCalendarConfigured: () => true,
  cancelCalendarEvent: m.cancelCalendarEvent,
}));

import type Stripe from "stripe";
import { handleStripeEvent } from "./webhooks";

function event(type: string, object: Record<string, unknown>): Stripe.Event {
  return { id: "evt_synthetic", type, data: { object } } as unknown as Stripe.Event;
}

const baseAppointment = {
  id: 11,
  clientId: 3,
  serviceType: "Sports Massage",
  status: "scheduled",
  price: 115,
  depositStatus: "pending",
  depositAmountCents: 2000,
  stripeCheckoutSessionId: "cs_current",
  stripePaymentIntentId: null as string | null,
  clientPackageId: null,
  googleEventId: "gcal_1",
  startTime: new Date("2027-01-15T18:00:00Z"),
  endTime: new Date("2027-01-15T19:00:00Z"),
};

const completed = (overrides: Record<string, unknown> = {}) =>
  event("checkout.session.completed", {
    id: "cs_current",
    payment_intent: "pi_first",
    amount_total: 2000,
    customer: "cus_1",
    metadata: { appointmentId: "11" },
    ...overrides,
  });

const expired = (overrides: Record<string, unknown> = {}) =>
  event("checkout.session.expired", {
    id: "cs_current",
    metadata: { appointmentId: "11", hold: "web_booking" },
    ...overrides,
  });

const bodies = () => m.createNotification.mock.calls.map((c) => String(c[0].body));

beforeEach(() => {
  vi.clearAllMocks();
  m.getPaymentIntentPaymentMethod.mockResolvedValue("pm_1");
  m.notifyOwner.mockResolvedValue(true);
  m.confirmAppointmentIfScheduled.mockResolvedValue(true);
});

describe("deposit completion", () => {
  it("records an ordinary deposit once and saves the card", async () => {
    m.getAppointmentById
      .mockResolvedValueOnce({ ...baseAppointment })
      .mockResolvedValue({ ...baseAppointment, depositStatus: "paid", stripePaymentIntentId: "pi_first" });
    await handleStripeEvent(completed());
    expect(m.updateAppointment).toHaveBeenCalledWith(11, { depositStatus: "paid", stripePaymentIntentId: "pi_first" });
    expect(bodies()).toContain("Deposit paid for appointment #11");
    expect(m.updateClient).toHaveBeenCalledWith(3, expect.objectContaining({ stripePaymentMethodId: "pm_1" }));
  });

  it("ignores a repeat delivery of the payment already recorded", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, depositStatus: "paid", stripePaymentIntentId: "pi_first" });
    await handleStripeEvent(completed());
    expect(m.updateAppointment).not.toHaveBeenCalled();
    expect(m.createNotification).not.toHaveBeenCalled();
    expect(m.notifyOwner).not.toHaveBeenCalled();
  });

  it("keeps a refunded visit refunded: no paid flip, no notices", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, status: "cancelled", depositStatus: "refunded", stripePaymentIntentId: "pi_first" });
    await handleStripeEvent(completed());
    expect(m.updateAppointment).not.toHaveBeenCalled();
    expect(m.createNotification).not.toHaveBeenCalled();
    expect(m.notifyOwner).not.toHaveBeenCalled();
  });

  it("records a first payment for a cancelled visit, keeps it cancelled and raises one reconciliation notice", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, status: "cancelled", depositStatus: "failed" });
    await handleStripeEvent(completed());
    expect(m.updateAppointment).toHaveBeenCalledTimes(1);
    expect(m.updateAppointment).toHaveBeenCalledWith(11, { depositStatus: "paid", stripePaymentIntentId: "pi_first" });
    expect(bodies()).toHaveLength(1);
    expect(bodies()[0]).toContain("CANCELLED appointment #11");
    expect(m.notifyOwner).toHaveBeenCalledTimes(1);
    expect(m.confirmAppointmentIfScheduled).not.toHaveBeenCalled();
    expect(m.updateClient).not.toHaveBeenCalled(); // no card saved for a cancelled visit
  });

  it("stays quiet when that cancelled-visit payment is delivered again", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, status: "cancelled", depositStatus: "paid", stripePaymentIntentId: "pi_first" });
    await handleStripeEvent(completed());
    expect(m.updateAppointment).not.toHaveBeenCalled();
    expect(m.createNotification).not.toHaveBeenCalled();
  });

  it("flags a second, different payment for an already-paid visit without re-confirming", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, depositStatus: "paid", stripePaymentIntentId: "pi_first" });
    await handleStripeEvent(completed({ id: "cs_old", payment_intent: "pi_second" }));
    expect(m.updateAppointment).not.toHaveBeenCalled();
    expect(bodies()).toHaveLength(1);
    expect(bodies()[0]).toContain("already paid");
    expect(m.confirmAppointmentIfScheduled).not.toHaveBeenCalled();
  });
});

describe("expired or failed checkout", () => {
  it("releases an unpaid web booking hold and tells the owner", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment });
    m.releaseUnpaidCheckoutHold.mockResolvedValue({ ...baseAppointment });
    await handleStripeEvent(expired());
    expect(m.releaseUnpaidCheckoutHold).toHaveBeenCalledWith(11, "cs_current");
    expect(m.cancelCalendarEvent).toHaveBeenCalledWith("synthetic", "cal", "gcal_1");
    expect(bodies()[0]).toContain("Unpaid online booking released");
    expect(m.notifyOwner).toHaveBeenCalledTimes(1);
    expect(m.updateAppointment).not.toHaveBeenCalled();
  });

  it("does nothing more when the hold was no longer releasable", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment });
    m.releaseUnpaidCheckoutHold.mockResolvedValue(null);
    await handleStripeEvent(expired());
    expect(m.createNotification).not.toHaveBeenCalled();
    expect(m.cancelCalendarEvent).not.toHaveBeenCalled();
  });

  it("never auto-cancels an owner/agent payment link; it only marks the payment failed", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment });
    await handleStripeEvent(expired({ metadata: { appointmentId: "11" } }));
    expect(m.releaseUnpaidCheckoutHold).not.toHaveBeenCalled();
    expect(m.updateAppointment).toHaveBeenCalledWith(11, { depositStatus: "failed" });
  });

  it("ignores an older, replaced link expiring", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, stripeCheckoutSessionId: "cs_newer" });
    await handleStripeEvent(expired());
    expect(m.releaseUnpaidCheckoutHold).not.toHaveBeenCalled();
    expect(m.updateAppointment).not.toHaveBeenCalled();
  });

  it("never overwrites a paid or refunded deposit", async () => {
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, depositStatus: "paid" });
    await handleStripeEvent(expired({ metadata: { appointmentId: "11" } }));
    m.getAppointmentById.mockResolvedValue({ ...baseAppointment, depositStatus: "refunded" });
    await handleStripeEvent(expired({ metadata: { appointmentId: "11" } }));
    expect(m.updateAppointment).not.toHaveBeenCalled();
    expect(m.releaseUnpaidCheckoutHold).not.toHaveBeenCalled();
  });
});

describe("balance invoice payment", () => {
  const invoice = {
    id: 7,
    invoiceNumber: "INV-0007",
    status: "sent",
    appointmentId: 11,
    lineItems: [{ description: "Balance after visit — Sports Massage", quantity: 1, unitPrice: 95, total: 95 }],
    subtotal: 95,
    total: 95,
  };
  const paid = (metadata: Record<string, string>) =>
    event("checkout.session.completed", {
      id: "cs_invoice",
      payment_intent: "pi_invoice",
      customer_details: { name: "Synthetic Client" },
      metadata: { type: "invoice_payment", invoiceId: "7", ...metadata },
    });

  it("marks the invoice paid and records the tip as a line with matching totals", async () => {
    m.getInvoiceById.mockResolvedValue({ ...invoice });
    await handleStripeEvent(paid({ tipCents: "1900" }));
    expect(m.updateInvoice).toHaveBeenCalledWith(7, expect.objectContaining({
      status: "paid",
      stripePaymentIntentId: "pi_invoice",
      subtotal: 114,
      total: 114,
      lineItems: [...invoice.lineItems, { description: "Tip", quantity: 1, unitPrice: 19, total: 19 }],
    }));
    expect(m.notifyOwner.mock.calls[0][0].content).toContain("includes a $19.00 tip");
  });

  it("leaves totals alone without a tip", async () => {
    m.getInvoiceById.mockResolvedValue({ ...invoice });
    await handleStripeEvent(paid({}));
    const patch = m.updateInvoice.mock.calls[0][1];
    expect(patch.status).toBe("paid");
    expect(patch.total).toBeUndefined();
    expect(patch.lineItems).toBeUndefined();
  });

  it("does not touch an invoice that is already paid", async () => {
    m.getInvoiceById.mockResolvedValue({ ...invoice, status: "paid" });
    await handleStripeEvent(paid({ tipCents: "1900" }));
    expect(m.updateInvoice).not.toHaveBeenCalled();
  });
});
