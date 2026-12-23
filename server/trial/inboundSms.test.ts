import { once } from "node:events";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import express from "express";
import twilio from "twilio";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { signedSmsWebhook } from "./inboundSms";
import { retainedInbox } from "../inbox/store";
import type mysql from "mysql2/promise";

const getConnection = vi.fn();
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
const provider = {
  origin,
  line: form.To,
  token: key,
  account: form.AccountSid,
  synthetic: true,
};
const fixtureGate = {
  read: async <T>(select: () => Promise<T>) => select(),
  write: async <T>(_change: unknown, run: () => Promise<T>) => run(),
};
const pool = { getConnection } as unknown as mysql.Pool;
const inbox = retainedInbox(
  { rx: pool, review: pool },
  randomBytes(32),
  form.To,
  fixtureGate
);
signedSmsWebhook(provider, inbox.receive)(app);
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

test("refuses non-fixture destinations, accounts and keys", () => {
  for (const change of [
    { origin: "https://other.example.test" },
    { line: form.From },
    { token: "" },
    { account: "AC" + "1".repeat(32) },
  ])
    expect(() =>
      signedSmsWebhook({ ...provider, ...change }, inbox.receive)
    ).toThrow();
});

test("the fixture cannot be promoted by changing only its mode, account or URL", () => {
  const origin = "https://yessenia-assistant-production.up.railway.app";
  for (const change of [
    {},
    { origin },
    { origin, account: "AC" + "1".repeat(32), tester: form.From },
  ])
    expect(() =>
      signedSmsWebhook(
        { ...provider, synthetic: false, ...change },
        inbox.receive
      )
    ).toThrow();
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
    query: vi.fn(),
    execute: vi.fn().mockResolvedValue([{}]),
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

test("a stop is specific to the line and sender and stays suppressed after another STOP", async () => {
  const master = randomBytes(32);
  const muted = new Set<string>();
  const db = {
    query: vi.fn(),
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    release: vi.fn(),
    rollback: vi.fn(),
    execute: async (sql: string, params: Buffer[]) => {
      const key = params[0].toString("hex");
      if (sql.startsWith("INSERT INTO sms_opt_out")) {
        if (muted.has(key))
          throw Object.assign(Error(), { code: "ER_DUP_ENTRY" });
        muted.add(key);
      } else if (sql.startsWith("SELECT 1 FROM sms_opt_out"))
        return [muted.has(key) ? [{}] : []];
      else if (!sql.startsWith("INSERT INTO sms_receipts")) throw Error();
      return [{}];
    },
  };
  const connection = {
    ...db,
    getConnection: async () => db,
  } as unknown as mysql.Pool;
  const store = (line: string) =>
    retainedInbox(
      { rx: connection, review: connection },
      master,
      line,
      fixtureGate
    );
  const source = store(form.To);
  for (const letter of ["b", "c"])
    await source.receive({
      from: form.From,
      sid: "SM" + letter.repeat(32),
      body: "STOP",
      optOut: true,
    });
  expect(muted.size).toBe(1);
  expect(await source.suppressed(form.From)).toBe(true);
  expect(await source.suppressed("+12025550123")).toBe(false);
  expect(await store("+12025550133").suppressed(form.From)).toBe(false);
});

test("waits for independent durability after SQL commit and refuses a missing acknowledgment", async () => {
  const committed = vi.fn();
  getConnection.mockResolvedValueOnce({
    query: vi.fn(),
    execute: vi.fn().mockResolvedValue([{}]),
    beginTransaction: vi.fn(),
    commit: committed,
    release: vi.fn(),
    rollback: vi.fn(),
  });
  let release!: () => void;
  const held = new Promise<void>(resolve => {
    release = resolve;
  });
  const write = vi
    .spyOn(fixtureGate, "write")
    .mockImplementationOnce(async (_change, run) => {
      await run();
      await held;
      throw Error("archive unavailable");
    });
  const returned = vi.fn();
  const reply = submit().then(status => {
    returned();
    return status;
  });
  try {
    await vi.waitFor(() => expect(committed).toHaveBeenCalledOnce());
    expect(returned).not.toHaveBeenCalled();
  } finally {
    release();
    write.mockRestore();
  }
  expect(await reply).toBe(503);
});
