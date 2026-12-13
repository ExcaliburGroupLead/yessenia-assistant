/**
 * Stripe integration (behind the STRIPE_SECRET_KEY flag).
 *
 * Uses Checkout (Stripe-hosted page) for confirm-before-charge: the client is
 * shown the amount and pays on Stripe's page; we only confirm the appointment
 * once the checkout.session.completed webhook arrives. No keys are configured
 * today, so isStripeConfigured() is false and the booking flow runs exactly as
 * before. VALIDATE IN STRIPE TEST MODE before enabling in production.
 *
 * Payment model (owner decision 2026-12-12): online bookings pay a deposit
 * (getBookingDepositCents); the remaining balance is invoiced after the visit
 * and paid with an optional tip (createInvoiceCheckoutSession with tipCents).
 *
 * Accounts: v1 runs on Yessenia's own Stripe account (her secret key). Setting
 * STRIPE_CONNECTED_ACCOUNT_ID switches every call below to that connected
 * account (Stripe Connect, direct charges) using the platform's secret key;
 * leave it unset for the single-account setup. See AGENTS.md "Payments decision".
 */
import Stripe from "stripe";
import { MAX_TIP_CENTS } from "@shared/tips";

let _stripe: Stripe | null = null;

function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!_stripe) _stripe = new Stripe(key);
  return _stripe;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

// ─── Connect readiness ───────────────────────────────────────────────────────

/** The connected account (acct_…) when running as a Connect platform; null = single account. */
export function getConnectedAccountId(): string | null {
  const id = process.env.STRIPE_CONNECTED_ACCOUNT_ID?.trim();
  return id ? id : null;
}

/**
 * Per-request options that route a call to the connected account when one is
 * configured (direct charges: objects live on the connected account). Undefined
 * in single-account mode, which leaves every call exactly as before.
 */
function requestOptions(): Stripe.RequestOptions | undefined {
  const account = getConnectedAccountId();
  return account ? { stripeContext: account } : undefined;
}

/**
 * Whether a verified webhook event belongs to this deployment. Single-account
 * mode only acts on events from its own account (no `account`); Connect mode only
 * acts on events from the configured connected account. Anything else is
 * acknowledged and ignored by the route so Stripe stops retrying it.
 */
export function isEventForConfiguredAccount(event: { account?: string | null; context?: string | null }): boolean {
  const source = event.account ?? event.context ?? null;
  const connected = getConnectedAccountId();
  return connected ? source === connected : !source;
}

// ─── Amounts ─────────────────────────────────────────────────────────────────

/** Configured booking deposit in cents (default $20.00). */
export function getDepositAmountCents(): number {
  const n = parseInt(process.env.STRIPE_DEPOSIT_AMOUNT_CENTS ?? "2000", 10);
  return Number.isFinite(n) && n > 0 ? n : 2000;
}

/**
 * What an online booking charges up front: the deposit, never more than the
 * booking's own total. 0 when the total is unknown or free.
 */
export function getBookingDepositCents(totalCents: number): number {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
  return Math.min(getDepositAmountCents(), Math.round(totalCents));
}

/**
 * How long a public web booking holds its slot while the client is on Stripe's
 * payment page. Stripe accepts 30 minutes to 24 hours; one extra minute absorbs
 * clock skew. When the session expires unpaid, the webhook releases the slot.
 */
export const WEB_BOOKING_HOLD_MINUTES = 31;

/** Largest optional tip accepted on a balance payment, in cents ($500). */
export { MAX_TIP_CENTS };

// ─── Checkout sessions ───────────────────────────────────────────────────────

export interface DepositCheckoutArgs {
  appointmentId: number;
  amountCents: number;
  serviceName: string;
  clientEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
  /**
   * Set for public web bookings only: the session expires after this many
   * minutes and is tagged hold="web_booking" so the expiry webhook may cancel
   * the unpaid booking. Owner/agent-created appointments omit it (Stripe's
   * 24-hour default, never auto-cancelled).
   */
  holdMinutes?: number;
}

export async function createDepositCheckoutSession(
  args: DepositCheckoutArgs,
): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const metadata: Record<string, string> = { appointmentId: String(args.appointmentId) };
  let expiresAt: number | undefined;
  if (args.holdMinutes) {
    const minutes = Math.min(24 * 60, Math.max(31, Math.round(args.holdMinutes)));
    expiresAt = Math.floor(Date.now() / 1000) + minutes * 60;
    metadata.hold = "web_booking";
  }
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: args.amountCents,
            product_data: { name: `Deposit — ${args.serviceName}` },
          },
        },
      ],
      ...(args.clientEmail ? { customer_email: args.clientEmail } : {}),
      ...(expiresAt ? { expires_at: expiresAt } : {}),
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata,
      // Save the card for later (balance after the visit, no-show fees) —
      // tokenized on Stripe's side; we only ever store customer/payment-method ids.
      customer_creation: "always",
      payment_intent_data: {
        metadata: { appointmentId: String(args.appointmentId) },
        setup_future_usage: "off_session",
      },
    },
    requestOptions(),
  );
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

// ─── Card on file (tokenized — we never see or store raw card data) ──────────

/** Find-or-create the Stripe Customer for a client; returns its id. */
export async function getOrCreateStripeCustomer(args: {
  existingCustomerId?: string | null;
  email?: string | null;
  name?: string | null;
  clientId: number;
}): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  if (args.existingCustomerId) return args.existingCustomerId;
  const customer = await stripe.customers.create(
    {
      ...(args.email ? { email: args.email } : {}),
      ...(args.name ? { name: args.name } : {}),
      metadata: { clientId: String(args.clientId) },
    },
    requestOptions(),
  );
  return customer.id;
}

/**
 * Stripe-hosted page that saves a card to the customer WITHOUT charging
 * (Checkout in setup mode). The webhook stores the resulting payment method.
 */
export async function createCardSetupSession(args: {
  customerId: string;
  clientId: number;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "setup",
      customer: args.customerId,
      payment_method_types: ["card"],
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata: { type: "card_setup", clientId: String(args.clientId) },
    },
    requestOptions(),
  );
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

/** Display details (brand + last4) for a saved payment method. */
export async function getPaymentMethodDetails(
  paymentMethodId: string,
): Promise<{ brand: string | null; last4: string | null } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  try {
    const pm = await stripe.paymentMethods.retrieve(paymentMethodId, undefined, requestOptions());
    return { brand: pm.card?.brand ?? null, last4: pm.card?.last4 ?? null };
  } catch (err) {
    console.warn("[Stripe] paymentMethods.retrieve failed:", err);
    return null;
  }
}

/** The payment method saved by a completed SetupIntent. */
export async function getSetupIntentPaymentMethod(
  setupIntentId: string,
): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  try {
    const si = await stripe.setupIntents.retrieve(setupIntentId, undefined, requestOptions());
    return typeof si.payment_method === "string" ? si.payment_method : null;
  } catch (err) {
    console.warn("[Stripe] setupIntents.retrieve failed:", err);
    return null;
  }
}

/** The payment method used by a PaymentIntent (deposit card-save). */
export async function getPaymentIntentPaymentMethod(
  paymentIntentId: string,
): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, undefined, requestOptions());
    return typeof pi.payment_method === "string" ? pi.payment_method : null;
  } catch (err) {
    console.warn("[Stripe] paymentIntents.retrieve failed:", err);
    return null;
  }
}

/** Detach a saved card from its customer (customer removed their card). */
export async function detachPaymentMethod(paymentMethodId: string): Promise<boolean> {
  const stripe = getStripe();
  if (!stripe) return false;
  try {
    await stripe.paymentMethods.detach(paymentMethodId, undefined, requestOptions());
    return true;
  } catch (err) {
    console.warn("[Stripe] paymentMethods.detach failed:", err);
    return false;
  }
}

/**
 * Charge a saved card off-session (no-show / late-cancellation fee).
 * Fails cleanly on declines or when the bank demands authentication.
 */
export async function chargeSavedCard(args: {
  customerId: string;
  paymentMethodId: string;
  amountCents: number;
  description: string;
  metadata?: Record<string, string>;
}): Promise<{ success: boolean; paymentIntentId?: string; error?: string }> {
  const stripe = getStripe();
  if (!stripe) return { success: false, error: "Stripe not configured" };
  try {
    const intent = await stripe.paymentIntents.create(
      {
        amount: args.amountCents,
        currency: "usd",
        customer: args.customerId,
        payment_method: args.paymentMethodId,
        off_session: true,
        confirm: true,
        description: args.description,
        ...(args.metadata ? { metadata: args.metadata } : {}),
      },
      requestOptions(),
    );
    if (intent.status === "succeeded") {
      return { success: true, paymentIntentId: intent.id };
    }
    return { success: false, paymentIntentId: intent.id, error: `Payment status: ${intent.status}` };
  } catch (err: any) {
    const message = err?.raw?.message ?? (err instanceof Error ? err.message : String(err));
    return { success: false, error: message };
  }
}

export interface ProductCheckoutArgs {
  productId: number;
  productName: string;
  priceCents: number;
  imageUrl?: string | null;
  successUrl: string;
  cancelUrl: string;
}

/**
 * Checkout session for a shop product (physical merch). The buyer can adjust
 * quantity (1–5) on Stripe's page; shipping address is collected there too.
 * The order row is created by the webhook on checkout.session.completed —
 * abandoned checkouts leave no residue in our DB.
 */
export async function createProductCheckoutSession(
  args: ProductCheckoutArgs,
): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          adjustable_quantity: { enabled: true, minimum: 1, maximum: 5 },
          price_data: {
            currency: "usd",
            unit_amount: args.priceCents,
            product_data: {
              name: args.productName,
              ...(args.imageUrl ? { images: [args.imageUrl] } : {}),
            },
          },
        },
      ],
      shipping_address_collection: { allowed_countries: ["US"] },
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata: { type: "product_order", productId: String(args.productId) },
      payment_intent_data: {
        metadata: { type: "product_order", productId: String(args.productId) },
      },
    },
    requestOptions(),
  );
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

export interface CartCheckoutItem {
  productId: number;
  productName: string;
  priceCents: number;
  imageUrl?: string | null;
  quantity: number;
}

/**
 * Checkout session for a multi-item shop cart. Quantities are fixed to what
 * the cart holds (chosen in our UI, priced from our DB). The webhook records
 * one order row per line item on checkout.session.completed, reading the
 * compact `cartItems` metadata ("productId:qty:unitCents,…") so abandoned
 * sessions leave no residue and price changes mid-checkout can't skew rows.
 */
export async function createCartCheckoutSession(args: {
  packages?: Array<{ packageId: number; name: string; priceCents: number }>;
  items: CartCheckoutItem[];
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  // Stripe metadata values cap at 500 chars; router caps distinct items at 20,
  // and "id:qty:cents," stays well under that.
  const cartItems = args.items
    .map((i) => `${i.productId}:${i.quantity}:${i.priceCents}`)
    .join(",");
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [...(args.packages ?? []).map((pk) => ({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: pk.priceCents,
          product_data: { name: `${pk.name} — Session Package` },
        },
      })), ...args.items.map((i) => ({
        quantity: i.quantity,
        price_data: {
          currency: "usd",
          unit_amount: i.priceCents,
          product_data: {
            name: i.productName,
            ...(i.imageUrl ? { images: [i.imageUrl] } : {}),
          },
        },
      }))],
      shipping_address_collection: { allowed_countries: ["US"] },
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata: { type: "cart_order", cartItems, cartPackages: JSON.stringify((args.packages ?? []).map((pk) => pk.packageId)) },
      payment_intent_data: {
        metadata: { type: "cart_order", cartItems, cartPackages: JSON.stringify((args.packages ?? []).map((pk) => pk.packageId)) },
      },
    },
    requestOptions(),
  );
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

/**
 * Checkout session for a multi-session package. The client_packages row is
 * created by the webhook on completion, keyed to the buyer's checkout email.
 */
export async function createPackageCheckoutSession(args: {
  packageId: number;
  packageName: string;
  priceCents: number;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: args.priceCents,
            product_data: { name: args.packageName },
          },
        },
      ],
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata: { type: "package_purchase", packageId: String(args.packageId) },
      payment_intent_data: {
        metadata: { type: "package_purchase", packageId: String(args.packageId) },
      },
    },
    requestOptions(),
  );
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

/**
 * Checkout session for an open invoice; the webhook marks it paid. An optional
 * tip (balance-after-visit invoices only — the router enforces that) rides as a
 * second line item and in metadata so the webhook can record it on the invoice.
 */
export async function createInvoiceCheckoutSession(args: {
  invoiceId: number;
  invoiceNumber: string;
  amountCents: number;
  tipCents?: number;
  clientEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const tipCents = Math.max(0, Math.min(MAX_TIP_CENTS, Math.round(args.tipCents ?? 0)));
  const metadata: Record<string, string> = {
    type: "invoice_payment",
    invoiceId: String(args.invoiceId),
    ...(tipCents > 0 ? { tipCents: String(tipCents) } : {}),
  };
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: args.amountCents,
            product_data: { name: `Invoice ${args.invoiceNumber}` },
          },
        },
        ...(tipCents > 0
          ? [{
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: tipCents,
                product_data: { name: "Tip" },
              },
            }]
          : []),
      ],
      ...(args.clientEmail ? { customer_email: args.clientEmail } : {}),
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata,
      payment_intent_data: { metadata },
    },
    requestOptions(),
  );
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

/** Authoritative purchased quantity for a completed Checkout session. */
export async function getCheckoutSessionQuantity(sessionId: string): Promise<number | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  try {
    const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 1 }, requestOptions());
    return items.data[0]?.quantity ?? null;
  } catch (err) {
    console.warn("[Stripe] listLineItems failed:", err);
    return null;
  }
}

/**
 * Verify a Stripe webhook signature against the raw request body. Accepts the
 * account endpoint's secret (STRIPE_WEBHOOK_SECRET) and, for Connect, the
 * connected-accounts endpoint's secret (STRIPE_CONNECT_WEBHOOK_SECRET).
 */
export function constructWebhookEvent(
  rawBody: Buffer | string,
  signature: string,
): Stripe.Event | null {
  const stripe = getStripe();
  const secrets = [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET]
    .filter((s): s is string => Boolean(s));
  if (!stripe || secrets.length === 0) return null;
  for (const secret of secrets) {
    try {
      return stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
      // Try the next configured endpoint secret.
    }
  }
  console.error("[Stripe] Webhook signature verification failed for every configured endpoint secret");
  return null;
}

/** Refund a deposit by payment intent (used by the cancellation window in Phase 2). */
export async function refundDeposit(
  paymentIntentId: string,
): Promise<{ success: boolean; error?: string }> {
  const stripe = getStripe();
  if (!stripe) return { success: false, error: "Stripe not configured" };
  try {
    await stripe.refunds.create({ payment_intent: paymentIntentId }, requestOptions());
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}
