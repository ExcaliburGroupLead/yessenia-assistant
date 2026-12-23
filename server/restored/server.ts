import express from "express";
import { once } from "node:events";
import { resolve } from "node:path";
import { TRPCError } from "@trpc/server";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { createContext } from "../_core/context";
import { installHttpDefaults, publicBudget } from "../_core/http";
import { servePages } from "../_core/pages";
import { router } from "../_core/trpc";
import { appRouter as app } from "../routers";

// Retain the production session verifier and every procedure's own role checks.
// Mount only local reads used by Settings/Account, logout and the Settings save.
// A stored Google refresh token must never make Calendar or Gmail reachable.
const restored = router({
  auth: router({ me: app.auth.me, logout: app.auth.logout }),
  settings: router({ get: app.settings.get, update: app.settings.update }),
  messages: router({ inbox: app.messages.inbox }),
  booking: router({ info: app.booking.info }),
  account: router({
    me: app.account.me,
    appointments: app.account.appointments,
    intakeForms: app.account.intakeForms,
    waitlist: app.account.waitlist,
    orders: app.account.orders,
    packages: app.account.packages,
    balance: app.account.balance,
    referralInfo: app.account.referralInfo,
  }),
});

export async function listen(port: number, origin: string) {
  const server = express();
  installHttpDefaults(server, true);
  server.locals.publicBudget = publicBudget();
  server.get("/api/health", (_req, res) => res.status(200).end());
  server.use((req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    });
    if (
      req.headers.host !== new URL(origin).host ||
      (req.method !== "GET" && req.headers.origin !== origin)
    ) {
      res.status(403).end();
      return;
    }
    next();
  });
  server.use(
    "/api/trpc",
    createExpressMiddleware({
      router: restored,
      createContext: async opts => {
        const ctx = await createContext(opts);
        // Normal Account resolution may persist an email match. Never infer or
        // write a missing link while checking a restored copy.
        if (
          !ctx.user?.clientId &&
          opts.info.calls.some(call => call.path.startsWith("account."))
        )
          throw new TRPCError({ code: "FORBIDDEN" });
        return ctx;
      },
    })
  );
  server.use("/api", (_req, res) => res.status(403).end());
  servePages(server, resolve(import.meta.dirname, "public"));
  const listener = server.listen(port, "127.0.0.1");
  await once(listener, "listening");
  console.log("Restored admin listening on loopback");
}
