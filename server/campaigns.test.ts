import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Client } from "../drizzle/schema";
import { campaignAudience, sendCampaignNow } from "./campaigns";

const mocks = vi.hoisted(() => ({
  getClientById: vi.fn(),
  sendSms: vi.fn(),
  listClients: vi.fn(),
  updateCampaign: vi.fn(),
}));
vi.mock("./db", () => ({
  ...mocks,
  canSendSmsTo: (c: Client) => c.status !== "blocked" && !c.smsOptOutAt,
  claimCampaign: async () => true,
  getCampaignById: async () => ({ id: 1, channel: "sms", body: "Test" }),
  getBusinessSettings: async () => ({ businessName: "Synthetic practice" }),
}));
vi.mock("./integrations/twilio", () => ({ sendSms: mocks.sendSms }));
const opted = {
  id: 1,
  status: "active",
  phone: "(713) 555-0113",
  email: "qa@example.test",
  channel: "both",
  smsConsent: true,
  marketingSmsPhone: "+17135550113",
  marketingSmsAt: new Date(),
  smsOptOutAt: null,
} as Client;
describe("SMS marketing permissions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.listClients.mockResolvedValue([opted]);
  });
  it("estimates people once even when both channels are eligible", () => {
    expect(campaignAudience([opted], { channel: "both" })).toEqual([opted]);
    expect(
      campaignAudience([opted], {
        channel: "sms",
        audienceFilter: { status: ["vip"] },
      })
    ).toEqual([]);
    expect(
      campaignAudience([{ ...opted, marketingSmsAt: null }], {
        channel: "both",
      })
    ).toHaveLength(1);
  });
  it.each([
    { status: "blocked" },
    { phone: "+17135550114" },
    { marketingSmsAt: null },
    { marketingSmsPhone: null },
    { smsConsent: false },
    { smsOptOutAt: new Date() },
    { channel: "email" },
  ])("skips changes after the estimate %j", async change => {
    const latest = { ...opted, ...change } as Client;
    expect(campaignAudience([latest], { channel: "sms" })).toEqual([]);
    mocks.getClientById.mockResolvedValue(latest);
    expect(await sendCampaignNow(1)).toMatchObject({ smsSent: 0, skipped: 1 });
    expect(mocks.sendSms).not.toHaveBeenCalled();
  });
  it("counts provider acceptance only, without a second attempt after an uncertain result", async () => {
    mocks.getClientById.mockResolvedValue(opted);
    mocks.sendSms.mockRejectedValue(new Error("unknown"));
    expect(await sendCampaignNow(1)).toMatchObject({ smsSent: 0, skipped: 1 });
    expect(mocks.sendSms).toHaveBeenCalledTimes(1);
    expect(mocks.updateCampaign).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ sentCount: 0 })
    );
  });
});
