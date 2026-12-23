import type { Express, Request } from "express";
import { parse } from "cookie";
import { reviewSample } from "./review";
import { buildSystemInfo, offlineReply } from "../aiAgent";
import type { TrialChecks } from "./connections";
import { getBusinessSettings, listAppointments } from "../db";
import { buildConfirmationSms, buildReminderSms } from "../integrations/twilio";
import {
  buildConfirmationEmail,
  buildReminderEmail,
} from "../integrations/gmail";

export function registerTrial(
  app: Express,
  checks: TrialChecks,
  owner: (req: Request) => Promise<boolean>,
  origin: string,
  receipts?: import("./receipts").Receiver
) {
  const path = "/api/studio/trial";
  const cookie = "__Host-trial-checkout";
  app.post(path + "/:action", async (req, res) => {
    try {
      if (!(await owner(req))) return res.status(403).end();
      switch (req.params.action) {
        case "model-status":
        case "model": {
          // No editable prompt, even for a signed-in owner.
          if (
            req.originalUrl !== path + "/" + req.params.action ||
            req.headers["transfer-encoding"] ||
            (req.headers["content-length"] ?? "0") !== "0"
          )
            return res.status(400).end();
          const result = await reviewSample(
            checks,
            req.params.action === "model"
          );
          return res.status(result.status).json(result.body);
        }
        case "draft": {
          // Fixed example only. Never read an inbox, issue a token or put
          // anything in the outbound queue, even if automation is configured.
          const settings = await getBusinessSettings();
          if (!settings) return res.status(503).end();
          if (settings.agentMode !== "handoff_all")
            return res.status(409).end();
          return res.json({
            draft: offlineReply(buildSystemInfo(settings), true),
          });
        }
        case "check":
          return res.json({
            ...(await checks.check()),
            receipts: await receipts?.summary(),
          });
        case "checkout": {
          const session = await checks.checkout();
          res.cookie(cookie, session.id, {
            httpOnly: true,
            secure: true,
            sameSite: "lax",
            path: "/",
            maxAge: 3600000,
          });
          return res.json({ url: session.url });
        }
        case "verify": {
          const id = parse(req.headers.cookie ?? "")[cookie];
          if (!id) return res.status(400).end();
          return res.json({ paid: await checks.verify(id) });
        }
        case "messages": {
          const next = (await listAppointments({ from: new Date() }))
            .filter(a => a.status === "scheduled" || a.status === "confirmed")
            .sort((a, b) => +a.startTime - +b.startTime)[0];
          if (!next) return res.json({ messages: [] });
          const business = await getBusinessSettings();
          const name = business?.businessName || "Studio";
          const policy = business?.cancellationPolicy ?? undefined;
          const state = next.status === "confirmed" ? "confirmed" : "saved";
          const base = ["Sample", next.serviceType, next.startTime] as const;
          const minutes = next.durationMinutes ?? 60;
          // Render the same templates without reading contacts, issuing links,
          // advancing notification markers or submitting anything to a provider.
          return res.json({
            messages: [
              buildConfirmationSms(...base, name, policy, state, origin),
              buildReminderSms(...base, name, policy, origin),
              buildConfirmationEmail(
                ...base,
                minutes,
                next.price,
                name,
                null,
                policy,
                state
              ).body,
              buildReminderEmail(...base, minutes, name, null, policy).body,
            ],
          });
        }
        default:
          return res.status(404).end();
      }
    } catch {
      return res.status(503).end();
    }
  });
}
