import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Express, Request, Response } from "express";

const mocks = vi.hoisted(() => ({
  getMagicLinkToken: vi.fn(),
  markMagicLinkUsed: vi.fn(),
  createMagicLinkToken: vi.fn(),
  upsertUser: vi.fn(),
  getUserByOpenId: vi.fn(),
  ensureUserClientLink: vi.fn(),
  getBusinessSettings: vi.fn(),
  createSessionToken: vi.fn(),
  sendResendEmail: vi.fn(),
  sendEmail: vi.fn(),
}));
vi.mock("./db", () => mocks);
vi.mock("./_core/session", () => ({ createSessionToken: mocks.createSessionToken }));
vi.mock("./integrations/resend", () => ({
  isResendConfigured: () => true,
  sendResendEmail: mocks.sendResendEmail,
}));
vi.mock("./integrations/gmail", () => ({ sendEmail: mocks.sendEmail }));

import { registerMagicLinkRoutes } from "./_core/magicLink";

describe("magic-link callback recovery signal", () => {
  const now = new Date("2026-11-28T15:00:00.000Z");
  let callback: (req: Request, res: Response) => Promise<void>;
  let response: { redirect: ReturnType<typeof vi.fn>; cookie: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const app = {
      post: vi.fn(),
      get: vi.fn((path: string, handler: typeof callback) => {
        expect(path).toBe("/api/auth/magic/callback");
        callback = handler;
      }),
    };
    registerMagicLinkRoutes(app as unknown as Express);
    response = { redirect: vi.fn(), cookie: vi.fn() };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function expectNoAuthenticationWritesOrSends() {
    for (const spy of [mocks.markMagicLinkUsed, mocks.createMagicLinkToken,
      mocks.upsertUser, mocks.getUserByOpenId, mocks.ensureUserClientLink,
      mocks.createSessionToken, mocks.getBusinessSettings,
      mocks.sendResendEmail, mocks.sendEmail, response.cookie]) {
      expect(spy).not.toHaveBeenCalled();
    }
  }

  it.each(["missing", "unknown", "used", "expired"] as const)(
    "%s token redirects to link_expired without consuming tokens or creating a session",
    async kind => {
      const token = "synthetic-recovery-token";
      const row = {
        id: 1, token, email: "synthetic@example.com", createdAt: now,
        expiresAt: new Date(+now + 60_000), usedAt: null as Date | null,
        ipAddress: null,
      };
      if (kind === "used") row.usedAt = new Date(+now - 1000);
      if (kind === "expired") row.expiresAt = new Date(+now - 1);
      mocks.getMagicLinkToken.mockResolvedValue(kind === "unknown" ? undefined : row);
      await callback({ query: kind === "missing" ? {} : { token } } as Request, response as unknown as Response);
      expect(response.redirect).toHaveBeenCalledTimes(1);
      expect(response.redirect).toHaveBeenCalledWith("/login?error=link_expired");
      if (kind === "missing") expect(mocks.getMagicLinkToken).not.toHaveBeenCalled();
      else {
        expect(mocks.getMagicLinkToken).toHaveBeenCalledTimes(1);
        expect(mocks.getMagicLinkToken).toHaveBeenCalledWith(token);
      }
      expectNoAuthenticationWritesOrSends();
    },
  );

  it("unexpected lookup failure uses distinct generic auth_failed recovery", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getMagicLinkToken.mockRejectedValue(new Error("Synthetic database failure"));
    await callback({ query: { token: "synthetic-recovery-token" } } as unknown as Request, response as unknown as Response);
    expect(response.redirect).toHaveBeenCalledTimes(1);
    expect(response.redirect).toHaveBeenCalledWith("/login?error=auth_failed");
    expectNoAuthenticationWritesOrSends();
  });
});
