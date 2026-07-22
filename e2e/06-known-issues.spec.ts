/**
 * Known defects, pinned with test.fail(): each test asserts the CORRECT
 * behaviour and is expected to fail until the underlying bug is fixed.
 * When a fix lands, the marker must be removed (Playwright then reports
 * "expected to fail but passed").
 */
import { expect, test } from "@playwright/test";
import { cleanupEmail } from "./helpers";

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

test.describe("BUG: date off-by-one for visitors in UTC+ timezones", () => {
  // BookingPage.tsx formatDate() converts local midnight to an ISO string,
  // which lands on the PREVIOUS day for any browser east of UTC.
  test.use({ timezoneId: "Europe/Berlin" });

  test("clicking a calendar day queries availability for that same day", async ({ page }) => {
    test.fail(true, "BookingPage.tsx:65-67 formatDate uses toISOString on local midnight");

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
    // With the bug, a UTC+ browser sends the PREVIOUS calendar day.
    expect(queriedDate).toBe(target.key);
  });
});

test.describe("BUG: booking.create accepts out-of-hours and past times", () => {
  // The server's only time check is the overlap guard — no business-hours or
  // future-time validation, so a direct API call books 3 AM or last week.
  const email = `e2e.apiprobe.${Date.now()}@example.com`;

  test.afterAll(async () => {
    await cleanupEmail(email);
  });

  async function tryBook(request: import("@playwright/test").APIRequestContext, startTime: string) {
    return request.post("/api/trpc/booking.create", {
      data: {
        json: {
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
    test.fail(true, "server/routers.ts booking.create validates only overlap");
    const tomorrow = datePlus(1, "UTC").key;
    const res = await tryBook(request, `${tomorrow}T08:00:00.000Z`); // 3:00 AM Central (CDT)
    const body = await res.json();
    expect(body?.result?.data?.json?.success, "3 AM booking should be refused").toBeFalsy();
  });

  test("a booking in the past is rejected", async ({ request }) => {
    test.fail(true, "server/routers.ts booking.create validates only overlap");
    const res = await tryBook(request, new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString());
    const body = await res.json();
    expect(body?.result?.data?.json?.success, "past booking should be refused").toBeFalsy();
  });
});
