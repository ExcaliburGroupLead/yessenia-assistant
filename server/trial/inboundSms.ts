import { timingSafeEqual } from "node:crypto";
import express from "express";
import { studioDestination } from "../inbox/destination";
import type { Inbox } from "../inbox/store";
import twilio from "twilio";

const path = "/api/webhooks/twilio/inbound";
const stop = new Set([
  "STOP",
  "STOPALL",
  "UNSUBSCRIBE",
  "QUIT",
  "END",
  "CANCEL",
  "REVOKE",
  "OPTOUT",
]);
export type SmsReceiver = {
  ownerSubject: string;
  webhook: (app: express.Express) => void;
  owner: Pick<Inbox, "page" | "remove">;
};

// The production binding must come from the verified business line and
// canonical origin. Only the synthetic caller is wired in this branch.
export function signedSmsWebhook(
  {
    origin,
    line,
    account,
    token,
    synthetic,
    tester,
  }: {
    origin: string;
    line: string;
    account: string;
    token: string;
    synthetic: boolean;
    tester?: string;
  },
  receive: Inbox["receive"]
): SmsReceiver["webhook"] {
  if (
    !/^AC[0-9a-f]{32}$/i.test(account) ||
    !/^\+[1-9]\d{7,14}$/.test(line) ||
    !token ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin ||
    (!synthetic &&
      (!studioDestination(origin, line) ||
        !tester ||
        tester === line ||
        !/^\+[1-9]\d{7,14}$/.test(tester) ||
        account === "AC" + "0".repeat(32))) ||
    (synthetic &&
      (!/^https:\/\/localhost:\d+$/.test(origin) ||
        line !== "+12025550100" ||
        account !== "AC" + "0".repeat(32) ||
        !/^[0-9a-f]{64}$/.test(token)))
  )
    throw Error("Invalid SMS binding");
  return app => {
    const parse = express.raw({
      type: "application/x-www-form-urlencoded",
      inflate: false,
      limit: "32kb",
    });
    app.post(path, (req, res) => {
      res.set("Cache-Control", "no-store");
      const signature = req.get("X-Twilio-Signature");
      if (
        !req.secure ||
        req.headers.host !== new URL(origin).host ||
        req.originalUrl !== path ||
        !signature
      )
        return res.status(403).end();
      if (!req.is("application/x-www-form-urlencoded"))
        return res.status(415).end();
      parse(req, res, async error => {
        if (error || !Buffer.isBuffer(req.body)) return res.status(400).end();
        try {
          // Sign every field, including future Twilio parameters. Reject
          // duplicates rather than letting a parser pick a different value.
          const form: Record<string, string> = Object.create(null);
          for (const [name, value] of Array.from(
            new URLSearchParams(req.body.toString("utf8"))
          )) {
            if (!name || name in form) return res.status(400).end();
            form[name] = value;
          }
          // The SDK's validateRequest also tries alternate ports. Pin the
          // one exact configured HTTPS URL, independent of forwarded hosts.
          const expected = Buffer.from(
            twilio.getExpectedTwilioSignature(token, origin + path, form)
          );
          const given = Buffer.from(signature);
          if (
            expected.length !== given.length ||
            !timingSafeEqual(expected, given) ||
            form.AccountSid !== account ||
            form.To !== line ||
            (!synthetic && form.From !== tester)
          )
            return res.status(403).end();

          const { MessageSid: sid, From: from, Body: body } = form;
          if (
            !/^SM[0-9a-f]{32}$/i.test(sid) ||
            [form.SmsSid, form.SmsMessageSid].some(
              alias => alias !== undefined && alias !== sid
            ) ||
            !/^\+[1-9]\d{7,14}$/.test(from) ||
            (synthetic && !/^\+120255501\d{2}$/.test(from)) ||
            from === line ||
            !body?.trim() ||
            Array.from(body).length > 1600 ||
            (form.SmsStatus !== undefined && form.SmsStatus !== "received") ||
            form.NumMedia !== "0" ||
            (form.OptOutType !== undefined &&
              !["STOP", "START", "HELP"].includes(form.OptOutType))
          )
            return res.status(422).end();
          const optOut =
            form.OptOutType === "STOP" || stop.has(body.trim().toUpperCase());
          // Recovery transport is currently local only. Never acknowledge
          // an actual provider message through this rehearsal adapter.
          if (!synthetic) return res.status(503).end();
          const result = await receive({ sid, from, body, optOut });
          if (result === "conflict") return res.status(409).end();
          if (result !== "accepted") return res.status(503).end();
          return res.status(200).type("text/xml").send("<Response></Response>");
        } catch {
          // A database exception may include bound phone/text values. Only
          // the existing content-free HTTP status event may leave this route.
          return res.status(503).end();
        }
      });
    });
  };
}

// Mounted after the dashboard's HTTPS, host and same-origin write checks.
// Never expose retained data through customer, trial profile or AI routes.
export function mountOwnerInbox(
  app: express.Express,
  authorized: (req: express.Request) => Promise<boolean>,
  inbox?: SmsReceiver["owner"]
) {
  const url = "/api/studio/inbox/sms";
  app.get(url, async (req, res) => {
    try {
      if (!(await authorized(req))) return res.status(403).end();
      if (!inbox) return res.status(204).end();
      const before = req.query.before;
      if (
        before !== undefined &&
        (typeof before !== "string" || !/^[1-9]\d{0,18}$/.test(before))
      )
        return res.status(400).end();
      return res.json(await inbox.page(before));
    } catch {
      return res.status(503).end();
    }
  });
  if (!inbox) return;
  const parse = express.json({ limit: "1kb", inflate: false });
  app.delete(url, async (req, res) => {
    if (!(await authorized(req).catch(() => false)))
      return res.status(403).end();
    parse(req, res, async error => {
      const ref = req.body?.ref;
      if (
        error ||
        typeof ref !== "string" ||
        !/^[0-9a-f]{64}$/.test(ref) ||
        Object.keys(req.body).length !== 1
      )
        return res.status(400).end();
      try {
        return res.status((await inbox.remove(ref)) ? 204 : 404).end();
      } catch {
        return res.status(503).end();
      }
    });
  });
}
