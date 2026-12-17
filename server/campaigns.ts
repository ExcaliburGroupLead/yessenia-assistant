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
  return base ? `${base}${imageUrl.startsWith("/") ? "" : "/"}${imageUrl}` : null;
}

function escapeHtml(text:string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function filterAudience(all: Client[], campaign: Campaign): Client[] {
  const f = campaign.audienceFilter;
  let audience = all;
  if (f?.status?.length) audience = audience.filter((c) => f.status!.includes(c.status));
  return audience;
}

export type CampaignSendResult = {
  ok: boolean;
  smsSent: number;
  emailSent: number;
  skipped: number;
  error?: string;
};

export async function sendCampaignNow(campaignId: number): Promise<CampaignSendResult> {
  const campaign = await getCampaignById(campaignId);
  if (!campaign) return { ok: false, smsSent: 0, emailSent: 0, skipped: 0, error: "Campaign not found" };
  if (!await claimCampaign(campaign.id)) {
    return { ok: false, smsSent: 0, emailSent: 0, skipped: 0, error: "Campaign is no longer available to send" };
  }

  const settings = await getBusinessSettings();
  const businessName = settings?.businessName ?? "Yessie's Bodywork";
  const audience = filterAudience(await listClients(), campaign);
  const mediaUrl = absoluteMediaUrl(campaign.imageUrl ?? null);

  let smsSent = 0;
  let emailSent = 0;
  let skipped = 0;

  for (const client of audience) {
    let reached = false;

    if (
      (campaign.channel === "sms" || campaign.channel === "both") &&
      client.phone &&
      client.smsConsent &&
      client.marketingSmsAt &&
      client.marketingSmsPhone === normalizePhone(client.phone) &&
      canSendSmsTo(client) &&
      (client.channel === "sms" || client.channel === "both")
    ) {
      const body = `${campaign.body}\n— ${businessName}. Reply STOP to opt out.`;
      const result = await sendSms(client.phone, body, mediaUrl ? { mediaUrl } : undefined);
      if (result.success) {
        smsSent++;
        reached = true;
      }
    }

    if (
      (campaign.channel === "email" || campaign.channel === "both") &&
      client.email &&
      client.status !== "blocked" &&
      (client.channel === "email" || client.channel === "both")
    ) {
      try {
        const { isResendConfigured, sendResendEmail } = await import("./integrations/resend");
        if (isResendConfigured()) {
          const html =
            (mediaUrl ? `<p><img src="${escapeHtml(mediaUrl)}" alt="" style="max-width:100%;border-radius:12px" /></p>` : "") +
            `<p style="white-space:pre-wrap">${escapeHtml(campaign.body)}</p>` +
            `<p style="color:#888;font-size:12px">— ${escapeHtml(businessName)}</p>`;
          const result = await sendResendEmail({
            to: client.email,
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
    `[Campaigns] "${campaign.name}" sent — sms=${smsSent} email=${emailSent} skipped=${skipped}${mediaUrl ? " (with media)" : ""}`,
  );
  return { ok: true, smsSent, emailSent, skipped };
}

/** Hourly scheduler hook: deliver campaigns whose scheduled time has arrived. */
export async function sendDueCampaigns(): Promise<void> {
  const due = await listDueCampaigns();
  for (const c of due) {
    try {
      await sendCampaignNow(c.id);
    } catch (err) {
      console.error(`[Campaigns] scheduled send failed for #${c.id}:`, err);
    }
  }
}
