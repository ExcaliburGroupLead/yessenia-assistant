import { eq } from "drizzle-orm";
import { invoices } from "../drizzle/schema";
import {
  businessWallInput,
  parseBusinessDateTime,
} from "../shared/businessTime";
import { getDb } from "./db";

// Older receipts specify a calendar day only. Use Central noon, away from
// DST transitions. Never suggest this stored timestamp measures transfer time.
export function receivedAt(date: string, now = new Date()) {
  const today = businessWallInput(now).date;
  if (date < "1970-01-01" || date > today)
    throw new Error(
      "Choose a payment date from 1970 through today (Central time)."
    );
  return date === today ? now : parseBusinessDateTime(date, "12:00");
}

/** Close an open invoice after external payment. Never initiate a charge,
 * overwrite a provider receipt, issue a package or change a visit. */
export async function recordPayment(id: number, date: string) {
  const paidAt = receivedAt(date);
  const db = await getDb();
  if (!db) throw new Error("Database unavailable.");
  await db.transaction(async tx => {
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, id))
      .for("update");
    if (
      !invoice ||
      invoice.stripePaymentIntentId ||
      invoice.status === "cancelled"
    )
      throw new Error(
        "Check the invoice and any provider receipt before recording a payment."
      );
    if (invoice.status === "paid") {
      if (invoice.paidAt && businessWallInput(invoice.paidAt).date === date)
        return;
      throw new Error("Payment is already recorded. Refresh to see its date.");
    }
    await tx
      .update(invoices)
      .set({ status: "paid", paidAt })
      .where(eq(invoices.id, id));
  });
}
