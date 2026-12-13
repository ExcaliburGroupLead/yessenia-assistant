import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Synthetic Stripe client: records every call; nothing reaches Stripe.
const stripe = vi.hoisted(() => ({
  sessionsCreate: vi.fn(),
  constructEvent: vi.fn(),
  refundsCreate: vi.fn(),
  pmRetrieve: vi.fn(),
}));

vi.mock("stripe", () => ({
  default: vi.fn().mockImplementation(() => ({
    checkout: { sessions: { create: stripe.sessionsCreate, listLineItems: vi.fn() } },
    webhooks: { constructEvent: stripe.constructEvent },
    refunds: { create: stripe.refundsCreate },
    paymentMethods: { retrieve: stripe.pmRetrieve, detach: vi.fn() },
    setupIntents: { retrieve: vi.fn() },
    paymentIntents: { retrieve: vi.fn(), create: vi.fn() },
    customers: { create: vi.fn() },
  })),
}));

import {
  MAX_TIP_CENTS,
  WEB_BOOKING_HOLD_MINUTES,
  constructWebhookEvent,
  createDepositCheckoutSession,
  createInvoiceCheckoutSession,
  getBookingDepositCents,
  getConnectedAccountId,
  isEventForConfiguredAccount,
  refundDeposit,
} from "./integrations/stripe";

const depositArgs = {
  appointmentId: 42,
  amountCents: 2000,
  serviceName: "Sports Massage",
  clientEmail: "synthetic@example.invalid",
  successUrl: "https://synthetic.invalid/book?deposit=success",
  cancelUrl: "https://synthetic.invalid/book?deposit=cancelled",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_synthetic");
  stripe.sessionsCreate.mockResolvedValue({ id: "cs_test_1", url: "https://checkout.invalid/cs_test_1" });
  stripe.refundsCreate.mockResolvedValue({});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("booking deposit amount", () => {
  it("charges the configured deposit, defaulting to $20", () => {
    expect(getBookingDepositCents(11500)).toBe(2000);
    vi.stubEnv("STRIPE_DEPOSIT_AMOUNT_CENTS", "3500");
    expect(getBookingDepositCents(11500)).toBe(3500);
  });

  it("never charges more than the booking total, and nothing for free or unknown totals", () => {
    expect(getBookingDepositCents(1500)).toBe(1500);
    expect(getBookingDepositCents(0)).toBe(0);
    expect(getBookingDepositCents(-100)).toBe(0);
    expect(getBookingDepositCents(Number.NaN)).toBe(0);
  });

  it("falls back to $20 for an invalid configured deposit", () => {
    vi.stubEnv("STRIPE_DEPOSIT_AMOUNT_CENTS", "not-a-number");
    expect(getBookingDepositCents(11500)).toBe(2000);
  });
});

describe("deposit checkout sessions", () => {
  it("web booking holds expire after the hold window and are tagged for release", async () => {
    const before = Math.floor(Date.now() / 1000);
    await createDepositCheckoutSession({ ...depositArgs, holdMinutes: WEB_BOOKING_HOLD_MINUTES });
    const [params, options] = stripe.sessionsCreate.mock.calls[0];
    expect(params.expires_at).toBeGreaterThanOrEqual(before + WEB_BOOKING_HOLD_MINUTES * 60);
    expect(params.expires_at).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + WEB_BOOKING_HOLD_MINUTES * 60);
    expect(params.metadata).toEqual({ appointmentId: "42", hold: "web_booking" });
    expect(params.line_items[0].price_data.unit_amount).toBe(2000);
    expect(params.payment_intent_data.setup_future_usage).toBe("off_session");
    expect(options).toBeUndefined(); // single account: no Connect routing
  });

  it("owner/agent payment links keep Stripe's default expiry and carry no hold tag", async () => {
    await createDepositCheckoutSession(depositArgs);
    const [params] = stripe.sessionsCreate.mock.calls[0];
    expect(params.expires_at).toBeUndefined();
    expect(params.metadata).toEqual({ appointmentId: "42" });
  });

  it("clamps a hold shorter than Stripe's 30-minute minimum", async () => {
    const before = Math.floor(Date.now() / 1000);
    await createDepositCheckoutSession({ ...depositArgs, holdMinutes: 5 });
    const [params] = stripe.sessionsCreate.mock.calls[0];
    expect(params.expires_at).toBeGreaterThanOrEqual(before + 31 * 60);
  });
});

describe("balance checkout with an optional tip", () => {
  const invoiceArgs = {
    invoiceId: 7,
    invoiceNumber: "INV-0007",
    amountCents: 9500,
    successUrl: "https://synthetic.invalid/account?invoice=paid",
    cancelUrl: "https://synthetic.invalid/account?invoice=cancelled",
  };

  it("adds the tip as its own line item and records it in metadata", async () => {
    await createInvoiceCheckoutSession({ ...invoiceArgs, tipCents: 1900 });
    const [params] = stripe.sessionsCreate.mock.calls[0];
    expect(params.line_items).toHaveLength(2);
    expect(params.line_items[0].price_data.unit_amount).toBe(9500);
    expect(params.line_items[1].price_data).toMatchObject({ unit_amount: 1900, product_data: { name: "Tip" } });
    expect(params.metadata).toEqual({ type: "invoice_payment", invoiceId: "7", tipCents: "1900" });
    expect(params.payment_intent_data.metadata).toEqual(params.metadata);
  });

  it("charges only the balance when no tip is chosen", async () => {
    await createInvoiceCheckoutSession({ ...invoiceArgs, tipCents: 0 });
    const [params] = stripe.sessionsCreate.mock.calls[0];
    expect(params.line_items).toHaveLength(1);
    expect(params.metadata).toEqual({ type: "invoice_payment", invoiceId: "7" });
  });

  it("caps an oversized tip", async () => {
    await createInvoiceCheckoutSession({ ...invoiceArgs, tipCents: MAX_TIP_CENTS * 10 });
    const [params] = stripe.sessionsCreate.mock.calls[0];
    expect(params.line_items[1].price_data.unit_amount).toBe(MAX_TIP_CENTS);
  });
});

describe("Connect readiness", () => {
  it("is off unless a connected account is configured", () => {
    expect(getConnectedAccountId()).toBeNull();
    vi.stubEnv("STRIPE_CONNECTED_ACCOUNT_ID", "  acct_synthetic  ");
    expect(getConnectedAccountId()).toBe("acct_synthetic");
  });

  it("routes checkout and refunds to the connected account when configured", async () => {
    vi.stubEnv("STRIPE_CONNECTED_ACCOUNT_ID", "acct_synthetic");
    await createDepositCheckoutSession(depositArgs);
    await refundDeposit("pi_synthetic");
    expect(stripe.sessionsCreate.mock.calls[0][1]).toEqual({ stripeContext: "acct_synthetic" });
    expect(stripe.refundsCreate).toHaveBeenCalledWith({ payment_intent: "pi_synthetic" }, { stripeContext: "acct_synthetic" });
  });

  it("single-account mode acts only on the account's own events", () => {
    expect(isEventForConfiguredAccount({})).toBe(true);
    expect(isEventForConfiguredAccount({ account: "acct_other" })).toBe(false);
  });

  it("Connect mode acts only on the configured connected account's events", () => {
    vi.stubEnv("STRIPE_CONNECTED_ACCOUNT_ID", "acct_synthetic");
    expect(isEventForConfiguredAccount({ account: "acct_synthetic" })).toBe(true);
    expect(isEventForConfiguredAccount({ context: "acct_synthetic" })).toBe(true);
    expect(isEventForConfiguredAccount({ account: "acct_other" })).toBe(false);
    expect(isEventForConfiguredAccount({})).toBe(false);
  });
});

describe("webhook signature verification", () => {
  it("accepts the account endpoint secret", () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_account");
    stripe.constructEvent.mockReturnValueOnce({ id: "evt_1" });
    expect(constructWebhookEvent("{}", "sig")).toEqual({ id: "evt_1" });
    expect(stripe.constructEvent).toHaveBeenCalledWith("{}", "sig", "whsec_account");
  });

  it("falls back to the Connect endpoint secret", () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_account");
    vi.stubEnv("STRIPE_CONNECT_WEBHOOK_SECRET", "whsec_connect");
    stripe.constructEvent
      .mockImplementationOnce(() => { throw new Error("bad signature"); })
      .mockReturnValueOnce({ id: "evt_2" });
    expect(constructWebhookEvent("{}", "sig")).toEqual({ id: "evt_2" });
    expect(stripe.constructEvent).toHaveBeenLastCalledWith("{}", "sig", "whsec_connect");
  });

  it("rejects when no configured secret verifies, or none is configured", () => {
    expect(constructWebhookEvent("{}", "sig")).toBeNull();
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_account");
    stripe.constructEvent.mockImplementation(() => { throw new Error("bad signature"); });
    expect(constructWebhookEvent("{}", "sig")).toBeNull();
  });
});
