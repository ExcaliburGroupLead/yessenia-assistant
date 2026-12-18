import { randomUUID } from "node:crypto";
/** Regression coverage for previously fixed calendar and booking validation bugs. */
import { expect, test } from "@playwright/test";
import { cleanupEmail } from "./helpers";
import { centralWallClock } from "../server/_core/time";

function datePlus(days: number, timeZone: string) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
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

test.describe("calendar date regression for visitors in UTC+ timezones", () => {
  // Calendar selections must retain their local date east of UTC.
  test.use({ timezoneId: "Europe/Berlin" });

  test("clicking a calendar day queries availability for that same day", async ({ page }) => {

    const target = datePlus(5, "Europe/Berlin");
    const today = datePlus(0, "Europe/Berlin");

    await page.goto("/book");
    await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    if (target.month !== today.month || target.year !== today.year) {
      await page.getByRole("button", { name: "Next month" }).click();
    }

    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes("booking.availability")),
      page.getByRole("button", { name: String(target.day), exact: true }).click(),
    ]);
    const input = new URL(req.url()).searchParams.get("input") ?? "{}";
    const queried = JSON.parse(decodeURIComponent(input));
    const queriedDate: string =
      queried?.json?.date ?? queried?.["0"]?.json?.date ?? "(missing)";

    // Correct behaviour: the query targets the very day the visitor clicked.
    expect(queriedDate).toBe(target.key);
  });
});

test.describe("booking API rejects unavailable times", () => {
  // Direct API callers must receive the same availability restrictions as the UI.
  const email = `e2e.apiprobe.${Date.now()}@example.com`;

  test.afterAll(async () => {
    await cleanupEmail(email);
  });

  async function tryBook(request: import("@playwright/test").APIRequestContext, startTime: string) {
    return request.post("/api/trpc/booking.create", {
      data: {
        json: {
          bookingRequestId: randomUUID(),
          name: "API Probe",
          phone: "(713) 555-0777",
          email,
          serviceName: "Deep Tissue Massage — 60 Min",
          durationMinutes: 60,
          price: 115,
          startTime,
          smsConsent: true,
        },
      },
    });
  }

  test("a 3 AM (outside business hours) booking is rejected", async ({ request }) => {
    const tomorrow = datePlus(1, "America/Chicago");
    const start = centralWallClock(tomorrow.year, tomorrow.month, tomorrow.day, 3);
    const res = await tryBook(request, start.toISOString());
    const body = await res.json();
    expect(body?.error?.json?.message).toContain("That time isn't available");
  });

  test("a booking in the past is rejected", async ({ request }) => {
    const res = await tryBook(request, new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString());
    const body = await res.json();
    expect(body?.error?.json?.message).toContain("That time isn't available");
  });
});
