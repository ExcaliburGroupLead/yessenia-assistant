export const ENV = {
  appId: process.env.VITE_APP_ID ?? "yessenia-assistant",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  /** Auto-grant admin to this Google-verified email on sign-in (activation). */
  ownerEmail: process.env.OWNER_EMAIL ?? "",
  /** Legacy scaffold OAuth relay; unused when Google OAuth is configured directly. */
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  isProduction: process.env.NODE_ENV === "production",
  // LLM — prefers OPENAI_* but falls back to the legacy BUILT_IN_FORGE_* names
  // so existing deployments keep working. Default URL is OpenAI; default model
  // is gpt-4o-mini (cheap + capable for drafting replies).
  llmApiUrl:
    process.env.OPENAI_BASE_URL ??
    process.env.BUILT_IN_FORGE_API_URL ??
    "https://api.openai.com",
  llmApiKey: process.env.OPENAI_API_KEY ?? process.env.BUILT_IN_FORGE_API_KEY ?? "",
  llmModel: process.env.LLM_MODEL ?? "gpt-4o-mini",
  // Legacy aliases used by server/_core/notification.ts
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
};
