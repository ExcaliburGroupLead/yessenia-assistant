import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  appointment: vi.fn(),
  sms: vi.fn(),
  email: vi.fn(),
  notification: vi.fn(),
  update: vi.fn(),
}));
vi.mock("./db", () => ({
  getAppointmentById: mocks.appointment,
  getClientById: async () => ({
    id: 1,
    name: "Synthetic Client",
    phone: "+17135550199",
    email: "client@example.com",
    channel: "both",
  }),
  getBusinessSettings: async () => ({
    paymentMode: "zelle",
    businessName: "Synthetic Practice",
    services: [],
  }),
  listIntakeTemplates: async () => [],
  createIntakeToken: vi.fn(),
  hasClientCompletedTemplate: async () => true,
  canSendSmsTo: () => true,
  updateAppointment: mocks.update,
  createNotification: mocks.notification,
}));
vi.mock("./integrations/twilio", async importOriginal => ({
  ...(await importOriginal<typeof import("./integrations/twilio")>()),
  isTwilioConfigured: () => true,
  sendSms: mocks.sms,
}));
vi.mock("./integrations/resend", () => ({
  isResendConfigured: () => true,
  sendResendEmail: mocks.email,
}));
vi.mock("./integrations/stripe", () => ({
  isStripeConfigured: () => false,
  createDepositCheckoutSession: vi.fn(),
}));
import { sendAppointmentConfirmation } from "./webhooks";
const appointment = (extra = {}) => ({
  id: 1,
  clientId: 1,
  status: "scheduled",
  clientPackageId: null,
  depositStatus: "none",
  serviceType: "Massage",
  durationMinutes: 60,
  price: 115,
  startTime: new Date("2030-11-04T16:00:00Z"),
  ...extra,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("PUBLIC_BASE_URL", "https://synthetic.invalid");
  mocks.appointment.mockResolvedValue(appointment());
  mocks.sms.mockResolvedValue({ success: true, sid: "synthetic_sms" });
  mocks.email.mockResolvedValue({ success: true, id: "synthetic_email" });
});
describe("truthful booking acknowledgements", () => {
  it("does not claim a scheduled appointment is confirmed, and explains Zelle at visit", async () => {
    await sendAppointmentConfirmation(1);
    const text = mocks.sms.mock.calls[0][1];
    const email = mocks.email.mock.calls[0][0];
    expect(text).toContain("is booked");
    expect(text).not.toContain("is confirmed");
    expect(text).toContain("Zelle at your visit");
    expect(email.subject).toContain("Booking Saved");
    expect(email.text).toContain("Your booking is saved");
    expect(email.text).toContain("remaining forms or payment steps");
    expect(email.html).not.toContain("Appointment Confirmed");
    expect(email.text).toContain("Zelle at your visit");
    for (const copy of [text, email.text, email.html]) {
      expect(copy).toContain("payment details in person");
      expect(copy).not.toMatch(/send to|\/pay\b|QR code|data:image/i);
    }
  });
  it("uses confirmed wording only for a persisted confirmed appointment", async () => {
    mocks.appointment.mockResolvedValue(appointment({ status: "confirmed" }));
    await sendAppointmentConfirmation(1);
    expect(mocks.sms.mock.calls[0][1]).toContain("is confirmed");
    expect(mocks.email.mock.calls[0][0].subject).toContain(
      "Appointment Confirmed"
    );
  });
  it("never asks a package-covered visit to pay by Zelle", async () => {
    mocks.appointment.mockResolvedValue(
      appointment({ clientPackageId: 7, price: 0, depositStatus: "paid" })
    );
    await sendAppointmentConfirmation(1);
    expect(mocks.sms.mock.calls[0][1]).toContain("covered by your package");
    expect(mocks.sms.mock.calls[0][1]).not.toContain("Zelle");
    expect(mocks.email.mock.calls[0][0].text).toContain(
      "No separate session payment is requested"
    );
    expect(mocks.email.mock.calls[0][0].html).not.toContain("Zelle");
  });
  it("does not request payment again when payment is already recorded", async () => {
    mocks.appointment.mockResolvedValue(appointment({ depositStatus: "paid" }));
    await sendAppointmentConfirmation(1);
    expect(mocks.sms.mock.calls[0][1]).toContain("Payment is already recorded");
    expect(mocks.email.mock.calls[0][0].text).not.toContain(
      "Zelle at your visit"
    );
  });
  it.each(["cancelled", "completed", "no_show"])(
    "does not send a booking acknowledgement for %s appointments",
    async status => {
      mocks.appointment.mockResolvedValue(appointment({ status }));
      await sendAppointmentConfirmation(1);
      expect(mocks.sms).not.toHaveBeenCalled();
      expect(mocks.email).not.toHaveBeenCalled();
      expect(mocks.update).not.toHaveBeenCalled();
    }
  );
  it("records no delivered confirmation when both mocked channels fail", async () => {
    mocks.sms.mockResolvedValue({ success: false });
    mocks.email.mockResolvedValue({ success: false });
    await sendAppointmentConfirmation(1);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.notification).not.toHaveBeenCalled();
  });
});
