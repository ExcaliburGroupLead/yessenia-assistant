import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

const fake = vi.hoisted(() => ({
  get: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  setCredentials: vi.fn(),
}));
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  getBusinessSettings: fake.read,
}));
vi.mock("googleapis", () => ({
  google: {
    auth: { JWT: class {} },
    calendar: () => ({
      calendars: { get: fake.get },
      events: { list: fake.list },
    }),
  },
}));
vi.mock("./integrations/gmail", async original => ({
  ...(await original<typeof import("./integrations/gmail")>()),
  createOAuth2Client: () => ({ setCredentials: fake.setCredentials }),
  isGoogleConfigured: () => true,
}));

const id = "studio@example.test";
const credential = "synthetic-token";
const config = { googleCalendarId: id, googleRefreshToken: credential };
const setHeader = vi.fn();
const caller = (role: "admin" | "user" | null) =>
  appRouter.createCaller({
    user: role && { id: 42, role },
    req: { headers: {} },
    res: { setHeader },
  } as unknown as TrpcContext);
const owner = caller("admin");
const check = (expectedId = id) =>
  owner.integrations.checkCalendar({ expectedId });

beforeEach(() => {
  vi.stubEnv("GOOGLE_CALENDAR_ID", "fallback@example.test");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_KEY", undefined);
  fake.read.mockResolvedValue(config);
  fake.get.mockResolvedValue({ data: { id } });
  fake.list.mockResolvedValue({ data: { accessRole: "writer" } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it.each([null, "user"] as const)(
  "rejects %s before DB or Google",
  async role => {
    await expect(
      caller(role).integrations.checkCalendar({ expectedId: id })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fake.read).not.toHaveBeenCalled();
    expect(fake.get).not.toHaveBeenCalled();
  }
);

it("keeps the Google refresh token out of the admin landing page", async () => {
  const settings = await owner.settings.get();
  expect(settings?.googleCalendarId).toBe(id);
  expect(settings).not.toHaveProperty("googleRefreshToken");
});

it.each([
  ["writer", "write_access"],
  ["owner", "write_access"],
  ["writerWithoutPrivateAccess", "write_access"],
  ["reader", "read_only"],
  ["freeBusyReader", "read_only"],
  [undefined, "unavailable"],
])("checks only ID and access role for %s", async (accessRole, expected) => {
  fake.list.mockResolvedValueOnce({ data: { accessRole } });
  expect(await check()).toBe(expected);
  expect(fake.setCredentials).toHaveBeenCalledWith({
    refresh_token: credential,
  });
  expect(setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  expect(fake.get).toHaveBeenCalledExactlyOnceWith(
    { calendarId: id, fields: "id" },
    expect.any(Object)
  );
  expect(fake.list).toHaveBeenCalledExactlyOnceWith(
    { calendarId: id, fields: "accessRole", maxResults: 1 },
    expect.any(Object)
  );
});

it("checks the environment destination with the service identity", async () => {
  vi.stubEnv("GOOGLE_CALENDAR_ID", id);
  vi.stubEnv(
    "GOOGLE_SERVICE_ACCOUNT_KEY",
    JSON.stringify({ client_email: "sa@example.test", private_key: "fixture" })
  );
  fake.read.mockResolvedValue({ ...config, googleCalendarId: null });
  expect(await check()).toBe("write_access");
  expect(fake.setCredentials).not.toHaveBeenCalled();
});

it("does not fall back to a different credential when a key is invalid", async () => {
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_KEY", "invalid");
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await check()).toBe("unavailable");
  expect(fake.setCredentials).not.toHaveBeenCalled();
  expect(fake.get).not.toHaveBeenCalled();
});

it("rejects arbitrary or stale destinations, ambiguous primary and missing credentials", async () => {
  expect(await check("other@example.test")).toBe("changed");
  vi.stubEnv("GOOGLE_CALENDAR_ID", undefined);
  fake.read.mockResolvedValueOnce({ ...config, googleCalendarId: null });
  expect(await check("primary")).toBe("explicit_id_required");
  fake.read.mockResolvedValueOnce({ ...config, googleRefreshToken: null });
  expect(await check()).toBe("unavailable");
  expect(fake.get).not.toHaveBeenCalled();
});

it("refuses a different ID returned by Google", async () => {
  fake.get.mockResolvedValue({ data: { id: "another@example.test" } });
  expect(await check()).toBe("mismatch");
  expect(fake.list).not.toHaveBeenCalled();
});

it("does not leak provider failures or call them successful", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  fake.get.mockRejectedValueOnce(new Error(credential));
  fake.list.mockRejectedValueOnce(new Error(id));
  expect(await check()).toBe("unavailable");
  expect(await check()).toBe("unavailable");
  expect(error).not.toHaveBeenCalled();
});
