/**
 * Full public Zelle booking flow as a brand-new visitor with and without
 * optional appointment-text consent: service → date & time →
 * details → review → inline confirmation, then database + mock-notification
 * assertions.
 */
import { expect, test } from "@playwright/test";
import {
  appointmentsForEmail,
  db,
  cleanupEmail,
  notificationLogFor,
} from "./helpers";

const run = Date.now();
const emails = [false,true].map(consent => `e2e.booker.${run}.${consent}@example.com`);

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
  for (const email of emails) await cleanupEmail(email);
});

for (const consent of [false, true]) test(`fresh Zelle guest books with optional texts ${consent}`, async ({ page, request }) => {
  const email = emails[Number(consent)];
  // Friday evening crosses to the next UTC date, but belongs to Friday in Chicago.
  let days = 7;
  for (let occurrence=0; occurrence<=Number(consent); occurrence++) {
    if (occurrence) days++;
    while (new Intl.DateTimeFormat("en-US", {timeZone:"America/Chicago",weekday:"long"}).format(new Date(Date.now()+days*86400000)) !== "Friday"
    || !new Intl.DateTimeFormat("en-US", {timeZone:"America/Chicago",timeZoneName:"short"}).format(new Date(Date.now()+days*86400000)).includes("CST")) days++;
  }
  // Use distinct standard-time Fridays so both bookings cross UTC midnight.
  const target = centralDatePlus(days);
  const info = await request.get('/api/trpc/booking.info');
  expect((await info.json()).result.data.json.paymentMode).toBe('zelle');
  const today = centralDatePlus(0);

  await page.goto("/book");

  // Step 1 — service (group cards are DIVs; click the heading inside).
  await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Step 2 — date & time.
  for (let i=0; i<(target.year-today.year)*12+target.month-today.month; i++) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  await page.getByRole("button", { name: String(target.day), exact: true }).click();
  await expect(page.getByText(/Available times for/)).toBeVisible();
  const slot = page.getByRole("button", { name: "6:00 PM", exact: true });
  await expect(slot).toBeVisible();
  const slotLabel = (await slot.textContent())?.trim() ?? "";
  await slot.click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Step 3 — contact details.
  await page.getByLabel("Full Name").fill("Evan Tester");
  await page.getByLabel("Phone Number").fill(consent ? "(713) 555-0198" : "(713) 555-0199");
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Step 4 — review; affirmative SMS consent is optional.
  await expect(page.getByRole("heading", { name: "Review & confirm" })).toBeVisible();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByRole("button", {name:"Confirm Booking"})).toBeEnabled();
  if (consent) await page.getByRole("checkbox").check();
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
  expect(confirmations.filter(n=>n.channel==='email')).toHaveLength(1);
  expect(log.filter(n=>n.channel==='sms')).toHaveLength(consent ? 1 : 0);
  const [clients]: any = await db().query('SELECT channel,smsConsent,smsOptOutAt FROM clients WHERE email=?',[email]);
  expect(clients[0].channel).toBe(consent ? 'both' : 'email');
  expect(Boolean(clients[0].smsConsent)).toBe(consent);
  expect(clients[0].smsOptOutAt).toBeNull();
  // Only the client receives an immediate booking notice. The next
  // owner brief must show the same local time across the UTC date change.
  expect(log.filter(n => n.type === "booking_alert")).toHaveLength(0);
  const { formatBrief } = await import("../server/eveningBrief");
  const precedingEvening = new Date(appts[0].startTime.getTime() - 23 * 3_600_000);
  const brief = formatBrief(precedingEvening, appts, 1, 0, 0);
  expect(brief).toContain(`Tomorrow (Friday, CT) · ${slotLabel}`);
  expect(brief).not.toContain(email);
  expect(appts[0].startTime.toISOString().slice(0,10)).not.toBe(`${target.year}-${String(target.month).padStart(2,'0')}-${String(target.day).padStart(2,'0')}`);
  for (const n of confirmations) {
    expect(n.status).toBe("sent");
  }
});
