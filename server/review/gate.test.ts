import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { jwtVerify } from "jose";
import { installReviewGate, reviewConfig, assertReviewPrepared } from "./gate";
const env = {
  REVIEW_PROFILE: "isolated-synthetic",
  REVIEW_DATABASE_URL: "mysql://localhost/yessenia_review_test",
  REVIEW_DATABASE_ACK: "isolated-synthetic-only",
  REVIEW_OWNER_PASSWORD: "o".repeat(32),
  REVIEW_CUSTOMER_PASSWORD: "c".repeat(32),
  REVIEW_JWT_SECRET: "s".repeat(48),
  REVIEW_PUBLIC_URL: "http://localhost:3000",
};
let server: Server;
afterEach(async () => {
  if (server) await new Promise<void>(r => server.close(() => r()));
});
describe("explicit private review", () => {
  it("refuses direct application boot without the isolating launcher", () => {
    expect(() => assertReviewPrepared()).toThrow("Use start:review");
  });
  it("refuses unsafe or incomplete configuration", () => {
    for (const change of [
      { REVIEW_PROFILE: "" },
      { RAILWAY_ENVIRONMENT_NAME: "production" },
      { REVIEW_DATABASE_URL: "mysql://localhost/production" },
      { REVIEW_DATABASE_ACK: "" },
      { REVIEW_OWNER_PASSWORD: "short" },
      { REVIEW_CUSTOMER_PASSWORD: env.REVIEW_OWNER_PASSWORD },
      { REVIEW_PUBLIC_URL: "http://public.example" },
    ])
      expect(() => reviewConfig({ ...env, ...change })).toThrow();
    expect(reviewConfig(env).origin).toBe(env.REVIEW_PUBLIC_URL);
  });
  it("permits only the explicitly authorized existing Railway test identity", () => {
    const exact = {
      ...env,
      REVIEW_EXISTING_TEST_SITE: "hfc-test-one-week",
      RAILWAY_PROJECT_ID: "4298b741-8b04-4e97-8b05-3a68b034d90c",
      RAILWAY_ENVIRONMENT_ID: "b8a68353-02e6-4cc8-a671-f33b6bead1e3",
      RAILWAY_SERVICE_ID: "40cfcf09-3f3a-4357-978d-b384ff709f4c",
      RAILWAY_ENVIRONMENT_NAME: "production",
      REVIEW_PUBLIC_URL: "https://yessenia-assistant-production.up.railway.app",
    };
    expect(reviewConfig(exact).existingTarget).toBe(true);
    for (const key of [
      "REVIEW_EXISTING_TEST_SITE",
      "RAILWAY_PROJECT_ID",
      "RAILWAY_ENVIRONMENT_ID",
      "RAILWAY_SERVICE_ID",
      "REVIEW_PUBLIC_URL",
    ]) {
      expect(() => reviewConfig({ ...exact, [key]: undefined })).toThrow();
      expect(() => reviewConfig({ ...exact, [key]: "wrong" })).toThrow();
    }
    expect(() =>
      reviewConfig({
        ...exact,
        REVIEW_PUBLIC_URL: exact.REVIEW_PUBLIC_URL + "/",
      })
    ).toThrow();
    expect(() =>
      reviewConfig({
        ...exact,
        REVIEW_DATABASE_URL: "mysql://localhost/railway",
      })
    ).toThrow();
    expect(reviewConfig(env).existingTarget).toBe(false);
  });
  it("gates static and API, isolates identity, blocks integrations, batches and cross-origin writes", async () => {
    const app = express();
    await installReviewGate(app, reviewConfig(env));
    app.use((req, res) => res.json({ cookie: req.headers.cookie }));
    server = createServer(app);
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    const auth = (role: string, password: string) => ({
      authorization: `Basic ${Buffer.from(`${role}:${password}`).toString("base64")}`,
    });
    for (const path of [
      "/",
      "/assets/main.js",
      "/account",
      "/api/health",
      "/api/trpc/auth.me",
    ])
      expect((await fetch(base + path)).status).toBe(401);
    expect(
      (await fetch(base + "/", { headers: auth("__proto__", "undefined") }))
        .status
    ).toBe(401);
    expect((await fetch(base + "/__review_health")).status).toBe(200);
    for (const role of ["owner", "customer"] as const) {
      const headers = auth(
        role,
        env[
          role === "owner"
            ? "REVIEW_OWNER_PASSWORD"
            : "REVIEW_CUSTOMER_PASSWORD"
        ]
      );
      const me = await fetch(base + "/api/trpc/auth.me", {
        headers: { ...headers, cookie: "app_session_id=forged-owner" },
      });
      const cookie = (await me.json()).cookie;
      const jwt = await jwtVerify(
        cookie.split("=")[1],
        new TextEncoder().encode(env.REVIEW_JWT_SECRET)
      );
      expect(jwt.payload.openId).toBe(`review_${role}`);
      for (const path of [
        "/api/webhooks/stripe",
        "/api/auth/magic/request",
        "/api/trpc/settings.update",
        "/api/trpc/campaigns.send",
        "/api/trpc/campaigns.draftText",
        "/api/trpc/messages.forwardToOwner",
        "/api/trpc/packages.purchase",
        "/api/trpc/invoices.links,messages.sendReply",
        "/api/trpc/auth.me,shop.checkout",
        "/api/trpc/%73hop.checkout",
        "/api/media/upload",
        "/API/webhooks/stripe",
      ])
        expect((await fetch(base + path, { headers })).status).toBe(403);
      expect(
        (
          await fetch(base + "/api/trpc/booking.create", {
            method: "POST",
            headers,
          })
        ).status
      ).toBe(403);
      expect(
        (
          await fetch(base + "/api/trpc/booking.create", {
            method: "POST",
            headers: { ...headers, origin: env.REVIEW_PUBLIC_URL },
          })
        ).status
      ).toBe(200);
    }
  });
});
