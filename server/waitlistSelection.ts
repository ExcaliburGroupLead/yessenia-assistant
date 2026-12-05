import { createHash } from "node:crypto";
import type { MenuService, ResolvedSelection } from "./pricing";

/** Menu entries have no stable IDs. Record an exact server-resolved identity at
 * join time, never infer a legacy request from its label or duration later.
 * Renames/duration changes conservatively stop matching; prices are not identity.
 */
export function waitlistSelectionKey(
  services: MenuService[], selection: ResolvedSelection | null, requestedName?: string,
): string | null {
  if (!selection) return null;
  // The legacy display composition grammar cannot distinguish an enhancement
  // named "A + B" from two enhancements. Keep such requests ambiguous.
  if (requestedName !== undefined && (requestedName.split(" · + ").length > 2 ||
    services.some(entry => entry.name.includes(" + ") && requestedName.includes(entry.name)))) return null;
  const selected = [selection.base, ...selection.extras];
  if (selected.some(entry => !Number.isInteger(entry.durationMinutes) || entry.durationMinutes <= 0 ||
    services.filter(candidate => candidate.name === entry.name).length !== 1 ||
    !services.some(candidate => candidate.name === entry.name && candidate.durationMinutes === entry.durationMinutes))) return null;
  const identity = (entry: MenuService) => [entry.name, entry.durationMinutes] as const;
  const extras = selection.extras.map(identity).sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  return createHash("sha256").update(JSON.stringify({ version: 1, base: identity(selection.base), extras })).digest("hex");
}
