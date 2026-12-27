// No network. Exercise the pilot acceptance checks with independent calendars.
import { mirrorVisit } from "./calendarMirror";
import { createNotification } from "./db";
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
  createNotification: vi.fn(async () => {}),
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
  vi.stubEnv("GOOGLE_CALENDAR_ID", "A");
  vi.stubEnv("GOOGLE_CALENDAR_SYNC_ENABLED", "true");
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

it.each(["public", "owner", "service account", "message"])(
  "%s creates one private busy block without contacts, reminders or invitations",
  async entry => {
    if (entry === "service account")
      vi.stubEnv(
        "GOOGLE_SERVICE_ACCOUNT_KEY",
        JSON.stringify({
          client_email: "fixture@example.test",
          private_key: "mock-only",
        })
      );
    if (entry === "message") {
      vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "true");
      await mirrorVisit(
        { googleRefreshToken: "fixture", googleCalendarId: destination },
        row.id,
        { kind: "create", startTime: row.startTime, endTime: row.endTime }
      );
    } else if (entry === "public") {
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
    expect(requestBody.summary).toBe("Busy");
    expect(requestBody.visibility).toBe("private");
    expect(requestBody.reminders).toEqual({ useDefault: false, overrides: [] });
    expect(requestBody.description).toBeUndefined();
    expect(requestBody.start?.dateTime).toBe(visit.startTime.toISOString());
    expect(requestBody.end?.dateTime).toBe(visit.endTime.toISOString());
    expect(requestBody.start?.timeZone).toBe("America/Chicago");
    expect(events.insert).toHaveBeenCalledTimes(1);
    const captured = JSON.stringify([
      requestBody,
      vi.mocked(console.log).mock.calls,
    ]);
    for (const value of [
      client.name,
      client.email,
      visit.serviceType,
      "Synthetic private text",
    ])
      expect(captured).not.toContain(value);
    expect(row.googleEventId).toBe("event-A");
  }
);

it("does not activate Calendar with Gmail credentials alone", async () => {
  vi.stubEnv("GOOGLE_CALENDAR_SYNC_ENABLED", undefined);
  await owner.appointments.create(visit);
  expect(events.insert).not.toHaveBeenCalled();
  expect(row.googleEventId).toBeNull();
});

it.each(["owner", "customer"])(
  "%s moves and cancels a single block on the pinned calendar",
  async actor => {
    calendar.set("B/other", { summary: "unrelated" });
    await owner.appointments.create(visit);
    await expect(
      owner.settings.update({ googleCalendarId: "B" })
    ).rejects.toThrow("pinned");
    expect(destination).toBe("A");
    if (actor === "owner")
      await owner.appointments.update({ id: row.id, ...move });
    else await customerMove();
    expect(events.patch).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        eventId: "event-A",
        calendarId: "A",
        sendUpdates: "none",
        requestBody: expect.objectContaining({
          summary: "Busy",
          description: "",
          visibility: "private",
        }),
      })
    );
    expect(events.insert).toHaveBeenCalledTimes(1);
    expect(events.delete).not.toHaveBeenCalled();
    expect(row.googleEventId).toBe("event-A");
    expect(calendar.get("A/event-A")?.start?.dateTime).toBe(
      move.startTime.toISOString()
    );
    expect(calendar.get("A/event-A")?.end?.dateTime).toBe(
      move.endTime.toISOString()
    );
    if (actor === "owner")
      await owner.appointments.update({ id: row.id, status: "cancelled" });
    else await customer.account.cancelAppointment({ appointmentId: row.id });
    expect(events.delete).toHaveBeenCalledExactlyOnceWith({
      calendarId: "A",
      eventId: "event-A",
      sendUpdates: "none",
    });
    expect([...calendar.keys()]).toEqual(["B/other"]);
  }
);

function expectSyncIssue() {
  expect(createNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      appointmentId: row.id,
      recipient: "yessenia",
      status: "failed",
      deliveryStatus: "calendar_unverified",
    })
  );
  const logged = JSON.stringify([
    vi.mocked(console.warn).mock.calls,
    vi.mocked(console.error).mock.calls,
    vi.mocked(createNotification).mock.calls,
  ]);
  expect(logged).not.toContain("provider private");
  expect(logged).not.toContain(visit.serviceType);
}

it.each(["B", "primary", ""])(
  "never sends the original event ID to an unverified destination (%s)",
  async value => {
    await owner.appointments.create(visit);
    vi.stubEnv("GOOGLE_CALENDAR_ID", value);
    await customerMove();
    expect(row.googleEventId).toBe("event-A");
    expect(calendar.size).toBe(1);
    expect(events.patch).not.toHaveBeenCalled();
    expect(events.delete).not.toHaveBeenCalled();
    expectSyncIssue();
  }
);

it.each(["patch", "delete", "insert"])(
  "preserves local success and reports an uncertain %s separately",
  async op => {
    if (op === "insert")
      events.insert.mockRejectedValueOnce(Error("provider private"));
    await owner.appointments.create(visit);
    if (op === "patch") {
      events.patch.mockRejectedValueOnce(Error("provider private"));
      expect(await customerMove()).toEqual({ success: true });
      expect(events.delete).not.toHaveBeenCalled();
      expect(row.startTime).toEqual(move.startTime);
    } else if (op === "delete") {
      events.delete.mockRejectedValueOnce(Error("provider private"));
      await customer.account.cancelAppointment({ appointmentId: row.id });
      expect(row.status).toBe("cancelled");
    }
    expect(row.googleEventId).toBe(op === "insert" ? null : "event-A");
    expect(events.insert).toHaveBeenCalledTimes(1);
    expectSyncIssue();
  }
);

it("distinguishes an uncertain read from a verified event and sanitizes errors", async () => {
  await owner.appointments.create(visit);
  events.get.mockRejectedValueOnce(Error("provider private"));
  await reconcileCalendar();
  expect(console.warn).toHaveBeenCalledWith(
    "[Reconcile] mismatches:",
    expect.stringContaining("lookup unavailable")
  );
  expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(
    "provider private"
  );
});
