import { ONE_YEAR_MS } from "@shared/const";
import { SignJWT, jwtVerify } from "jose";
import { ENV } from "./env";

export type SessionPayload = {
  openId: string;
  name: string;
  email: string;
  googleVerified?: boolean;
};

function getSessionSecret() {
  const secret = ENV.cookieSecret;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured in environment variables");
  }
  return new TextEncoder().encode(secret);
}

/**
 * Create a signed JWT session token
 */
export async function createSessionToken(
  payload: SessionPayload,
  expiresInMs: number = ONE_YEAR_MS
): Promise<string> {
  const secretKey = getSessionSecret();
  const expirationSeconds = Math.floor((Date.now() + expiresInMs) / 1000);

  return new SignJWT({
    openId: payload.openId,
    name: payload.name,
    email: payload.email,
    googleVerified: payload.googleVerified === true,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(expirationSeconds)
    .sign(secretKey);
}

/**
 * Verify and decode a JWT session token
 */
export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) {
    return null;
  }

  try {
    const secretKey = getSessionSecret();
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ["HS256"],
    });

    const { openId, name, email } = payload as Record<string, unknown>;

    if (typeof openId !== "string" || !openId) {
      console.warn("[Auth] Session payload missing openId");
      return null;
    }

    // Older Google sessions predate verified-email and browser-state checks.
    if (ENV.isProduction && openId.startsWith("google_") && payload.googleVerified !== true) return null;
    return {
      openId,
      name: (name as string) || "",
      email: (email as string) || "",
    };
  } catch {
    console.warn("[Auth] Session verification failed");
    return null;
  }
}
