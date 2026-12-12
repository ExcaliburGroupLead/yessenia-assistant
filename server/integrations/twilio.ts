/**
 * Twilio SMS Integration
 * ─────────────────────
 * Handles outbound SMS sending and inbound webhook validation.
 * Credentials are loaded from environment variables set via webdev_request_secrets.
 */

import twilio from "twilio";
import { formatCentralDate, formatCentralTime } from "../_core/time";
import { isMessagingMocked, mockSend } from "./mock";

// ─── Client factory (lazy, so the server boots even without credentials) ──────

let _client: ReturnType<typeof twilio> | null = null;

export function getTwilioClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  if (!_client) _client = twilio(sid, token);
  return _client;
}

export function getTwilioPhone(): string | null {
  return process.env.TWILIO_PHONE_NUMBER ?? null;
}

export function isTwilioConfigured(): boolean {
  // Mocked dev/QA runs report configured so every send path (confirmations,
  // reminders, owner alerts) executes and logs instead of short-circuiting.
  if (isMessagingMocked()) return true;
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  );
}

// ─── Outbound SMS ─────────────────────────────────────────────────────────────

export interface SendSmsResult {
  success: boolean;
  sid?: string;
  error?: string;
}

/**
 * Absolute URL Twilio should POST delivery status updates to. Requires
 * PUBLIC_BASE_URL; returns undefined otherwise (so local sends still work).
 */
export function getStatusCallbackUrl(): string | undefined {
  const base = process.env.PUBLIC_BASE_URL;
  if (!base) return undefined;
  return `${base.replace(/\/$/, "")}/api/webhooks/twilio/status`;
}

export async function sendSms(
  to: string,
  body: string,
  opts?: { mediaUrl?: string },
): Promise<SendSmsResult> {
  if (isMessagingMocked()) {
    const content = opts?.mediaUrl ? `${body}\n[media] ${opts.mediaUrl}` : body;
    return { success: true, sid: mockSend("sms", to, content) };
  }

  const client = getTwilioClient();
  const from = getTwilioPhone();

  if (!client || !from) {
    console.warn("[Twilio] Not configured — SMS not sent to", to);
    return { success: false, error: "Twilio not configured" };
  }

  try {
    const statusCallback = getStatusCallbackUrl();
    const msg = await client.messages.create({
      to,
      from,
      body,
      // MMS attachment (flyers/photos). Twilio fetches the URL server-side,
      // so it must be publicly reachable — /api/media/:key is.
      ...(opts?.mediaUrl ? { mediaUrl: [opts.mediaUrl] } : {}),
      ...(statusCallback ? { statusCallback } : {}),
    });
    console.log(`[Twilio] SMS sent to ${to} — SID: ${msg.sid}`);
    return { success: true, sid: msg.sid };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Twilio] Failed to send SMS:", message);
    return { success: false, error: message };
  }
}

// ─── Delivery status callback parser ──────────────────────────────────────────

export interface StatusCallbackPayload {
  messageSid: string;
  /** queued | sent | delivered | undelivered | failed | … */
  messageStatus: string;
  errorCode: string | null;
  to: string;
}

export function parseStatusCallback(body: Record<string, string>): StatusCallbackPayload {
  return {
    messageSid: body.MessageSid ?? body.SmsSid ?? "",
    messageStatus: (body.MessageStatus ?? body.SmsStatus ?? "").toLowerCase(),
    errorCode: body.ErrorCode ?? null,
    to: body.To ?? "",
  };
}

/** Twilio statuses that mean the message did not reach the handset. */
export function isFailedStatus(status: string): boolean {
  return status === "undelivered" || status === "failed";
}

// ─── Webhook signature validation ─────────────────────────────────────────────

/**
 * Validates that an inbound Twilio webhook request is genuinely from Twilio.
 * Call this in the inbound SMS route before processing the payload.
 */
export function validateTwilioSignature(
  url: string,
  params: Record<string, string>,
  signature: string
): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!authToken) return false;
  return twilio.validateRequest(authToken, signature, url, params);
}

// ─── Inbound SMS payload parser ───────────────────────────────────────────────

export interface InboundSmsPayload {
  from: string;       // E.164 phone number of the sender
  to: string;         // Your Twilio number
  body: string;       // Message text
  messageSid: string; // Twilio message SID
  numMedia: number;   // Number of media attachments
}

export function parseInboundSms(body: Record<string, string>): InboundSmsPayload {
  return {
    from: body.From ?? "",
    to: body.To ?? "",
    body: body.Body ?? "",
    messageSid: body.MessageSid ?? "",
    numMedia: parseInt(body.NumMedia ?? "0", 10),
  };
}

// ─── SMS templates ────────────────────────────────────────────────────────────

/** Use only the configured canonical site base supplied by the send path. */
function cancellationActionSms(publicBase?: string | null): string {
  const base = publicBase?.replace(/\/$/, "");
  return base
    ? `To cancel, sign in to your Account: ${base}/account. If you cannot access the visit, use Contact: ${base}/contact.`
    : "To cancel, sign in to your Account on our website. If you cannot access the visit, use Contact on our website.";
}

export function buildConfirmationSms(
  clientName: string,
  serviceType: string,
  startTime: Date,
  businessName: string,
  cancellationPolicy?: string,
  confirmationState: "confirmed" | "saved" = "confirmed",
  publicBase?: string | null
): string {
  const dateStr = formatCentralDate(startTime);
  const timeStr = formatCentralTime(startTime);
  const policy = cancellationPolicy?.trim() || "24hr cancellation notice required.";
  return (
    `Hi ${clientName}! Your ${serviceType} appointment at ${businessName} is ${confirmationState === "confirmed" ? "confirmed" : "booked"} ` +
    `for ${dateStr} at ${timeStr}. ${policy} ${cancellationActionSms(publicBase)} ${confirmationState === "confirmed" ? "See you soon! 💆" : "Check your account for any remaining forms or payment steps."}`
  );
}

export function buildReminderSms(
  clientName: string,
  serviceType: string,
  startTime: Date,
  businessName: string,
  cancellationPolicy?: string,
  publicBase?: string | null
): string {
  const dateStr = formatCentralDate(startTime);
  const timeStr = formatCentralTime(startTime);
  const policy = cancellationPolicy?.trim() || "24hr cancellation notice required.";
  return (
    `Hi ${clientName}! Just a reminder — your ${serviceType} appointment at ${businessName} ` +
    `is on ${dateStr} at ${timeStr}. ${policy} ${cancellationActionSms(publicBase)} See you then! 💆`
  );
}
