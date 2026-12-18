import { afterEach, expect, it, vi } from "vitest";
import { automaticMessagesEnabled } from "./automation";
import { getEffectiveAgentMode } from "./aiAgent";
import {
  alertOwnerSms,
  maybeSendDailyDigest,
  sendAppointmentChangeNotice,
  sendAppointmentConfirmation,
  sendPendingReminders,
  sendRebookReminders,
} from "./webhooks";
import { sendDueCampaigns } from "./campaigns";
import { notifyWaitlistForFreedSlot } from "./waitlist";
import { notifyOwner } from "./_core/notification";

const read = vi.hoisted(() =>
  vi.fn(() => {
    throw Error("unexpected delivery lookup");
  })
);
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  listDueCampaigns: read,
  listWaitingForDate: read,
  getAppointmentById: read,
  getBusinessSettings: read,
  listAppointments: read,
  listClients: read,
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([undefined, "false", "1", "TRUE", " true "])(
  "launch holds all automatic jobs before reading recipients or claiming messages (%s)",
  async value => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", value);
    vi.stubEnv("AGENT_MODE_OVERRIDE", "auto");
    vi.stubEnv("MESSAGING_MOCK", "1");
    expect(automaticMessagesEnabled()).toBe(false);
    expect(getEffectiveAgentMode("auto")).toBe("paused");
    expect(getEffectiveAgentMode("handoff_all")).toBe("paused");
    await sendAppointmentConfirmation(1);
    await sendAppointmentChangeNotice(1, "rescheduled");
    await sendAppointmentChangeNotice(1, "cancelled");
    await alertOwnerSms("Contact the studio");
    expect(await notifyOwner({ title: "test", content: "test" })).toBe(false);
    await sendPendingReminders();
    expect(await sendRebookReminders()).toBe(0);
    expect(await maybeSendDailyDigest()).toBe(false);
    await sendDueCampaigns();
    expect(await notifyWaitlistForFreedSlot({ startTime: new Date() })).toBe(0);
    expect(read).not.toHaveBeenCalled();
  }
);

it("requires an explicit opt-in and never enables automation in the review profile", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "true");
  expect(automaticMessagesEnabled()).toBe(true);
  vi.stubEnv("REVIEW_PROFILE", "isolated-synthetic");
  expect(automaticMessagesEnabled()).toBe(false);
});
