// Only the isolated owner trial imports this module. No invoice, customer,
// payment or ordinary webhook handlers are reachable from this receiver.
import mysql from "mysql2/promise";
import Stripe from "stripe";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import express, { type Express } from "express";
import { budget } from "../_core/http";

const hook = "/api/webhooks/stripe";
const events = ["checkout.session.completed", "payment_intent.succeeded"];
const marker = "studio_sandbox_only";
type Hook = { id: string; secret: string };
export type Receiver = ReturnType<typeof receiver>;
function lockKey(master: string, origin: string) {
  if (!master) throw Error("Missing key");
  return Buffer.from(
    hkdfSync("sha256", master, origin, "trial webhook v1", 32)
  );
}
export function seal(data: Hook, master: string, origin: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", lockKey(master, origin), iv);
  const bytes = Buffer.concat([
    cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
}
export function unseal(bytes: Buffer, master: string, origin: string): Hook {
  const cipher = createDecipheriv(
    "aes-256-gcm",
    lockKey(master, origin),
    bytes.subarray(0, 12)
  );
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString(
      "utf8"
    )
  );
}

export function receiver(
  target: URL,
  origin: string,
  master: string,
  key: string | undefined,
  request: typeof fetch
) {
  if (target.pathname !== "/yessie_owner_trial_v1" || !master)
    throw Error("Wrong destination");
  const stripeKey =
    key && /^(sk|rk|rkcs)_test_[A-Za-z0-9]+$/.test(key) ? key : undefined;
  const endpoint = origin + hook;
  async function api(path: string, form?: URLSearchParams) {
    if (!stripeKey) throw Error("Stripe sandbox required");
    const result = await request("https://api.stripe.com/v1/" + path, {
      method: form ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + stripeKey,
        ...(form
          ? { "Idempotency-Key": "studio-trial-v1-" + new URL(origin).hostname }
          : {}),
      },
      body: form,
    });
    if (!result.ok) throw Error("Sandbox request refused");
    return result.json();
  }
  const connect = () => mysql.createConnection(target.href);
  const read = async (db: mysql.Connection) => {
    const [rows] = await db.query<mysql.RowDataPacket[]>(
      "SELECT sealed FROM studio_trial_endpoint WHERE id=1"
    );
    return rows.length ? unseal(rows[0].sealed, master, origin) : undefined;
  };
  let stored: Hook | undefined;
  return {
    // An explicit predeploy step. Never create or update a provider endpoint
    // at normal startup, on login, or on a request from the public internet.
    async prepare(provision: boolean) {
      const db = await connect();
      try {
        const [guard] = await db.query<mysql.RowDataPacket[]>(
          "SELECT version FROM studio_trial_guard"
        );
        if (guard.length !== 1 || guard[0].version !== 1) throw Error();
        await db.query(
          "CREATE TABLE IF NOT EXISTS studio_trial_receipts (intent VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY, receivedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)"
        );
        await db.query(
          "CREATE TABLE IF NOT EXISTS studio_trial_endpoint (id INT PRIMARY KEY, sealed VARBINARY(2048) NOT NULL)"
        );
        if (!stripeKey || !provision) return "no-test-access";
        const balance = await api("balance");
        if (balance.object !== "balance" || balance.livemode !== false)
          throw Error();
        const current = await read(db);
        const list = await api("webhook_endpoints?limit=100");
        if (
          list.object !== "list" ||
          list.has_more !== false ||
          !Array.isArray(list.data)
        )
          throw Error();
        const matches = list.data.filter(
          (e: { url: string }) => e.url === endpoint
        );
        if (current) {
          if (
            matches.length !== 1 ||
            matches[0].id !== current.id ||
            matches[0].livemode !== false ||
            matches[0].status !== "enabled" ||
            !events.every(e => matches[0].enabled_events.includes(e))
          )
            throw Error();
          return "verified";
        }
        if (matches.length) throw Error("Do not adopt another endpoint");
        const form = new URLSearchParams({
          url: endpoint,
          description: "Studio sandbox receipt check",
          "metadata[purpose]": marker,
        });
        for (const event of events) form.append("enabled_events[]", event);
        const created = await api("webhook_endpoints", form);
        if (
          created.livemode !== false ||
          created.url !== endpoint ||
          created.status !== "enabled" ||
          !/^we_[a-zA-Z0-9]+$/.test(created.id) ||
          !/^whsec_[a-zA-Z0-9]+$/.test(created.secret)
        )
          throw Error();
        await db.execute(
          "INSERT INTO studio_trial_endpoint (id,sealed) VALUES (1,?)",
          [seal({ id: created.id, secret: created.secret }, master, origin)]
        );
        return "installed";
      } finally {
        await db.end();
      }
    },
    async load() {
      const db = await connect();
      try {
        stored = await read(db);
      } finally {
        await db.end();
      }
    },
    async summary() {
      const db = await connect();
      try {
        const [rows] = await db.query<mysql.RowDataPacket[]>(
          "SELECT COUNT(*) AS total FROM studio_trial_receipts"
        );
        return {
          ready: Boolean(stored && stripeKey),
          count: Number(rows[0].total),
        };
      } finally {
        await db.end();
      }
    },
    async handle(raw: Buffer, sig: string) {
      if (!stored || !stripeKey) return 503;
      const stripe = new Stripe(stripeKey);
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(raw, sig, stored.secret);
      } catch {
        return 400;
      }
      if (event.livemode !== false) return 400;
      if (
        event.type !== "checkout.session.completed" &&
        event.type !== "payment_intent.succeeded"
      )
        return 204;
      const obj = event.data.object;
      if (obj.metadata?.purpose !== marker) return 204;
      if (obj.livemode !== false || obj.currency !== "usd") return 400;
      const isSession = obj.object === "checkout.session";
      if (
        isSession &&
        (!obj.id.startsWith("cs_test_") ||
          obj.amount_total !== 100 ||
          obj.payment_status !== "paid" ||
          obj.status !== "complete")
      )
        return 400;
      const id = isSession ? obj.payment_intent : obj.id;
      if (typeof id !== "string" || !/^pi_[a-zA-Z0-9]{1,120}$/.test(id))
        return 400;
      const saved = await api("payment_intents/" + id);
      if (
        saved.id !== id ||
        saved.object !== "payment_intent" ||
        saved.livemode !== false ||
        saved.status !== "succeeded" ||
        saved.currency !== "usd" ||
        saved.amount_received !== 100 ||
        saved.amount !== 100 ||
        saved.metadata?.purpose !== marker
      )
        return 400;
      const db = await connect();
      try {
        try {
          await db.execute(
            "INSERT INTO studio_trial_receipts (intent) VALUES (?)",
            [id]
          );
          console.log(
            JSON.stringify({ event: "trial.receipt", status: "recorded" })
          );
        } catch (e) {
          if ((e as { code?: string }).code !== "ER_DUP_ENTRY") throw e;
        }
      } finally {
        await db.end();
      }
      return 204;
    },
  };
}

export function mountReceiver(
  app: Express,
  origin: string,
  receiver: Receiver
) {
  const consume = budget(90, 60000);
  app.post(
    hook,
    (req, res, next) => {
      if (
        !req.secure ||
        req.headers.host !== new URL(origin).host ||
        !req.get("stripe-signature")
      )
        return res.status(403).end();
      if (consume(req, "trial-webhook")) return res.status(429).end();
      next();
    },
    express.raw({ type: "application/json", limit: "256kb" }),
    async (req, res) => {
      try {
        if (!Buffer.isBuffer(req.body)) return res.status(400).end();
        res
          .status(await receiver.handle(req.body, req.get("stripe-signature")!))
          .end();
      } catch {
        res.status(503).end();
      }
    }
  );
}
