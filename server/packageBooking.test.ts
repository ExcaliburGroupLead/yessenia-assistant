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
  it("still allows anonymous bookings that do not redeem a package", async () => {
    await expect(caller(false).booking.create({ ...input, clientPackageId: undefined, bookingRequestId: undefined })).resolves.toMatchObject({ success: true });
    expect(db.ensureUserClientLink).not.toHaveBeenCalled();
    expect(db.findPackageBookingReplay).not.toHaveBeenCalled();
  });
});
