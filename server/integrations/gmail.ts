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

import { google, type gmail_v1 } from "googleapis";
import {
  formatCentralDate,
  formatCentralDateLong,
  formatCentralTime,
} from "../_core/time";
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
export function getGmailAuthUrl(origin: string, state: string): string {
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(state))
    throw new Error("Invalid OAuth state");
  const redirectUri = `${origin}/api/oauth/google/callback`;
  const oauth2Client = createOAuth2Client(redirectUri);

  return oauth2Client.generateAuthUrl({
    state,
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

  try {
    const { tokens } = await oauth2Client.getToken(code);
    if (!tokens.refresh_token || !tokens.access_token)
      throw new Error("Missing tokens");
    oauth2Client.setCredentials(tokens);
    const profile = await google
      .gmail({ version: "v1", auth: oauth2Client })
      .users.getProfile({ userId: "me" });
    const email = validMailbox(profile.data.emailAddress);
    return {
      refreshToken: tokens.refresh_token,
      accessToken: tokens.access_token,
      email,
    };
  } catch {
    // Token/provider failures can contain credentials; expose a fixed code only.
    throw new Error("GOOGLE_TOKEN_EXCHANGE_FAILED");
  }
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
  body: string; // Plain text body
  htmlBody?: string; // Optional HTML body
  threadId?: string; // Reply to an existing Gmail thread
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
export async function sendEmail(
  opts: SendEmailOptions
): Promise<SendEmailResult> {
  // Header data must never inject extra RFC2822 recipients/headers, even in mocks.
  if (
    typeof opts.to !== "string" ||
    typeof opts.subject !== "string" ||
    /[\r\n\0]/.test(opts.to + opts.subject) ||
    opts.to.length > 320 ||
    opts.subject.length > 998
  ) {
    return { success: false, error: "INVALID_EMAIL_HEADERS" };
  }
  if (isMessagingMocked()) {
    const id = mockSend(
      "email",
      opts.to,
      `Subject: ${opts.subject}\n\n${opts.body}`
    );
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
      mimeLines.push(
        `Content-Type: multipart/alternative; boundary="${boundary}"`
      );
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

    console.log("[Gmail] Email delivery accepted");
    return {
      success: true,
      messageId: res.data.id ?? undefined,
      threadId: res.data.threadId ?? undefined,
    };
  } catch (err: unknown) {
    console.error("[Gmail] Email delivery failed");
    return { success: false, error: "GMAIL_SEND_FAILED" };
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
  if (
    !/^projects\/[A-Za-z0-9._:-]+\/topics\/[A-Za-z][A-Za-z0-9._~+%-]{2,254}$/.test(
      topicName
    )
  ) {
    throw new Error("INVALID_GMAIL_TOPIC");
  }
  try {
    const gmail = createGmailClient(refreshToken);
    const res = await gmail.users.watch({
      userId: "me",
      requestBody: {
        topicName,
        labelIds: ["INBOX"],
        labelFilterBehavior: "INCLUDE",
      },
    });
    const historyId = validHistoryId(res.data.historyId);
    const expiration = res.data.expiration;
    if (
      typeof expiration !== "string" ||
      !/^[0-9]{1,16}$/.test(expiration) ||
      !Number.isFinite(new Date(Number(expiration)).getTime()) ||
      Number(expiration) <= Date.now()
    )
      throw new Error("Invalid watch expiry");
    return { historyId, expiration };
  } catch {
    throw new Error("GMAIL_WATCH_FAILED");
  }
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
  if (
    typeof pubsubData !== "string" ||
    pubsubData.length > 4096 ||
    !pubsubData.length ||
    !/^[A-Za-z0-9+/_-]+={0,2}$/.test(pubsubData) ||
    pubsubData.length % 4 === 1
  ) {
    throw new Error("INVALID_GMAIL_PUSH");
  }
  try {
    const decoded = JSON.parse(
      Buffer.from(pubsubData, "base64").toString("utf8")
    );
    return {
      emailAddress: validMailbox(decoded?.emailAddress),
      historyId: validHistoryId(decoded?.historyId),
    };
  } catch {
    throw new Error("INVALID_GMAIL_PUSH");
  }
}

export interface InboundEmail {
  messageId: string;
  threadId: string;
  from: string;
  fromEmail: string;
  subject: string;
  body: string;
  date: Date;
}
export type GmailHistoryErrorCode =
  | "HISTORY_EXPIRED"
  | "HISTORY_FETCH_FAILED"
  | "INVALID_HISTORY_RESPONSE";
export class GmailHistoryError extends Error {
  constructor(public readonly code: GmailHistoryErrorCode) {
    super(code);
    this.name = "GmailHistoryError";
  }
}
export function validHistoryId(value: unknown): string {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,39}$/.test(value))
    throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
  return value;
}
function validMailbox(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(value)
  )
    throw new Error("INVALID_MAILBOX");
  return value.toLowerCase();
}
function validMessageId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value))
    throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
  return value;
}
function textBody(root: gmail_v1.Schema$MessagePart | undefined): string {
  let nodes = 0,
    bytes = 0;
  const walk = (
    part: gmail_v1.Schema$MessagePart | undefined,
    depth: number
  ): string[] => {
    if (!part) return [];
    if (++nodes > 200 || depth > 20)
      throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    if (part.filename) return []; // Do not ingest attachments as instructions.
    const output: string[] = [];
    if (part.mimeType === "text/plain" && part.body?.data) {
      if (part.body.data.length > 1_400_000)
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      const decoded = Buffer.from(part.body.data, "base64");
      bytes += decoded.length;
      if (bytes > 1_000_000)
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      output.push(decoded.toString("utf8"));
    }
    if (part.parts != null && !Array.isArray(part.parts))
      throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    for (const child of part.parts ?? [])
      output.push(...walk(child, depth + 1));
    return output;
  };
  return walk(root, 0).join("\n").trim();
}

// Only fetch a body for a matching inbound booking conversation.
// Ordinary mail, automated replies and lists never enter the booking agent.
function bookingEnvelope(msg: gmail_v1.Schema$Message, mailbox: string) {
  const labels = msg.labelIds;
  const headers = msg.payload?.headers;
  if (!Array.isArray(labels) || !Array.isArray(headers))
    throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
  if (
    !labels.includes("INBOX") ||
    labels.some(l => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(l))
  )
    return false;
  const get = (key: string) =>
    headers.find(h => h.name?.toLowerCase() === key)?.value?.trim() ?? "";
  if (
    (get("auto-submitted") && get("auto-submitted").toLowerCase() !== "no") ||
    get("list-id") ||
    get("precedence") ||
    /mailer-daemon|no-?reply|postmaster/i.test(get("from"))
  )
    return false;
  if (!get("from") || get("from").toLowerCase().includes(mailbox.toLowerCase()))
    return false;
  return /^(?:re:\s*)*(?:session request|appointment request|booking request|book a session|massage booking)$/i.test(
    get("subject")
  );
}

/** Fetch all pages from the persisted cursor, not the incoming push watermark.
 * Return a cursor only after every referenced message has been safely retrieved.
 * Expired history requires explicit resync; errors never become empty success. */
export async function fetchGmailHistory(
  refreshToken: string,
  startHistoryId: string,
  bookingMailbox?: string
): Promise<{ messages: InboundEmail[]; historyId: string }> {
  validHistoryId(startHistoryId);
  const gmail = createGmailClient(refreshToken);
  const ids = new Set<string>(),
    pages = new Set<string>();
  let pageToken: string | undefined,
    historyId = startHistoryId;
  do {
    let response;
    try {
      response = await gmail.users.history.list({
        userId: "me",
        startHistoryId,
        historyTypes: ["messageAdded"],
        labelId: "INBOX",
        maxResults: 500,
        pageToken,
      });
    } catch (error) {
      const status =
        (error as { code?: unknown; response?: { status?: unknown } })?.response
          ?.status ?? (error as { code?: unknown })?.code;
      throw new GmailHistoryError(
        Number(status) === 404 ? "HISTORY_EXPIRED" : "HISTORY_FETCH_FAILED"
      );
    }
    const data = response.data;
    const pageHistoryId = validHistoryId(data?.historyId);
    if (BigInt(pageHistoryId) < BigInt(historyId))
      throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    historyId = pageHistoryId;
    if (
      BigInt(historyId) < BigInt(startHistoryId) ||
      (data.history != null && !Array.isArray(data.history))
    )
      throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    for (const history of data.history ?? []) {
      if (
        !history ||
        BigInt(validHistoryId(history.id)) > BigInt(historyId) ||
        (history.messagesAdded != null && !Array.isArray(history.messagesAdded))
      )
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      for (const added of history.messagesAdded ?? [])
        ids.add(validMessageId(added.message?.id));
      if (ids.size > 5000)
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    }
    const next = data.nextPageToken;
    if (
      next != null &&
      (typeof next !== "string" ||
        !next ||
        next.length > 4096 ||
        pages.has(next) ||
        pages.size >= 100)
    )
      throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    pageToken = next ?? undefined;
    if (pageToken) pages.add(pageToken);
  } while (pageToken);
  const messages: InboundEmail[] = [];
  for (const id of Array.from(ids)) {
    let msg;
    try {
      if (bookingMailbox) {
        const metadata = (
          await gmail.users.messages.get({
            userId: "me",
            id,
            format: "metadata",
            metadataHeaders: [
              "From",
              "Subject",
              "Auto-Submitted",
              "List-Id",
              "Precedence",
            ],
          })
        ).data;
        if (validMessageId(metadata.id) !== id)
          throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
        if (!bookingEnvelope(metadata, bookingMailbox)) continue;
      }
      msg = (
        await gmail.users.messages.get({ userId: "me", id, format: "full" })
      ).data;
    } catch {
      throw new GmailHistoryError("HISTORY_FETCH_FAILED");
    }
    try {
      if (validMessageId(msg.id) !== id)
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      if (!Array.isArray(msg.labelIds))
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      if (bookingMailbox && !bookingEnvelope(msg, bookingMailbox)) continue;
      if (msg.labelIds.includes("SENT") || msg.labelIds.includes("DRAFT"))
        continue;
      const headers = msg.payload?.headers ?? [];
      if (!Array.isArray(headers))
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      const header = (key: string) => {
        const value =
          headers.find(h => h.name?.toLowerCase() === key.toLowerCase())
            ?.value ?? "";
        if (
          typeof value !== "string" ||
          value.length > 10000 ||
          /[\r\n\0]/.test(value)
        )
          throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
        return value;
      };
      const from = header("From");
      const fromEmail = validMailbox(
        (from.match(/^[^<>]*<([^<>]+)>$/) ?? [])[1] ?? from
      );
      const timestamp = msg.internalDate;
      if (typeof timestamp !== "string" || !/^[0-9]{1,16}$/.test(timestamp))
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      const date = new Date(Number(timestamp));
      if (!Number.isFinite(date.getTime()))
        throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
      messages.push({
        messageId: id,
        threadId: validMessageId(msg.threadId),
        from,
        fromEmail,
        subject: header("Subject"),
        body: textBody(msg.payload),
        date,
      });
    } catch {
      throw new GmailHistoryError("INVALID_HISTORY_RESPONSE");
    }
  }
  return { messages, historyId };
}

/** Compatibility wrapper: callers must not interpret failure as no new messages. */
export async function fetchNewMessages(
  refreshToken: string,
  startHistoryId: string
): Promise<InboundEmail[]> {
  return (await fetchGmailHistory(refreshToken, startHistoryId)).messages;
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
  cancellationPolicy?: string,
  confirmationState: "confirmed" | "saved" = "confirmed"
): { subject: string; body: string; htmlBody: string } {
  const policy =
    cancellationPolicy?.trim() || "24-hour cancellation notice required.";
  const dateStr = formatCentralDateLong(startTime);
  const timeStr = formatCentralTime(startTime);
  const endTime = new Date(startTime.getTime() + durationMinutes * 60000);
  const endTimeStr = formatCentralTime(endTime);

  const title =
    confirmationState === "confirmed"
      ? "Appointment Confirmed"
      : "Booking Saved";
  const statusText =
    confirmationState === "confirmed"
      ? "Your appointment has been confirmed."
      : "Your booking is saved. Check your account for any remaining forms or payment steps.";
  const subject = `${title} — ${serviceType} on ${dateStr}`;

  const body = [
    `Hi ${clientName},`,
    "",
    `${statusText} Here are the details:`,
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
    .filter(l => l !== null)
    .join("\n");

  const htmlBody = `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #2c2c2c;">
      <h2 style="color: #5c4a3a; border-bottom: 1px solid #e8e0d5; padding-bottom: 12px;">
        ${title}
      </h2>
      <p>Hi <strong>${clientName}</strong>,</p>
      <p>${statusText} Here are the details:</p>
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
  const policy =
    cancellationPolicy?.trim() || "24-hour cancellation notice required.";
  const dateStr = formatCentralDate(startTime);
  const timeStr = formatCentralTime(startTime);

  const subject = `Reminder: Your ${serviceType} appointment: ${dateStr} at ${timeStr}`;

  const body = [
    `Hi ${clientName},`,
    "",
    `This is a friendly reminder that your ${serviceType} appointment is on ${dateStr} at ${timeStr} (${durationMinutes} min).`,
    "",
    `If you need to cancel, please let us know as soon as possible. ${policy}`,
    "",
    `See you then!`,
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
        This is a friendly reminder that your <strong>${serviceType}</strong> appointment is on
        <strong>${dateStr} at ${timeStr}</strong> (${durationMinutes} min).
      </p>
      <p style="font-size: 0.9em; color: #7a6a5a;">
        If you need to cancel, please let us know as soon as possible. ${policy}
        ${businessPhone ? ` Call/text ${businessPhone}.` : ""}
      </p>
      <p>See you then!</p>
      <p style="color: #5c4a3a; font-style: italic;">Warm regards,<br/><strong>${businessName}</strong></p>
    </div>
  `;

  return { subject, body, htmlBody };
}
