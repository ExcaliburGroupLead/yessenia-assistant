import { describe, it, expect } from "vitest";
import { servePages } from "./_core/pages";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import express, { type Request } from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { router, publicProcedure } from "./_core/trpc";
import {
  installHttpDefaults,
  limitSignIn,
  requestEvents,
  budget,
  publicBudget,
  rejectCrossSiteWrites,
} from "./_core/http";

async function exercise(
  app: express.Express,
  run: (origin: string) => Promise<void>
) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    await run("http://127.0.0.1:" + (server.address() as AddressInfo).port);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

describe("HTTP foundations", () => {
  it("serves real deep links, trusted social images and HTTP 404 responses", async () => {
    const app = express();
    // Serve the source HTML in this test so it also works before the CI build.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
    try {
      fs.copyFileSync("client/index.html", path.join(dir, "index.html"));
      fs.copyFileSync("client/public/404.html", path.join(dir, "404.html"));
      servePages(app, dir, "https://example.test/");
      await exercise(app, async base => {
        for (const route of [
          "/book?date=2027-01-04",
          "/blog/example",
          "/intake/token",
          "/clients/12",
        ]) {
          const page = await fetch(base + route);
          expect(page.status).toBe(200);
          const html = await page.text();
          expect(html).toContain(
            'content="https://example.test/social-card.png"'
          );
          expect(html).not.toContain("maximum-scale");
        }
        const missing = await fetch(base + "/no-such-page");
        expect(missing.status).toBe(404);
        expect(await missing.text()).toContain("Page not found");
      });
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });
  it("writes only bounded fields, excluding identifiers, secrets and input", async () => {
    const logs: string[] = [];
    const app = express();
    app.use(requestEvents(line => logs.push(line)));
    app.post("/intake/:token", (_, res) => res.sendStatus(403));
    await exercise(app, async base => {
      const response = await fetch(
        base + "/intake/secret-value?email=a@example.test",
        {
          method: "POST",
          headers: { cookie: "token=secret", "x-request-id": "secret" },
          body: "secret",
        }
      );
      await response.text();
      expect(logs).toHaveLength(1);
      expect(logs[0]).not.toMatch(/secret|example|intake|127\.0/);
      expect(JSON.parse(logs[0])).toEqual({
        timestamp: expect.any(String),
        durationMs: expect.any(Number),
        route: "web",
        requestId: response.headers.get("x-request-id"),
        event: "http.completed",
        method: "POST",
        level: "warn",
        status: 403,
      });
    });
  });
  it("sets production headers and limits login before handlers without affecting webhooks", async () => {
    const app = express();
    app.set("trust proxy", 1);
    installHttpDefaults(app, true);
    let attempts = 0;
    app.post("/api/auth/magic/request", limitSignIn(), (_, res) => {
      attempts++;
      res.sendStatus(204);
    });
    app.post("/api/webhooks/stripe", (_, res) => res.sendStatus(204));
    await exercise(app, async base => {
      const opts = {
        method: "POST",
        headers: { "X-Forwarded-Proto": "https" },
      };
      for (let i = 0; i < 10; i++)
        expect(
          (await fetch(base + "/api/auth/magic/request", opts)).status
        ).toBe(204);
      const denied = await fetch(base + "/api/auth/magic/request", opts);
      expect(denied.status).toBe(429);
      expect(attempts).toBe(10);
      expect(Number(denied.headers.get("Retry-After"))).toBeGreaterThan(0);
      expect(denied.headers.get("Content-Security-Policy")).toContain(
        "script-src 'self';"
      );
      expect(denied.headers.get("Strict-Transport-Security")).toBe(
        "max-age=31536000"
      );
      expect(denied.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(denied.headers.has("X-Powered-By")).toBe(false);
      expect((await fetch(base + "/api/webhooks/stripe", opts)).status).toBe(
        204
      );
    });
  });
  it("counts each batched RPC attempt while allowing ordinary reads", async () => {
    const app = express();
    let attempts = 0;
    app.locals.publicBudget = publicBudget();
    const api = router({
      submit: publicProcedure.mutation(() => ++attempts),
      info: publicProcedure.query(() => true),
    });
    app.use(
      "/api/trpc",
      createExpressMiddleware({
        router: api,
        createContext: ({ req, res }) => ({ req, res, user: null }),
      })
    );
    await exercise(app, async base => {
      const url =
        base + "/api/trpc/" + Array(31).fill("submit").join(",") + "?batch=1";
      const result = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      expect(attempts).toBe(30);
      expect((await result.json())[30].error.json.data.code).toBe(
        "TOO_MANY_REQUESTS"
      );
      expect((await fetch(base + "/api/trpc/info")).ok).toBe(true);
    });
  });
  it("keeps network limits bounded and expires them", () => {
    let now = 0;
    const take = budget(1, 30000, 2, () => now);
    const req = (ip: string) => ({ ip }) as Request;
    expect(take(req("::ffff:127.0.0.1"), "book")).toBe(0);
    expect(take(req("127.0.0.1"), "book")).toBe(30);
    expect(take(req("2001:db8::1"), "book")).toBe(0);
    expect(take(req("2001:db8::2"), "book")).toBe(30);
    expect(take(req("192.0.2.2"), "book")).toBe(30);
    now = 30000;
    expect(take(req("192.0.2.2"), "book")).toBe(0);
  });
});

describe("cross-site write guard", () => {
  function app() {
    const app = express();
    installHttpDefaults(app, true);
    let calls = 0;
    const appRouter = router({
      wipe: publicProcedure.mutation(() => {
        calls++;
        return { ok: true };
      }),
    });
    app.use(
      "/api/trpc",
      createExpressMiddleware({
        router: appRouter,
        createContext: ({ req, res }) => ({ req, res, user: null }),
      })
    );
    app.post("/api/webhooks/test", (_req, res) => res.send("ok"));
    return { app, calls: () => calls };
  }
  function form() {
    const body = new FormData();
    body.set("x", "1");
    return body;
  }

  it("lets a no-input mutation run from a plain multipart form, which is what the guard must stop", async () => {
    const t = app();
    await exercise(t.app, async base => {
      const res = await fetch(base + "/api/trpc/wipe", { method: "POST", body: form() });
      expect(res.status).toBe(200);
      expect(t.calls()).toBe(1);
    });
  });

  it("refuses browser requests from another site before tRPC runs", async () => {
    const t = app();
    await exercise(t.app, async base => {
      const crossSite = await fetch(base + "/api/trpc/wipe", {
        method: "POST",
        body: form(),
        headers: { "sec-fetch-site": "cross-site", origin: "https://evil.example" },
      });
      expect(crossSite.status).toBe(403);
      const sameSite = await fetch(base + "/api/trpc/wipe", {
        method: "POST",
        body: form(),
        headers: { "sec-fetch-site": "same-site" },
      });
      expect(sameSite.status).toBe(403);
      const upperCase = await fetch(base + "/API/trpc/wipe", {
        method: "POST",
        body: form(),
        headers: { "sec-fetch-site": "cross-site", origin: "https://evil.example" },
      });
      expect(upperCase.status).toBe(403);
      const foreignOrigin = await fetch(base + "/api/trpc/wipe", {
        method: "POST",
        body: form(),
        headers: { origin: "https://evil.example" },
      });
      expect(foreignOrigin.status).toBe(403);
      expect(t.calls()).toBe(0);
    });
  });

  it("allows same-origin app calls and server-to-server webhooks", async () => {
    const t = app();
    await exercise(t.app, async base => {
      const own = await fetch(base + "/api/trpc/wipe", {
        method: "POST",
        body: JSON.stringify({}),
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      });
      expect(own.status).toBe(200);
      const hook = await fetch(base + "/api/webhooks/test", {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site" },
      });
      expect(hook.status).toBe(200);
      const read = await fetch(base + "/api/trpc/wipe", { headers: { "sec-fetch-site": "cross-site" } });
      expect(read.status).not.toBe(403);
    });
  });
});

describe("cross-site write guard without a public origin", () => {
  it("fails closed in production when an Origin header can't be checked", async () => {
    const app = express();
    app.use(rejectCrossSiteWrites(() => null, true));
    app.post("/api/trpc/wipe", (_req, res) => res.send("ran"));
    await exercise(app, async base => {
      const res = await fetch(base + "/api/trpc/wipe", { method: "POST", headers: { origin: "https://evil.example" } });
      expect(res.status).toBe(403);
      const server = await fetch(base + "/api/trpc/wipe", { method: "POST" });
      expect(server.status).toBe(200);
    });
  });
});
