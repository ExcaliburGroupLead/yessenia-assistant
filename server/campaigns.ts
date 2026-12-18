import { automaticMessagesEnabled } from "./automation";
/**
 * Marketing campaign delivery: mass SMS (with optional MMS flyer) and email.
 *
 * Consent is stricter here than for transactional messages — marketing texts
 * only go to clients who opted into marketing for this number and haven't
 * opted out or been blocked. Email goes to any client with an address whose
 * channel allows it.
 */
import { normalizePhone } from "./phone";
import type { Campaign, Client } from "../drizzle/schema";
import {
  canSendSmsTo,
  claimCampaign,
  getBusinessSettings,
  getCampaignById,
  getClientById,
  listClients,
  listDueCampaigns,
  updateCampaign,
} from "./db";
import { sendSms } from "./integrations/twilio";

function getPublicBaseUrl(): string | null {
  const explicit = process.env.PUBLIC_BASE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN;
  return railway ? `https://${railway}` : null;
}

/** Site-relative /api/media URLs need to be absolute for Twilio and email clients. */
function absoluteMediaUrl(imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  const base = getPublicBaseUrl();
  return base
    ? `${base}${imageUrl.startsWith("/") ? "" : "/"}${imageUrl}`
    : null;
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type Audience = {
  channel: Campaign["channel"];
  audienceFilter?: Campaign["audienceFilter"];
};
function marketingPhone(client: Client, campaign: Audience) {
  if (
    campaign.channel === "email" ||
    client.channel === "email" ||
    !client.smsConsent ||
    !client.marketingSmsAt ||
    !canSendSmsTo(client)
  )
    return null;
  const phone = normalizePhone(client.phone);
  return phone && phone === client.marketingSmsPhone ? phone : null;
}

function marketingEmail(client: Client, campaign: Audience) {
  return campaign.channel !== "sms" &&
    client.channel !== "sms" &&
    client.status !== "blocked"
    ? client.email
    : null;
}

function matches(client: Client, campaign: Audience) {
  const status = campaign.audienceFilter?.status;
  return !status?.length || status.includes(client.status);
}

// Estimate people, not channel submissions. A client eligible for both counts once.
export function campaignAudience(all: Client[], campaign: Audience) {
  return all.filter(
    client =>
      matches(client, campaign) &&
      (marketingPhone(client, campaign) || marketingEmail(client, campaign))
  );
}

export type CampaignSendResult = {
  ok: boolean;
  smsSent: number;
  emailSent: number;
  skipped: number;
  error?: string;
};

export async function sendCampaignNow(
  campaignId: number
): Promise<CampaignSendResult> {
  if (!(await claimCampaign(campaignId))) {
    return {
      ok: false,
      smsSent: 0,
      emailSent: 0,
      skipped: 0,
      error: "Campaign is no longer available to send",
    };
  }

  const campaign = await getCampaignById(campaignId);
  if (!campaign)
    return {
      ok: false,
      smsSent: 0,
      emailSent: 0,
      skipped: 0,
      error: "Campaign not found",
    };
  const settings = await getBusinessSettings();
  const businessName = settings?.businessName ?? "Yessie's Bodywork";
  const audience = campaignAudience(await listClients(), campaign);
  const mediaUrl = absoluteMediaUrl(campaign.imageUrl ?? null);

  let smsSent = 0;
  let emailSent = 0;
  let skipped = 0;

  for (const client of audience) {
    let reached = false;

    const phone = marketingPhone(client, campaign);
    if (phone) {
      // Other recipients may have taken time. Recheck opt-outs, status and
      // destination immediately before handing this text to the adapter.
      const latest = await getClientById(client.id);
      if (
        latest &&
        matches(latest, campaign) &&
        marketingPhone(latest, campaign) === phone
      ) {
        const body = `${campaign.body}\n— ${businessName}. Reply STOP to opt out.`;
        const result = await sendSms(
          phone,
          body,
          mediaUrl ? { mediaUrl } : undefined
        ).catch(() => ({ success: false }));
        if (result.success) {
          smsSent++;
          reached = true;
        }
      }
    }
    const email = marketingEmail(client, campaign);
    if (email) {
      try {
        const { isResendConfigured, sendResendEmail } = await import(
          "./integrations/resend"
        );
        if (isResendConfigured()) {
          const html =
            (mediaUrl
              ? `<p><img src="${escapeHtml(mediaUrl)}" alt="" style="max-width:100%;border-radius:12px" /></p>`
              : "") +
            `<p style="white-space:pre-wrap">${escapeHtml(campaign.body)}</p>` +
            `<p style="color:#888;font-size:12px">— ${escapeHtml(businessName)}</p>`;
          const result = await sendResendEmail({
            to: email,
            subject: campaign.subject || campaign.name,
            text: campaign.body,
            html,
          });
          if (result.success) {
            emailSent++;
            reached = true;
          }
        }
      } catch (err) {
        console.warn("[Campaigns] email send failed:", err);
      }
    }

    if (!reached) skipped++;
  }

  await updateCampaign(campaignId, {
    status: "sent",
    sentAt: new Date(),
    sentCount: smsSent + emailSent,
    audienceCount: audience.length,
  });

  console.log(
    `[Campaigns] #${campaign.id} finished — sms=${smsSent} email=${emailSent} skipped=${skipped}${mediaUrl ? " (with media)" : ""}`
  );
  return { ok: true, smsSent, emailSent, skipped };
}

/** Hourly scheduler hook: deliver campaigns whose scheduled time has arrived. */
export async function sendDueCampaigns(): Promise<void> {
  if (!automaticMessagesEnabled()) return;
  const due = await listDueCampaigns();
  for (const c of due) {
    try {
      await sendCampaignNow(c.id);
    } catch (err) {
      console.error(`[Campaigns] scheduled send failed for #${c.id}:`, err);
    }
  }
}
