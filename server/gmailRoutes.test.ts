/** HTTP trust-boundary tests: localhost Express, all providers and persistence injected. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { registerGmailRoutes } from "./gmailRoutes";
import { GmailHistoryError } from "./integrations/gmail";

const origin = "https://practice.example.com";
const audience = `${origin}/api/webhooks/gmail/push`;
const principal = "gmail-push@synthetic.iam.gserviceaccount.com";
const subscription = "projects/synthetic/subscriptions/gmail";
const state = "a".repeat(64);
const currentClaims = () => ({
  iss: "https://accounts.google.com",
  aud: audience,
  sub: "synthetic-service-id",
  iat: Math.floor(Date.now() / 1000) - 30,
  exp: Math.floor(Date.now() / 1000) + 300,
  email: principal,
  email_verified: true,
});
const notification = (
  payload: unknown = {
    emailAddress: "mailbox@example.com",
    historyId: "999999999999999999",
  }
) => ({
  subscription,
  message: {
    messageId: "delivery1",
    data: Buffer.from(JSON.stringify(payload)).toString("base64"),
  },
});
let server: Server;
let base: string;
let deps: ReturnType<typeof dependencies>;
const processEmail = vi.fn(async () => undefined);
function dependencies() {
  return {
    admin: vi.fn(async () => ({ id: 7, session: "synthetic-session" })),
    configured: vi.fn(() => true),
    authUrl: vi.fn(() => "https://accounts.google.com/mock-consent"),
    issueGmailState: vi.fn(async () => state),
    consumeGmailState: vi.fn(async () => true),
    exchange: vi.fn(async () => ({
      refreshToken: "synthetic-refresh",
      accessToken: "synthetic-access",
      email: "MAILBOX@EXAMPLE.COM",
    })),
    saveGmailConnection: vi.fn(async () => undefined),
    verifyToken: vi.fn(async () => currentClaims()),
    claimGmailSync: vi.fn(async () => ({
      id: 1,
      mailbox: "mailbox@example.com",
      generation: 2,
      historyId: "123456789012345678",
      status: "ready",
      watchExpiresAt: new Date(Date.now()+86400000),
      syncLease: "lease",
      syncLeaseUntil: new Date(Date.now() + 120000),
      lease: "lease",
      refreshToken: "synthetic-refresh",
    })),
    history: vi.fn(async () => ({
      historyId: "999999999999999999",
      messages: [],
    })),
    commitGmailHistory: vi.fn(async () => undefined),
    drainGmailInbox: vi.fn(async () => undefined),
    releaseGmailSync: vi.fn(async () => undefined),
  };
}
beforeEach(async () => {
  vi.stubEnv("PUBLIC_BASE_URL", origin);
  vi.stubEnv("GMAIL_PUBSUB_AUDIENCE", audience);
  vi.stubEnv("GMAIL_PUBSUB_SERVICE_ACCOUNT", principal);
  vi.stubEnv("GMAIL_PUBSUB_SUBSCRIPTION", subscription);
  deps = dependencies();
  processEmail.mockClear();
  const app = express();
  app.use(express.json({ limit: "64kb" }));
  registerGmailRoutes(
    app,
    processEmail,
    deps as Parameters<typeof registerGmailRoutes>[2]
  );
  server = await new Promise<Server>(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve()))
  );
  vi.unstubAllEnvs();
});
const get = (path: string, headers: Record<string, string> = {}) =>
  fetch(base + path, { redirect: "manual", headers });
const push = (
  body: unknown = notification(),
  authorization: string | undefined = "Bearer synthetic.jwt.token"
) =>
  fetch(base + "/api/webhooks/gmail/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify(body),
    redirect: "manual",
  });
function noProviderHistory() {
  expect(deps.claimGmailSync).not.toHaveBeenCalled();
  expect(deps.history).not.toHaveBeenCalled();
  expect(deps.commitGmailHistory).not.toHaveBeenCalled();
  expect(deps.drainGmailInbox).not.toHaveBeenCalled();
}

describe("Gmail OAuth HTTP boundaries", () => {
  it("requires administrator session at start and callback before any state or provider action", async () => {
    deps.admin.mockResolvedValue(null as never);
    expect((await get("/api/oauth/google/start")).status).toBe(403);
    expect(
      (await get(`/api/oauth/google/callback?state=${state}&code=code`)).status
    ).toBe(403);
    expect(deps.issueGmailState).not.toHaveBeenCalled();
    expect(deps.consumeGmailState).not.toHaveBeenCalled();
    expect(deps.exchange).not.toHaveBeenCalled();
  });
  it("uses configured origin regardless of Host and rejects query override", async () => {
    const result = await get("/api/oauth/google/start", {
      Host: "attacker.example.com",
    });
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe(
      "https://accounts.google.com/mock-consent"
    );
    expect(deps.issueGmailState).toHaveBeenCalledWith(
      7,
      "synthetic-session",
      origin
    );
    expect(deps.authUrl).toHaveBeenCalledWith(origin, state);
    expect(
      (await get("/api/oauth/google/start?origin=https://attacker.example.com"))
        .status
    ).toBe(400);
    expect(deps.issueGmailState).toHaveBeenCalledTimes(1);
  });
  it("fails closed for invalid configured origin or missing production origin", async () => {
    vi.stubEnv("PUBLIC_BASE_URL", "https://practice.example.com/attacker-path");
    expect((await get("/api/oauth/google/start")).status).toBe(503);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PUBLIC_BASE_URL", "");
    vi.stubEnv("RAILWAY_PUBLIC_DOMAIN", "");
    expect((await get("/api/oauth/google/start")).status).toBe(503);
    expect(deps.issueGmailState).not.toHaveBeenCalled();
  });
  it("rejects missing, expired, consumed and wrong-session state before token exchange", async () => {
    expect((await get("/api/oauth/google/callback?code=code")).status).toBe(
      400
    );
    expect(deps.consumeGmailState).not.toHaveBeenCalled();
    deps.consumeGmailState.mockResolvedValue(false);
    for (const value of ["expired", "consumed", state])
      expect(
        (await get(`/api/oauth/google/callback?state=${value}&code=code`))
          .status
      ).toBe(400);
    expect(deps.consumeGmailState).toHaveBeenLastCalledWith(
      state,
      7,
      "synthetic-session",
      origin
    );
    expect(deps.exchange).not.toHaveBeenCalled();
  });
  it("consumes valid state once before exchange, saves dedicated mailbox and fixed redirect", async () => {
    deps.consumeGmailState
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const response = await get(
      `/api/oauth/google/callback?state=${state}&code=synthetic-code&origin=https://attacker.example.com`,
      { Host: "attacker.example.com" }
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "/settings?gmail_connected=1"
    );
    expect(deps.exchange).toHaveBeenCalledWith("synthetic-code", origin);
    expect(deps.saveGmailConnection).toHaveBeenCalledWith(
      "synthetic-refresh",
      "mailbox@example.com"
    );
    expect(deps.consumeGmailState.mock.invocationCallOrder[0]).toBeLessThan(
      deps.exchange.mock.invocationCallOrder[0]
    );
    expect(
      (
        await get(
          `/api/oauth/google/callback?state=${state}&code=synthetic-code`
        )
      ).status
    ).toBe(400);
    expect(deps.exchange).toHaveBeenCalledTimes(1);
  });
  it("consumes state on denial and rejects malformed codes without exchanging", async () => {
    const denied = await get(
      `/api/oauth/google/callback?state=${state}&error=access_denied`
    );
    expect(denied.headers.get("location")).toBe(
      "/settings?gmail_error=access_denied"
    );
    expect(
      (await get(`/api/oauth/google/callback?state=${state}&code=a&code=b`))
        .status
    ).toBe(400);
    expect(deps.exchange).not.toHaveBeenCalled();
    expect(deps.saveGmailConnection).not.toHaveBeenCalled();
  });
  it("uses fixed sanitized error redirect for token or storage failure", async () => {
    deps.exchange.mockRejectedValue(new Error("private token contents"));
    const response = await get(
      `/api/oauth/google/callback?state=${state}&code=synthetic-code`
    );
    expect(response.headers.get("location")).toBe(
      "/settings?gmail_error=connection_failed"
    );
    expect(await response.text()).not.toContain("private token");
  });
});

describe("Gmail Pub/Sub HTTP boundaries", () => {
  it("requires configured verifier and bearer token before any processing", async () => {
    expect((await push(notification(), "")).status).toBe(403);
    expect(deps.verifyToken).not.toHaveBeenCalled();
    vi.stubEnv("GMAIL_PUBSUB_AUDIENCE", "");
    expect((await push()).status).toBe(503);
    noProviderHistory();
  });
  it("rejects invalid signature verification", async () => {
    deps.verifyToken.mockRejectedValue(new Error("bad signature"));
    expect((await push()).status).toBe(403);
    expect(deps.verifyToken).toHaveBeenCalledWith(
      "synthetic.jwt.token",
      audience
    );
    noProviderHistory();
  });
  it.each([
    { aud: "https://attacker.example.com" },
    { email: "attacker@example.com" },
    { email_verified: false },
    { iss: "https://attacker.example.com" },
    { exp: 1 },
  ])("rejects wrong verified JWT claims %j", async patch => {
    deps.verifyToken.mockResolvedValue({ ...currentClaims(), ...patch });
    expect((await push()).status).toBe(403);
    noProviderHistory();
  });
  it("rejects wrong subscription and malformed data after JWT verification", async () => {
    const wrong = notification();
    wrong.subscription = "projects/attacker/subscriptions/other";
    expect((await push(wrong)).status).toBe(400);
    const malformed = notification();
    malformed.message.data = "!invalid";
    expect((await push(malformed)).status).toBe(400);
    expect(
      (
        await push(
          notification({ emailAddress: "not-email", historyId: "123" })
        )
      ).status
    ).toBe(400);
    noProviderHistory();
  });
  it("uses persisted cursor, commits before draining and acknowledges after processing", async () => {
    const response = await push();
    expect(response.status).toBe(204);
    expect(deps.claimGmailSync).toHaveBeenCalledWith("mailbox@example.com");
    expect(deps.history).toHaveBeenCalledWith(
      "synthetic-refresh",
      "123456789012345678"
    );
    expect(deps.commitGmailHistory).toHaveBeenCalledWith(
      expect.objectContaining({ historyId: "123456789012345678" }),
      { historyId: "999999999999999999", messages: [] }
    );
    expect(deps.commitGmailHistory.mock.invocationCallOrder[0]).toBeLessThan(
      deps.drainGmailInbox.mock.invocationCallOrder[0]
    );
    expect(deps.drainGmailInbox).toHaveBeenCalledWith(processEmail);
    expect(deps.releaseGmailSync).not.toHaveBeenCalled();
  });
  it("returns retryable failure without committing on history fetch failure", async () => {
    deps.history.mockRejectedValue(
      new GmailHistoryError("HISTORY_FETCH_FAILED")
    );
    expect((await push()).status).toBe(503);
    expect(deps.releaseGmailSync).toHaveBeenCalledWith("lease", false);
    expect(deps.commitGmailHistory).not.toHaveBeenCalled();
    expect(deps.drainGmailInbox).not.toHaveBeenCalled();
  });
  it("marks expired history for approved resync, never silently advances", async () => {
    deps.history.mockRejectedValue(new GmailHistoryError("HISTORY_EXPIRED"));
    expect((await push()).status).toBe(409);
    expect(deps.releaseGmailSync).toHaveBeenCalledWith("lease", true);
    expect(deps.commitGmailHistory).not.toHaveBeenCalled();
  });
  it.each([
    ["MAILBOX_MISMATCH", 403],
    ["GMAIL_BASELINE_REQUIRED", 409],
    ["GMAIL_SYNC_BUSY", 503],
  ] as const)("rejects sync gate %s", async (code, status) => {
    deps.claimGmailSync.mockRejectedValue(new Error(code));
    expect((await push()).status).toBe(status);
    expect(deps.history).not.toHaveBeenCalled();
    expect(deps.releaseGmailSync).not.toHaveBeenCalled();
  });
  it("retries commit/drain failures instead of acknowledging lost work", async () => {
    deps.commitGmailHistory.mockRejectedValueOnce(
      new Error("storage unavailable")
    );
    expect((await push()).status).toBe(503);
    expect(deps.releaseGmailSync).toHaveBeenCalledWith("lease", false);
    expect(deps.drainGmailInbox).not.toHaveBeenCalled();
    deps.drainGmailInbox.mockRejectedValueOnce(
      new Error("durable work still pending")
    );
    expect((await push()).status).toBe(503);
    expect(deps.commitGmailHistory).toHaveBeenCalledTimes(2);
    expect(deps.releaseGmailSync).toHaveBeenCalledTimes(1);
  });
});
