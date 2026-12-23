import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";

/** Review process only. Install before initializing any application/provider module. */
export function disableReviewHttp() {
  const deny = () => {
    throw new Error("External HTTP disabled in isolated review");
  };
  http.request = deny;
  http.get = deny;
  https.request = deny;
  https.get = deny;
  globalThis.fetch = async () => {
    throw new Error("External HTTP disabled in isolated review");
  };
  syncBuiltinESMExports();
}
