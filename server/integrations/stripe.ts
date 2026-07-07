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
    payment_intent_data: { metadata: { appointmentId: String(args.appointmentId) } },
  });
  if (!session.url) return null;
  return { url: session.url, sessionId: session.id };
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
