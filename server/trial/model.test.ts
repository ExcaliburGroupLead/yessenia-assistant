import { expect, test, vi } from "vitest";
import { modelDraft, sampleFacts, inquiry } from "./model";
import { trialChecks } from "./connections";

const service = {
  name: "Assisted Stretching — 30 Min",
  durationMinutes: 30,
  price: 50,
  description: "private instructions",
};
const monday = { open: "09:00", close: "18:00", enabled: true };
const settings = {
  services: [service],
  businessHours: { monday },
  phone: "private number",
  email: "private@example.test",
  notes: "private notes",
  cancellationPolicy: "private policy",
};
const facts = sampleFacts(settings)!;
const example =
  "Our 30-minute Assisted Stretching session costs $50. Monday hours are 9:00 AM to 6:00 PM Central.";
const result = (content: string, finish_reason = "stop") =>
  Response.json({ choices: [{ finish_reason, message: { content } }] });

test("the isolated sample uses one bounded request and only validated facts", async () => {
  expect(facts).toEqual({ price: 50, opens: "09:00", closes: "18:00" });
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    result(example)
  );
  const config = { origin: "https://example.test", line: "fixture" };
  expect(trialChecks(config, fetcher as typeof fetch).model).toBeUndefined();
  const trial = trialChecks(
    { ...config, modelKey: "fixture" },
    fetcher as typeof fetch
  );
  expect(fetcher).not.toHaveBeenCalled();
  expect(await trial.model!(facts)).toBe(example);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe("https://api.openai.com/v1/chat/completions");
  expect(init.redirect).toBe("error");
  expect(init.signal).toBeInstanceOf(AbortSignal);
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer fixture");
  const body = JSON.parse(String(init.body));
  expect(body).toEqual({
    model: "gpt-4o-mini",
    max_completion_tokens: 100,
    temperature: 0,
    store: false,
    messages: [
      {
        role: "system",
        content: expect.stringContaining("9:00 AM to 6:00 PM Central"),
      },
      { role: "user", content: inquiry },
    ],
  });
  expect(String(init.body)).not.toMatch(/private|fixture|example.test/);
});

test("only a unique, known service and enabled, well-formed saved hours can produce facts", () => {
  for (const services of [
    [],
    [service, service],
    ...[
      { durationMinutes: 90 },
      { name: service.name + " private" },
      { price: -20 },
      { price: "50" },
      { price: 5.001 },
      { price: Infinity },
    ].map(p => [{ ...service, ...p }]),
  ])
    expect(sampleFacts({ ...settings, services })).toBeUndefined();
  for (const edit of [
    { enabled: false },
    { open: "09:70" },
    { close: "09:00" },
    { open: "19:30" },
    { close: "24:00" },
    { open: "09:00 private" },
  ])
    expect(
      sampleFacts({
        ...settings,
        businessHours: { monday: { ...monday, ...edit } },
      })
    ).toBeUndefined();
  expect(sampleFacts({})).toBeUndefined();
});
test("missing facts, wrong hours, extra prices, appointment claims and truncated output are never presented as valid", async () => {
  for (const reply of [
    example.replace("$50", "$500"),
    example.replace("Monday", "Friday"),
    example.replace("6:00", "7:00"),
    example.replace("30-minute", "60-minute"),
    example + " Appointments available.",
    example + " https://example.test",
    example + " $99",
    example + " <a>",
  ]) {
    await expect(
      modelDraft(facts, "fixture", async () => result(reply))
    ).rejects.toThrow("Unverified response");
  }
  await expect(
    modelDraft(facts, "fixture", async () => result(example, "length"))
  ).rejects.toThrow("Unverified response");
});

test("no retry, provider detail or silent fallback on failure", async () => {
  const fetcher = vi.fn(async () =>
    Response.json(
      { error: { message: "private provider response", code: "unknown" } },
      { status: 429 }
    )
  );
  await expect(modelDraft(facts, "fixture", fetcher)).rejects.toThrow(
    /^Provider 429 unavailable$/
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});
