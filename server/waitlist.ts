/**
 * Waitlist auto-fill. When an appointment is cancelled, the freed slot's date
 * is offered to everyone waiting for that Central date (or any date), first
 * come first served — the first to book claims it (the transactional overlap
 * guard prevents a double-book). Respects SMS consent/opt-out and never throws
 * into the cancellation flow.
 */
import {
  canSendSmsTo,
  getBusinessSettings,
  getClientById,
  listWaitingForDate,
  updateWaitlistEntry,
} from "./db";
import { centralDateKey, formatCentralDate } from "./_core/time";
import { isTwilioConfigured, sendSms } from "./integrations/twilio";
import { isResendConfigured, sendResendEmail } from "./integrations/resend";

const MAX_NOTIFY_PER_SLOT = 15; // safety cap on a single freed-slot blast

/**
 * Notify waiting clients that a slot opened on the given appointment's date.
 * Returns entries with at least one provider-accepted submission, not confirmed
 * deliveries. Safe to call fire-and-forget.
 */
export async function notifyWaitlistForFreedSlot(appt: {
  startTime: Date;
}): Promise<number> {
  try {
    const dateKey = centralDateKey(appt.startTime);
    // Don't offer a date that's already in the past.
    if (dateKey < centralDateKey(new Date())) return 0;

    const entries = await listWaitingForDate(dateKey);
    if (entries.length === 0) return 0;

    const settings = await getBusinessSettings();
    const businessName = settings?.businessName ?? "your massage therapist";
    const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? "";
    const dateStr = formatCentralDate(appt.startTime);

    let notified = 0;
    for (const entry of entries.slice(0, MAX_NOTIFY_PER_SLOT)) {
      const bookUrl = base ? `${base}/book?date=${dateKey}` : null;
      const client = entry.clientId ? await getClientById(entry.clientId) : undefined;

      let accepted = false;

      // SMS — only if we have a number, Twilio is live, and consent stands.
      if (entry.phone && isTwilioConfigured() && (!client || canSendSmsTo(client))) {
        const body =
          `Good news ${entry.name}! A spot just opened on ${dateStr} at ${businessName} ` +
          `for ${entry.serviceName}. ` +
          (bookUrl ? `Book here (first come, first served): ${bookUrl}` : "Reply to grab it — first come, first served.");
        const result = await sendSms(entry.phone, body).catch(() => undefined);
        accepted = result?.success === true;
      }

      // Email via Resend.
      if (entry.email && isResendConfigured()) {
        const result = await sendResendEmail({
          to: entry.email,
          subject: `A ${dateStr} spot just opened at ${businessName}`,
          text:
            `Hi ${entry.name},\n\n` +
            `A ${entry.serviceName} spot just opened on ${dateStr}. ` +
            `These go first come, first served` +
            (bookUrl ? ` — book here:\n${bookUrl}\n\n` : ".\n\n") +
            `See you soon,\n${businessName}`,
        }).catch(() => undefined);
        accepted = accepted || result?.success === true;
      }

      // Disabled, blocked or rejected channels leave this entry eligible for a
      // later opening. Two accepted channels still account for only one person.
      if (accepted) {
        await updateWaitlistEntry(entry.id, { status: "notified", notifiedAt: new Date() });
        notified++;
      }
    }
    return notified;
  } catch (err) {
    console.error("[waitlist] notify failed:", err);
    return 0;
  }
}
