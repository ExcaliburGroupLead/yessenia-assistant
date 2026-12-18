import { createServer } from "node:https";
import { request } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
export async function startLocalReviewTls() {
  const proxy = createServer(
    {
      key: readFileSync("/tmp/yessenia-exact-review.key"),
      cert: readFileSync("/tmp/yessenia-exact-review.crt"),
    },
    (req, res) => {
      const headers = { ...req.headers };
      // Simulate only the intended loopback proxy, preserving wrong-host probes.
      if (
        headers.host === "localhost:3443" ||
        headers.host === "127.0.0.1:3443"
      )
        headers.host = "yessenia-assistant-production.up.railway.app";
      headers["x-forwarded-proto"] = "https";
      if (headers.origin === "https://localhost:3443")
        headers.origin = "https://yessenia-assistant-production.up.railway.app";
      const upstream = request(
        {
          hostname: "127.0.0.1",
          port: 3000,
          path: req.url,
          method: req.method,
          headers,
        },
        response => {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        }
      );
      upstream.on("error", () => {
        res.writeHead(503);
        res.end();
      });
      req.pipe(upstream);
    }
  );
  await new Promise(r => proxy.listen(3443, "127.0.0.1", r));
  return proxy;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await startLocalReviewTls();
