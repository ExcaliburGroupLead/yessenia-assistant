import { describe, expect, it, vi } from "vitest";
import { buildSystemInfo, offlineReply, processMessage } from "../aiAgent";
import { invokeLLM } from "../_core/llm";
import type { BusinessSettings } from "../../drizzle/schema";

vi.mock("../_core/llm", () => ({ invokeLLM: vi.fn() }));

const options = [
  { name: "Stretch — 60 Min", durationMinutes: 60, price: 95, description: "" },
  { name: "Stretch — 30 Min", durationMinutes: 30, price: 50, description: "" },
  { name: "Upgrade", durationMinutes: 15, price: 10, description: "" },
];
const info = buildSystemInfo({
  businessName: "Example",
  services: options,
} as BusinessSettings);

describe("Studio draft", () => {
  it("uses only the saved menu, groups durations, and never calls a model", () => {
    const example = offlineReply(info, true);
    expect(example).toContain("Example");
    expect(example).toContain("Stretch (from $50)");
    expect(example).not.toMatch(/Upgrade|95|book online/);
    expect(info.services[0].price).toBe(95);
    expect(offlineReply({ ...info, services: [] }, true)).not.toMatch(
      /offer|\$/
    );
    expect(invokeLLM).not.toHaveBeenCalled();
  });

  it("keeps ordinary fallback wording and order when the model fails", async () => {
    vi.mocked(invokeLLM).mockRejectedValueOnce(new Error("synthetic failure"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const reply = await processMessage({
        message: "Services?",
        senderType: "client",
        lastMessages: [],
        clientSummary: "",
        systemInfo: info,
      });
      expect(reply.draft_reply_to_client).toBe(
        "Hi! Thanks for texting Example. We offer Stretch (from $95), and more. You can book online anytime — or reply here with the service and day you're hoping for and we'll get you set up."
      );
      expect(reply.action).toBe("hand_off");
      expect(reply.notifications).toEqual([]);
    } finally {
      log.mockRestore();
    }
  });
});
