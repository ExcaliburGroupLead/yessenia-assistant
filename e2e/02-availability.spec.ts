/**
 * Availability: slots render in the booking wizard, and a booked appointment
 * (plus the booking buffer) disappears from the offered slots.
 */
import { expect, test } from "@playwright/test";
import { QA_CLIENT_EMAIL, db, availableDate } from "./helpers";

/** Central-timezone calendar date N days from now, as { key, day, month, year }. */
function centralDatePlus(days: number) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return {
    key: `${get("year")}-${String(get("month")).padStart(2, "0")}-${String(get("day")).padStart(2, "0")}`,
    day: get("day"),
    month: get("month"),
    year: get("year"),
  };
}

async function fetchSlots(request: import("@playwright/test").APIRequestContext, dateKey: string) {
  const input = encodeURIComponent(JSON.stringify({ json: { date: dateKey, durationMinutes: 60 } }));
  const res = await request.get(`/api/trpc/booking.availability?input=${input}`);
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return body.result.data.json.slots as Array<{ time: string; display: string }>;
}

test("booking wizard shows open slots for a future business day", async ({ page, request }) => {
  const target = await availableDate(request, 3);
  const today = centralDatePlus(0);

  await page.goto("/book");
  await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  if (target.month !== today.month || target.year !== today.year) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  await page.getByRole("button", { name: String(target.day), exact: true }).click();

  await expect(page.getByText(/Available times for/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ }).first(),
  ).toBeVisible();
});

test("a booked slot (and its buffer) is removed from availability", async ({ request }) => {
  const target = await availableDate(request, 3);
  const before = await fetchSlots(request, target.key);
  expect(before.length, `expected open slots on ${target.key}`).toBeGreaterThan(2);

  const taken = before[0];
  const start = new Date(taken.time);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  const [clientRows] = await db().execute("SELECT id FROM clients WHERE email = ?", [
    QA_CLIENT_EMAIL,
  ]);
  const clientId = (clientRows as Array<{ id: number }>)[0]?.id;
  expect(clientId, "seeded QA client must exist — run pnpm db:seed:qa").toBeTruthy();

  const [ins] = await db().execute(
    `INSERT INTO appointments (clientId, serviceType, durationMinutes, price, startTime, endTime, status)
     VALUES (?, 'Deep Tissue Massage — 60 Min', 60, 115, ?, ?, 'confirmed')`,
    [clientId, start, end],
  );
  const apptId = (ins as { insertId: number }).insertId;

  try {
    const after = await fetchSlots(request, target.key);
    expect(after.map((s) => s.display)).not.toContain(taken.display);
    // The 15-min buffer must also hide the neighbouring half-hour starts.
    const hidden = before.filter((s) => {
      const t = new Date(s.time).getTime();
      return t > start.getTime() - 75 * 60 * 1000 && t < end.getTime() + 15 * 60 * 1000;
    });
    for (const s of hidden) {
      expect(after.map((x) => x.display)).not.toContain(s.display);
    }
  } finally {
    await db().execute("DELETE FROM appointments WHERE id = ?", [apptId]);
  }

  const restored = await fetchSlots(request, target.key);
  expect(restored.map((s) => s.display)).toContain(taken.display);
});
