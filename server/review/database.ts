// Only imported by the one-week, exact-target deployment launcher.
import { createPublicKey } from "node:crypto";
import { authPlugins } from "mysql2";
import mysql from "mysql2/promise";
import type { reviewConfig } from "./gate";

type Review = ReturnType<typeof reviewConfig>;
export function privateReviewEndpoint(config: Review) {
  const url = new URL(config.database);
  return (
    config.existingTarget &&
    url.protocol === "mysql:" &&
    url.hostname === "yessenia-review-db.railway.internal" &&
    url.port === "3306" &&
    /^\/yessenia_review_[a-z0-9_]+$/.test(url.pathname) &&
    /^[a-zA-Z0-9_-]+$/.test(url.username) &&
    url.username.toLowerCase() !== "root" &&
    !!url.password &&
    !url.search &&
    !url.hash
  );
}

export async function openReviewDatabase(config: Review) {
  const url = new URL(config.database);
  const hosted = privateReviewEndpoint(config);
  if (!hosted && !["127.0.0.1", "localhost"].includes(url.hostname))
    throw new Error("Unexpected review database endpoint");
  try {
    const connection = await mysql.createConnection(config.database);
    return { connection, runtimeUrl: config.database, exchanged: false };
  } catch (err) {
    if (
      !hosted ||
      (err as { code?: string })?.code !== "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED"
    )
      throw err;
  }

  // MySQL 9 can require full authentication on a cold cache. The first key
  // exchange trusts Railway's private DNS and WireGuard tunnel to this one
  // synthetic service. Never accept an option from a URL or enable retrieval
  // on other hosts, the ordinary application, the migrator or pooled clients.
  const connection = await mysql.createConnection({
    uri: config.database,
    allowPublicKeyRetrieval: true,
    authPlugins: {
      caching_sha2_password: authPlugins.caching_sha2_password({
        onServerPublicKey(bytes) {
          const key = createPublicKey(bytes);
          if (
            key.asymmetricKeyType !== "rsa" ||
            (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
          )
            throw new Error("Unexpected review database public key");
          url.searchParams.set(
            "serverPublicKey",
            String(key.export({ type: "spki", format: "pem" }))
          );
        },
      }),
    },
  });
  return { connection, runtimeUrl: url.toString(), exchanged: true };
}
