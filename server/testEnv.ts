/**
 * Vitest setup: scrub every credential that could let a unit test reach a
 * real external service. Tests exercise the genuine integration code and rely
 * on the "unconfigured → no-op" branches; without this, keys exported in the
 * developer's shell (or CI) would silently re-arm real Twilio/Resend/LLM/
 * Stripe calls. Tests that need a credential set a fake one themselves.
 */
const EXTERNAL_SERVICE_VARS = [
  "ZELLE_RECIPIENT_NAME",
  "ZELLE_RECIPIENT_PHONE",
  "ZELLE_QR_PNG_BASE64",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_PHONE_NUMBER",
  "TWILIO_VOICE_ENABLED",
  "TWILIO_VOICE_NUMBER",
  "TWILIO_FORWARD_TO",
  "RESEND_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_SERVICE_ACCOUNT_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "BUILT_IN_FORGE_API_URL",
  "BUILT_IN_FORGE_API_KEY",
  "SENTRY_DSN",
  "HEARTBEAT_URL",
  "MESSAGING_MOCK",
];

for (const name of EXTERNAL_SERVICE_VARS) {
  delete process.env[name];
}
