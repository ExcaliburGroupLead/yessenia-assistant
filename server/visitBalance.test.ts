import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getAppointmentById: vi.fn(),
  getBusinessSettings: vi.fn(),
  getActiveInvoiceForAppointment: vi.fn(),
  getNextInvoiceNumber: vi.fn(),
  createInvoice: vi.fn(),
  createNotification: vi.fn(),
  sendBalanceRequest: vi.fn(),
  stripeConfigured: { value: true },
}));

vi.mock("./db", () => ({
  getAppointmentById: m.getAppointmentById,
  getBusinessSettings: m.getBusinessSettings,
  getActiveInvoiceForAppointment: m.getActiveInvoiceForAppointment,
  getNextInvoiceNumber: m.getNextInvoiceNumber,
  createInvoice: m.createInvoice,
  createNotification: m.createNotification,
  insertIdOf: (r: { insertId: number }) => r.insertId,
}));
vi.mock("./integrations/stripe", () => ({
  isStripeConfigured: () => m.stripeConfigured.value,
  MAX_TIP_CENTS: 50_000,
}));
vi.mock("./webhooks", () => ({ sendBalanceRequest: m.sendBalanceRequest }));

import { computeVisitBalanceCents, invoiceWithTip, parseTipCents, requestBalanceAfterVisit } from "./visitBalance";

const visit = {
  id: 11,
  clientId: 3,
  serviceType: "Sports Massage",
  status: "completed",
  price: 115,
  depositStatus: "paid",
  depositAmountCents: 2000,
  clientPackageId: null,
};

describe("balance arithmetic", () => {
  it("subtracts only a paid online deposit from the service total", () => {
    expect(computeVisitBalanceCents(visit as never)).toBe(9500);
    expect(computeVisitBalanceCents({ ...visit, depositStatus: "pending" } as never)).toBe(11500);
    expect(computeVisitBalanceCents({ ...visit, depositStatus: "refunded" } as never)).toBe(11500);
  });

  it("owes nothing for package visits, unpriced visits, or deposits covering the total", () => {
    expect(computeVisitBalanceCents({ ...visit, clientPackageId: 4 } as never)).toBe(0);
    expect(computeVisitBalanceCents({ ...visit, price: null } as never)).toBe(0);
    expect(computeVisitBalanceCents({ ...visit, price: 15, depositAmountCents: 2000 } as never)).toBe(0);
  });

  it("reads tips defensively", () => {
    expect(parseTipCents("1900")).toBe(1900);
    expect(parseTipCents(1900.4)).toBe(1900);
    expect(parseTipCents("-5")).toBe(0);
    expect(parseTipCents("abc")).toBe(0);
    expect(parseTipCents(undefined)).toBe(0);
    expect(parseTipCents(10_000_000)).toBe(50_000);
  });

  it("appends a tip line and keeps totals to the cent", () => {
    const result = invoiceWithTip(
      { lineItems: [{ description: "Balance", quantity: 1, unitPrice: 95.1, total: 95.1 }], subtotal: 95.1, total: 95.1 },
      1733,
    );
    expect(result.lineItems.at(-1)).toEqual({ description: "Tip", quantity: 1, unitPrice: 17.33, total: 17.33 });
    expect(result.subtotal).toBe(112.43);
    expect(result.total).toBe(112.43);
  });
});

describe("requestBalanceAfterVisit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.stripeConfigured.value = true;
    m.getAppointmentById.mockResolvedValue({ ...visit });
    m.getBusinessSettings.mockResolvedValue({ paymentMode: "stripe" });
    m.getActiveInvoiceForAppointment.mockResolvedValue(undefined);
    m.getNextInvoiceNumber.mockResolvedValue("INV-0042");
    m.createInvoice.mockResolvedValue({ insertId: 42 });
    m.sendBalanceRequest.mockResolvedValue(1);
  });

  it("invoices the balance, sends the pay link and tells the owner", async () => {
    const result = await requestBalanceAfterVisit(11);
    expect(result).toEqual({ status: "created", invoiceId: 42, invoiceNumber: "INV-0042", balanceCents: 9500, channelsSent: 1 });
    expect(m.createInvoice).toHaveBeenCalledWith(expect.objectContaining({
      clientId: 3,
      appointmentId: 11,
      invoiceNumber: "INV-0042",
      status: "sent",
      subtotal: 95,
      total: 95,
      lineItems: [{ description: "Balance after visit — Sports Massage", quantity: 1, unitPrice: 95, total: 95 }],
    }));
    expect(m.sendBalanceRequest).toHaveBeenCalledWith(42);
    expect(String(m.createNotification.mock.calls[0][0].body)).toContain("pay link");
  });

  it.each([
    ["not_completed", () => m.getAppointmentById.mockResolvedValue({ ...visit, status: "confirmed" })],
    ["not_stripe_mode", () => m.getBusinessSettings.mockResolvedValue({ paymentMode: "zelle" })],
    ["not_stripe_mode", () => { m.stripeConfigured.value = false; }],
    ["package_covered", () => m.getAppointmentById.mockResolvedValue({ ...visit, clientPackageId: 4 })],
    ["no_online_deposit", () => m.getAppointmentById.mockResolvedValue({ ...visit, depositStatus: "none" })],
    ["nothing_due", () => m.getAppointmentById.mockResolvedValue({ ...visit, price: 20 })],
    ["already_invoiced", () => m.getActiveInvoiceForAppointment.mockResolvedValue({ id: 9 })],
    ["not_found", () => m.getAppointmentById.mockResolvedValue(undefined)],
  ])("skips without invoicing or messaging: %s", async (reason, arrange) => {
    arrange();
    const result = await requestBalanceAfterVisit(11);
    expect(result).toEqual({ status: "skipped", reason });
    expect(m.createInvoice).not.toHaveBeenCalled();
    expect(m.sendBalanceRequest).not.toHaveBeenCalled();
  });

  it("still records the invoice and tells the owner when no message could be sent", async () => {
    m.sendBalanceRequest.mockRejectedValue(new Error("provider down"));
    const result = await requestBalanceAfterVisit(11);
    expect(result).toMatchObject({ status: "created", channelsSent: 0 });
    expect(String(m.createNotification.mock.calls[0][0].body)).toContain("No message could be sent");
  });
});
