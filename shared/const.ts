export const COOKIE_NAME = "app_session_id";
export const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;
/** The practice operates in Houston, TX. Store UTC, render in this zone everywhere. */
export const BUSINESS_TIMEZONE = "America/Chicago";
export const AXIOS_TIMEOUT_MS = 30_000;
export const UNAUTHED_ERR_MSG = 'Please login (10001)';
export const NOT_ADMIN_ERR_MSG = 'You do not have required permission (10002)';

/**
 * Zelle payment details for the interim payment mode (paymentMode="zelle"):
 * shown on the booking confirmation, /pay, and in confirmation/reminder
 * messages. Payment is collected at the visit — no online charge. Swap these
 * (or flip paymentMode to "stripe") at credential-swap time.
 */
export const ZELLE = {
  recipientName: "Yessenia P Rosales",
  phone: "(713) 480-4429",
  qrPath: "/payments/zelle-qr.png",
} as const;
