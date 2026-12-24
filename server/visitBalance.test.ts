import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestBalanceAfterVisit } from "./visitBalance";

const db = vi.hoisted(() => ({
  getAppointmentById: vi.fn(),
  issueNumberedInvoice: vi.fn(),
  getInvoiceById: vi.fn(),
  getClientById: vi.fn(),
}));
vi.mock("./db", async importOriginal => ({
  ...(await importOriginal<typeof import("./db")>()),
  ...db,
}));
const notify = vi.fn();

describe("post-commit balance notifications", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "synthetic-configuration-only");
    vi.stubEnv("REVIEW_PROFILE", undefined);
    vi.stubEnv("STUDIO_OWNER_TRIAL", undefined);
    db.getAppointmentById.mockResolvedValue({
      clientId: 1,
      status: "completed",
    });
    db.issueNumberedInvoice.mockResolvedValue({
      invoiceId: 7,
      invoiceNumber: "INV-0007",
    });
    db.getInvoiceById.mockResolvedValue({ clientId: 1, status: "sent" });
    db.getClientById.mockResolvedValue({
      phone: "+12025550123",
      email: "fixture@example.test",
      channel: "both",
    });
    notify.mockResolvedValue(true);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each(["false", "TRUE", undefined])(
    "holds automation with %s before any recipient work",
    async value => {
      vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", value);
      expect(await requestBalanceAfterVisit(3, notify)).toMatchObject({
        invoiceId: 7,
        channelsAccepted: 0,
      });
      expect(db.getInvoiceById).not.toHaveBeenCalled();
      expect(db.getClientById).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    }
  );
  it.each(["STUDIO_OWNER_TRIAL", "REVIEW_PROFILE"])(
    "keeps %s outside balance issuance",
    async key => {
      vi.stubEnv(key, "1");
      expect(await requestBalanceAfterVisit(3, notify)).toBeNull();
      expect(db.getAppointmentById).not.toHaveBeenCalled();
      expect(db.issueNumberedInvoice).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    }
  );
  it("does not offer notices for a duplicate or a rolled-back write", async () => {
    db.issueNumberedInvoice
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(Error("rollback"));
    expect(await requestBalanceAfterVisit(3, notify)).toBeNull();
    await expect(requestBalanceAfterVisit(3, notify)).rejects.toThrow(
      "rollback"
    );
    expect(db.getInvoiceById).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
  it("respects a hold between attempts and counts only acceptances", async () => {
    notify.mockImplementationOnce(async () => {
      vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "false");
      return false;
    });
    expect(await requestBalanceAfterVisit(3, notify)).toMatchObject({
      channelsAccepted: 0,
    });
    expect(notify.mock.calls).toEqual([[7, "sms"]]);
  });
  it("keeps the committed result when the recipient lookup fails or the invoice was paid", async () => {
    db.getClientById.mockRejectedValueOnce(Error("read unavailable"));
    expect(await requestBalanceAfterVisit(3, notify)).toMatchObject({
      invoiceId: 7,
      channelsAccepted: 0,
    });
    db.getInvoiceById.mockResolvedValueOnce({ status: "paid" });
    expect(await requestBalanceAfterVisit(3, notify)).toMatchObject({
      channelsAccepted: 0,
    });
    expect(db.getClientById).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });
  it("keeps email eligible when SMS is opted out", async () => {
    db.getClientById.mockResolvedValueOnce({
      smsOptOutAt: new Date(),
      phone: "+12025550123",
      email: "fixture@example.test",
      channel: "both",
    });
    expect(await requestBalanceAfterVisit(3, notify)).toMatchObject({
      channelsAccepted: 1,
    });
    expect(notify.mock.calls).toEqual([[7, "email"]]);
  });
  it("tries the second channel on first-channel error without claiming two acceptances", async () => {
    notify.mockRejectedValueOnce(Error("synthetic rejection"));
    expect(await requestBalanceAfterVisit(3, notify)).toMatchObject({
      channelsAccepted: 1,
    });
    expect(notify.mock.calls).toEqual([
      [7, "sms"],
      [7, "email"],
    ]);
  });
});
