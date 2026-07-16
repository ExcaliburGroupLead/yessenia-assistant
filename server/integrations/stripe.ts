/**
 * Stripe deposit integration (behind the STRIPE_SECRET_KEY flag).
 *
 * Uses Checkout (Stripe-hosted page) for confirm-before-charge: the client is
 * shown the deposit amount and pays on Stripe's page; we only confirm the
 * appointment once the checkout.session.completed webhook arrives. No keys are
 * configured today, so isStripeConfigured() is false and the booking flow runs
 * exactly as before. VALIDATE IN STRIPE TEST MODE before enabling in production.
 */
import Stripe from "stripe";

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

/** Deposit amount in cents (default $20.00). */
export function getDepositAmountCents(): number {
  const n = parseInt(process.env.STRIPE_DEPOSIT_AMOUNT_CENTS ?? "2000", 10);
  return Number.isFinite(n) && n > 0 ? n : 2000;
}

export interface DepositCheckoutArgs {
  appointmentId: number;
  amountCents: number;
  serviceName: string;
  clientEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
}

export async function createDepositCheckoutSession(
  args: DepositCheckoutArgs,
): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create({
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
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    metadata: { appointmentId: String(args.appointmentId) },
    // Save the card for later (no-show / late-cancel fees) — tokenized on
    // Stripe's side; we only ever store the customer/payment-method ids.
    customer_creation: "always",
    payment_intent_data: {
      metadata: { appointmentId: String(args.appointmentId) },
      setup_future_usage: "off_session",
    },
  });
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
  const customer = await stripe.customers.create({
    ...(args.email ? { email: args.email } : {}),
    ...(args.name ? { name: args.name } : {}),
    metadata: { clientId: String(args.clientId) },
  });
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
  const session = await stripe.checkout.sessions.create({
    mode: "setup",
    customer: args.customerId,
    payment_method_types: ["card"],
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    metadata: { type: "card_setup", clientId: String(args.clientId) },
  });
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
    const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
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
    const si = await stripe.setupIntents.retrieve(setupIntentId);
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
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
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
    await stripe.paymentMethods.detach(paymentMethodId);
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
    const intent = await stripe.paymentIntents.create({
      amount: args.amountCents,
      currency: "usd",
      customer: args.customerId,
      payment_method: args.paymentMethodId,
      off_session: true,
      confirm: true,
      description: args.description,
      ...(args.metadata ? { metadata: args.metadata } : {}),
    });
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
  const session = await stripe.checkout.sessions.create({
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
  });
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
  const session = await stripe.checkout.sessions.create({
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
  });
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
  const session = await stripe.checkout.sessions.create({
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
  });
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

/** Checkout session for an open invoice; the webhook marks it paid. */
export async function createInvoiceCheckoutSession(args: {
  invoiceId: number;
  invoiceNumber: string;
  amountCents: number;
  clientEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string } | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create({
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
    ],
    ...(args.clientEmail ? { customer_email: args.clientEmail } : {}),
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    metadata: { type: "invoice_payment", invoiceId: String(args.invoiceId) },
    payment_intent_data: {
      metadata: { type: "invoice_payment", invoiceId: String(args.invoiceId) },
    },
  });
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
}

/** Authoritative purchased quantity for a completed Checkout session. */
export async function getCheckoutSessionQuantity(sessionId: string): Promise<number | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  try {
    const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 1 });
    return items.data[0]?.quantity ?? null;
  } catch (err) {
    console.warn("[Stripe] listLineItems failed:", err);
    return null;
  }
}

/** Verify a Stripe webhook signature against the raw request body. */
export function constructWebhookEvent(
  rawBody: Buffer | string,
  signature: string,
): Stripe.Event | null {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return null;
  try {
    return stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch (err) {
    console.error("[Stripe] Webhook signature verification failed:", err);
    return null;
  }
}

/** Refund a deposit by payment intent (used by the cancellation window in Phase 2). */
export async function refundDeposit(
  paymentIntentId: string,
): Promise<{ success: boolean; error?: string }> {
  const stripe = getStripe();
  if (!stripe) return { success: false, error: "Stripe not configured" };
  try {
    await stripe.refunds.create({ payment_intent: paymentIntentId });
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}
