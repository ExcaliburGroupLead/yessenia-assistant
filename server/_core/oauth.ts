import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import { google } from "googleapis";
import * as db from "../db";
import { effectiveRole, ownerAllowlistConfigured } from "./authz";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import { createSessionToken } from "./session";

function getRedirectUri(req: Request): string {
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers.host || "localhost:3000";
  return `${proto}://${host}/api/auth/google/callback`;
}

function createOAuth2Client(req: Request) {
  return new google.auth.OAuth2(
    ENV.googleClientId,
    ENV.googleClientSecret,
    getRedirectUri(req)
  );
}

export function registerOAuthRoutes(app: Express) {
  // Step 1: Redirect to Google consent screen
  app.get("/api/auth/google", (req: Request, res: Response) => {
    if (!ENV.googleClientId || !ENV.googleClientSecret) {
      res.status(500).json({
        error: "Google OAuth not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env",
      });
      return;
    }

    const oauth2Client = createOAuth2Client(req);

    const scopes = [
      "openid",
      "https://www.googleapis.com/auth/userinfo.email",
      "https://www.googleapis.com/auth/userinfo.profile",
    ];

    const url = oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: scopes,
      prompt: "consent",
    });

    res.redirect(url);
  });

  // Step 2: Google redirects back here with auth code
  app.get("/api/auth/google/callback", async (req: Request, res: Response) => {
    const code = req.query.code as string | undefined;

    if (!code) {
      res.status(400).json({ error: "Missing authorization code" });
      return;
    }

    try {
      const oauth2Client = createOAuth2Client(req);
      const { tokens } = await oauth2Client.getToken(code);
      oauth2Client.setCredentials(tokens);

      // Get user info from Google
      const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
      const { data: userInfo } = await oauth2.userinfo.get();

      if (!userInfo.id) {
        res.status(400).json({ error: "Could not retrieve Google user ID" });
        return;
      }

      // Create or update user in our database
      const googleId = `google_${userInfo.id}`;
      await db.upsertUser({
        openId: googleId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: "google",
        lastSignedIn: new Date(),
      });

      const user = await db.getUserByOpenId(googleId);
      let role: "user" | "admin" = user ? effectiveRole(user) : "user";
      if (user) {
        // First-user-becomes-admin is a bootstrap convenience for pristine dev
        // databases only — with an owner allowlist configured, the allowlist
        // alone decides who is admin.
        if (!ownerAllowlistConfigured()) {
          const allUsers = await db.listUsers();
          if (allUsers.length === 1 && user.role !== "admin") {
            await db.updateUserRole(user.id, "admin");
            role = "admin";
          }
        }
        // Link this login to its CRM client record (matched by verified email)
        // so customers see their own appointments. Never blocks login.
        try {
          await db.ensureUserClientLink(user);
        } catch (err) {
          console.warn("[Auth] user↔client link failed:", err);
        }
      }

      // Create JWT session
      const sessionToken = await createSessionToken({
        openId: googleId,
        name: userInfo.name || "",
        email: userInfo.email || "",
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, {
        ...cookieOptions,
        maxAge: ONE_YEAR_MS,
      });

      console.log(`[Auth] Google login successful: ${userInfo.email} (${role})`);
      // Role-based landing: owner/admin → admin inbox, customers → their account.
      res.redirect(302, role === "admin" ? "/overview" : "/account");
    } catch (error) {
      console.error("[Auth] Google OAuth callback failed:", error);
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
