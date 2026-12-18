import { randomBytes } from "node:crypto";
import { parse } from "cookie";
import { trustedOrigin } from "./origin";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import { google } from "googleapis";
import * as db from "../db";
import { effectiveRole, ownerAllowlistConfigured } from "./authz";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import { createSessionToken } from "./session";

// Google redirects the browser back by top-level navigation. Bind the
// short-lived state to this browser and discard it on the first callback.
const stateCookie = () =>
  ENV.isProduction ? "__Host-google_login_state" : "google_login_state";
const stateOptions = () => ({
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: ENV.isProduction,
});

function createOAuth2Client() {
  return new google.auth.OAuth2(
    ENV.googleClientId,
    ENV.googleClientSecret,
    trustedOrigin() + "/api/auth/google/callback"
  );
}

export function registerOAuthRoutes(app: Express, readOnly = false) {
  // Step 1: Redirect to Google consent screen
  app.get("/api/auth/google", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!ENV.googleClientId || !ENV.googleClientSecret) {
      return res.redirect("/login?error=google_unavailable");
    }
    try {
      const state = randomBytes(32).toString("hex");
      const url = createOAuth2Client().generateAuthUrl({
        state,
        scope: ["openid", "email", "profile"],
        prompt: "select_account",
      });
      res.cookie(stateCookie(), state, {
        ...stateOptions(),
        maxAge: 10 * 60 * 1000,
      });
      res.redirect(url);
    } catch {
      res.redirect("/login?error=google_unavailable");
    }
  });

  // Step 2: Google redirects back here with auth code
  app.get("/api/auth/google/callback", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const { state, code } = req.query;
    const expected = parse(req.headers.cookie ?? "")[stateCookie()];
    res.clearCookie(stateCookie(), stateOptions());
    if (
      typeof state !== "string" ||
      !/^[a-f0-9]{64}$/.test(state) ||
      state !== expected ||
      typeof code !== "string" ||
      !code ||
      !ENV.googleClientId ||
      !ENV.googleClientSecret
    )
      return res.redirect("/login?error=auth_failed");

    try {
      const oauth2Client = createOAuth2Client();
      const { tokens } = await oauth2Client.getToken(code);
      if (!tokens.id_token) throw new Error("Google identity required");
      const ticket = await oauth2Client.verifyIdToken({
        idToken: tokens.id_token,
        audience: ENV.googleClientId,
      });
      const identity = ticket.getPayload();
      if (
        !identity?.sub ||
        identity.email_verified !== true ||
        !identity.email?.trim()
      ) {
        return res.redirect("/login?error=auth_failed");
      }
      const email = identity.email.trim().toLowerCase();
      const googleId = `google_${identity.sub}`;
      // The public cutover reads existing links without creating, updating
      // or implicitly linking CRM users. Only the signed Google identity persists.
      let role = effectiveRole({ openId: googleId, email, role: "user" });
      if (readOnly) {
        if (role === "admin" && !email.endsWith("@gmail.com") && !identity.hd) {
          throw new Error("Owner email requires a Google-managed identity");
        }
      } else {
        await db.upsertUser({
          openId: googleId,
          name: identity.name ?? null,
          email,
          loginMethod: "google",
          lastSignedIn: new Date(),
        });
        const user = await db.getUserByOpenId(googleId);
        if (!user || user.email?.toLowerCase() !== email)
          throw new Error("Identity not saved");
        role = effectiveRole(user);
        if (!ENV.isProduction && !ownerAllowlistConfigured()) {
          const allUsers = await db.listUsers();
          if (allUsers.length === 1 && user.role !== "admin") {
            await db.updateUserRole(user.id, "admin");
            role = "admin";
          }
        }
        try {
          await db.ensureUserClientLink(user);
        } catch {
          console.warn("[Auth] user↔client link failed");
        }
      }
      const lifetime = readOnly ? 8 * 60 * 60 * 1000 : ONE_YEAR_MS;
      const sessionToken = await createSessionToken(
        {
          openId: googleId,
          name: identity.name ?? "",
          email,
          googleVerified: true,
        },
        lifetime
      );

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, {
        ...cookieOptions,
        maxAge: lifetime,
      });

      // Role-based landing: owner/admin → admin inbox, customers → their account.
      res.redirect(302, role === "admin" ? "/overview" : "/account");
    } catch {
      console.error("[Auth] Google OAuth callback failed");
      res.redirect("/login?error=auth_failed");
    }
  });

  // Logout
  app.get("/api/auth/logout", (req: Request, res: Response) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    res.redirect("/login");
  });
}
