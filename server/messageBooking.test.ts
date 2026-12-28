import { beforeEach, expect, it, vi } from "vitest";
import { handleBookingRequest, parseBookingRequest } from "./messageBooking";
import { queryOpenSlots } from "./availabilityService";
import { bookIfOpen } from "./aiBooking";
vi.mock("./availabilityService", () => ({ queryOpenSlots: vi.fn() }));
vi.mock("./aiBooking", () => ({ bookIfOpen: vi.fn() }));
const menu = [60, 90, 120].map((n, i) => ({
  name: `Sports Massage — ${n} Min`,
  durationMinutes: n,
  price: [125, 190, 250][i],
}));
const now = new Date("2030-01-01T03:00:00Z");
const args = {
  body: "Please book a 90-minute Sports Massage tomorrow at 2 PM CT",
  clientId: 7,
  menu,
  now,
  allowBooking: true,
};
const slot = { time: "2030-01-01T20:00:00.000Z", display: "2:00 PM" };
beforeEach(() => vi.resetAllMocks());
it("books only the requested variant and time after strict availability", async () => {
  vi.mocked(queryOpenSlots).mockResolvedValue([slot]);
  vi.mocked(bookIfOpen).mockResolvedValue(92);
  const answer = await handleBookingRequest(args);
  expect(queryOpenSlots).toHaveBeenCalledWith({
    date: "2030-01-01",
    durationMinutes: 90,
    strictCalendar: true,
  });
  expect(bookIfOpen).toHaveBeenCalledWith(
    expect.objectContaining({
      service: menu[1],
      startTime: new Date(slot.time),
    })
  );
  expect(answer?.appointmentId).toBe(92);
  expect(answer?.output.draft_reply_to_client).not.toMatch(
    /deposit|link|payment/i
  );
});
it.each([
  "Book a massage tomorrow at 2 pm",
  "Book Sports 90 min tomorrow",
  "Book Sports Massage 90 min tomorrow at 2 pm or 4 pm",
  "Don't book sports massage 90 min tomorrow at 2 PM",
  "Book Sports Massage 90 min on 2030-02-30 at 2 PM",
  "Book Sports Massage 90 min on 2030-03-10 at 2:30 AM",
  "Book Sports Massage 90 min on 2030-11-03 at 1:30 AM",
  "Book Sports Massage 90 min today at 3 PM",
  "Is Sports Massage 90 min available tomorrow at 2 pm?",
])("does not guess a reservation for %s", async body => {
  expect(
    (await handleBookingRequest({ ...args, body }))?.appointmentId
  ).toBeFalsy();
  expect(bookIfOpen).not.toHaveBeenCalled();
});
it("supports menu-first requests and rejects ambiguous duplicates", () => {
  const body = "Book Sports Massage 60 min on 2030-01-01 at 2:00 PM";
  expect(parseBookingRequest(body, menu, now)?.service).toEqual(menu[0]);
  expect(
    parseBookingRequest(body, [...menu, menu[0]], now)?.service
  ).toBeUndefined();
});
it("returns alternatives for a lost slot and never confirms a failed write or calendar lookup", async () => {
  vi.mocked(queryOpenSlots)
    .mockResolvedValueOnce([
      { time: "2030-01-01T21:00:00Z", display: "3:00 PM" },
    ])
    .mockResolvedValueOnce([slot])
    .mockRejectedValueOnce(Error("busy"));
  expect(
    (await handleBookingRequest(args))?.output.draft_reply_to_client
  ).toContain("3:00 PM");
  expect(bookIfOpen).not.toHaveBeenCalled();
  vi.mocked(bookIfOpen).mockResolvedValue(null);
  for (let n = 0; n < 2; n++)
    expect((await handleBookingRequest(args))?.output.calendar_action).toBe(
      "none"
    );
  expect(bookIfOpen).toHaveBeenCalledTimes(1);
});
