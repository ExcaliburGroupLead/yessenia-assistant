import { once } from "node:events";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import express from "express";
import twilio from "twilio";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { localSmsReceiver } from "./inboundSms";

const getConnection = vi.hoisted(() => vi.fn());
vi.mock("mysql2/promise", () => ({
  default: { createPool: () => ({ getConnection }) },
}));

const target = new URL("mysql://127.0.0.1/yessie_owner_trial_v1");
const key = randomBytes(32).toString("hex");
const path = "/api/webhooks/twilio/inbound";
const host = "localhost:8443";
const origin = "https://" + host;
const form = {
  MessageSid: "SM" + "a".repeat(32),
  AccountSid: "AC" + "0".repeat(32),
  To: "+12025550100",
  From: "+12025550101",
  NumMedia: "0",
  Body: "Synthetic test",
};

const app = express();
app.set("trust proxy", 1);
localSmsReceiver(target, origin, form.To, key)(app);
let server: ReturnType<typeof app.listen>;
beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});
afterAll(() => {
  server.close();
});

function submit({
  destination = origin + path,
  route = path,
  scheme = "https",
  authority = host,
  payload = new URLSearchParams(form).toString(),
  contentType = "application/x-www-form-urlencoded",
} = {}) {
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  return new Promise<number>((resolve, reject) => {
    request(
      {
        hostname: "127.0.0.1",
        port: address.port,
        path: route,
        method: "POST",
        headers: {
          Host: authority,
          "X-Forwarded-Host": host,
          "X-Forwarded-Proto": scheme,
          "Content-Type": contentType,
          "X-Twilio-Signature": twilio.getExpectedTwilioSignature(
            key,
            destination,
            form
          ),
        },
      },
      res => {
        res.resume();
        resolve(res.statusCode!);
      }
    )
      .on("error", reject)
      .end(payload);
  });
}

test("refuses non-fixture configuration", () => {
  expect(() =>
    localSmsReceiver(
      new URL("mysql://db.example.test/yessie_owner_trial_v1"),
      origin,
      form.To,
      key
    )
  ).toThrow();
  expect(() =>
    localSmsReceiver(
      new URL("mysql://127.0.0.1/practice_copy"),
      origin,
      form.To,
      key
    )
  ).toThrow();
  expect(() =>
    localSmsReceiver(target, "https://example.test", form.To, key)
  ).toThrow();
  expect(() => localSmsReceiver(target, origin, form.From, key)).toThrow();
  expect(() => localSmsReceiver(target, origin, form.To, "")).toThrow();
});

test("requires exact HTTPS host, port, signed path and one unambiguous bounded form before touching storage", async () => {
  getConnection.mockClear();
  for (const input of [
    { authority: "other.example.test" },
    { scheme: "http" },
    { route: path + "/" },
    { route: path + "?x=1" },
    { destination: "https://localhost" + path },
    { destination: "http://" + host + path },
    { destination: origin + path + "/" },
    { destination: "https://other.example.test" + path },
  ])
    expect(await submit(input)).toBe(403);
  expect(await submit({ contentType: "application/json" })).toBe(415);
  expect(
    await submit({ payload: new URLSearchParams(form) + "&Body=extra" })
  ).toBe(400);
  expect(await submit({ payload: "x".repeat(33000) })).toBe(400);
  expect(getConnection).not.toHaveBeenCalled();
});

test("an uncertain commit gets a failure response and never an early acknowledgment", async () => {
  const rollback = vi.fn();
  let releaseCommit!: () => void;
  const held = new Promise<void>(resolve => {
    releaseCommit = resolve;
  });
  const commit = vi.fn(async () => {
    await held;
    throw Error("lost commit response");
  });
  getConnection.mockResolvedValueOnce({
    query: vi.fn().mockResolvedValue([[{ version: 1 }]]),
    execute: vi
      .fn()
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[{ id: 1 }]])
      .mockResolvedValueOnce([{ insertId: 2 }])
      .mockResolvedValueOnce([{}]),
    beginTransaction: vi.fn(),
    commit,
    rollback,
    release: vi.fn(),
  });
  const received = vi.fn();
  const response = submit().then(status => {
    received();
    return status;
  });
  try {
    await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
    expect(received).not.toHaveBeenCalled();
  } finally {
    releaseCommit();
  }
  expect(await response).toBe(503);
  expect(rollback).toHaveBeenCalledOnce();
});
