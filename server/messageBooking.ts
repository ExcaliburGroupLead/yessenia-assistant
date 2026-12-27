import { parseBusinessDateTime } from "../shared/businessTime";
import {
  centralDateKey,
  centralWallClock,
  formatCentralDate,
  formatCentralTime,
} from "./_core/time";
import type { AgentOutput } from "./aiAgent";
import { bookIfOpen, type MenuEntry } from "./aiBooking";
import { queryOpenSlots } from "./availabilityService";

const clarify =
  "Please send one service, length, date and time in Houston time. For example, “Book Sports Massage 60 min on YYYY-MM-DD at 2 PM CT”. No appointment has been made.";
const bookingVerb =
  /^(?:(?:hi|hello|hey)[,! ]+)?(?:please |(?:i would like to|i'd like to|i want to|can (?:you|i)|could (?:you|i)) (?:please )?)?(?:book|reserve|schedule)\b(?: me)?(?: (?:a|an))?\s*/i;

function normalizeRequest(text: string) {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/, "");
}

// A request can use a menu name with or without the final word "Massage".
// Never choose the first entry, cheapest duration, or another open time.
export function parseBookingRequest(
  body: string,
  menu: MenuEntry[],
  now = new Date()
) {
  const text = normalizeRequest(body);
  if (!bookingVerb.test(text)) return null;
  let remaining = text.replace(bookingVerb, "").toLowerCase();
  const stamp = remaining.match(
    /(?:^|[ ,])(?:on )?(\d{4}-\d\d-\d\d|tomorrow|today)(?:,? (?:at |for )?)(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)(?: (?:ct|central|central time|houston time))?(?: please)?$/
  );
  if (!stamp) return { reply: clarify };
  remaining = remaining.slice(0, stamp.index).trim();
  const duration = remaining.match(/\b(\d{2,3})(?:-|\s*)min(?:ute)?s?\b/);
  if (!duration) return { reply: clarify };
  const requested = remaining
    .replace(duration[0], " ")
    .replace(/(?:^|\s)for\s*$/, "")
    .replace(/[, ]+/g, " ")
    .trim();
  const matches = menu.filter(item => {
    const base = item.name.toLowerCase().replace(/\s+—\s+\d+\s*min$/, "");
    return (
      (base === requested || base.replace(/ massage$/, "") === requested) &&
      item.durationMinutes === Number(duration[1]) &&
      item.durationMinutes > 15 &&
      Number.isFinite(item.price) &&
      item.price > 0
    );
  });
  if (matches.length !== 1) return { reply: clarify };
  const [y, m, d] = centralDateKey(now).split("-").map(Number);
  const date =
    stamp[1] === "tomorrow"
      ? centralDateKey(centralWallClock(y, m, d + 1))
      : stamp[1] === "today"
        ? centralDateKey(now)
        : stamp[1];
  const h = (Number(stamp[2]) % 12) + (stamp[4] === "pm" ? 12 : 0);
  try {
    const startTime = parseBusinessDateTime(
      date,
      String(h).padStart(2, "0") + ":" + (stamp[3] ?? "00")
    );
    if (startTime <= now || centralDateKey(startTime) !== date)
      return { reply: clarify };
    return { service: matches[0], startTime, date };
  } catch {
    return { reply: clarify };
  }
}

export function bookingReply(
  text = clarify,
  at?: Date,
  service?: MenuEntry
): AgentOutput {
  return {
    intent: "booking",
    action: "auto",
    confidence: 1,
    calendar_fetch_needed: false,
    calendar_action: at ? "create" : "none",
    proposed_time: at?.toISOString() ?? null,
    service_name: service?.name ?? null,
    draft_reply_to_client: text,
    draft_reply_to_yessenia: null,
    reasoning: at
      ? "Saved the requested available visit."
      : "Ask the client to choose an exact available visit.",
    notifications: [],
  };
}

export async function handleBookingRequest(args: {
  body: string;
  menu: MenuEntry[];
  clientId: number;
  allowBooking: boolean;
  now?: Date;
}) {
  const request = parseBookingRequest(args.body, args.menu, args.now);
  if (!request) return null;
  if (!args.allowBooking)
    return {
      output: bookingReply(
        "Please use the website to check payment options and book. No appointment has been made."
      ),
      appointmentId: null,
    };
  if (!request.startTime)
    return { output: bookingReply(request.reply), appointmentId: null };
  const { date, service, startTime } = request;
  let slots;
  try {
    slots = await queryOpenSlots({
      date,
      durationMinutes: service.durationMinutes,
      strictCalendar: true,
    });
  } catch {
    return {
      output: bookingReply(
        "I couldn't check the calendar. No visit was booked. Please try again or use the booking page."
      ),
      appointmentId: null,
    };
  }
  const open = slots.some(s => Date.parse(s.time) === startTime.getTime());
  if (!open) {
    const alternatives = slots
      .slice(0, 3)
      .map(s => s.display)
      .join(", ");
    return {
      output: bookingReply(
        `That time is unavailable on ${formatCentralDate(startTime)}. ${alternatives ? "Other times in Houston include " + alternatives + "." : "Please choose a different day."} Please send your full request with one new time. No visit was booked.`
      ),
      appointmentId: null,
    };
  }
  const appointmentId = await bookIfOpen({
    clientId: args.clientId,
    service,
    startTime,
    openSlots: slots,
  });
  if (!appointmentId)
    return {
      output: bookingReply(
        "I couldn't verify that reservation. Please check My Account before trying again."
      ),
      appointmentId: null,
    };
  return {
    output: bookingReply(
      `Visit saved for ${formatCentralDate(startTime)} at ${formatCentralTime(startTime)} CT.`,
      startTime,
      service
    ),
    appointmentId,
  };
}
