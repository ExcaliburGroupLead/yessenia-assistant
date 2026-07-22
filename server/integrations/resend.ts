/**
 * Resend email integration — the secondary confirmation channel (SMS is primary).
 * Credentials: RESEND_API_KEY, RESEND_FROM (env). No-op (success=false) when the
 * API key is absent, so the app runs identically with email disabled.
 */
import { Resend } from "resend";
import { isMessagingMocked, mockSend } from "./mock";

let _client: Resend | null = null;

function getResendClient(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  if (!_client) _client = new Resend(key);
  return _client;
}

export function isResendConfigured(): boolean {
  // Mocked dev/QA runs report configured so email paths (confirmations,
  // magic-link sign-in) execute and log instead of failing with a 503.
  if (isMessagingMocked()) return true;
  return Boolean(process.env.RESEND_API_KEY);
}

/**
 * Sender identity. Must be on a domain verified in Resend for production.
 * Falls back to Resend's shared test sender (only delivers to the account owner).
 */
export function getResendFrom(): string {
  return process.env.RESEND_FROM ?? "Yessenia's Bodywork <onboarding@resend.dev>";
}

export interface SendResendEmailArgs {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendResendEmailResult {
  success: boolean;
  id?: string;
  error?: string;
}

export async function sendResendEmail(
  args: SendResendEmailArgs,
): Promise<SendResendEmailResult> {
  if (isMessagingMocked()) {
    return {
      success: true,
      id: mockSend("email", args.to, `Subject: ${args.subject}\n\n${args.text}`),
    };
  }

  const client = getResendClient();
  if (!client) {
    console.warn("[Resend] Not configured — email not sent to", args.to);
    return { success: false, error: "Resend not configured" };
  }

  try {
    const { data, error } = await client.emails.send({
      from: getResendFrom(),
      to: args.to,
      subject: args.subject,
      text: args.text,
      ...(args.html ? { html: args.html } : {}),
    });
    if (error) {
      console.error("[Resend] Failed to send email:", error.message ?? error);
      return { success: false, error: error.message ?? String(error) };
    }
    console.log(`[Resend] Email sent to ${args.to} — ID: ${data?.id}`);
    return { success: true, id: data?.id };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Resend] Failed to send email:", message);
    return { success: false, error: message };
  }
}
