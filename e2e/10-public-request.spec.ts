/** Browser retry identity only; booking responses are intercepted, no package is spent. */
import { expect, test, type Page } from "@playwright/test";
import { availableDate } from "./helpers";

const storageKey = "yessie-public-booking";

test("public attempt survives failed sends and reload, rotates only for a deliberate new booking", async ({ page, request }) => {
  const target = await availableDate(request, 10);
  const submitted: Array<{ bookingRequestId: string }> = [];
  let acknowledge = false;
  let paymentRecoveryRequired = false;
  await page.route("**/api/trpc/booking.create*", async (route) => {
    const body = route.request().postDataJSON();
    submitted.push(body.json ?? body["0"].json);
    if (!acknowledge) return route.abort("failed");
    await route.fulfill({ contentType: "application/json", body: JSON.stringify([
      { result: { data: { json: { success: true, appointmentId: 999001, clientId: 999001,
        startTime: `${target.key}T16:00:00.000Z`, endTime: `${target.key}T17:00:00.000Z`, intakePath: null, paymentRecoveryRequired } } } },
    ]) });
  });

  async function reachReview(page: Page) {
    await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const now = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", month: "2-digit", year: "numeric" }).formatToParts(new Date());
    const month = Number(now.find((p) => p.type === "month")!.value);
    const year = Number(now.find((p) => p.type === "year")!.value);
    for (let i = 0; i < (target.year - year) * 12 + target.month - month; i++) {
      await page.getByRole("button", { name: "Next month" }).click();
    }
    await page.getByRole("button", { name: String(target.day), exact: true }).click();
    await page.getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ }).first().click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Full Name").fill("Public QA");
    await page.getByLabel("Phone Number").fill("(713) 555-0197");
    await page.getByLabel("Email Address").fill("public.browser@example.com");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("checkbox").check();
  }
  const attempt = () => new URL(page.url()).searchParams.get("attempt");

  await page.goto("/book");
  await expect(page.getByRole("heading", { name: "Choose your service" })).toBeVisible();
  const first = attempt();
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByRole("button", { name: "Start a new booking" })).toHaveCount(0);
  await reachReview(page);
  await page.getByRole("button", { name: "Confirm Booking" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Confirm Booking" }).click();
  await expect.poll(() => submitted.length).toBe(2);
  expect(submitted.map((s) => s.bookingRequestId)).toEqual([first, first]);
  await expect(page.getByRole("button", { name: "Confirm Booking" })).toBeEnabled();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Choose your service" })).toBeVisible();
  expect(attempt()).toBe(first);
  expect(await page.evaluate((key) => sessionStorage.getItem(key), storageKey)).toBe(first);
  await reachReview(page);
  await page.getByRole("button", { name: "Confirm Booking" }).click();
  await expect.poll(() => submitted.length).toBe(3);
  await expect(page.getByRole("alert")).toBeVisible();
  expect(submitted[2].bookingRequestId).toBe(first);

  await page.getByRole("button", { name: "Start a new booking" }).click();
  await expect(page.getByRole("heading", { name: "Choose your service" })).toBeVisible();
  const second = attempt();
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
  await reachReview(page);
  acknowledge = true;
  await page.getByRole("button", { name: "Confirm Booking" }).click();
  await expect(page.getByRole("heading", { name: "You're all set, Public." })).toBeVisible();
  expect(submitted[3].bookingRequestId).toBe(second);
  expect(attempt()).toBeNull();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), storageKey)).toBeNull();
  await expect(page.getByRole("button", { name: "Start a new booking" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Choose your service" })).toBeVisible();
  expect(attempt()).not.toBe(second);
  paymentRecoveryRequired = true;
  await reachReview(page);
  await page.getByRole("button", { name: "Confirm Booking" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is saved." })).toBeVisible();
  await expect(page.getByText("Payment pending", { exact: true })).toBeVisible();
  await expect(page.getByText(/Payment still needs to be completed/)).toBeVisible();
  await expect(page.getByText(/Confirmation sent to/)).toHaveCount(0);
});
