// The owner test service never hands these credentials to the ordinary app.
// Only the fixed studio tests can use provider access.
import { modelDraft, type SampleFacts } from "./model";
export type TrialChecks = ReturnType<typeof trialChecks>;

export function trialChecks(
  cfg: {
    line: string;
    origin: string;
    calendar?: string;
    serviceKey?: string;
    modelKey?: string;
    stripe?: string;
    sid?: string;
    token?: string;
    emailKey?: boolean;
    sender?: string;
  },
  request: typeof fetch,
  tokenFor = async (email: string, key: string) => {
    const { google } = await import("googleapis");
    const auth = new google.auth.JWT({
      email,
      key,
      scopes: ["https://www.googleapis.com/auth/calendar.events.freebusy"],
    });
    return (await auth.getAccessToken()).token;
  }
) {
  const stripeKey = /^(?:sk|rk|rkcs)_test_[A-Za-z0-9]+$/.test(cfg.stripe ?? "")
    ? cfg.stripe
    : undefined;
  const json = async (
    url: string,
    authorization: string,
    body?: URLSearchParams | string
  ) => {
    const res = await request(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      method: body ? "POST" : "GET",
      headers: {
        authorization,
        ...(typeof body === "string"
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body,
    });
    if (!res.ok) throw Error("Service check unavailable");
    return res.json();
  };

  async function calendar() {
    const id = cfg.calendar?.trim();
    if (!id || id.toLowerCase() === "primary") return "missing-destination";
    if (!cfg.serviceKey) return "missing-key";
    const raw = cfg.serviceKey.trim();
    const key = JSON.parse(
      raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")
    );
    if (
      typeof key.client_email !== "string" ||
      !key.client_email.endsWith(".iam.gserviceaccount.com") ||
      typeof key.private_key !== "string"
    )
      return "invalid-key";
    const token = await tokenFor(key.client_email, key.private_key);
    if (!token) return "unverified";
    const now = Date.now();
    const result = await json(
      "https://www.googleapis.com/calendar/v3/freeBusy",
      "Bearer " + token,
      JSON.stringify({
        timeMin: new Date(now).toISOString(),
        timeMax: new Date(now + 7 * 86400000).toISOString(),
        timeZone: "America/Chicago",
        items: [{ id }],
      })
    );
    const item = result.calendars?.[id];
    if (item?.errors?.length || !Array.isArray(item?.busy)) return "unverified";
    return item.busy.length ? "busy" : "clear";
  }

  async function twilio() {
    if (!cfg.sid || !cfg.token) return "missing";
    if (!/^AC[0-9a-f]{32}$/i.test(cfg.sid)) return "unverified";
    const url =
      "https://api.twilio.com/2010-04-01/Accounts/" +
      cfg.sid +
      "/IncomingPhoneNumbers.json?" +
      new URLSearchParams({ PhoneNumber: cfg.line, PageSize: "1" });
    const data = await json(
      url,
      "Basic " + Buffer.from(cfg.sid + ":" + cfg.token).toString("base64")
    );
    const phone = data.incoming_phone_numbers?.[0];
    return phone?.phone_number === cfg.line && phone.capabilities?.sms === true
      ? "sms-capable"
      : "unverified";
  }

  async function stripe(path: string, body?: URLSearchParams) {
    if (!stripeKey) throw Error("Sandbox key required");
    const value = await json(
      "https://api.stripe.com/v1/" + path,
      "Bearer " + stripeKey,
      body
    );
    if (value.livemode !== false) throw Error("Expected a sandbox response");
    return value;
  }

  async function sandbox() {
    if (!stripeKey) return "test-key-required";
    return (await stripe("balance")).object === "balance"
      ? "test"
      : "unverified";
  }

  const key = cfg.modelKey?.trim();
  return {
    model: key
      ? (facts: SampleFacts) => modelDraft(facts, key, request)
      : undefined,
    async check() {
      const [google, sms, card] = await Promise.all(
        [calendar(), twilio(), sandbox()].map(p => p.catch(() => "unverified"))
      );
      return {
        google,
        sms,
        card,
        email: !cfg.emailKey
          ? "missing"
          : cfg.sender
            ? "unchecked"
            : "sender-required",
      };
    },
    async checkout() {
      if ((await sandbox()) !== "test") throw Error();
      const back = cfg.origin + "/settings#integrations";
      const value = await stripe(
        "checkout/sessions",
        new URLSearchParams({
          mode: "payment",
          "payment_method_types[0]": "card",
          "line_items[0][price_data][currency]": "usd",
          "line_items[0][price_data][product_data][name]":
            "Studio sandbox check",
          "line_items[0][price_data][unit_amount]": "100",
          "line_items[0][quantity]": "1",
          "metadata[purpose]": "studio_sandbox_only",
          "payment_intent_data[metadata][purpose]": "studio_sandbox_only",
          success_url: back,
          cancel_url: back,
        })
      );
      if (
        !/^cs_test_[A-Za-z0-9]+$/.test(value.id) ||
        typeof value.url !== "string" ||
        !value.url.startsWith(
          "https://checkout.stripe.com/c/pay/" + value.id + "#"
        )
      )
        throw Error();
      return { id: String(value.id), url: String(value.url) };
    },
    async verify(id: string) {
      if (!/^cs_test_[A-Za-z0-9]{1,180}$/.test(id)) throw Error();
      const value = await stripe("checkout/sessions/" + id);
      if (
        value.id !== id ||
        value.metadata?.purpose !== "studio_sandbox_only" ||
        value.amount_total !== 100 ||
        value.currency !== "usd"
      )
        throw Error();
      return value.status === "complete" && value.payment_status === "paid";
    },
  };
}
