import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { parse as parseCookieHeader } from "cookie";
import type { Client, User } from "../../drizzle/schema";
import * as db from "../db";
import { verifySessionToken } from "./session";
import { COOKIE_NAME } from "@shared/const";
import { resolvePortalClient } from "./clientSession";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  /** Resolved from `portal_session_id` cookie — logged-in client of the portal. */
  portalClient: Client | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;
  let portalClient: Client | null = null;

  try {
    const cookieHeader = opts.req.headers.cookie;
    const cookies = cookieHeader ? parseCookieHeader(cookieHeader) : {};
    const sessionCookie = cookies[COOKIE_NAME];
    const session = await verifySessionToken(sessionCookie);

    if (session) {
      user = await db.getUserByOpenId(session.openId);
    }
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  try {
    const resolved = await resolvePortalClient(opts.req);
    if (resolved) portalClient = resolved.client;
  } catch (error) {
    portalClient = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    portalClient,
  };
}
