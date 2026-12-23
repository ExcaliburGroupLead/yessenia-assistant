import { expect, test, vi } from "vitest";
import { trialChecks } from "./connections";

const site = { origin: "https://example.test", line: "+12025550100" };
const fixture = {
  ...site,
  stripe: "sk_test_fixture",
  sid: "AC" + "0".repeat(32),
  token: "fake",
  emailKey: true,
  calendar: "studio@example.test",
  serviceKey: JSON.stringify({
    client_email: "dev@fixture.iam.gserviceaccount.com",
    private_key: "fake",
  }),
};

test("calendar reads only busy time, SMS reads only the configured number, no client information is returned", async () => {
  const request = vi.fn(async (url: string, _init: RequestInit) => {
    if (url.startsWith("https://api.twilio.com/"))
      return Response.json({
        incoming_phone_numbers: [
          { phone_number: site.line, capabilities: { sms: true } },
        ],
      });
    if (url === "https://www.googleapis.com/calendar/v3/freeBusy")
      return Response.json({
        calendars: {
          [fixture.calendar]: { busy: [{ start: "private time" }] },
        },
      });
    return Response.json({ object: "balance", livemode: false });
  });
  const r = await trialChecks(
    fixture,
    request as typeof fetch,
    async () => "fixture"
  ).check();
  expect(r).toEqual({
    google: "busy",
    sms: "sms-capable",
    card: "test",
    email: "sender-required",
  });
  expect(request).toHaveBeenCalledTimes(3);
  const [url, options] = request.mock.calls.find(
    ([, opts]) => opts.method === "POST"
  )!;
  expect(url).toBe("https://www.googleapis.com/calendar/v3/freeBusy");
  const body = JSON.parse(String(options.body));
  expect(Object.keys(body).sort()).toEqual([
    "items",
    "timeMax",
    "timeMin",
    "timeZone",
  ]);
  expect(body.items).toEqual([{ id: fixture.calendar }]);
  expect(Date.parse(body.timeMax) - Date.parse(body.timeMin)).toBe(
    7 * 86400000
  );
  const [sms, init] = request.mock.calls.find(([s]) =>
    s.includes("twilio.com")
  )!;
  expect(new URL(sms).searchParams.get("PhoneNumber")).toBe(site.line);
  expect(init.method).toBe("GET");
  for (const [, options] of request.mock.calls)
    expect(options.redirect).toBe("error");
});
test("the SMS check only reports capability for the exact line and never discloses provider routing", async () => {
  const cfg = { ...site, sid: fixture.sid, token: fixture.token };
  const phone = {
    phone_number: site.line,
    capabilities: { sms: true },
    sms_url: "https://example.test/inbound?private=fixture",
  };
  const cases = [
    [Response.json({ incoming_phone_numbers: [phone] }), "sms-capable"],
    [
      Response.json({
        incoming_phone_numbers: [{ ...phone, phone_number: "+12025550101" }],
      }),
      "unverified",
    ],
    [
      Response.json({
        incoming_phone_numbers: [{ ...phone, capabilities: { sms: false } }],
      }),
      "unverified",
    ],
    [Response.json({ incoming_phone_numbers: [] }), "unverified"],
    [new Response("private provider error", { status: 403 }), "unverified"],
  ] as const;
  for (const [response, status] of cases) {
    const request = vi.fn(async (_url: string, _init: RequestInit) => response);
    const result = await trialChecks(cfg, request as typeof fetch).check();
    expect(result.sms).toBe(status);
    expect(JSON.stringify(result)).not.toMatch(
      /private|phone_number|sms_url|20255501/
    );
    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0];
    expect(url).toBe(
      "https://api.twilio.com/2010-04-01/Accounts/" +
        cfg.sid +
        "/IncomingPhoneNumbers.json?PhoneNumber=%2B12025550100&PageSize=1"
    );
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    expect(init.body).toBeUndefined();
  }
  const offline = vi.fn();
  expect((await trialChecks(site, offline).check()).sms).toBe("missing");
  expect(offline).not.toHaveBeenCalled();
});

test("a missing or denied calendar is never called clear", async () => {
  const request = vi.fn(async () =>
    Response.json({
      calendars: {
        [fixture.calendar]: { errors: [{ reason: "forbidden" }], busy: [] },
      },
    })
  );
  expect(
    (await trialChecks(fixture, request, async () => "fake").check()).google
  ).toBe("unverified");
  request.mockClear();
  const cfg = {
    ...site,
    calendar: "primary",
    stripe: "sk_" + "live_never_use",
  };
  const check = trialChecks(cfg, request);
  expect(await check.check()).toMatchObject({
    google: "missing-destination",
    card: "test-key-required",
  });
  await expect(check.checkout()).rejects.toThrow();
  await expect(check.verify("cs_test_demo")).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
test("checkout refuses a live or ambiguous provider result before attempting a session", async () => {
  for (const livemode of [true, undefined]) {
    const request = vi.fn(async () =>
      Response.json({ object: "balance", livemode })
    );
    await expect(trialChecks(fixture, request).checkout()).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  }
});
test("owner can verify a fixed Stripe sandbox exercise only from a matching paid session", async () => {
  const id = "cs_test_fixture";
  const url = "https://checkout.stripe.com/c/pay/" + id + "#synthetic";
  const session = {
    id,
    url,
    livemode: false,
    metadata: { purpose: "studio_sandbox_only" },
    payment_status: "unpaid",
    status: "open",
    amount_total: 100,
    currency: "usd",
  };
  const request = vi.fn(async (path: string, options: RequestInit) => {
    if (path.endsWith("/balance"))
      return Response.json({ object: "balance", livemode: false });
    if (options.method === "POST") {
      const form = options.body as URLSearchParams;
      expect(form.get("line_items[0][price_data][unit_amount]")).toBe("100");
      expect(form.get("success_url")).toBe(
        site.origin + "/settings#integrations"
      );
      expect(form.has("customer_email")).toBe(false);
    }
    return Response.json(session);
  });
  const c = trialChecks(fixture, request as typeof fetch);
  expect(await c.checkout()).toEqual({ id, url });
  expect(await c.verify(id)).toBe(false);
  session.payment_status = "paid";
  session.status = "complete";
  expect(await c.verify(id)).toBe(true);
  session.amount_total = 101;
  await expect(c.verify(id)).rejects.toThrow();
  session.url = "https://example.test/";
  await expect(c.checkout()).rejects.toThrow();
  await expect(c.verify("cs_live_fixture")).rejects.toThrow();
});
