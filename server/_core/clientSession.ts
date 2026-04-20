import { randomBytes } from "crypto";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { parse as parseCookieHeader } from "cookie";
import * as db from "../db";

export const PORTAL_COOKIE_NAME = "portal_session_id";
export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const PORTAL_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/**
 * Read the portal session cookie from the incoming request and look up the
 * associated client. Returns null if absent, expired, or unknown.
 */
export async function resolvePortalClient(
  req: CreateExpressContextOptions["req"],
) {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const parsed = parseCookieHeader(cookieHeader);
  const token = parsed[PORTAL_COOKIE_NAME];
  if (!token) return null;

  const session = await db.getClientSession(token);
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await db.deleteClientSession(token);
    return null;
  }

  const client = await db.getClientById(session.clientId);
  if (!client) return null;
  return { client, token };
}
