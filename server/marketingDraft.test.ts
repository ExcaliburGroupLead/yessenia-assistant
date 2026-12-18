import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./_core/llm", () => ({ invokeLLM: vi.fn() }));
import { invokeLLM } from "./_core/llm";
import { router } from "./_core/trpc";
import { draftMarketingText } from "./marketingDraft";
const api = router({ draftText: draftMarketingText });
const input = { goal: "booking_invitation" as const, tone: "warm" as const };
const caller = (role?: string) => api.createCaller({ user: role ? { id: 1, role, email: "private@example.test" } : null } as any);
const reply = (content: unknown) => ({ choices: [{ message: { content } }] } as any);
beforeEach(() => vi.resetAllMocks());
describe("owner promotional writing assistant", () => {
  it.each([undefined, "user"])("rejects role %s before invoking provider", async role => {
    await expect(caller(role).draftText(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it("returns unsaved text and sends only curated inputs, no identity or customer data", async () => {
    vi.mocked(invokeLLM).mockResolvedValue(reply("  A synthetic promotional draft.  "));
    expect(await caller("admin").draftText(input)).toEqual({ text: "A synthetic promotional draft." });
    const request = vi.mocked(invokeLLM).mock.calls[0][0];
    expect(request.messages[1]).toEqual({ role: "user", content: JSON.stringify(input) });
    expect(JSON.stringify(request)).not.toContain("private@example.test");
    expect(request.tools).toBeUndefined();
  });
  it("rejects free-text/customer fields and unsupported enum values", async () => {
    await expect(caller("admin").draftText({ ...input, customer: "private" } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller("admin").draftText({ ...input, goal: "send_now" } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(invokeLLM).not.toHaveBeenCalled();
  });
  it("sanitizes provider failures including missing configuration", async () => {
    vi.mocked(invokeLLM).mockRejectedValue(new Error("secret-provider-key private payload"));
    await expect(caller("admin").draftText(input)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "AI drafting is unavailable right now. You can still write your campaign manually." });
  });
  it.each(["", "x".repeat(481), [{ type: "text", text: "unexpected multipart" }], "bad\u0000text"])("rejects unusable provider output %#", async content => {
    vi.mocked(invokeLLM).mockResolvedValue(reply(content));
    await expect(caller("admin").draftText(input)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
