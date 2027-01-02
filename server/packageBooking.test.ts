import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { Appointment, BusinessSettings, Client } from "../drizzle/schema";

vi.mock("./db", async (importOriginal) => ({
  ...await importOriginal<typeof import("./db")>(),
  ensureUserClientLink: vi.fn(), getBusinessSettings: vi.fn(), findClientByEmailOrPhone: vi.fn(),
  findPackageBookingReplay: vi.fn(), getAppointmentIntakePath: vi.fn(),
  createAppointmentChecked: vi.fn(), createClient: vi.fn(), updateClient: vi.fn(),
  markWaitlistBooked: vi.fn(), createNotification: vi.fn(), listIntakeTemplates: vi.fn(),
}));
vi.mock("./aiBooking", async (importOriginal) => ({
  ...await importOriginal<typeof import("./aiBooking")>(), computeOpenSlots: vi.fn(),
}));
vi.mock("./_core/notification", () => ({ notifyOwner: vi.fn() }));
vi.mock("./webhooks", async (importOriginal) => ({
  ...await importOriginal<typeof import("./webhooks")>(),
  sendAppointmentConfirmation: vi.fn(), maybeConfirmAppointment: vi.fn(),
}));
vi.mock("./publicBooking", () => ({ createPublicBooking: vi.fn(), findPublicBookingReplay: vi.fn() }));
import { createPublicBooking, findPublicBookingReplay } from "./publicBooking";
import * as db from "./db";
import { computeOpenSlots } from "./aiBooking";
import { maybeConfirmAppointment } from "./webhooks";
import { notifyOwner } from "./_core/notification";
import { appRouter } from "./routers";

const input = { name: "QA Client", phone: "+15005550006", email: "qa@example.com",
  serviceName: "Deep Tissue Massage — 60 Min", durationMinutes: 60, price: 115,
  startTime: "2030-11-04T16:00:00.000Z", clientPackageId: 3, bookingRequestId: "94f65890-e6dd-4a96-96a7-56614df19458" };
const user = { id: 1, openId: "qa", email: input.email, name: input.name, loginMethod: "magic",
  role: "user" as const, clientId: 7, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() };
const caller = (signedIn = true) => appRouter.createCaller({ user: signedIn ? user : null,
  req: { headers: { host: "localhost:3000" }, protocol: "http" }, res: {} } as TrpcContext);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db.ensureUserClientLink).mockResolvedValue(7);
  vi.mocked(db.getBusinessSettings).mockResolvedValue({ paymentMode: "zelle", services: [
    { name: input.serviceName, durationMinutes: 60, price: 115 },
  ] } as BusinessSettings);
  vi.mocked(computeOpenSlots).mockResolvedValue([{ time: input.startTime, display: "10:00 AM" }]);
  vi.mocked(db.findClientByEmailOrPhone).mockResolvedValue({ id: 7, name: input.name } as Client);
  vi.mocked(db.findPackageBookingReplay).mockResolvedValue(undefined);
  vi.mocked(db.getAppointmentIntakePath).mockResolvedValue("/intake/synthetic");
  vi.mocked(db.createAppointmentChecked).mockResolvedValue({ insertId: 9 });
  vi.mocked(db.listIntakeTemplates).mockResolvedValue([]);
  vi.mocked(maybeConfirmAppointment).mockResolvedValue(true);
});

describe("package redemption requires authenticated ownership", () => {
  it("requires a durable request ID for package redemption", async () => {
    await expect(caller().booking.create({ ...input, bookingRequestId: undefined })).rejects.toThrow(/reload the booking page/);
    expect(db.createAppointmentChecked).not.toHaveBeenCalled();
  });
  it("rejects malformed request IDs", async () => {
    await expect(caller().booking.create({ ...input, bookingRequestId: "not-a-uuid" })).rejects.toThrow();
    expect(db.createAppointmentChecked).not.toHaveBeenCalled();
  });
  it("rejects anonymous contact spoofing before touching client data", async () => {
    await expect(caller(false).booking.create(input)).rejects.toThrow(/Sign in/);
    expect(db.findClientByEmailOrPhone).not.toHaveBeenCalled();
    expect(db.createAppointmentChecked).not.toHaveBeenCalled();
  });
  it("rejects signed-in accounts without a verified client link", async () => {
    vi.mocked(db.ensureUserClientLink).mockResolvedValue(null);
    await expect(caller().booking.create(input)).rejects.toThrow(/No client profile/);
    expect(db.createAppointmentChecked).not.toHaveBeenCalled();
  });
  it.each([undefined, { id: 8, name: "Other Client" } as Client])(
    "rejects contact details that do not resolve to the signed-in client", async (client) => {
      vi.mocked(db.findClientByEmailOrPhone).mockResolvedValue(client);
      await expect(caller().booking.create(input)).rejects.toThrow(/contact details linked/);
      expect(db.createClient).not.toHaveBeenCalled();
      expect(db.updateClient).not.toHaveBeenCalled();
      expect(db.createAppointmentChecked).not.toHaveBeenCalled();
    },
  );
  it("rejects another client's package even with own contact details", async () => {
    vi.mocked(db.findPackageBookingReplay).mockRejectedValue(new Error("That package doesn't belong to this account."));
    await expect(caller().booking.create(input)).rejects.toThrow(/doesn't belong/);
    expect(db.createAppointmentChecked).not.toHaveBeenCalled();
  });
  it("allows the authenticated owner to book using their package", async () => {
    await expect(caller().booking.create(input)).resolves.toMatchObject({ success: true, appointmentId: 9, clientId: 7 });
    expect(db.createAppointmentChecked).toHaveBeenCalledTimes(1);
    expect(db.createAppointmentChecked).toHaveBeenCalledWith(expect.objectContaining({ clientId: 7, clientPackageId: 3, price: 0, bookingRequestId: input.bookingRequestId }));
  });
  it("returns an exact retry before rejecting the now-occupied slot", async () => {
    vi.mocked(db.findPackageBookingReplay).mockResolvedValue({ id: 9 } as Appointment);
    vi.mocked(computeOpenSlots).mockResolvedValue([]);
    await expect(caller().booking.create(input)).resolves.toMatchObject({ appointmentId: 9, intakePath: "/intake/synthetic" });
    expect(db.createAppointmentChecked).not.toHaveBeenCalled();
    expect(notifyOwner).not.toHaveBeenCalled();
  });
  it("suppresses duplicate effects when a concurrent booking wins inside the transaction", async () => {
    vi.mocked(db.createAppointmentChecked).mockResolvedValue({ insertId: 9, replayed: true });
    await expect(caller().booking.create(input)).resolves.toMatchObject({ appointmentId: 9, intakePath: "/intake/synthetic" });
    expect(notifyOwner).not.toHaveBeenCalled();
    expect(db.createNotification).not.toHaveBeenCalled();
  });
  it.each(["already cancelled", "rescheduled or changed", "different details"])(
    "surfaces durable replay rejection (%s) without attempting another booking", async (reason) => {
      vi.mocked(db.findPackageBookingReplay).mockRejectedValue(new Error(reason));
      await expect(caller().booking.create(input)).rejects.toThrow(reason);
      expect(db.createAppointmentChecked).not.toHaveBeenCalled();
      expect(notifyOwner).not.toHaveBeenCalled();
    },
  );
  it("requires a request ID for anonymous bookings too", async () => {
    await expect(caller(false).booking.create({ ...input, clientPackageId: undefined, bookingRequestId: undefined })).rejects.toThrow(/reload the booking page/);
    expect(db.ensureUserClientLink).not.toHaveBeenCalled();
    expect(db.findPackageBookingReplay).not.toHaveBeenCalled();
  });
});


describe("anonymous durable booking route", () => {
  const publicInput = { ...input, clientPackageId: undefined };
  it("passes server-resolved totals and complete identity to the atomic public path", async () => {
    vi.mocked(createPublicBooking).mockResolvedValue({ appointment: { id: 9, clientId: 7 } as Appointment, replayed: false, createdClient: false });
    await expect(caller(false).booking.create({ ...publicInput, price: 1, durationMinutes: 15 })).resolves.toMatchObject({ appointmentId: 9, clientId: 7 });
    expect(createPublicBooking).toHaveBeenCalledWith(expect.objectContaining({ requestId: input.bookingRequestId, email: input.email, phone: input.phone, name: input.name, price: 115, durationMinutes: 60 }));
    expect(db.createClient).not.toHaveBeenCalled();
    expect(db.findClientByEmailOrPhone).not.toHaveBeenCalled();
  });
  it("returns a matching replay before availability and suppresses duplicate side effects", async () => {
    vi.mocked(findPublicBookingReplay).mockResolvedValue({ id: 9, clientId: 7 } as Appointment);
    // A replay can't show that this request created the client, so the intake
    // returning guest can instead sign in to see their own forms.
    await expect(caller(false).booking.create(publicInput)).resolves.toMatchObject({ appointmentId: 9, intakePath: null });
    expect(db.getAppointmentIntakePath).not.toHaveBeenCalled();
    expect(computeOpenSlots).not.toHaveBeenCalled();
    expect(createPublicBooking).not.toHaveBeenCalled();
    expect(notifyOwner).not.toHaveBeenCalled();
  });
  it("limits returning-client forms to the linked account, even on retry", async () => {
    vi.mocked(findPublicBookingReplay).mockResolvedValue({ id: 9, clientId: 7 } as Appointment);
    vi.mocked(db.ensureUserClientLink).mockResolvedValueOnce(8).mockRejectedValueOnce(new Error("offline"));
    await expect(caller().booking.create(publicInput)).resolves.toMatchObject({ intakePath: null });
    await expect(caller().booking.create(publicInput)).resolves.toMatchObject({ intakePath: null });
    expect(db.getAppointmentIntakePath).not.toHaveBeenCalled();
    await expect(caller().booking.create(publicInput)).resolves.toMatchObject({ intakePath: "/intake/synthetic" });
    expect(db.getAppointmentIntakePath).toHaveBeenCalledTimes(1);
  });
  it("returns explicit payment recovery for a saved unpaid Stripe booking without another checkout", async () => {
    const settings = await db.getBusinessSettings();
    vi.mocked(db.getBusinessSettings).mockResolvedValue({ ...settings, paymentMode: "stripe" } as BusinessSettings);
    vi.mocked(findPublicBookingReplay).mockResolvedValue({ id: 9, clientId: 7, depositStatus: "pending" } as Appointment);
    await expect(caller(false).booking.create(publicInput)).resolves.toMatchObject({ paymentRecoveryRequired: true, intakePath: null });
    expect(createPublicBooking).not.toHaveBeenCalled();
    expect(notifyOwner).not.toHaveBeenCalled();
    expect(db.getAppointmentIntakePath).not.toHaveBeenCalled();
  });
  it("does not invent pending payment when Stripe is unconfigured and the deposit rule is disabled", async () => {
    const settings = await db.getBusinessSettings();
    vi.mocked(db.getBusinessSettings).mockResolvedValue({ ...settings, paymentMode: "stripe", requireDeposit: false } as BusinessSettings);
    vi.mocked(findPublicBookingReplay).mockResolvedValue({ id: 9, clientId: 7, depositStatus: "none", stripeCheckoutSessionId: null } as Appointment);
    const result = await caller(false).booking.create(publicInput);
    expect(result).not.toHaveProperty("paymentRecoveryRequired");
    expect(result).toMatchObject({ intakePath: null });
  });
  it("hands back the intake link to a signed-in caller only for their own client record", async () => {
    vi.mocked(createPublicBooking).mockResolvedValue({ appointment: { id: 11, clientId: 7 } as Appointment, replayed: false, createdClient: false });
    vi.mocked(db.ensureUserClientLink).mockResolvedValue(7);
    await expect(caller(true).booking.create(publicInput)).resolves.toMatchObject({ appointmentId: 11, intakePath: "/intake/synthetic" });
    vi.mocked(db.ensureUserClientLink).mockResolvedValue(8);
    await expect(caller(true).booking.create(publicInput)).resolves.toMatchObject({ appointmentId: 11, intakePath: null });
  });
  it("hands back the intake link only to a guest whose booking created the client", async () => {
    vi.mocked(createPublicBooking).mockResolvedValue({ appointment: { id: 9, clientId: 7 } as Appointment, replayed: false, createdClient: true });
    await expect(caller(false).booking.create(publicInput)).resolves.toMatchObject({ appointmentId: 9, intakePath: "/intake/synthetic" });
    vi.mocked(createPublicBooking).mockResolvedValue({ appointment: { id: 10, clientId: 7 } as Appointment, replayed: false, createdClient: false });
    await expect(caller(false).booking.create(publicInput)).resolves.toMatchObject({ appointmentId: 10, intakePath: null });
  });
  it("retains payment recovery for an existing checkout even if the deposit toggle is later disabled", async () => {
    const settings = await db.getBusinessSettings();
    vi.mocked(db.getBusinessSettings).mockResolvedValue({ ...settings, paymentMode: "stripe", requireDeposit: false } as BusinessSettings);
    vi.mocked(findPublicBookingReplay).mockResolvedValue({ id: 9, clientId: 7, depositStatus: "pending", stripeCheckoutSessionId: "synthetic-session" } as Appointment);
    await expect(caller(false).booking.create(publicInput)).resolves.toMatchObject({ paymentRecoveryRequired: true, intakePath: null });
  });
  it("does not reveal IDs or intake links on a changed replay request", async () => {
    vi.mocked(findPublicBookingReplay).mockRejectedValue(new Error("This booking attempt has different details."));
    await expect(caller(false).booking.create(publicInput)).rejects.toThrow(/different details/);
    expect(db.getAppointmentIntakePath).not.toHaveBeenCalled();
    expect(createPublicBooking).not.toHaveBeenCalled();
  });
  it("suppresses effects for a concurrent transaction winner", async () => {
    vi.mocked(createPublicBooking).mockResolvedValue({ appointment: { id: 9, clientId: 7 } as Appointment, replayed: true, createdClient: false });
    await expect(caller(false).booking.create(publicInput)).resolves.toMatchObject({ appointmentId: 9 });
    expect(notifyOwner).not.toHaveBeenCalled();
    expect(db.createNotification).not.toHaveBeenCalled();
  });
});
