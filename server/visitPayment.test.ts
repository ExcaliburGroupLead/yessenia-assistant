import { afterEach, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { publicLine } from "./visitPayment";

const store = vi.hoisted(() => ({ mode: "zelle" }));
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  getBusinessSettings: async () => ({
    paymentMode: store.mode,
    services: [],
    phone: "(713) 555-0149",
  }),
}));
const header = vi.fn();
const as = (role?: string) =>
  appRouter.createCaller({
    user: role ? { id: 1, role } : null,
    req: {},
    res: { setHeader: header },
  } as unknown as TrpcContext);
afterEach(() => {
  vi.unstubAllEnvs();
  store.mode = "zelle";
});

it("keeps an aliased payment contact off public responses, even with SMS configured", async () => {
  vi.stubEnv("ZELLE_RECIPIENT_NAME", "Synthetic Payment Only");
  vi.stubEnv("ZELLE_RECIPIENT_PHONE", "+17135550149");
  vi.stubEnv("TWILIO_PHONE_NUMBER", "+17135550149");
  const info = await as().booking.info();
  expect(info).toMatchObject({
    paymentMode: "zelle",
    phone: null,
    smsTextLine: null,
  });
  expect(info).not.toHaveProperty("zelle");
  expect(JSON.stringify(info)).not.toMatch(
    /555-0149|5550149|Synthetic Payment Only/
  );
  expect(publicLine("+17135550148")).toBe("+17135550148");
  for (const role of [undefined, "user"])
    await expect(as(role).settings.visitPayment()).rejects.toThrow();
  expect(await as("admin").settings.visitPayment()).toEqual({
    name: "Synthetic Payment Only",
    phone: "+17135550149",
    qr: null,
  });
  expect(header).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  store.mode = "stripe";
  expect(await as("admin").settings.visitPayment()).toBeNull();
  store.mode = "zelle";
  vi.stubEnv("REVIEW_PROFILE", "isolated-synthetic");
  expect(await as("admin").settings.visitPayment()).toBeNull();
});
it("does not substitute the owner contact or display a malformed code", async () => {
  vi.stubEnv("ZELLE_QR_PNG_BASE64", "not-a-code");
  vi.stubEnv("OWNER_PHONE", "+17135550148");
  expect(publicLine("713-555-0148")).toBeNull();
  expect(await as("admin").settings.visitPayment()).toEqual({
    name: null,
    phone: null,
    qr: null,
  });
});

it("shows only the studio SMS line even when old settings contain an unlabelled private phone", async () => {
  vi.stubEnv("TWILIO_PHONE_NUMBER", "(202) 555-0123");
  vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "false");
  const info = await as().booking.info();
  expect(info).toMatchObject({
    phone: null,
    smsTextLine: "+12025550123",
    automaticMessages: false,
  });
  expect(JSON.stringify(info)).not.toMatch(/555-0149|5550149/);
  for (const raw of [
    "",
    "123",
    "+12025550123 ext 1",
    "+12025550123?body=message",
  ]) {
    vi.stubEnv("TWILIO_PHONE_NUMBER", raw);
    expect((await as().booking.info())?.smsTextLine).toBeNull();
  }
  vi.stubEnv("TWILIO_PHONE_NUMBER", "+12025550123");
  for (const key of [
    "TWILIO_FORWARD_TO",
    "OWNER_PHONE",
    "ZELLE_RECIPIENT_PHONE",
  ]) {
    vi.stubEnv(key, "202.555.0123");
    expect((await as().booking.info())?.smsTextLine).toBeNull();
    vi.stubEnv(key, "");
  }
});
