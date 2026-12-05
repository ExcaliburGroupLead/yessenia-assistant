/** Concurrent mailbox ingestion must keep each insert's identity through processing. */
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  append: vi.fn(),
  audit: vi.fn(),
  notification: vi.fn(),
  db: vi.fn(),
  owner: vi.fn(),
  sms: vi.fn(),
  llm: vi.fn(),
}));
vi.mock("./db", async importOriginal => {
  const actual = await importOriginal<typeof import("./db")>();
  return {
    ...actual,
    createMessage: mocks.insert,
    updateMessage: mocks.update,
    appendClientMessage: mocks.append,
    createAuditLog: mocks.audit,
    createNotification: mocks.notification,
    getDb: mocks.db,
    getBusinessSettings: async () => ({
      agentMode: "paused",
      phone: "+17135550199",
    }),
    getClientById: async () => ({ id: 7, name: "Synthetic shared client" }),
  };
});
vi.mock("./_core/notification", () => ({ notifyOwner: mocks.owner }));
vi.mock("./integrations/twilio", () => ({
  isTwilioConfigured: () => true,
  sendSms: mocks.sms,
}));
vi.mock("./aiAgent", () => ({
  getEffectiveAgentMode: () => "paused",
  processMessage: mocks.llm,
}));
import { ingestAndProcess } from "./webhooks";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.mockImplementation(() => {
    throw new Error(
      "Ingestion must use its insert identity, never a latest-message query"
    );
  });
  mocks.sms.mockResolvedValue({ success: true, sid: "synthetic_sid" });
  mocks.owner.mockResolvedValue(true);
});

it("concurrent messages for one client update and audit their own inserted IDs", async () => {
  const ids: Record<string, number> = {
    "Synthetic message A": 101,
    "Synthetic message B": 202,
  };
  let inserted = 0;
  let release!: () => void;
  const bothInserted = new Promise<void>(resolve => {
    release = resolve;
  });
  mocks.insert.mockImplementation(async (input: { body: string }) => {
    const insertId = ids[input.body];
    inserted++;
    if (inserted === 2) release();
    await bothInserted;
    return [{ insertId }, undefined];
  });
  await Promise.all(
    Object.keys(ids).map(body =>
      ingestAndProcess({
        clientId: 7,
        body,
        channel: "email",
        emailThreadId: "synthetic_thread",
      })
    )
  );
  expect(mocks.insert).toHaveBeenCalledTimes(2);
  expect(mocks.db).not.toHaveBeenCalled();
  expect(mocks.llm).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledTimes(4);
  for (const [body, id] of Object.entries(ids)) {
    const updates = mocks.update.mock.calls.filter(
      ([messageId]) => messageId === id
    );
    expect(updates.map(([, patch]) => patch.status)).toEqual([
      "processing",
      "pending_review",
    ]);
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        input: body,
        messageId: id,
        chosenAction: "hand_off",
      })
    );
    const notices = mocks.notification.mock.calls
      .map(([notice]) => notice)
      .filter(notice => notice.body.includes(body));
    expect(notices).toHaveLength(2); // owner push plus mocked owner SMS
    expect(notices.map(notice => notice.messageId)).toEqual([id, id]);
  }
  expect(mocks.sms).toHaveBeenCalledTimes(2);
});
