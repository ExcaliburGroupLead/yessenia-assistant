import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import crypto from "crypto";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { effectiveRole } from "./authz";
import { getSessionCookieOptions } from "./cookies";
import { createSessionToken } from "./session";

const TOKEN_TTL_MS = 15 * 60 * 1000; // links expire after 15 minutes

function getBaseUrl(req: Request): string {
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers.host || "localhost:3000";
  return `${proto}://${host}`;
}

/** Send via Resend when configured, otherwise the Gmail integration. */
async function sendLoginEmail(to: string, link: string): Promise<boolean> {
  const subject = "Your sign-in link — Yessie's Bodywork";
  const text = `Tap the link below to sign in. It expires in 15 minutes and can only be used once.\n\n${link}\n\nIf you didn't request this, you can safely ignore this email.`;
  try {
    const { isResendConfigured, sendResendEmail } = await import("../integrations/resend");
    if (isResendConfigured()) {
      const result = await sendResendEmail({ to, subject, text });
      return result.success;
    }
    const settings = await db.getBusinessSettings();
    if (settings?.googleRefreshToken) {
      const { sendEmail } = await import("../integrations/gmail");
      const result = await sendEmail({
        to,
        subject,
        body: text,
        refreshToken: settings.googleRefreshToken,
      });
      return result.success;
    }
  } catch (err) {
    console.error("[MagicLink] email send failed:", err);
  }
  return false;
}

/**
 * Passwordless email sign-in, kept from the originally deployed site so
 * existing customers keep their familiar login. Tokens live in the same
 * magic_link_tokens table the live database already has; on success we mint
 * the same session cookie Google OAuth uses, so the rest of the app sees no
 * difference between the two methods.
 */
export function registerMagicLinkRoutes(app: Express) {
  app.post("/api/auth/magic/request", async (req: Request, res: Response) => {
    const email = String(req.body?.email ?? "")
      .trim()
      .toLowerCase();
    if (!email || !email.includes("@") || email.length > 320) {
      res.status(400).json({ ok: false, error: "Enter a valid email address" });
      return;
    }
    try {
      const token = crypto.randomBytes(32).toString("hex");
      await db.createMagicLinkToken({
        email,
        token,
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
        ipAddress: req.ip ?? null,
      });
      const sent = await sendLoginEmail(email, `${getBaseUrl(req)}/api/auth/magic/callback?token=${token}`);
      if (!sent) {
        res.status(503).json({ ok: false, error: "Sign-in emails aren't enabled yet — please use Google sign-in, or reach us through the contact page." });
        return;
      }
    } catch (err) {
      console.error("[MagicLink] request failed:", err);
      res.status(500).json({ ok: false, error: "Something went wrong. Please try again." });
      return;
    }
    // Same response whether or not the address belongs to a known client.
    res.json({ ok: true });
  });

  app.get("/api/auth/magic/callback", async (req: Request, res: Response) => {
    try {
      const token = String(req.query.token ?? "");
      const row = token ? await db.getMagicLinkToken(token) : null;
      if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
        res.redirect("/login?error=link_expired");
        return;
      }
      await db.markMagicLinkUsed(token);

      const openId = `magic:${row.email}`;
      await db.upsertUser({
        openId,
        email: row.email,
        loginMethod: "magic",
        lastSignedIn: new Date(),
      });
      const user = await db.getUserByOpenId(openId);
      if (user) {
        try {
          await db.ensureUserClientLink(user);
        } catch (err) {
          console.warn("[MagicLink] user↔client link failed:", err);
        }
      }

      const sessionToken = await createSessionToken({
        openId,
        name: user?.name ?? "",
        email: row.email,
      });
      res.cookie(COOKIE_NAME, sessionToken, {
        ...getSessionCookieOptions(req),
        maxAge: ONE_YEAR_MS,
      });
      const role = user ? effectiveRole(user) : "user";
      console.log(`[Auth] magic-link login: ${row.email} (${role})`);
      res.redirect(302, role === "admin" ? "/overview" : "/account");
    } catch (err) {
      console.error("[MagicLink] callback failed:", err);
      res.redirect("/login?error=auth_failed");
    }
  });
}
