/**
 * Full public booking flow as a brand-new visitor (Stripe unconfigured +
 * requireDeposit=false — the seeded QA posture): service → date & time →
 * details → review → inline confirmation, then database + mock-notification
 * assertions.
 */
import { expect, test } from "@playwright/test";
import {
  appointmentsForEmail,
  availableDate,
  cleanupEmail,
  notificationLogFor,
} from "./helpers";

const email = `e2e.booker.${Date.now()}@example.com`;

function centralDatePlus(days: number) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

test.afterAll(async () => {
  await cleanupEmail(email);
});

test("new client books a Deep Tissue session end-to-end", async ({ page, request }) => {
  const target = await availableDate(request);
  const today = centralDatePlus(0);

  await page.goto("/book");

  // Step 1 — service (group cards are DIVs; click the heading inside).
  await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Step 2 — date & time.
  if (target.month !== today.month || target.year !== today.year) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  await page.getByRole("button", { name: String(target.day), exact: true }).click();
  await expect(page.getByText(/Available times for/)).toBeVisible();
  const slot = page.getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ }).first();
  await expect(slot).toBeVisible();
  const slotLabel = (await slot.textContent())?.trim() ?? "";
  await slot.click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Step 3 — contact details.
  await page.getByLabel("Full Name").fill("Evan Tester");
  await page.getByLabel("Phone Number").fill("(713) 555-0199");
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Step 4 — review & consent.
  await expect(page.getByRole("heading", { name: "Review & confirm" })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirm Booking" }).click();

  // Success (inline — no Stripe redirect in this configuration).
  await expect(page.getByRole("heading", { name: "Your booking is saved." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage my appointment" })).toBeVisible();
  await expect(page.getByText(/Confirmation sent to/)).toHaveCount(0);
  // First-time client with active intake templates → forms link.
  await expect(page.getByRole("link", { name: "Fill out my forms now" })).toBeVisible();

  // Database truth: appointment exists at the chosen Central wall-clock slot.
  const appts = await appointmentsForEmail(email);
  expect(appts).toHaveLength(1);
  expect(appts[0].serviceType).toContain("Deep Tissue");
  expect(["scheduled", "confirmed"]).toContain(appts[0].status);
  const centralLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(appts[0].startTime));
  expect(centralLabel).toBe(slotLabel);

  // Mock notifications recorded as sent (nothing real leaves the machine).
  const log = await notificationLogFor(email);
  const confirmations = log.filter((n) => n.type === "confirmation");
  expect(confirmations.length).toBeGreaterThan(0);
  for (const n of confirmations) {
    expect(n.status).toBe("sent");
  }
});
