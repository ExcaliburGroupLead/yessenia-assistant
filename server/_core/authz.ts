/**
 * Owner-allowlist authorization.
 *
 * When OWNER_EMAIL (comma-separated) or OWNER_OPEN_ID is configured, it is the
 * single source of truth for admin access: every request computes the user's
 * effective role from the allowlist, so removing an email from the variable
 * revokes admin instantly — no re-sign-in, no database surgery, regardless of
 * what the stored `users.role` says. Stored roles only govern when neither
 * variable is set (local development, where /api/dev-login mints the admin).
 */
import type { User } from "../../drizzle/schema";
import { ENV } from "./env";

function ownerEmails(): string[] {
  return ENV.ownerEmail
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** True when a production owner allowlist exists (email list or open-id pin). */
export function ownerAllowlistConfigured(): boolean {
  return ownerEmails().length > 0 || Boolean(ENV.ownerOpenId);
}

/** True when this identity is on the owner allowlist. */
export function isOwnerIdentity(user: { openId: string; email: string | null }): boolean {
  // Owner access on the normal site requires a Google identity. A customer
  // email-link session cannot become the operator by matching OWNER_EMAIL.
  if (ENV.isProduction && !user.openId.startsWith("google_")) {
    return process.env.REVIEW_PROFILE === "isolated-synthetic" &&
      user.openId === "review_owner" && ENV.ownerOpenId === user.openId;
  }
  if (ENV.ownerOpenId && user.openId === ENV.ownerOpenId) return true;
  return Boolean(user.email && ownerEmails().includes(user.email.toLowerCase()));
}

/**
 * The role every gate should trust. Returns the stored role untouched when no
 * allowlist is configured in development. Otherwise admin for allowlisted identities and
 * user for everyone else — stored grants included.
 */
export function effectiveRole(user: Pick<User, "openId" | "email" | "role">): User["role"] {
  if (!ownerAllowlistConfigured()) return ENV.isProduction ? "user" : user.role;
  return isOwnerIdentity(user) ? "admin" : "user";
}

/** Copy of the user with `role` replaced by the effective role. */
export function withEffectiveRole<T extends Pick<User, "openId" | "email" | "role">>(user: T): T {
  const role = effectiveRole(user);
  return role === user.role ? user : { ...user, role };
}
