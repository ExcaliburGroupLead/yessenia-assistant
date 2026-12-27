import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ list: vi.fn(), query: vi.fn() }));
vi.mock("googleapis", () => ({
  google: {
    calendar: () => ({
      events: { list: mocks.list },
      freebusy: { query: mocks.query },
    }),
  },
}));
vi.mock("./integrations/gmail", () => ({
  isGoogleConfigured: () => true,
  createOAuth2Client: () => ({ setCredentials: vi.fn() }),
}));
import { getCalendarBusyTimes } from "./integrations/googleCalendar";
const start = "2026-03-08T14:00:00Z",
  end = "2026-03-08T15:00:00Z";
const event = (id: string) => ({
  id,
  start: { dateTime: start },
  end: { dateTime: end },
});
const read = (options = { excludeEventId: "own", strict: true }) =>
  getCalendarBusyTimes("fake", "test", new Date(start), new Date(end), options);
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GOOGLE_CALENDAR_SYNC_ENABLED", "true");
  vi.stubEnv("GOOGLE_CALENDAR_ID", "test");
});
afterEach(() => vi.unstubAllEnvs());
describe("calendar availability", () => {
  it("paginates and excludes only the exact event, preserving unrelated overlap and recurring instances", async () => {
    mocks.list
      .mockResolvedValueOnce({
        data: { items: [event("own"), event("other")], nextPageToken: "next" },
      })
      .mockResolvedValueOnce({
        data: { items: [{ ...event("instance"), recurringEventId: "own" }] },
      });
    expect(await read()).toHaveLength(2);
    expect(mocks.list.mock.calls[0][0]).toMatchObject({
      singleEvents: true,
      showDeleted: false,
    });
    expect(mocks.list.mock.calls[1][0].pageToken).toBe("next");
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("follows an empty page and uses calendar timezone for exclusive all-day DST boundaries", async () => {
    mocks.list
      .mockResolvedValueOnce({ data: { nextPageToken: "next" } })
      .mockResolvedValueOnce({
        data: {
          timeZone: "America/New_York",
          items: [
            {
              id: "all-day",
              start: { date: "2026-03-08" },
              end: { date: "2026-03-09" },
            },
          ],
        },
      });
    expect(await read()).toEqual([
      { start: "2026-03-08T05:00:00.000Z", end: "2026-03-09T04:00:00.000Z" },
    ]);
  });
  it("ignores cancelled and transparent events", async () => {
    mocks.list.mockResolvedValue({
      data: {
        items: [
          { id: "cancel", status: "cancelled" },
          { id: "free", transparency: "transparent" },
        ],
      },
    });
    expect(await read()).toEqual([]);
  });
  it.each([
    { items: [event("good"), { id: "bad" }] },
    { items: [{ ...event("bad"), end: { dateTime: start } }] },
    { items: [{ start: { dateTime: start }, end: { dateTime: end } }] },
    {
      timeZone: "invalid",
      items: [
        {
          id: "bad",
          start: { date: "2026-03-08" },
          end: { date: "2026-03-09" },
        },
      ],
    },
    { items: "invalid" },
  ])(
    "fails closed on malformed event data without returning partial slots",
    async data => {
      mocks.list.mockResolvedValue({ data });
      await expect(read()).rejects.toThrow("could not be verified");
    }
  );
  it("rejects pagination cycles", async () => {
    mocks.list.mockResolvedValue({
      data: { items: [], nextPageToken: "again" },
    });
    await expect(read()).rejects.toThrow("could not be verified");
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });
  it("throws on provider failure in strict mode and preserves legacy fallback", async () => {
    mocks.query.mockRejectedValue(new Error("provider failure"));
    await expect(read({ strict: true, excludeEventId: "" })).rejects.toThrow(
      "could not be verified"
    );
    expect(await read({ strict: false, excludeEventId: "" })).toEqual([]);
  });
  it("rejects missing configuration in strict mode", async () => {
    await expect(
      getCalendarBusyTimes(null, null, new Date(start), new Date(end), {
        strict: true,
      })
    ).rejects.toThrow("could not be verified");
  });
  it.each([
    { errors: [{ reason: "forbidden" }], busy: [] },
    { busy: [{ start, end: start }] },
    {},
  ])("rejects incomplete freebusy responses", async result => {
    mocks.query.mockResolvedValue({ data: { calendars: { test: result } } });
    await expect(read({ strict: true, excludeEventId: "" })).rejects.toThrow(
      "could not be verified"
    );
  });
});
