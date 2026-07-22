/**
 * Phone normalization for consistent client matching.
 *
 * Clients get saved from many sources (admin typing "8327552661", booking
 * forms with "(832) 755-2661", Twilio delivering "+18327552661"), and exact
 * string matching between those formats silently splits one person into
 * several client records. Everything that stores or looks up a phone number
 * goes through these helpers.
 */

/** E.164-ish canonical form: "+1XXXXXXXXXX" for US 10/11-digit numbers. */
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 0) return "";
  // Non-US or already-international: keep all digits with a single +.
  return `+${digits}`;
}

/** Last 10 digits — the stable US comparison key across all formats. */
export function phoneTail(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.slice(-10);
}

/** True when two phone strings refer to the same US number in any format. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const ta = phoneTail(a);
  const tb = phoneTail(b);
  return ta.length === 10 && ta === tb;
}
