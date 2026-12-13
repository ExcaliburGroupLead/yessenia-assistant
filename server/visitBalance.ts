/**
 * Balance after the visit, with an optional tip (owner decision 2026-12-12).
 *
 * In Stripe mode an online booking pays a deposit (getBookingDepositCents). When
 * the owner marks that visit Completed, requestBalanceAfterVisit invoices the
 * rest (service total minus the deposit paid) and messages the client a link
 * to their Account page, where they pay it through Stripe Checkout and may add
 * a tip. The webhook records the payment and a "Tip" line on the invoice.
 *
 * Deliberately conservative:
 * - Zelle mode, package-covered visits and visits without a paid online deposit
 *   are skipped (payment is handled at the visit; the owner can still create an
 *   invoice by hand on the Invoices page).
 * - One balance invoice per appointment (an existing non-cancelled invoice for
 *   the appointment means nothing new is created or sent).
 * - The card saved with the deposit is never charged automatically.
 */
import type { Appointment, Invoice } from "../drizzle/schema";
import { MAX_TIP_CENTS } from "./integrations/stripe";

type BalanceInputs = Pick<Appointment, "price" | "depositStatus" | "depositAmountCents" | "clientPackageId">;

/** Cents still owed after the visit: service total minus a paid online deposit. */
export function computeVisitBalanceCents(appt: BalanceInputs): number {
  if (appt.clientPackageId != null) return 0;
  const totalCents = Math.round((appt.price ?? 0) * 100);
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
  const paidCents = appt.depositStatus === "paid" ? Math.max(0, appt.depositAmountCents ?? 0) : 0;
  return Math.max(0, totalCents - paidCents);
}

/** Tip in whole cents from untrusted input (Checkout metadata, API input); 0 when absent or invalid. */
export function parseTipCents(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_TIP_CENTS, n);
}

/** Invoice fields after appending a paid tip, so line items and totals match the charge. */
export function invoiceWithTip(invoice: Pick<Invoice, "lineItems" | "subtotal" | "total">, tipCents: number) {
  const tip = tipCents / 100;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    lineItems: [...(invoice.lineItems ?? []), { description: "Tip", quantity: 1, unitPrice: tip, total: tip }],
    subtotal: round(invoice.subtotal + tip),
    total: round(invoice.total + tip),
  };
}

export type BalanceRequestResult =
  | { status: "created"; invoiceId: number; invoiceNumber: string; balanceCents: number; channelsSent: number }
  | {
      status: "skipped";
      reason:
        | "not_found"
        | "not_completed"
        | "not_stripe_mode"
        | "package_covered"
        | "no_online_deposit"
        | "nothing_due"
        | "already_invoiced";
    };

/**
 * Invoice and request the remaining balance for a completed visit. Safe to call
 * more than once (idempotent per appointment); never throws for skip cases.
 */
export async function requestBalanceAfterVisit(appointmentId: number): Promise<BalanceRequestResult> {
  const db = await import("./db");
  const appt = await db.getAppointmentById(appointmentId);
  if (!appt) return { status: "skipped", reason: "not_found" };
  if (appt.status !== "completed") return { status: "skipped", reason: "not_completed" };

  const settings = await db.getBusinessSettings();
  const { isStripeConfigured } = await import("./integrations/stripe");
  if ((settings?.paymentMode ?? "zelle") !== "stripe" || !isStripeConfigured()) {
    return { status: "skipped", reason: "not_stripe_mode" };
  }
  if (appt.clientPackageId != null) return { status: "skipped", reason: "package_covered" };
  if (appt.depositStatus !== "paid") return { status: "skipped", reason: "no_online_deposit" };

  const balanceCents = computeVisitBalanceCents(appt);
  if (balanceCents <= 0) return { status: "skipped", reason: "nothing_due" };
  if (await db.getActiveInvoiceForAppointment(appt.id)) return { status: "skipped", reason: "already_invoiced" };

  const balance = balanceCents / 100;
  const deposit = (appt.depositAmountCents ?? 0) / 100;
  const invoiceNumber = await db.getNextInvoiceNumber();
  const created = await db.createInvoice({
    clientId: appt.clientId,
    appointmentId: appt.id,
    invoiceNumber,
    lineItems: [{ description: `Balance after visit — ${appt.serviceType}`, quantity: 1, unitPrice: balance, total: balance }],
    subtotal: balance,
    tax: 0,
    discount: 0,
    total: balance,
    status: "sent",
    sentAt: new Date(),
    notes: `Service total $${(appt.price ?? 0).toFixed(2)}; $${deposit.toFixed(2)} deposit paid online at booking.`,
  });
  const invoiceId = db.insertIdOf(created);

  const { sendBalanceRequest } = await import("./webhooks");
  const channelsSent = invoiceId ? await sendBalanceRequest(invoiceId).catch((err) => {
    console.error("[Balance] balance request message failed:", err);
    return 0;
  }) : 0;

  await db.createNotification({
    type: "custom",
    recipient: "yessenia",
    clientId: appt.clientId,
    appointmentId: appt.id,
    messageId: null,
    channel: "push",
    body:
      `Balance of $${balance.toFixed(2)} invoiced (${invoiceNumber}) after appointment #${appt.id}. ` +
      (channelsSent > 0
        ? "The client was sent a pay link with an optional tip."
        : "No message could be sent; share the Account link or collect at the visit."),
    status: "sent",
    sentAt: new Date(),
  });

  return { status: "created", invoiceId, invoiceNumber, balanceCents, channelsSent };
}
