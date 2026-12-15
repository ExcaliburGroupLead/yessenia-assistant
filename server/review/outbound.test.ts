import { expect, it } from "vitest";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { disableReviewHttp } from "./outbound";
it("review denies fetch and Node HTTP/HTTPS before any network request", async () => {
  const original = [
    http.request,
    http.get,
    https.request,
    https.get,
    globalThis.fetch,
  ] as const;
  try {
    disableReviewHttp();
    for (const fn of [http.request, http.get, https.request, https.get])
      expect(() => fn("https://example.test")).toThrow(
        "External HTTP disabled"
      );
    await expect(fetch("https://example.test")).rejects.toThrow(
      "External HTTP disabled"
    );
  } finally {
    [http.request, http.get, https.request, https.get, globalThis.fetch] =
      original;
    syncBuiltinESMExports();
  }
});
