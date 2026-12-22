// This capability only accepts studio numbers and times. Never forward a
// message, the settings object, customer history or editable catalog text.
export type SampleFacts = { price: number; opens: string; closes: string };
export const inquiry =
  "What does a 30-minute Assisted Stretching session cost and what are your regular Monday hours?";

const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function clock(time: string) {
  const [h, m] = time.split(":");
  return (Number(h) % 12 || 12) + ":" + m + (Number(h) < 12 ? " AM" : " PM");
}

export function sampleFacts(settings: {
  services?: unknown;
  businessHours?: unknown;
}): SampleFacts | undefined {
  const options = Array.isArray(settings.services)
    ? settings.services.filter(
        row =>
          row?.durationMinutes === 30 &&
          (row.name === "Assisted Stretching — 30 Min" ||
            row.name === "Assisted Stretching")
      )
    : [];
  const day = (settings.businessHours as Record<string, unknown>)?.monday;
  if (!day || typeof day !== "object" || options.length !== 1) return;
  const { open, close, enabled } = day as Record<string, unknown>;
  const price = options[0].price;
  if (
    enabled !== true ||
    typeof open !== "string" ||
    typeof close !== "string" ||
    !validTime.test(open) ||
    !validTime.test(close) ||
    open >= close ||
    typeof price !== "number" ||
    !(price > 0 && price < 10000) ||
    Number(price.toFixed(2)) !== price
  )
    return;
  return { price, opens: open, closes: close };
}

// Use the same default model as the ordinary agent, without its booking,
// history, tool or delivery instructions. No fallback or automatic retry.
export async function modelDraft(
  facts: SampleFacts,
  key: string,
  request: typeof fetch
) {
  const price = Number.isInteger(facts.price)
    ? String(facts.price)
    : facts.price.toFixed(2);
  const service = "30-minute Assisted Stretching";
  const hours = clock(facts.opens) + " to " + clock(facts.closes) + " Central";
  const amount = "$" + price;
  const res = await request("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      store: false,
      max_completion_tokens: 100,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "Draft a warm two-sentence reply to this fictional customer for owner review. Plain text only. Use these exact phrases once each: " +
            JSON.stringify([service, amount, "Monday", hours]) +
            ". These are the session, its price and regular studio hours. No other facts, digits, dates, promises, appointments, availability, contact details, links or calls to action.",
        },
        { role: "user", content: inquiry },
      ],
    }),
  });
  if (!res.ok) {
    const code = (await res.json().catch(() => null))?.error?.code;
    const reason = [
      "insufficient_quota",
      "invalid_api_key",
      "model_not_found",
      "rate_limit_exceeded",
      "billing_hard_limit_reached",
    ].includes(code)
      ? code
      : "unavailable";
    throw Error("Provider " + res.status + " " + reason);
  }
  const result = await res.json();
  const choice = result?.choices?.[0];
  const draft = choice?.message?.content;
  if (
    choice?.finish_reason !== "stop" ||
    typeof draft !== "string" ||
    draft.length > 400 ||
    ![service, amount, "Monday", hours].every(s => draft.includes(s)) ||
    /[\d$@<>]|https?:|www\.|\b(book\w*|available|availability|confirmed|reserved|guaranteed|appointment\w*)\b/i.test(
      draft.replace(service, "").replace(amount, "").replace(hours, "")
    )
  )
    throw Error("Unverified response");
  return draft.trim();
}
