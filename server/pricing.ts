/**
 * Server-side resolution of a booking selection. The client sends a composed
 * service name ("Deep Tissue Massage — 60 Min · + Hemp Infusion + Hot Stones
 * & Aromatherapy"); duration and price are recomputed here from the settings
 * menu so browser-supplied numbers are never trusted.
 */
export type MenuService = { name: string; durationMinutes: number; price: number };

export type ResolvedSelection = {
  base: MenuService;
  extras: MenuService[];
  totalMinutes: number;
  totalPrice: number; // dollars
};

/**
 * Match one selection part against the flat menu. Entries are usually stored
 * as "Name — N Min", but some live without the suffix (e.g. "Scraping/Cupping
 * Therapy") while the booking page still composes "Scraping/Cupping Therapy —
 * 60 Min" from the group view — accept that form when the minutes agree.
 */
function findMenuEntry(services: MenuService[], part: string): MenuService | null {
  const exact = services.find((s) => s.name === part);
  if (exact) return exact;
  const m = /^(.*?)\s+—\s+(\d+)\s*Min$/i.exec(part);
  if (m) {
    const base = m[1].trim();
    const minutes = Number(m[2]);
    return services.find((s) => s.name === base && s.durationMinutes === minutes) ?? null;
  }
  return null;
}

/**
 * Resolve a composed selection to menu entries, or null when any part doesn't
 * match the current menu. The base must be a real service (>15 min) and every
 * extra must be an enhancement (≤15 min) — the same split the booking page
 * uses — so a crafted name can't book an enhancement as a session or stack
 * full services as "add-ons".
 */
export function resolveSelection(
  services: MenuService[],
  serviceName: string,
): ResolvedSelection | null {
  const [basePart, extrasPart] = serviceName.split(" · + ");
  const base = findMenuEntry(services, (basePart ?? "").trim());
  if (!base || base.durationMinutes <= 15) return null;
  const extras: MenuService[] = [];
  if (extrasPart !== undefined) {
    for (const extraName of extrasPart.split(" + ").map((e) => e.trim())) {
      const extra = findMenuEntry(services, extraName);
      if (!extra || extra.durationMinutes > 15) return null;
      extras.push(extra);
    }
  }
  return {
    base,
    extras,
    totalMinutes: base.durationMinutes + extras.reduce((n, e) => n + e.durationMinutes, 0),
    totalPrice: base.price + extras.reduce((n, e) => n + e.price, 0),
  };
}

/** Total in cents, or null when any part of the name fails to match the menu. */
export function priceSelectionCents(
  services: MenuService[],
  serviceName: string,
): number | null {
  const sel = resolveSelection(services, serviceName);
  return sel ? Math.round(sel.totalPrice * 100) : null;
}
