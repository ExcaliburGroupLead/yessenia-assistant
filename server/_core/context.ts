import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { parse as parseCookieHeader } from "cookie";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { withEffectiveRole } from "./authz";
import { verifySessionToken } from "./session";
import { COOKIE_NAME } from "@shared/const";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: Pick<CreateExpressContextOptions, "req" | "res">
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    const cookieHeader = opts.req.headers.cookie;
    const cookies = cookieHeader ? parseCookieHeader(cookieHeader) : {};
    const sessionCookie = cookies[COOKIE_NAME];
    const session = await verifySessionToken(sessionCookie);

    if (session) {
      const stored = await db.getUserByOpenId(session.openId);
      // The owner allowlist (OWNER_EMAIL / OWNER_OPEN_ID) overrides stored
      // roles on every request — removing an email revokes admin instantly.
      user = stored ? withEffectiveRole(stored) : null;
    }
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
