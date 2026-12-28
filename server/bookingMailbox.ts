import { automaticMessagesEnabled } from "./automation";
import { getBusinessSettings } from "./db";
import * as store from "./gmailState";
import {
  createGmailClient,
  fetchGmailHistory,
  validHistoryId,
} from "./integrations/gmail";

export function configuredBookingMailbox() {
  return process.env.GMAIL_BOOKING_MAILBOX?.trim().toLowerCase() || null;
}

export function mailboxMode(
  state: Awaited<ReturnType<typeof store.getGmailSyncStatus>>
) {
  if (
    !state?.mailbox ||
    !configuredBookingMailbox() ||
    state.mailbox !== configuredBookingMailbox()
  )
    return "unconfigured" as const;
  if (!automaticMessagesEnabled()) return "off" as const;
  if (state.watchExpiresAt) return "push" as const;
  if (state.status === "ready" && state.historyId) return "polling" as const;
  if (state.historyId || state.status === "inactive")
    return "reconcile" as const;
  return "start" as const;
}

// Only the signed-in owner can establish a new, future-only baseline.
// An expired cursor must never be silently replaced by today's watermark.
export async function startBookingMailbox(
  expectedMailbox: string,
  profile = async (token: string) =>
    (await createGmailClient(token).users.getProfile({ userId: "me" })).data
) {
  const current = await store.getGmailSyncStatus();
  if (
    !current ||
    current.mailbox !== expectedMailbox ||
    mailboxMode(current) !== "start"
  )
    throw Error("MAILBOX_NOT_READY");
  const token = (await getBusinessSettings())?.googleRefreshToken;
  if (!token) throw Error("MAILBOX_NOT_READY");
  const identity = await profile(token);
  if (identity.emailAddress?.toLowerCase() !== current.mailbox)
    throw Error("MAILBOX_MISMATCH");
  await store.beginBookingPoll(
    current.generation,
    expectedMailbox,
    validHistoryId(identity.historyId)
  );
}

type Processor = Parameters<typeof store.drainGmailInbox>[0];
export async function pollBookingMailbox(
  processEmail: Processor,
  fetchHistory = fetchGmailHistory
) {
  const mailbox = configuredBookingMailbox();
  if (!automaticMessagesEnabled() || !mailbox) return false;
  const state = await store.getGmailSyncStatus();
  if (mailboxMode(state) !== "polling") return false;
  const claim = await store.claimGmailSync(mailbox);
  try {
    if (state?.generation !== claim.generation || claim.watchExpiresAt)
      throw Error("CONNECTION_CHANGED");
    const batch = await fetchHistory(
      claim.refreshToken,
      claim.historyId,
      mailbox
    );
    await store.commitGmailHistory(claim, batch);
  } catch (error) {
    await store.releaseGmailSync(
      claim.lease,
      (error as { code?: string }).code === "HISTORY_EXPIRED"
    );
    throw error;
  }
  // The committed cursor and inbox survive restarts and provider redelivery.
  await store.drainGmailInbox(processEmail);
  return true;
}
