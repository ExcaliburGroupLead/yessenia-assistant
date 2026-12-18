import { normalizePhone, samePhone } from "./phone";

// Presentation only. Never import payment identity or images into shared/client
// modules, static assets, ordinary settings payloads or notification templates.
export function ownerZelleDetails() {
  const name = process.env.ZELLE_RECIPIENT_NAME?.trim();
  const phone = process.env.ZELLE_RECIPIENT_PHONE?.trim();
  const png = process.env.ZELLE_QR_PNG_BASE64?.trim();
  const qr =
    png && png.length <= 700000 && /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png)
      ? "data:image/png;base64," + png
      : null;
  return {
    name: name || null,
    phone: name && phone && /^\+1\d{10}$/.test(phone) ? phone : null,
    qr,
  };
}

// A private payment, forwarding or notification destination is never a public contact.
export function publicLine(value?: string | null) {
  if (!value || !/^[+() .\d-]+$/.test(value)) return null;
  return [
    process.env.ZELLE_RECIPIENT_PHONE,
    process.env.OWNER_PHONE,
    process.env.TWILIO_FORWARD_TO,
  ].some(privateLine => samePhone(value, privateLine))
    ? null
    : value;
}

/** Only the configured US studio texting line belongs on the public site. */
export function studioTextLine(raw: string | null) {
  const line = normalizePhone(publicLine(raw));
  return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(line) ? line : null;
}
