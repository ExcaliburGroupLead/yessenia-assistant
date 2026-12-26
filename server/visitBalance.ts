// The trial does not collect deposits. Keep this service outside the trial,
// payment webhooks and completion routes until the optional card flow is reviewed.
// A caller must supply its own notice adapter. There is no provider default.
import { and, eq, ne } from "drizzle-orm";
import { appointments, businessSettings, invoices } from "../drizzle/schema";
import { businessWallInput } from "../shared/businessTime";
import { automaticMessagesEnabled } from "./automation";
import {
  canSendSmsTo,
  getAppointmentById,
  getClientById,
  getInvoiceById,
  issueNumberedInvoice,
} from "./db";
import { isStripeConfigured } from "./integrations/stripe";

type Notify = (invoiceId: number, channel: "email" | "sms") => Promise<boolean>;

async function notifyBalance(invoiceId: number, notify: Notify) {
  if (!automaticMessagesEnabled()) return 0;
  const invoice = await getInvoiceById(invoiceId);
  if (!invoice || !["sent", "overdue"].includes(invoice.status)) return 0;
  const client = await getClientById(invoice.clientId);
  if (!client) return 0;
  let accepted = 0;
  for (const channel of ["sms", "email"] as const) {
    if (client.channel !== "both" && client.channel !== channel) continue;
    if (
      channel === "sms" ? !client.phone || !canSendSmsTo(client) : !client.email
    )
      continue;
    if (!automaticMessagesEnabled()) break;
    try {
      if (await notify(invoiceId, channel)) accepted++;
    } catch {
      // A provider error cannot undo a committed invoice or cause a second send.
      // Never log the provider response, recipient or message here.
    }
  }
  return accepted;
}

export async function requestBalanceAfterVisit(
  appointmentId: number,
  notify: Notify
) {
  if (
    process.env.STUDIO_OWNER_TRIAL ||
    process.env.REVIEW_PROFILE ||
    !isStripeConfigured()
  )
    return null;
  const expected = await getAppointmentById(appointmentId);
  if (!expected || expected.status !== "completed") return null;

  const issued = await issueNumberedInvoice(expected.clientId, async tx => {
    const [visit] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, appointmentId))
      .for("update");
    if (
      !visit ||
      visit.status !== "completed" ||
      visit.clientPackageId != null ||
      visit.depositStatus !== "paid" ||
      visit.clientId !== expected.clientId ||
      visit.effectRevision !== expected.effectRevision ||
      visit.price !== expected.price ||
      visit.serviceType !== expected.serviceType ||
      visit.depositAmountCents !== expected.depositAmountCents
    )
      return null;
    const [settings] = await tx
      .select({ mode: businessSettings.paymentMode })
      .from(businessSettings)
      .limit(1);
    if (settings?.mode !== "stripe") return null;
    const [existing] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        and(
          eq(invoices.appointmentId, appointmentId),
          ne(invoices.status, "cancelled")
        )
      )
      .limit(1);
    if (existing) return null;

    const total = Math.round((visit.price ?? 0) * 100);
    const deposit = Math.max(0, visit.depositAmountCents ?? 0);
    if (!Number.isSafeInteger(total) || total <= deposit) return null;
    const balance = (total - deposit) / 100;
    const now = new Date();
    return {
      clientId: visit.clientId,
      appointmentId,
      invoiceDate: businessWallInput(now).date,
      lineItems: [
        {
          description: "Balance after visit — " + visit.serviceType,
          quantity: 1,
          unitPrice: balance,
          total: balance,
        },
      ],
      subtotal: balance,
      total: balance,
      status: "sent",
      sentAt: now,
    };
  });
  if (!issued) return null;

  // Only the winner can offer a notice, and only after MySQL commits.
  // Account visibility ("sent") is independent of channel acceptance.
  // A lookup failure here must not turn the committed write into a retry.
  const channelsAccepted = await notifyBalance(issued.invoiceId, notify).catch(
    () => 0
  );
  return { ...issued, channelsAccepted };
}
