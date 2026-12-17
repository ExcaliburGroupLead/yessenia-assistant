import type { Express } from "express";
import twilio from "twilio";
import { publicLine } from "./visitPayment";
import { samePhone } from "./phone";
import { validateTwilioSignature } from "./integrations/twilio";

const inbound = "/api/webhooks/twilio/voice";
const screen = inbound + "/screen";
const accept = inbound + "/accept";
const number = /^\+1[2-9]\d{2}[2-9]\d{6}$/;

function config() {
  const {
    TWILIO_VOICE_NUMBER: line,
    TWILIO_FORWARD_TO: destination,
    TWILIO_ACCOUNT_SID: account,
    TWILIO_AUTH_TOKEN: token,
    PUBLIC_BASE_URL: base,
  } = process.env;
  if (
    process.env.TWILIO_VOICE_ENABLED !== "true" ||
    process.env.NODE_ENV !== "production" ||
    process.env.REVIEW_PROFILE ||
    process.env.MESSAGING_MOCK === "1" ||
    !base ||
    !account ||
    !/^AC[0-9a-f]{32}$/i.test(account) ||
    !token?.trim() ||
    !line ||
    !number.test(line) ||
    !publicLine(line) ||
    !destination ||
    !number.test(destination) ||
    samePhone(destination, process.env.TWILIO_PHONE_NUMBER)
  )
    return null;
  try {
    const origin = new URL(base);
    if (
      origin.protocol !== "https:" ||
      origin.origin !== base.replace(/\/$/, "")
    )
      return null;
    return { line, destination, account, origin: origin.origin };
  } catch {
    return null;
  }
}

export function voiceStatus() {
  const route = config();
  return {
    configured: Boolean(route),
    requested: process.env.TWILIO_VOICE_ENABLED === "true",
    line: route?.line ?? null,
    webhook: route ? route.origin + inbound : null,
  };
}

// Never use request numbers, headers or query parameters to choose where to dial.
// Only a signed initial inbound callback can generate a single outbound leg.
export function registerVoice(app: Express) {
  for (const path of [inbound, screen, accept]) {
    app.post(path, (req, res) => {
      res.set("Cache-Control", "no-store");
      const route = config();
      if (!route) return res.sendStatus(404);
      const body = req.body;
      if (
        req.originalUrl !== path ||
        !req.is("application/x-www-form-urlencoded") ||
        !body ||
        Object.values(body).some(value => typeof value !== "string") ||
        body.AccountSid !== route.account ||
        !/^CA[a-f0-9]{32}$/i.test(body.CallSid ?? "") ||
        !validateTwilioSignature(
          route.origin + path,
          body,
          req.get("X-Twilio-Signature") ?? ""
        )
      )
        return res.sendStatus(403);

      const xml = new twilio.twiml.VoiceResponse();
      if (path === inbound) {
        if (
          !body.From ||
          body.Direction !== "inbound" ||
          body.To !== route.line ||
          body.CallStatus !== "ringing" ||
          body.ParentCallSid ||
          samePhone(body.From, route.destination) ||
          samePhone(body.From, route.line)
        )
          return res.sendStatus(403);
        xml
          .dial({ answerOnBridge: true, timeout: 20 })
          .number(
            { url: route.origin + screen, method: "POST" },
            route.destination
          );
        xml.hangup();
      } else {
        if (body.Direction !== "outbound-dial" || body.To !== route.destination)
          return res.sendStatus(403);
        if (path === screen) {
          xml
            .gather({
              action: route.origin + accept,
              method: "POST",
              input: ["dtmf"],
              numDigits: 1,
              timeout: 5,
            })
            .say("Studio call. Press one to accept.");
          // No keypress, including voicemail, must not connect the two calls.
          xml.hangup();
        } else if (body.Digits === "1") {
          xml.say("Connecting.");
        } else xml.hangup();
      }
      return res.type("text/xml").send(xml.toString());
    });
  }
}
