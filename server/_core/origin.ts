// Never build an OAuth or passwordless callback from an untrusted Host header.
export function trustedOrigin() {
  const configured =
    process.env.PUBLIC_BASE_URL ??
    (process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : undefined);
  if (!configured && process.env.NODE_ENV === "production")
    throw new Error("PUBLIC_ORIGIN_REQUIRED");
  const origin = new URL(
    configured ?? `http://localhost:${process.env.PORT ?? 3000}`
  );
  if (
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/" ||
    (origin.protocol !== "https:" &&
      !(
        process.env.NODE_ENV !== "production" &&
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(origin.hostname)
      ))
  )
    throw new Error("INVALID_PUBLIC_ORIGIN");
  return origin.origin;
}
