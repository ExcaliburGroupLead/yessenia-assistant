/**
 * Twilio SMS Integration
 * ─────────────────────
 * Handles outbound SMS sending and inbound webhook validation.
 * Credentials are loaded from environment variables set via webdev_request_secrets.
 */

import twilio from "twilio";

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

export async function sendSms(to: string, body: string): Promise<SendSmsResult> {
  const client = getTwilioClient();
  const from = getTwilioPhone();

  if (!client || !from) {
    console.warn("[Twilio] Not configured — SMS not sent to", to);
    return { success: false, error: "Twilio not configured" };
  }

  try {
    const msg = await client.messages.create({ to, from, body });
    console.log(`[Twilio] SMS sent to ${to} — SID: ${msg.sid}`);
    return { success: true, sid: msg.sid };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Twilio] Failed to send SMS:", message);
    return { success: false, error: message };
  }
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

export function buildConfirmationSms(
  clientName: string,
  serviceType: string,
  startTime: Date,
  businessName: string
): string {
  const dateStr = startTime.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const timeStr = startTime.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    `Hi ${clientName}! Your ${serviceType} appointment at ${businessName} is confirmed ` +
    `for ${dateStr} at ${timeStr}. Reply CANCEL to cancel (24hr notice required). See you soon! 💆`
  );
}

export function buildReminderSms(
  clientName: string,
  serviceType: string,
  startTime: Date,
  businessName: string
): string {
  const timeStr = startTime.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    `Hi ${clientName}! Just a reminder — your ${serviceType} appointment at ${businessName} ` +
    `is tomorrow at ${timeStr}. Reply CANCEL if you need to cancel (24hr notice required). See you then! 💆`
  );
}
