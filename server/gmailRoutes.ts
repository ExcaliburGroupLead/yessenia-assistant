/** Gmail trust boundaries. Provider access occurs only after authorization checks. */
import type { Express, Request, Response } from "express";
import { parse } from "cookie";
import { google } from "googleapis";
import { COOKIE_NAME } from "../shared/const";
import { createContext } from "./_core/context";
import * as store from "./gmailState";
import {
  decodeGmailPushNotification,
  exchangeCodeForTokens,
  fetchGmailHistory,
  getGmailAuthUrl,
  isGoogleConfigured,
} from "./integrations/gmail";

export function gmailTrustedOrigin() {
  const configured =
    process.env.PUBLIC_BASE_URL ??
    (process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : undefined);
  if (!configured && process.env.NODE_ENV === "production")
    throw new Error("GMAIL_ORIGIN_REQUIRED");
  const origin = new URL(
    configured ?? `http://localhost:${process.env.PORT ?? 3000}`
  );
  if (
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/" ||
    (origin.protocol !== "https:" &&
      !(
        process.env.NODE_ENV !== "production" &&
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(origin.hostname)
      ))
  )
    throw new Error("INVALID_GMAIL_ORIGIN");
  return origin.origin;
}
const defaults = {
  ...store,
  configured: isGoogleConfigured,
  authUrl: getGmailAuthUrl,
  exchange: exchangeCodeForTokens,
  history: fetchGmailHistory,
  async admin(req: Request, res: Response) {
    const context = await createContext({ req, res });
    const session = parse(req.headers.cookie ?? "")[COOKIE_NAME];
    if (!context.user || context.user.role !== "admin" || !session) return null;
    return { id: context.user.id, session };
  },
  async verifyToken(token: string, audience: string) {
    const ticket = await new google.auth.OAuth2().verifyIdToken({
      idToken: token,
      audience,
    });
    return ticket.getPayload();
  },
};
export function registerGmailRoutes(
  app: Express,
  processEmail: Parameters<typeof store.drainGmailInbox>[0],
  overrides: Partial<typeof defaults> = {}
) {
  const deps = { ...defaults, ...overrides };
  app.get("/api/oauth/google/start", async (req, res) => {
    try {
      const admin = await deps.admin(req, res);
      if (!admin) return res.status(403).send("Administrator sign-in required");
      if (!deps.configured())
        return res.status(503).send("Google OAuth not configured");
      const origin = gmailTrustedOrigin();
      if (req.query.origin !== undefined && req.query.origin !== origin)
        return res.status(400).send("Invalid origin");
      // A cross-site link cannot substitute callback origins or bypass same-session state.
      const state = await deps.issueGmailState(admin.id, admin.session, origin);
      return res.redirect(deps.authUrl(origin, state));
    } catch {
      return res.status(503).send("Google connection unavailable");
    }
  });
  app.get("/api/oauth/google/callback", async (req, res) => {
    try {
      const admin = await deps.admin(req, res);
      if (!admin) return res.status(403).send("Administrator sign-in required");
      const origin = gmailTrustedOrigin();
      if (
        typeof req.query.state !== "string" ||
        !(await deps.consumeGmailState(
          req.query.state,
          admin.id,
          admin.session,
          origin
        ))
      )
        return res.status(400).send("Invalid or expired OAuth state");
      if (req.query.error)
        return res.redirect("/settings?gmail_error=access_denied");
      if (
        typeof req.query.code !== "string" ||
        req.query.code.length < 1 ||
        req.query.code.length > 4096
      )
        return res.status(400).send("Invalid authorization code");
      const tokens = await deps.exchange(req.query.code, origin);
      await deps.saveGmailConnection(
        tokens.refreshToken,
        tokens.email.toLowerCase()
      );
      // Business contact email is independent of the connected mailbox.
      return res.redirect("/settings?gmail_connected=1");
    } catch {
      return res.redirect("/settings?gmail_error=connection_failed");
    }
  });
  app.post("/api/webhooks/gmail/push", async (req, res) => {
    const audience = process.env.GMAIL_PUBSUB_AUDIENCE;
    const principal = process.env.GMAIL_PUBSUB_SERVICE_ACCOUNT;
    const subscription = process.env.GMAIL_PUBSUB_SUBSCRIPTION;
    if (!audience || !principal || !subscription)
      return res.status(503).send("Gmail push verification is not configured");
    const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(
      req.headers.authorization ?? ""
    );
    if (!match || match[1].length > 16384)
      return res.status(403).send("Forbidden");
    try {
      const claims = await deps.verifyToken(match[1], audience);
      if (
        !claims ||
        claims.aud !== audience ||
        claims.email !== principal ||
        claims.email_verified !== true ||
        !["accounts.google.com", "https://accounts.google.com"].includes(
          claims.iss
        ) ||
        !claims.exp ||
        claims.exp <= Date.now() / 1000
      )
        return res.status(403).send("Forbidden");
    } catch {
      return res.status(403).send("Forbidden");
    }
    let payload: ReturnType<typeof decodeGmailPushNotification>;
    try {
      if (
        req.body?.subscription !== subscription ||
        typeof req.body?.message?.messageId !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(req.body.message.messageId)
      )
        throw new Error("INVALID_ENVELOPE");
      payload = decodeGmailPushNotification(req.body.message.data);
    } catch {
      return res.status(400).send("Invalid Gmail notification");
    }
    let claim: Awaited<ReturnType<typeof store.claimGmailSync>> | undefined;
    try {
      claim = await deps.claimGmailSync(payload.emailAddress.toLowerCase());
      // Notification historyId is only a wake-up, never the starting cursor.
      const batch = await deps.history(claim.refreshToken, claim.historyId);
      await deps.commitGmailHistory(claim, batch);
      claim = undefined;
      await deps.drainGmailInbox(processEmail);
      return res.status(204).send();
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const expired = (error as { code?: string })?.code === "HISTORY_EXPIRED";
      if (claim)
        await deps
          .releaseGmailSync(claim.lease, expired)
          .catch(() => undefined);
      if (code === "MAILBOX_MISMATCH")
        return res.status(403).send("Mailbox mismatch");
      if (code === "GMAIL_BASELINE_REQUIRED" || expired)
        return res.status(409).send("Gmail requires an approved sync baseline");
      // No early acknowledgement: transient fetch/store failures must be redelivered.
      return res
        .status(503)
        .send("Gmail processing unavailable; retry required");
    }
  });
}
