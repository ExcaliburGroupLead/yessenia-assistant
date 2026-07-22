/**
 * Gmail API Integration
 * ─────────────────────
 * Handles:
 *   - OAuth2 authorization flow (get consent URL → exchange code → store refresh token)
 *   - Sending emails via Gmail API
 *   - Setting up Gmail push notifications (watch) via Google Cloud Pub/Sub
 *   - Parsing inbound Gmail push notification payloads
 *
 * Credentials: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET stored as env secrets.
 * The refresh token is stored in the business_settings table after OAuth consent.
 */

import { google } from "googleapis";
import { formatCentralDate, formatCentralDateLong, formatCentralTime } from "../_core/time";
import { isMessagingMocked, mockSend } from "./mock";
// OAuth2Client type is inferred from googleapis

// ─── OAuth2 client factory ────────────────────────────────────────────────────

export function createOAuth2Client(redirectUri?: string) {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );
}

export function isGoogleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

// ─── Authorization URL ────────────────────────────────────────────────────────

/**
 * Returns the Google OAuth consent URL.
 * The user is redirected here to grant Gmail access.
 * `origin` is the frontend origin used to build the callback URL.
 */
export function getGmailAuthUrl(origin: string): string {
  const redirectUri = `${origin}/api/oauth/google/callback`;
  const oauth2Client = createOAuth2Client(redirectUri);

  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // force refresh_token to be returned every time
    scope: [
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.modify",
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/business.manage",
    ],
  });
}

// ─── Token exchange ───────────────────────────────────────────────────────────

export interface TokenResult {
  refreshToken: string;
  accessToken: string;
  email: string;
}

/**
 * Exchanges an authorization code for tokens.
 * Returns the refresh token (persisted in DB) and the connected Gmail address.
 */
export async function exchangeCodeForTokens(
  code: string,
  origin: string
): Promise<TokenResult> {
  const redirectUri = `${origin}/api/oauth/google/callback`;
  const oauth2Client = createOAuth2Client(redirectUri);

  const { tokens } = await oauth2Client.getToken(code);
  if (!tokens.refresh_token) {
    throw new Error("No refresh token returned — user may have already granted access. Revoke and retry.");
  }

  oauth2Client.setCredentials(tokens);

  // Get the Gmail address for this token
  const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
  const userInfo = await oauth2.userinfo.get();
  const email = userInfo.data.email ?? "";

  return {
    refreshToken: tokens.refresh_token,
    accessToken: tokens.access_token ?? "",
    email,
  };
}

// ─── Authenticated Gmail client ───────────────────────────────────────────────

/**
 * Creates a Gmail API client using a stored refresh token.
 */
export function createGmailClient(refreshToken: string) {
  const oauth2Client = createOAuth2Client();
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return google.gmail({ version: "v1", auth: oauth2Client });
}

// ─── Send email ───────────────────────────────────────────────────────────────

export interface SendEmailOptions {
  to: string;
  subject: string;
  body: string;          // Plain text body
  htmlBody?: string;     // Optional HTML body
  threadId?: string;     // Reply to an existing Gmail thread
  refreshToken: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  threadId?: string;
  error?: string;
}

/**
 * Sends an email via the Gmail API using the stored OAuth refresh token.
 */
export async function sendEmail(opts: SendEmailOptions): Promise<SendEmailResult> {
  if (isMessagingMocked()) {
    const id = mockSend("email", opts.to, `Subject: ${opts.subject}\n\n${opts.body}`);
    return { success: true, messageId: id, threadId: opts.threadId };
  }

  if (!isGoogleConfigured()) {
    return { success: false, error: "Google OAuth not configured" };
  }

  try {
    const gmail = createGmailClient(opts.refreshToken);

    // Build RFC 2822 message
    const boundary = `boundary_${Date.now()}`;
    const mimeLines: string[] = [
      `To: ${opts.to}`,
      `Subject: ${opts.subject}`,
      "MIME-Version: 1.0",
    ];

    let rawBody: string;
    if (opts.htmlBody) {
      mimeLines.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
      rawBody = [
        ...mimeLines,
        "",
        `--${boundary}`,
        "Content-Type: text/plain; charset=UTF-8",
        "",
        opts.body,
        "",
        `--${boundary}`,
        "Content-Type: text/html; charset=UTF-8",
        "",
        opts.htmlBody,
        "",
        `--${boundary}--`,
      ].join("\r\n");
    } else {
      mimeLines.push("Content-Type: text/plain; charset=UTF-8");
      rawBody = [...mimeLines, "", opts.body].join("\r\n");
    }

    const encoded = Buffer.from(rawBody)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const res = await gmail.users.messages.send({
      userId: "me",
      requestBody: {
        raw: encoded,
        ...(opts.threadId ? { threadId: opts.threadId } : {}),
      },
    });

    console.log(`[Gmail] Email sent to ${opts.to} — ID: ${res.data.id}`);
    return {
      success: true,
      messageId: res.data.id ?? undefined,
      threadId: res.data.threadId ?? undefined,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Gmail] Failed to send email:", message);
    return { success: false, error: message };
  }
}

// ─── Gmail Watch (push notifications) ────────────────────────────────────────

/**
 * Sets up Gmail push notifications so Google pushes new email events to our webhook.
 * Requires a Google Cloud Pub/Sub topic that has our webhook URL as a subscriber.
 *
 * topicName format: "projects/{project-id}/topics/{topic-name}"
 */
export async function setupGmailWatch(
  refreshToken: string,
  topicName: string
): Promise<{ historyId: string; expiration: string }> {
  const gmail = createGmailClient(refreshToken);

  const res = await gmail.users.watch({
    userId: "me",
    requestBody: {
      topicName,
      labelIds: ["INBOX"],
      labelFilterBehavior: "INCLUDE",
    },
  });

  return {
    historyId: res.data.historyId ?? "",
    expiration: res.data.expiration ?? "",
  };
}

/**
 * Stops Gmail push notifications.
 */
export async function stopGmailWatch(refreshToken: string): Promise<void> {
  const gmail = createGmailClient(refreshToken);
  await gmail.users.stop({ userId: "me" });
}

// ─── Inbound Gmail push notification parser ───────────────────────────────────

export interface GmailPushPayload {
  emailAddress: string;
  historyId: string;
}

/**
 * Decodes a base64-encoded Pub/Sub push notification body into a GmailPushPayload.
 */
export function decodeGmailPushNotification(
  pubsubData: string
): GmailPushPayload {
  const decoded = Buffer.from(pubsubData, "base64").toString("utf-8");
  return JSON.parse(decoded) as GmailPushPayload;
}

// ─── Fetch new messages since a historyId ────────────────────────────────────

export interface InboundEmail {
  messageId: string;
  threadId: string;
  from: string;
  fromEmail: string;
  subject: string;
  body: string;
  date: Date;
}

/**
 * Uses Gmail history API to fetch messages added since the last known historyId.
 * Returns parsed InboundEmail objects for each new inbound message.
 */
export async function fetchNewMessages(
  refreshToken: string,
  startHistoryId: string
): Promise<InboundEmail[]> {
  const gmail = createGmailClient(refreshToken);

  let historyRes;
  try {
    historyRes = await gmail.users.history.list({
      userId: "me",
      startHistoryId,
      historyTypes: ["messageAdded"],
      labelId: "INBOX",
    });
  } catch (err: unknown) {
    // historyId expired — caller should do a full sync
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[Gmail] History fetch failed (historyId may be stale):", message);
    return [];
  }

  const history = historyRes.data.history ?? [];
  const messageIds = new Set<string>();

  for (const h of history) {
    for (const ma of h.messagesAdded ?? []) {
      if (ma.message?.id) messageIds.add(ma.message.id);
    }
  }

  const results: InboundEmail[] = [];

  for (const id of Array.from(messageIds)) {
    try {
      const msgRes = await gmail.users.messages.get({
        userId: "me",
        id,
        format: "full",
      });

      const msg = msgRes.data;
      const headers = msg.payload?.headers ?? [];

      const getHeader = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";

      const fromRaw = getHeader("From");
      const fromEmail = (fromRaw.match(/<(.+?)>/) ?? [])[1] ?? fromRaw;
      const subject = getHeader("Subject");
      const dateStr = getHeader("Date");

      // Extract plain text body
      let body = "";
      const parts = msg.payload?.parts ?? [];
      const textPart = parts.find((p) => p.mimeType === "text/plain");
      if (textPart?.body?.data) {
        body = Buffer.from(textPart.body.data, "base64").toString("utf-8");
      } else if (msg.payload?.body?.data) {
        body = Buffer.from(msg.payload.body.data, "base64").toString("utf-8");
      }

      // Skip sent messages (SENT label present)
      const labels = msg.labelIds ?? [];
      if (labels.includes("SENT")) continue;

      results.push({
        messageId: id,
        threadId: msg.threadId ?? "",
        from: fromRaw,
        fromEmail,
        subject,
        body: body.trim(),
        date: dateStr ? new Date(dateStr) : new Date(),
      });
    } catch (err) {
      console.warn(`[Gmail] Failed to fetch message ${id}:`, err);
    }
  }

  return results;
}

// ─── Email templates ──────────────────────────────────────────────────────────

export function buildConfirmationEmail(
  clientName: string,
  serviceType: string,
  startTime: Date,
  durationMinutes: number,
  price: number | null,
  businessName: string,
  businessPhone: string | null,
  cancellationPolicy?: string
): { subject: string; body: string; htmlBody: string } {
  const policy = cancellationPolicy?.trim() || "24-hour cancellation notice required.";
  const dateStr = formatCentralDateLong(startTime);
  const timeStr = formatCentralTime(startTime);
  const endTime = new Date(startTime.getTime() + durationMinutes * 60000);
  const endTimeStr = formatCentralTime(endTime);

  const subject = `Appointment Confirmed — ${serviceType} on ${dateStr}`;

  const body = [
    `Hi ${clientName},`,
    "",
    `Your appointment has been confirmed! Here are the details:`,
    "",
    `  Service: ${serviceType}`,
    `  Date: ${dateStr}`,
    `  Time: ${timeStr} – ${endTimeStr} (${durationMinutes} min)`,
    price != null ? `  Price: $${price.toFixed(2)}` : "",
    "",
    `Cancellation policy: ${policy} To reschedule or cancel, ` +
      `reply to this email or ${businessPhone ? `call/text us at ${businessPhone}` : "contact us"}.`,
    "",
    `We look forward to seeing you!`,
    "",
    `Warm regards,`,
    businessName,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const htmlBody = `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #2c2c2c;">
      <h2 style="color: #5c4a3a; border-bottom: 1px solid #e8e0d5; padding-bottom: 12px;">
        Appointment Confirmed ✓
      </h2>
      <p>Hi <strong>${clientName}</strong>,</p>
      <p>Your appointment has been confirmed. Here are the details:</p>
      <table style="width:100%; border-collapse: collapse; margin: 16px 0; background: #faf8f5; border-radius: 8px;">
        <tr><td style="padding: 10px 16px; font-weight: bold; width: 40%;">Service</td><td style="padding: 10px 16px;">${serviceType}</td></tr>
        <tr style="background:#f3ede6"><td style="padding: 10px 16px; font-weight: bold;">Date</td><td style="padding: 10px 16px;">${dateStr}</td></tr>
        <tr><td style="padding: 10px 16px; font-weight: bold;">Time</td><td style="padding: 10px 16px;">${timeStr} – ${endTimeStr} (${durationMinutes} min)</td></tr>
        ${price != null ? `<tr style="background:#f3ede6"><td style="padding: 10px 16px; font-weight: bold;">Price</td><td style="padding: 10px 16px;">$${price.toFixed(2)}</td></tr>` : ""}
      </table>
      <p style="font-size: 0.9em; color: #7a6a5a;">
        <strong>Cancellation policy:</strong> ${policy} To reschedule or cancel,
        reply to this email${businessPhone ? ` or contact us at ${businessPhone}` : ""}.
      </p>
      <p>We look forward to seeing you!</p>
      <p style="color: #5c4a3a; font-style: italic;">Warm regards,<br/><strong>${businessName}</strong></p>
    </div>
  `;

  return { subject, body, htmlBody };
}

export function buildReminderEmail(
  clientName: string,
  serviceType: string,
  startTime: Date,
  durationMinutes: number,
  businessName: string,
  businessPhone: string | null,
  cancellationPolicy?: string
): { subject: string; body: string; htmlBody: string } {
  const policy = cancellationPolicy?.trim() || "24-hour cancellation notice required.";
  const dateStr = formatCentralDate(startTime);
  const timeStr = formatCentralTime(startTime);

  const subject = `Reminder: Your ${serviceType} appointment is tomorrow`;

  const body = [
    `Hi ${clientName},`,
    "",
    `This is a friendly reminder that your ${serviceType} appointment is tomorrow, ${dateStr} at ${timeStr} (${durationMinutes} min).`,
    "",
    `If you need to cancel, please let us know as soon as possible. ${policy}`,
    "",
    `See you tomorrow!`,
    "",
    `Warm regards,`,
    businessName,
  ].join("\n");

  const htmlBody = `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #2c2c2c;">
      <h2 style="color: #5c4a3a; border-bottom: 1px solid #e8e0d5; padding-bottom: 12px;">
        Appointment Reminder 💆
      </h2>
      <p>Hi <strong>${clientName}</strong>,</p>
      <p>
        This is a friendly reminder that your <strong>${serviceType}</strong> appointment is 
        <strong>tomorrow, ${dateStr} at ${timeStr}</strong> (${durationMinutes} min).
      </p>
      <p style="font-size: 0.9em; color: #7a6a5a;">
        If you need to cancel, please let us know as soon as possible. ${policy}
        ${businessPhone ? ` Call/text ${businessPhone}.` : ""}
      </p>
      <p>See you tomorrow!</p>
      <p style="color: #5c4a3a; font-style: italic;">Warm regards,<br/><strong>${businessName}</strong></p>
    </div>
  `;

  return { subject, body, htmlBody };
}
