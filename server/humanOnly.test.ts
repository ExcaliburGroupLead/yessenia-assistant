/** A "human only" client's messages never reach the model or the AI booking path. */
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
  owner: vi.fn(),
  llm: vi.fn(),
  client: vi.fn(),
  notification: vi.fn(),
  action: vi.fn(),
}));
vi.mock("./db", async importOriginal => {
  const actual = await importOriginal<typeof import("./db")>();
  return {
    ...actual,
    createMessage: mocks.insert,
    updateMessage: mocks.update,
    appendClientMessage: vi.fn(),
    createAuditLog: mocks.audit,
    createNotification: mocks.notification,
    getDb: () => {
      throw new Error("not used");
    },
    getBusinessSettings: async () => ({ agentMode: "auto" }),
    getClientById: mocks.client,
    getClientThread: async () => [],
  };
});
vi.mock("./_core/notification", () => ({ notifyOwner: mocks.owner }));
vi.mock("./integrations/twilio", () => ({
  isTwilioConfigured: () => false,
  sendSms: vi.fn(),
}));
vi.mock("./aiAgent", () => ({
  getEffectiveAgentMode: () => "auto",
  processMessage: mocks.llm,
  resolveAction: mocks.action,
  buildClientSummary: () => "",
  buildSystemInfo: () => ({}),
}));
import { ingestAndProcess } from "./webhooks";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.insert.mockResolvedValue([{ insertId: 55 }, undefined]);
  mocks.owner.mockResolvedValue(true);
  mocks.llm.mockRejectedValue(new Error("model must not be called"));
  mocks.action.mockReturnValue("hand_off");
  mocks.notification.mockResolvedValue(undefined);
});

it("routes a human-only client's message to the owner without calling the model", async () => {
  mocks.client.mockResolvedValue({
    id: 7,
    name: "Synthetic client",
    humanOnly: true,
    healthNotes: "synthetic health detail",
  });
  await ingestAndProcess({ clientId: 7, body: "Synthetic question", channel: "email" });
  expect(mocks.llm).not.toHaveBeenCalled();
  const patches = mocks.update.mock.calls.filter(([id]) => id === 55).map(([, p]) => p);
  expect(patches.at(-1)).toMatchObject({ status: "pending_review", action: "hand_off" });
  expect(mocks.audit).toHaveBeenCalledWith(
    expect.objectContaining({ chosenAction: "hand_off", reasoning: expect.stringContaining("human only") })
  );
});

it("records a dashboard alert when the AI replies but flags the message for Yessenia", async () => {
  mocks.client.mockResolvedValue({ id: 7, name: "Synthetic client", humanOnly: false, noShowCount: 0, rescheduleCount: 0, isFlagged: false, status: "active" });
  mocks.llm.mockResolvedValue({
    action: "hand_off",
    confidence: 0.7,
    intent: "other",
    draft_reply_to_client: "Yessenia will follow up with you personally.",
    draft_reply_to_yessenia: "Client mentions an injury.",
    reasoning: "injury",
    calendar_action: "none",
  });
  mocks.action.mockReturnValue("auto");
  await ingestAndProcess({ clientId: 7, body: "Synthetic injury question", channel: "email" });
  expect(mocks.llm).toHaveBeenCalled();
  expect(mocks.notification).toHaveBeenCalledWith(
    expect.objectContaining({ type: "hand_off_alert", recipient: "yessenia", messageId: 55 })
  );
});
