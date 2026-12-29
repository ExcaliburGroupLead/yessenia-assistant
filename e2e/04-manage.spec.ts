/**
 * Reschedule + cancel from the client portal (/account).
 *
 * These tests target the seeded client's earliest upcoming appointment
 * by its Central date and time, even when other visits offer the same controls,
 * and restore the row afterwards so the suite stays re-runnable.
 */
import { expect, test, type Page } from "@playwright/test";
import { QA_CLIENT_EMAIL, appointmentsForEmail, db, mintMagicLink } from "./helpers";

function visit(page: Page, appt: { serviceType: string; startTime: Date }) {
  const timeZone = "America/Chicago";
  const at = new Date(appt.startTime);
  const date = at.toLocaleDateString("en-US", { timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const time = at.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return page.getByRole("region", { name: `Appointment: ${appt.serviceType} — ${date} · ${time}`, exact: true });
}

async function nextUpcoming() {
  const rows = await appointmentsForEmail(QA_CLIENT_EMAIL);
  const upcoming = rows
    .filter(
      (a) => !["cancelled", "no_show"].includes(a.status) && new Date(a.startTime) > new Date(),
    )
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  return upcoming[0] ?? null;
}

test.describe("reschedule", () => {
  test("moving the next session to an open slot updates the portal", async ({ page }) => {
    const appt = await nextUpcoming();
    test.skip(!appt, "no upcoming seeded appointment — run pnpm db:seed:qa");
    const original = { start: new Date(appt!.startTime), end: new Date(appt!.endTime) };

    try {
      await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
      await expect(page.getByText("Next session")).toBeVisible();
      await visit(page, appt!).getByRole("button", { name: "Reschedule" }).click();
      await expect(page.getByText("Reschedule your session")).toBeVisible();

      // Same calendar day as the appointment (known business day), Central.
      const dateKey = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Chicago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(original.start);
      await page.fill("#resched-date", dateKey);

      // Pick the first open slot pill (they render as h:mm AM/PM buttons).
      const slot = page
        .getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ })
        .first();
      await expect(slot).toBeVisible();
      await slot.click();
      const attempts: Array<{ requestId: string; expectedStartTime: string }> = [];
      await page.route("**/api/trpc/account.reschedule?*", async route => {
        const body = route.request().postDataJSON();
        attempts.push(body.json ?? body["0"].json);
        if (attempts.length === 1) return route.abort("failed");
        return route.continue();
      });
      await page.getByRole("button", { name: "Confirm new time" }).click();
      await expect.poll(() => attempts.length).toBe(1);
      await expect(page.getByRole("button", { name: "Confirm new time" })).toBeEnabled();
      await page.getByRole("button", { name: "Confirm new time" }).click();
      await expect.poll(() => attempts.length).toBe(2);
      expect(attempts[0].requestId).toMatch(/^[0-9a-f-]{36}$/);
      expect(attempts[1]).toEqual(attempts[0]);
      expect(attempts[0].expectedStartTime).toBe(original.start.toISOString());

      await expect(page.getByText("Appointment moved — see you then!")).toBeVisible();

      const moved = await appointmentsForEmail(QA_CLIENT_EMAIL);
      const row = moved.find((a) => a.id === appt!.id)!;
      expect(new Date(row.startTime).getTime()).not.toBe(original.start.getTime());
    } finally {
      await db().execute("UPDATE appointments SET startTime = ?, endTime = ? WHERE id = ?", [
        original.start,
        original.end,
        appt!.id,
      ]);
    }
  });
});

test.describe("cancel", () => {
  test("cancelling the next session removes it from upcoming", async ({ page }) => {
    const appt = await nextUpcoming();
    test.skip(!appt, "no upcoming seeded appointment — run pnpm db:seed:qa");
    const originalStatus = appt!.status;
    // Cancellation bumps the client's cancellation counters (3 late strikes
    // auto-flag the client) — snapshot them so the restore is complete.
    const [counterRows] = await db().execute(
      "SELECT cancellationCount, lateCancellationCount, isFlagged, flagReason FROM clients WHERE id = ?",
      [appt!.clientId],
    );
    const counters = (counterRows as Array<Record<string, unknown>>)[0];

    try {
      await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
      await expect(page.getByText("Next session")).toBeVisible();
      await visit(page, appt!).getByRole("button", { name: "Cancel Session" }).click();

      await expect(page.getByText("Cancel this appointment?")).toBeVisible();
      await page.getByRole("button", { name: "Yes, cancel" }).click();

      await expect(page.getByRole("main").getByText(/Appointment cancelled/)).toBeVisible();

      const after = await appointmentsForEmail(QA_CLIENT_EMAIL);
      expect(after.find((a) => a.id === appt!.id)!.status).toBe("cancelled");
    } finally {
      await db().execute("UPDATE appointments SET status = ? WHERE id = ?", [
        originalStatus,
        appt!.id,
      ]);
      await db().execute(
        "UPDATE clients SET cancellationCount = ?, lateCancellationCount = ?, isFlagged = ?, flagReason = ? WHERE id = ?",
        [
          counters.cancellationCount,
          counters.lateCancellationCount,
          counters.isFlagged,
          counters.flagReason,
          appt!.clientId,
        ],
      );
    }
  });

  test("keeping the appointment leaves it untouched", async ({ page }) => {
    const appt = await nextUpcoming();
    test.skip(!appt, "no upcoming seeded appointment — run pnpm db:seed:qa");

    await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
    await visit(page, appt!).getByRole("button", { name: "Cancel Session" }).click();
    await expect(page.getByText("Cancel this appointment?")).toBeVisible();
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(page.getByText("Cancel this appointment?")).not.toBeVisible();

    const after = await appointmentsForEmail(QA_CLIENT_EMAIL);
    expect(after.find((a) => a.id === appt!.id)!.status).toBe(appt!.status);
  });
});
