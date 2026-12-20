import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, beforeEach, it, expect, vi } from "vitest";
import { COOKIE_NAME } from "../shared/const";
import { registerOAuthRoutes } from "./_core/oauth";
import { ENV } from "./_core/env";
import { effectiveRole } from "./_core/authz";
import { createSessionToken, verifySessionToken } from "./_core/session";

const mocks = vi.hoisted(() => ({
  token: vi.fn(),
  verify: vi.fn(),
  save: vi.fn(),
  load: vi.fn(),
  link: vi.fn(),
}));
vi.mock("./db", () => ({
  upsertUser: mocks.save,
  getUserByOpenId: mocks.load,
  ensureUserClientLink: mocks.link,
}));
vi.mock("googleapis", () => ({
  google: {
    auth: {
      OAuth2: class {
        constructor(
          _id: string,
          _secret: string,
          private callback: string
        ) {}
        generateAuthUrl({ state }: { state: string }) {
          return (
            "https://accounts.google.com/?" +
            new URLSearchParams({ state, redirect_uri: this.callback })
          );
        }
        getToken = mocks.token;
        verifyIdToken = mocks.verify;
      },
    },
  },
}));

let server: Server, base: string;
const original = { ...ENV };
beforeAll(async () => {
  vi.stubEnv("PUBLIC_BASE_URL", "https://studio.example.test");
  vi.stubEnv("NODE_ENV", "production");
  const app = express();
  app.set("trust proxy", 1);
  registerOAuthRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});
afterAll(() => {
  server.close();
  Object.assign(ENV, original);
  vi.unstubAllEnvs();
});
const email = "owner@example.test";
const user = { openId: "google_123", email, role: "user" as const };
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(ENV, {
    isProduction: true,
    googleClientId: "test-id",
    googleClientSecret: "fixture",
    cookieSecret: "fixture".repeat(6),
    ownerEmail: email,
    ownerOpenId: "",
  });
  mocks.token.mockResolvedValue({ tokens: { id_token: "synthetic-id" } });
  mocks.verify.mockResolvedValue({
    getPayload: () => ({
      email: email.toUpperCase(),
      sub: "123",
      email_verified: true,
    }),
  });
  mocks.load.mockResolvedValue(user);
});
async function begin() {
  const start = await fetch(base + "/api/auth/google", { redirect: "manual" });
  const auth = new URL(start.headers.get("location")!);
  expect(auth.searchParams.get("redirect_uri")).toBe(
    "https://studio.example.test/api/auth/google/callback"
  );
  const state = auth.searchParams.get("state")!;
  const header = start.headers.get("set-cookie")!;
  expect(header).toContain("HttpOnly");
  expect(header).toContain("SameSite=Lax");
  expect(header).toContain("Secure");
  expect(header).toContain("Max-Age=600");
  return { state, cookie: header.split(";")[0] };
}
function finish(state: string, cookie = "") {
  return fetch(
    base + "/api/auth/google/callback?code=synthetic&state=" + state,
    { redirect: "manual", headers: { cookie, "x-forwarded-proto": "https" } }
  );
}
it("validates the Google ID token, normalizes the verified owner email and sets an owner session", async () => {
  const { state, cookie } = await begin();
  const response = await finish(state, cookie);
  expect(mocks.verify).toHaveBeenCalledWith({
    idToken: "synthetic-id",
    audience: "test-id",
  });
  expect(response.headers.get("location")).toBe("/settings");
  const cookies = response.headers.getSetCookie();
  expect(cookies[0]).toContain("Expires=Thu, 01 Jan 1970");
  const token = cookies
    .find(x => x.startsWith(COOKIE_NAME + "="))!
    .split(";")[0]
    .split("=")[1];
  expect(await verifySessionToken(token)).toMatchObject({
    email,
    openId: user.openId,
  });
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ email }));
  expect(mocks.link).toHaveBeenCalledOnce();
});
it("requires the same browser state before exchanging a code", async () => {
  const a = await begin(),
    b = await begin();
  for (const res of [
    await finish(a.state),
    await finish(a.state, b.cookie),
    await finish("", a.cookie),
  ])
    expect(res.headers.get("location")).toBe("/login?error=auth_failed");
  expect(mocks.token).not.toHaveBeenCalled();
});
it("does not link an unverified identity", async () => {
  const { state, cookie } = await begin();
  mocks.verify.mockResolvedValue({
    getPayload: () => ({ sub: "123", email, email_verified: false }),
  });
  expect((await finish(state, cookie)).headers.get("location")).toBe(
    "/login?error=auth_failed"
  );
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.link).not.toHaveBeenCalled();
});
it("cannot use a customer link or an older Google session as an owner", async () => {
  expect(
    effectiveRole({ ...user, openId: "magic:" + email, role: "admin" })
  ).toBe("user");
  const old = await createSessionToken({ ...user, name: "Synthetic" });
  expect(await verifySessionToken(old)).toBeNull();
});
it.each(["", "other@example.test"])(
  "no first sign-in promotion for an unlisted customer",
  async ownerEmail => {
    Object.assign(ENV, { ownerEmail });
    const { state, cookie } = await begin();
    expect((await finish(state, cookie)).headers.get("location")).toBe(
      "/account"
    );
    expect(effectiveRole({ ...user, role: "admin" })).toBe("user");
  }
);
