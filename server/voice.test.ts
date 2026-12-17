import express from "express";
import twilio from "twilio";
import type { Server } from "node:http";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { registerWebhooks } from "./webhooks";
import { voiceStatus } from "./voice";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  getBusinessSettings: async () => ({ services: [], phone: "(713) 555-0102" }),
}));

const origin = "https://studio.example.test";
const inbound = "/api/webhooks/twilio/voice";
const screen = inbound + "/screen";
const accept = inbound + "/accept";
const account = "AC" + "0".repeat(32),
  token = "local-test-only";
const line = "+17135550101",
  target = "+17135550102",
  visitor = "+17135550103";
const call = {
  AccountSid: account,
  CallSid: "CA" + "a".repeat(32),
  To: line,
  From: visitor,
  Direction: "inbound",
  CallStatus: "ringing",
};
const leg = {
  ...call,
  CallSid: "CA" + "b".repeat(32),
  ParentCallSid: call.CallSid,
  Direction: "outbound-dial",
  To: target,
  CallStatus: "in-progress",
};
let server: Server;
let local: string;

beforeAll(async () => {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  registerWebhooks(app);
  await new Promise<void>(done => {
    server = app.listen(0, "127.0.0.1", done);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing test listener");
  local = "http://127.0.0.1:" + address.port;
});
afterAll(() => new Promise<void>(done => server.close(() => done())));
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("REVIEW_PROFILE", undefined);
  vi.stubEnv("PUBLIC_BASE_URL", origin + "/");
  vi.stubEnv("TWILIO_ACCOUNT_SID", account);
  vi.stubEnv("TWILIO_AUTH_TOKEN", token);
  vi.stubEnv("TWILIO_VOICE_ENABLED", "true");
  vi.stubEnv("TWILIO_VOICE_NUMBER", line);
  vi.stubEnv("TWILIO_FORWARD_TO", target);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function post(path: string, fields: Record<string, string>, signedPath = path) {
  return fetch(local + path, {
    method: "POST",
    headers: {
      "X-Twilio-Signature": twilio.getExpectedTwilioSignature(
        token,
        origin + signedPath,
        fields
      ),
    },
    body: new URLSearchParams(fields),
  });
}

it.each([
  ["TWILIO_VOICE_ENABLED", undefined],
  ["TWILIO_VOICE_ENABLED", "false"],
  ["NODE_ENV", "development"],
  ["REVIEW_PROFILE", "isolated-synthetic"],
  ["MESSAGING_MOCK", "1"],
  ["TWILIO_ACCOUNT_SID", "bad"],
  ["TWILIO_AUTH_TOKEN", ""],
  ["PUBLIC_BASE_URL", "http://studio.example.test"],
  ["PUBLIC_BASE_URL", origin + "/path"],
  ["TWILIO_FORWARD_TO", line],
  ["TWILIO_VOICE_NUMBER", target],
  ["TWILIO_FORWARD_TO", "bad"],
  ["OWNER_PHONE", line],
  ["ZELLE_RECIPIENT_PHONE", line],
  ["TWILIO_PHONE_NUMBER", target],
])("keeps the route closed for %s=%s", async (key, value) => {
  vi.stubEnv(key, value);
  expect(voiceStatus()).toMatchObject({
    configured: false,
    line: null,
    webhook: null,
  });
  expect((await post(inbound, call)).status).toBe(404);
});

it("exposes only the public number to Contact and hides the private business alias even while off", async () => {
  const api = appRouter.createCaller({ user: null, req: {} } as TrpcContext);
  expect(voiceStatus()).toEqual({
    configured: true,
    requested: true,
    line,
    webhook: origin + inbound,
  });
  expect(await api.booking.info()).toMatchObject({
    phone: line,
    smsTextLine: null,
  });
  vi.stubEnv("TWILIO_VOICE_ENABLED", "false");
  expect(await api.booking.info()).toMatchObject({
    phone: null,
    smsTextLine: null,
  });
});

it("accepts only a valid signature for the exact route and expected initial call", async () => {
  const unsigned = await fetch(local + inbound, {
    method: "POST",
    body: new URLSearchParams(call),
  });
  expect(unsigned.status).toBe(403);
  expect((await post(inbound, call, screen)).status).toBe(403);
  expect((await post(inbound + "?next=other", call)).status).toBe(403);
  for (const changes of [
    { To: visitor },
    { From: target },
    { From: line },
    { AccountSid: "AC" + "3".repeat(32) },
    { Direction: "outbound-dial" },
    { ParentCallSid: leg.CallSid },
    { CallStatus: "completed" },
    { CallSid: "" },
  ]) {
    expect((await post(inbound, { ...call, ...changes })).status).toBe(403);
  }
  expect((await post(screen, call)).status).toBe(403);
  expect((await post(accept, { ...leg, To: line, Digits: "1" })).status).toBe(
    403
  );
});

it("dials only the configured private phone with screening on the second leg", async () => {
  const response = await post(inbound, { ...call, destination: visitor });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("content-type")).toContain("text/xml");
  const xml = await response.text();
  expect(xml.match(/<Dial /g)).toHaveLength(1);
  expect(xml).toContain('answerOnBridge="true"');
  expect(xml).toContain(origin + screen);
  expect(xml).toContain(">" + target + "</Number>");
  expect(xml).not.toContain(visitor);
  const prompt = await (await post(screen, leg)).text();
  expect(prompt).toContain(origin + accept);
  expect(prompt).toContain("Press one");
  expect(prompt).toContain("</Gather><Hangup");
  for (const Digits of ["", "0", "11"]) {
    const declined = await (await post(accept, { ...leg, Digits })).text();
    expect(declined).toContain("<Hangup");
    expect(declined).not.toContain("<Dial");
  }
  const accepted = await (await post(accept, { ...leg, Digits: "1" })).text();
  expect(accepted).toContain("Connecting.");
  expect(accepted).not.toMatch(/<Hangup|<Dial/);
});
