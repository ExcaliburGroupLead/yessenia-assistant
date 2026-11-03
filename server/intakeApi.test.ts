import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { IntakeFormTemplate, IntakeToken } from "../drizzle/schema";

vi.mock("./db", async (importOriginal) => ({
  ...await importOriginal<typeof import("./db")>(),
  getIntakeToken: vi.fn(), getIntakeTemplate: vi.fn(), createIntakeSubmission: vi.fn(),
  listIntakeTemplates: vi.fn(), hasClientCompletedTemplate: vi.fn(), markIntakeTokenUsed: vi.fn(),
}));
vi.mock("./webhooks", async (importOriginal) => ({
  ...await importOriginal<typeof import("./webhooks")>(), maybeConfirmAppointment: vi.fn(),
}));
import * as db from "./db";
import { maybeConfirmAppointment } from "./webhooks";
import { appRouter } from "./routers";

const caller = appRouter.createCaller({ user: null, req: { headers: {} }, res: {} } as TrpcContext);
const token: IntakeToken = { id: 1, token: "synthetic", clientId: 7, appointmentId: 9,
  usedAt: null, createdAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) };
const waiver: IntakeFormTemplate = { id: 2, name: "QA waiver", description: null, category: "waiver",
  isActive: true, sortOrder: 0, createdAt: new Date(), updatedAt: new Date(), fields: [
    { id: "consent", type: "checkbox", required: true, label: "Consent" },
    { id: "signature", type: "signature", required: true, label: "Signature" },
  ] };
const input = { token: token.token, templateId: waiver.id, responses: { consent: true, signature: "QA Client" } };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db.getIntakeToken).mockResolvedValue(token);
  vi.mocked(db.getIntakeTemplate).mockResolvedValue(waiver);
  vi.mocked(db.listIntakeTemplates).mockResolvedValue([waiver]);
  vi.mocked(db.hasClientCompletedTemplate).mockResolvedValue(true);
  vi.mocked(maybeConfirmAppointment).mockResolvedValue(true);
});

describe("public intake submission", () => {
  it.each(["unknown", "expired", "used"])("rejects %s tokens before writing", async (state) => {
    vi.mocked(db.getIntakeToken).mockResolvedValue(state === "unknown" ? undefined : {
      ...token, ...(state === "expired" ? { expiresAt: new Date(0) } : { usedAt: new Date() }),
    });
    await expect(caller.intakePublic.submit(input)).rejects.toThrow();
    expect(db.createIntakeSubmission).not.toHaveBeenCalled();
    expect(maybeConfirmAppointment).not.toHaveBeenCalled();
  });
  it.each([undefined, { ...waiver, isActive: false }])("rejects unknown/inactive templates", async (template) => {
    vi.mocked(db.getIntakeTemplate).mockResolvedValue(template);
    await expect(caller.intakePublic.submit(input)).rejects.toThrow(/no longer available/);
    expect(db.createIntakeSubmission).not.toHaveBeenCalled();
  });
  it("rejects blank waiver even when caller asserts isSigned", async () => {
    await expect(caller.intakePublic.submit({ ...input, responses: {}, isSigned: true })).rejects.toThrow(/required/);
    expect(db.createIntakeSubmission).not.toHaveBeenCalled();
  });
  it("derives signature from actual answers and confirms the linked appointment after final form", async () => {
    await expect(caller.intakePublic.submit({ ...input, isSigned: false })).resolves.toEqual({ success: true, allCompleted: true });
    expect(db.createIntakeSubmission).toHaveBeenCalledWith({ clientId: 7, templateId: 2,
      responses: input.responses, signedAt: expect.any(Date) });
    expect(db.markIntakeTokenUsed).toHaveBeenCalledWith("synthetic");
    expect(maybeConfirmAppointment).toHaveBeenCalledWith(9);
  });
  it("does not mark unsigned non-signature responses signed", async () => {
    vi.mocked(db.getIntakeTemplate).mockResolvedValue({ ...waiver, fields: [{ id: "answer", type: "text", required: true, label: "Answer" }] });
    await caller.intakePublic.submit({ ...input, responses: { answer: "None" }, isSigned: true });
    expect(db.createIntakeSubmission).toHaveBeenCalledWith(expect.objectContaining({ signedAt: undefined }));
  });
  it("leaves token open and appointment unconfirmed while other forms remain", async () => {
    vi.mocked(db.hasClientCompletedTemplate).mockResolvedValue(false);
    await expect(caller.intakePublic.submit(input)).resolves.toEqual({ success: true, allCompleted: false });
    expect(db.markIntakeTokenUsed).not.toHaveBeenCalled();
    expect(maybeConfirmAppointment).not.toHaveBeenCalled();
  });
});
