import { automaticMessagesEnabled } from "./automation";
/**
 * Waitlist auto-fill. When an appointment is cancelled, the freed slot's date
 * is offered to waiting entries for that Central date (or any date) whose total
 * duration still fits that exact opening, first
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
import { queryOpenSlots } from "./availabilityService";
import { parseBusinessDateTime } from "../shared/businessTime";
import { centralDateKey, formatCentralDate } from "./_core/time";
import { isTwilioConfigured, sendSms } from "./integrations/twilio";
import { isResendConfigured, sendResendEmail } from "./integrations/resend";

const MAX_OUTREACH_ATTEMPTS = 15; // eligible people attempted, not rows inspected

/**
 * Notify waiting clients that a slot opened on the given appointment's date.
 * Returns entries with at least one provider-accepted submission, not confirmed
 * deliveries. Safe to call fire-and-forget.
 */
export async function notifyWaitlistForFreedSlot(appt: {
  startTime: Date;
}): Promise<number> {
  if (!automaticMessagesEnabled()) return 0;
  if (!Number.isFinite(appt.startTime.getTime())) return 0;
  return notifyWaitlist({ date: centralDateKey(appt.startTime), startTime: appt.startTime });
}

/** Owner date offer: any available start on this Central date, not UTC noon. */
export async function notifyWaitlistForDate(date: string): Promise<number> {
  return notifyWaitlist({ date });
}

async function notifyWaitlist(opening: { date: string; startTime?: Date }): Promise<number> {
  try {
    // Reject malformed/normalized civil dates rather than offering a different day.
    const dateInstant = parseBusinessDateTime(opening.date, "12:00");
    const dateKey = centralDateKey(dateInstant);
    if (dateKey < centralDateKey(new Date())) return 0;

    const entries = await listWaitingForDate(dateKey);
    if (entries.length === 0) return 0;

    const settings = await getBusinessSettings();
    const businessName = settings?.businessName ?? "your massage therapist";
    const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "") ?? "";
    const dateStr = formatCentralDate(dateInstant);

    let notified = 0;
    let attempted = 0;
    for (const entry of entries) {
      if (attempted >= MAX_OUTREACH_ATTEMPTS) break;
      // Waitlist duration already includes the customer's selected enhancements.
      // Recheck per entry: this is an offer, never a reservation. Fail closed when
      // a configured calendar cannot confirm availability; final booking rechecks.
      if (!Number.isInteger(entry.durationMinutes) || entry.durationMinutes <= 0) continue;
      // Avoid a probe with no configured contact channel. Recheck permissions
      // after availability, immediately before attempting either channel.
      if (!(entry.phone && isTwilioConfigured()) && !(entry.email && isResendConfigured())) continue;
      let fits = false;
      try {
        const slots = await queryOpenSlots({
          date: dateKey, durationMinutes: entry.durationMinutes, strictCalendar: true,
        });
        fits = slots.some(slot => !opening.startTime ||
          new Date(slot.time).getTime() === opening.startTime.getTime());
      } catch {
        // Leave the entry waiting when availability is unconfirmed.
      }
      if (!fits) continue;

      const bookUrl = base ? `${base}/book?date=${dateKey}` : null;
      const client = entry.clientId ? await getClientById(entry.clientId) : undefined;

      const smsEligible = !!entry.phone && isTwilioConfigured() && (!client || canSendSmsTo(client));
      const emailEligible = !!entry.email && isResendConfigured();
      if (!smsEligible && !emailEligible) continue;
      // Spend the person's position before any provider call, even if both
      // channels reject or throw. Ineligible rows never consume this ceiling.
      attempted++;
      let accepted = false;

      // SMS — only if we have a number, Twilio is live, and consent stands.
      if (smsEligible) {
        const body =
          `Good news ${entry.name}! A spot just opened on ${dateStr} at ${businessName} ` +
          `for ${entry.serviceName}. ` +
          (bookUrl ? `Book here (first come, first served): ${bookUrl}` : "Reply to grab it — first come, first served.");
        try {
          accepted = (await sendSms(entry.phone!, body)).success === true;
        } catch {
          // This attempt still counts; the other eligible channel may succeed.
        }
      }

      // Email via Resend.
      if (emailEligible) {
        try {
          const result = await sendResendEmail({
            to: entry.email!,
            subject: `A ${dateStr} spot just opened at ${businessName}`,
            text:
              `Hi ${entry.name},\n\n` +
              `A ${entry.serviceName} spot just opened on ${dateStr}. ` +
              `These go first come, first served` +
              (bookUrl ? ` — book here:\n${bookUrl}\n\n` : ".\n\n") +
              `See you soon,\n${businessName}`,
          });
          accepted = accepted || result.success === true;
        } catch {
          // Keep any earlier channel acceptance; never reclaim this attempt.
        }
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
