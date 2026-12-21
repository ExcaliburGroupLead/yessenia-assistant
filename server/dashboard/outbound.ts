// Only the Google sign-in token exchange and public verification certificates
// are needed. Never allow the entire Google API origin (Calendar, Gmail, etc).
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";

export function signInEndpoint(url: URL, method: string) {
  if (url.username || url.password || url.search || url.hash) return false;
  return (
    (method === "POST" && url.href === "https://oauth2.googleapis.com/token") ||
    (method === "GET" &&
      [
        "https://www.googleapis.com/oauth2/v1/certs",
        "https://www.googleapis.com/oauth2/v3/certs",
      ].includes(url.href))
  );
}

export function restrictHttp() {
  const deny = (): never => {
    throw new Error("Provider disabled in studio dashboard");
  };
  http.get = http.request = https.get = deny;
  https.request = new Proxy(https.request, {
    apply(target, receiver, args) {
      const [input, override] = args;
      // The installed Google client uses node-fetch's URL + options format.
      const hasUrl = typeof input === "string" || input instanceof URL;
      const options: https.RequestOptions = hasUrl ? (override ?? {}) : input;
      if (
        options.socketPath ||
        options.createConnection ||
        (hasUrl &&
          (options.hostname ||
            options.host ||
            (options.path && options.path !== new URL(input).pathname) ||
            options.port ||
            options.protocol))
      )
        return deny();
      const url = hasUrl
        ? new URL(input)
        : new URL(
            `https://${options.hostname || options.host}${options.port ? ":" + options.port : ""}${options.path || "/"}`
          );
      if (!signInEndpoint(url, options.method || "GET")) return deny();
      return Reflect.apply(target, receiver, args);
    },
  });
  const send = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (!signInEndpoint(new URL(request.url), request.method)) return deny();
    return send(request, { redirect: "error" });
  };
  syncBuiltinESMExports();
}
