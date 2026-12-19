// Characterization of launch blockers, not permission to activate Calendar.
// When fixed, replace the unsafe observations with the RUNBOOK acceptance checks.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { calendar_v3 } from "googleapis";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";
import { reconcileCalendar } from "./webhooks";

type Event = calendar_v3.Schema$Event;
type Ref = { calendarId: string; eventId: string };
type Write = { calendarId: string; requestBody: Event; sendUpdates: string };
const events = vi.hoisted(() => ({
  insert: vi.fn<(input: Write) => Promise<{ data: Event }>>(),
  patch: vi.fn<(input: Write & Ref) => Promise<{ data: Event }>>(),
  delete: vi.fn<(input: Ref & { sendUpdates: string }) => Promise<void>>(),
  get: vi.fn<(input: Ref) => Promise<{ data: Event }>>(),
}));
vi.mock("googleapis", () => ({
  google: { calendar: () => ({ events }), auth: { JWT: class {} } },
}));
vi.mock("./integrations/gmail", async original => ({
  ...(await original<typeof import("./integrations/gmail")>()),
  isGoogleConfigured: () => true,
  createOAuth2Client: () => ({ setCredentials: vi.fn() }),
}));

const client = {
  id: 7,
  name: "Synthetic visitor",
  email: "visitor@example.test",
};
const visit = {
  clientId: client.id,
  serviceType: "Synthetic session — 60 Min",
  durationMinutes: 60,
  notes: "Synthetic private text\nsecond line",
  startTime: new Date("2030-11-04T16:00:00Z"),
  endTime: new Date("2030-11-04T17:00:00Z"),
};
const move = {
  startTime: new Date("2030-11-05T18:00:00Z"),
  endTime: new Date("2030-11-05T19:00:00Z"),
};
const requestId = "94f65890-e6dd-4a96-96a7-56614df19458";
const fixture = () => ({
  ...visit,
  id: 42,
  status: "scheduled",
  depositStatus: "none",
  googleEventId: null as string | null,
});
let row: ReturnType<typeof fixture>;
let destination: string;

// Simulate already committed local mutations. Exercise the real routers,
// Calendar adapter, automation gates and reconciliation with no network.
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  ensureUserClientLink: async () => client.id,
  getClientById: async () => client,
  getBusinessSettings: async () => ({
    googleRefreshToken: "fixture",
    googleCalendarId: destination,
    businessName: "Synthetic Studio",
    paymentMode: "zelle",
    services: [{ name: visit.serviceType, durationMinutes: 60, price: 95 }],
  }),
  upsertBusinessSettings: async ({
    googleCalendarId,
  }: {
    googleCalendarId: string;
  }) => {
    destination = googleCalendarId;
  },
  createAppointmentChecked: async () => ({ insertId: row.id }),
  updateAppointment: async (id: number, patch: Partial<typeof row>) => {
    expect(id).toBe(row.id);
    row = { ...row, ...patch };
  },
  updateAppointmentAsAdmin: async (id: number, patch: Partial<typeof row>) => {
    expect(id).toBe(row.id);
    const previousAppointment = row;
    row = { ...row, ...patch };
    return {
      previousAppointment,
      appointment: row,
      timesChanged: !!patch.startTime,
    };
  },
  cancelAppointmentWithPackageReturn: async () => {
    row = { ...row, status: "cancelled" };
    return { cancelled: true, appointment: row };
  },
  listAppointments: async () => [row],
  listIntakeTemplates: async () => [],
  markWaitlistBooked: vi.fn(),
  createNotification: vi.fn(),
  getAppointmentIntakePath: async () => null,
}));
vi.mock("./customerRescheduling", () => ({
  rescheduleCustomer: async () => {
    const previousAppointment = row;
    row = { ...row, ...move };
    return { previousAppointment, replayed: false };
  },
}));
vi.mock("./publicBooking", () => ({
  createPublicBooking: async () => ({
    appointment: row,
    createdClient: false,
    replayed: false,
  }),
  findPublicBookingReplay: async () => undefined,
}));
vi.mock("./aiBooking", async original => ({
  ...(await original<typeof import("./aiBooking")>()),
  computeOpenSlots: async () => [{ time: visit.startTime.toISOString() }],
}));
vi.mock("./webhooks", async original => ({
  ...(await original<typeof import("./webhooks")>()),
  maybeConfirmAppointment: vi.fn(async () => true),
}));

const call = (role: "admin" | "user" | null) =>
  appRouter.createCaller({
    user: role ? { id: 9, role } : null,
    req: { headers: {} },
    res: {},
  } as TrpcContext);
const owner = call("admin");
const customer = call("user");
const customerMove = () =>
  customer.account.reschedule({
    appointmentId: row.id,
    requestId,
    expectedStartTime: visit.startTime.toISOString(),
    startTime: move.startTime.toISOString(),
  });

const calendar = new Map<string, Event>();
function read({ calendarId, eventId }: Ref) {
  const event = calendar.get(calendarId + "/" + eventId);
  if (!event)
    throw Object.assign(new Error("synthetic missing event"), { code: 404 });
  return event;
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2030-11-03T16:00:00Z"));
  vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "false");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_KEY", undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(new Error("network forbidden"))
  );
  for (const level of ["warn", "error", "log"] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  row = fixture();
  destination = "A";
  calendar.clear();
  events.insert.mockImplementation(async ({ calendarId, requestBody }) => {
    const data = { ...requestBody, id: "event-" + calendarId };
    calendar.set(calendarId + "/" + data.id, data);
    return { data };
  });
  events.patch.mockImplementation(async input => ({
    data: Object.assign(read(input), input.requestBody),
  }));
  events.delete.mockImplementation(async input => {
    read(input);
    calendar.delete(input.calendarId + "/" + input.eventId);
  });
  events.get.mockImplementation(async input => ({ data: read(input) }));
});
afterEach(() => {
  const requests = vi.mocked(fetch).mock.calls.length;
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  expect(requests).toBe(0);
});

it.each(["public", "owner", "service account"])(
  "%s creation still includes identifying content with automation off",
  async entry => {
    if (entry === "service account")
      vi.stubEnv(
        "GOOGLE_SERVICE_ACCOUNT_KEY",
        JSON.stringify({
          client_email: "fixture@example.test",
          private_key: "mock-only",
        })
      );
    if (entry === "public") {
      await call(null).booking.create({
        name: client.name,
        phone: "+17135550111",
        email: client.email,
        serviceName: visit.serviceType,
        price: 95,
        durationMinutes: 60,
        startTime: visit.startTime.toISOString(),
        notes: visit.notes,
        bookingRequestId: requestId,
      });
    } else await owner.appointments.create(visit);
    const [{ requestBody, sendUpdates }] = events.insert.mock.calls[0];
    expect(sendUpdates).toBe("none");
    expect(requestBody.attendees).toBeUndefined();
    expect(requestBody.summary).toBe(visit.serviceType + " — " + client.name);
    expect(requestBody.description).toContain("Notes: " + visit.notes);
    expect(requestBody.start?.dateTime).toBe(visit.startTime.toISOString());
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining(requestBody.summary!)
    );
    expect(row.googleEventId).toBe("event-A");
  }
);

async function switchCalendar() {
  await owner.appointments.create(visit);
  expect(calendar.size).toBe(1);
  expect(row.googleEventId).toBe("event-A");
  await owner.settings.update({ googleCalendarId: "B" });
  expect(destination).toBe("B");
}

it("same destination control updates and then removes the original event", async () => {
  await owner.appointments.create(visit);
  await owner.appointments.update({ id: row.id, ...move });
  expect(calendar.get("A/event-A")?.start?.dateTime).toBe(
    move.startTime.toISOString()
  );
  await customer.account.cancelAppointment({ appointmentId: row.id });
  expect(calendar.size).toBe(0);
});

it("owner move targets B with A's ID, returns success and only later logs drift", async () => {
  await switchCalendar();
  expect(await owner.appointments.update({ id: row.id, ...move })).toEqual({
    success: true,
  });
  expect(events.patch).toHaveBeenCalledWith(
    expect.objectContaining({
      calendarId: "B",
      eventId: "event-A",
      sendUpdates: "none",
    })
  );
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("Failed to update"),
    "synthetic missing event"
  );
  expect(row.startTime).toEqual(move.startTime);
  expect(calendar.get("A/event-A")?.start?.dateTime).toBe(
    visit.startTime.toISOString()
  );
  await reconcileCalendar();
  expect(events.get).toHaveBeenCalledWith({
    calendarId: "B",
    eventId: "event-A",
  });
  expect(console.warn).toHaveBeenCalledWith(
    "[Reconcile] mismatches:",
    expect.stringContaining(visit.serviceType)
  );
});

it.each(["owner", "customer"])(
  "%s cancellation after the switch leaves A busy and reconciliation skips the cancelled visit",
  async actor => {
    await switchCalendar();
    const result =
      actor === "owner"
        ? await owner.appointments.update({ id: row.id, status: "cancelled" })
        : await customer.account.cancelAppointment({ appointmentId: row.id });
    expect(result.success).toBe(true);
    expect(row.status).toBe("cancelled");
    expect(events.delete).toHaveBeenCalledWith({
      calendarId: "B",
      eventId: "event-A",
      sendUpdates: "none",
    });
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to cancel"),
      "synthetic missing event"
    );
    expect(calendar.has("A/event-A")).toBe(true);
    await reconcileCalendar();
    expect(events.get).not.toHaveBeenCalled();
  }
);

it("customer move replaces the link even after failed deletion, hiding a second busy block from reconciliation", async () => {
  await switchCalendar();
  expect(await customerMove()).toEqual({ success: true });
  expect(events.delete).toHaveBeenCalledWith({
    calendarId: "B",
    eventId: "event-A",
    sendUpdates: "none",
  });
  expect(row.googleEventId).toBe("event-B");
  expect(calendar.get("A/event-A")?.start?.dateTime).toBe(
    visit.startTime.toISOString()
  );
  const replacement = calendar.get("B/event-B");
  expect(replacement?.start?.dateTime).toBe(move.startTime.toISOString());
  expect(replacement?.description).toContain(visit.notes);
  expect(replacement?.attendees).toBeUndefined();
  await reconcileCalendar();
  expect(events.get).toHaveBeenCalledExactlyOnceWith({
    calendarId: "B",
    eventId: "event-B",
  });
  expect(console.warn).not.toHaveBeenCalled();
});

it("failed replacement after a switch loses the event reference and still returns local success", async () => {
  await switchCalendar();
  events.insert.mockRejectedValueOnce(new Error("synthetic unavailable"));
  expect(await customerMove()).toEqual({ success: true });
  expect(row.googleEventId).toBeNull();
  expect(calendar.has("A/event-A")).toBe(true);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("Failed to create"),
    "synthetic unavailable"
  );
  await reconcileCalendar();
  expect(console.warn).toHaveBeenCalledWith(
    "[Reconcile] mismatches:",
    expect.stringContaining("no calendar event")
  );
});

it("initial insert failure has no sync result in the owner response", async () => {
  events.insert.mockRejectedValueOnce(new Error("synthetic refusal"));
  expect(await owner.appointments.create(visit)).toEqual({
    success: true,
    insertId: row.id,
  });
  expect(row.googleEventId).toBeNull();
  expect(calendar.size).toBe(0);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("Failed to create"),
    "synthetic refusal"
  );
});

it("transient failure on the unchanged destination leaves stale time and no reconciliation verdict", async () => {
  await owner.appointments.create(visit);
  events.patch.mockRejectedValueOnce(new Error("synthetic patch timeout"));
  expect(await owner.appointments.update({ id: row.id, ...move })).toEqual({
    success: true,
  });
  expect(row.startTime).toEqual(move.startTime);
  expect(calendar.get("A/event-A")?.start?.dateTime).toBe(
    visit.startTime.toISOString()
  );
  events.get.mockRejectedValueOnce(new Error("synthetic lookup timeout"));
  await reconcileCalendar();
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("Failed to update"),
    "synthetic patch timeout"
  );
  expect(console.warn).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining("events.get failed"),
    "synthetic lookup timeout"
  );
});
