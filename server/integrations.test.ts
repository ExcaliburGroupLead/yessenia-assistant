/**
 * Integration Tests — Twilio SMS & Gmail
 * ───────────────────────────────────────
 * Tests the helper functions in server/integrations/twilio.ts and
 * server/integrations/gmail.ts without requiring real credentials.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

// ─── Twilio Tests ─────────────────────────────────────────────────────────────

import {
  isTwilioConfigured,
  getTwilioPhone,
  parseInboundSms,
  buildConfirmationSms,
  buildReminderSms,
  sendSms,
} from "./integrations/twilio";

describe("Twilio — isTwilioConfigured", () => {
  it("returns false when env vars are missing", () => {
    const origSid = process.env.TWILIO_ACCOUNT_SID;
    const origToken = process.env.TWILIO_AUTH_TOKEN;
    const origPhone = process.env.TWILIO_PHONE_NUMBER;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_PHONE_NUMBER;

    expect(isTwilioConfigured()).toBe(false);

    process.env.TWILIO_ACCOUNT_SID = origSid;
    process.env.TWILIO_AUTH_TOKEN = origToken;
    process.env.TWILIO_PHONE_NUMBER = origPhone;
  });

  it("returns true when all three env vars are set", () => {
    process.env.TWILIO_ACCOUNT_SID = "ACtest";
    process.env.TWILIO_AUTH_TOKEN = "testtoken";
    process.env.TWILIO_PHONE_NUMBER = "+15550001234";

    expect(isTwilioConfigured()).toBe(true);

    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_PHONE_NUMBER;
  });
});

describe("Twilio — getTwilioPhone", () => {
  it("returns null when TWILIO_PHONE_NUMBER is not set", () => {
    const orig = process.env.TWILIO_PHONE_NUMBER;
    delete process.env.TWILIO_PHONE_NUMBER;
    expect(getTwilioPhone()).toBeNull();
    process.env.TWILIO_PHONE_NUMBER = orig;
  });

  it("returns the phone number when set", () => {
    process.env.TWILIO_PHONE_NUMBER = "+15550009999";
    expect(getTwilioPhone()).toBe("+15550009999");
    delete process.env.TWILIO_PHONE_NUMBER;
  });
});

describe("Twilio — parseInboundSms", () => {
  it("extracts from, body, and messageSid from Twilio webhook payload", () => {
    const payload = {
      From: "+15551234567",
      To: "+15559876543",
      Body: "Hi, I'd like to book a massage",
      MessageSid: "SMtest123",
      NumMedia: "0",
    };

    const result = parseInboundSms(payload);

    expect(result.from).toBe("+15551234567");
    expect(result.to).toBe("+15559876543");
    expect(result.body).toBe("Hi, I'd like to book a massage");
    expect(result.messageSid).toBe("SMtest123");
    expect(result.numMedia).toBe(0);
  });

  it("handles missing fields gracefully", () => {
    const result = parseInboundSms({});
    expect(result.from).toBe("");
    expect(result.body).toBe("");
    expect(result.numMedia).toBe(0);
  });
});

describe("Twilio — buildConfirmationSms", () => {
  it("includes client name, service, and business name", () => {
    const apptTime = new Date("2026-04-15T14:00:00");
    const msg = buildConfirmationSms("Sofia", "Swedish Massage", apptTime, "Serenity Studio");

    expect(msg).toContain("Sofia");
    expect(msg).toContain("Swedish Massage");
    expect(msg).toContain("Serenity Studio");
    expect(msg).toContain("confirmed");
  });
});

describe("Twilio — buildReminderSms", () => {
  it("includes client name, service, and actual appointment date", () => {
    const apptTime = new Date("2026-04-16T15:00:00Z");
    const msg = buildReminderSms("Marcus", "Deep Tissue Massage", apptTime, "Serenity Studio");

    expect(msg).toContain("Marcus");
    expect(msg).toContain("Deep Tissue Massage");
    expect(msg).toContain("Thursday, April 16");
    expect(msg).not.toContain("tomorrow");
  });
});

describe("Twilio — sendSms (unconfigured)", () => {
  it("returns success=false when Twilio is not configured", async () => {
    const origSid = process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_ACCOUNT_SID;

    const result = await sendSms("+15550001234", "Test message");

    expect(result.success).toBe(false);
    expect(result.error).toContain("not configured");

    process.env.TWILIO_ACCOUNT_SID = origSid;
  });
});

// ─── Gmail Tests ──────────────────────────────────────────────────────────────

import {
  isGoogleConfigured,
  decodeGmailPushNotification,
  buildConfirmationEmail,
  buildReminderEmail,
  getGmailAuthUrl,
} from "./integrations/gmail";

describe("Gmail — isGoogleConfigured", () => {
  it("returns false when credentials are missing", () => {
    const origId = process.env.GOOGLE_CLIENT_ID;
    const origSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    expect(isGoogleConfigured()).toBe(false);

    process.env.GOOGLE_CLIENT_ID = origId;
    process.env.GOOGLE_CLIENT_SECRET = origSecret;
  });

  it("returns true when both credentials are set", () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";

    expect(isGoogleConfigured()).toBe(true);

    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  });
});

describe("Gmail — decodeGmailPushNotification", () => {
  it("decodes a base64-encoded Pub/Sub payload", () => {
    const payload = { emailAddress: "yessenia@gmail.com", historyId: "12345" };
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64");

    const result = decodeGmailPushNotification(encoded);

    expect(result.emailAddress).toBe("yessenia@gmail.com");
    expect(result.historyId).toBe("12345");
  });
});

describe("Gmail — buildConfirmationEmail", () => {
  it("returns subject, body, and htmlBody with correct content", () => {
    const apptTime = new Date("2026-04-15T14:00:00");
    const { subject, body, htmlBody } = buildConfirmationEmail(
      "Priya",
      "Hot Stone Massage",
      apptTime,
      90,
      140,
      "Serenity Studio",
      "+15550001234"
    );

    expect(subject).toContain("Confirmed");
    expect(subject).toContain("Hot Stone Massage");
    expect(body).toContain("Priya");
    expect(body).toContain("$140.00");
    expect(htmlBody).toContain("Serenity Studio");
    expect(htmlBody).toContain("90 min");
  });

  it("omits price line when price is null", () => {
    const apptTime = new Date("2026-04-15T14:00:00");
    const { body } = buildConfirmationEmail(
      "Amanda",
      "Swedish Massage",
      apptTime,
      60,
      null,
      "Serenity Studio",
      null
    );

    expect(body).not.toContain("$");
  });
});

describe("Gmail — buildReminderEmail", () => {
  it("returns subject with appointment date/time and correct client name", () => {
    const apptTime = new Date("2026-04-16T15:00:00Z");
    const { subject, body } = buildReminderEmail(
      "Derek",
      "Sports Massage",
      apptTime,
      75,
      "Serenity Studio",
      null
    );

    expect(subject).toContain("Thursday, April 16");
    expect(subject).not.toContain("tomorrow");
    expect(subject).toContain("Sports Massage");
    expect(body).toContain("Derek");
    expect(body).toContain("75 min");
  });
});

describe("Gmail — getGmailAuthUrl", () => {
  it("generates a valid Google OAuth URL when credentials are set", () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";

    const url = getGmailAuthUrl("https://myapp.example.com", "synthetic-state-0123456789abcdef0123456789abcdef");

    expect(url).toContain("accounts.google.com");
    expect(url).toContain("gmail");
    expect(url).toContain("offline");

    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  });
});

// ─── Webhook Route Tests ──────────────────────────────────────────────────────

import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(): TrpcContext {
  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-owner",
    email: "yessenia@test.com",
    name: "Yessenia",
    loginMethod: "manus",
    role: "admin",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as TrpcContext["res"],
  };
}

describe("integrations.status (tRPC)", () => {
  it("returns twilio and gmail status objects", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const db = await import("./db");
    const gmail = await import("./gmailState");
    const settings = vi.spyOn(db, "getBusinessSettings").mockResolvedValue(undefined);
    const sync = vi.spyOn(gmail, "getGmailSyncStatus").mockResolvedValue(undefined);
    try {
      const status = await caller.integrations.status();
      expect(status).toHaveProperty("twilio");
      expect(status).toHaveProperty("gmail");
      expect(typeof status.twilio.configured).toBe("boolean");
      expect(typeof status.gmail.configured).toBe("boolean");
      expect(status.gmail.connected).toBe(false);
      expect(status.gmail.syncStatus).toBe("inactive");
    } finally {
      settings.mockRestore();
      sync.mockRestore();
    }
  });
});

describe("integrations.testSms (tRPC)", () => {
  it("returns success=false when Twilio is not configured", async () => {
    const origSid = process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_ACCOUNT_SID;

    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.integrations.testSms({
      to: "+15550001234",
      message: "Test",
    });

    expect(result.success).toBe(false);

    process.env.TWILIO_ACCOUNT_SID = origSid;
  });
});
