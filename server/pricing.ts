/**
 * Server-side pricing for a booking selection. The client sends a composed
 * service name ("Deep Tissue Massage — 60 Min · + Hemp Infusion + Hot Stones
 * & Aromatherapy"); the charge is recomputed here from the settings menu so
 * browser-supplied prices are never trusted.
 */
export type MenuService = { name: string; durationMinutes: number; price: number };

/** Total in cents, or null when any part of the name fails to match the menu. */
export function priceSelectionCents(
  services: MenuService[],
  serviceName: string,
): number | null {
  const [basePart, extrasPart] = serviceName.split(" · + ");
  const base = services.find((s) => s.name === basePart.trim());
  if (!base) return null;
  let total = base.price;
  if (extrasPart !== undefined) {
    for (const extraName of extrasPart.split(" + ").map((e) => e.trim())) {
      const extra = services.find((s) => s.name === extraName);
      if (!extra) return null;
      total += extra.price;
    }
  }
  return Math.round(total * 100);
}
