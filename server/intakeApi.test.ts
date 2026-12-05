import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "./_core/context";
vi.mock("./intakeSubmission", () => ({ submitIntakeAtomically: vi.fn() }));
import { submitIntakeAtomically } from "./intakeSubmission";
import { appRouter } from "./routers";
const caller = appRouter.createCaller({ user: null, req: { headers: {} }, res: {} } as TrpcContext);
const input = { token: "synthetic", templateId: 2, responses: { signature: "QA Client" } };
beforeEach(() => { vi.resetAllMocks(); });
describe("public intake transaction boundary", () => {
  it("returns the committed receipt result for repeated requests", async () => {
    vi.mocked(submitIntakeAtomically).mockResolvedValue({ success: true, allCompleted: true });
    await expect(caller.intakePublic.submit(input)).resolves.toEqual({ success: true, allCompleted: true });
    await expect(caller.intakePublic.submit(input)).resolves.toEqual({ success: true, allCompleted: true });
    expect(submitIntakeAtomically).toHaveBeenCalledWith(input);
  });
  it("preserves actionable validation errors", async () => {
    vi.mocked(submitIntakeAtomically).mockRejectedValue(new TRPCError({ code: "BAD_REQUEST", message: "Signature is required." }));
    await expect(caller.intakePublic.submit(input)).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Signature is required." });
  });
  it("hides database details and tells callers how to retry safely", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(submitIntakeAtomically).mockRejectedValue(new Error("private database detail"));
    await expect(caller.intakePublic.submit(input)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR", message: expect.stringContaining("retries will not create a duplicate"),
    });
    expect(log).toHaveBeenCalledWith("[Intake] Transaction failed", { code: "unknown" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private database detail");
    log.mockRestore();
  });
});
