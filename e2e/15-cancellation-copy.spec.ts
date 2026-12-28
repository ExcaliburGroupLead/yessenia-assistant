/** Synthetic UI only: every API request intercepted, external requests blocked. */
import { test, expect } from "@playwright/test";
import superjson from "superjson";
const cases = [
  {
    name: "unpaid pay-at-visit inside cutoff",
    hours: 23,
    paid: false,
    package: false,
    refund: false,
    review: false,
  },
  {
    name: "unpaid package inside cutoff",
    hours: 23,
    paid: false,
    package: true,
    refund: false,
    review: false,
  },
  {
    name: "paid23h",
    hours: 23,
    paid: true,
    package: false,
    refund: false,
    review: false,
  },
  {
    name: "paid exactly 24 hours before the session",
    hours: 24,
    paid: true,
    package: false,
    refund: true,
    review: false,
  },
  {
    name: "paid60h refund accepted",
    hours: 60,
    paid: true,
    package: false,
    refund: true,
    review: false,
  },
  {
    name: "paid60h refund failure",
    hours: 60,
    paid: true,
    package: false,
    refund: false,
    review: true,
  },
  {
    name: "paid60h missing reference",
    hours: 60,
    paid: true,
    package: false,
    refund: false,
    review: true,
  },
];
for (const c of cases)
  test(c.name, async ({ page }) => {
    const now = new Date();
    await page.clock.setFixedTime(now);
    const user = {
      id: 7,
      name: "Synthetic Customer",
      email: "synthetic@example.com",
      role: "user",
    };
    const appointment = {
      id: 19,
      serviceType: "Synthetic massage",
      durationMinutes: 60,
      price: 100,
      startTime: new Date(now.getTime() + c.hours * 3600000),
      endTime: new Date(now.getTime() + (c.hours + 1) * 3600000),
      status: "confirmed",
      depositStatus: c.paid ? "paid" : "none",
      depositAmountCents: c.paid ? 5000 : null,
    };
    let cancelled = false,
      requested = false;
    let release!: () => void;
    const responseReady = new Promise<void>(resolve => {
      release = resolve;
    });
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (!["localhost", "127.0.0.1"].includes(url.hostname))
        return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (!url.pathname.startsWith("/api/trpc/")) return route.abort();
      const names = url.pathname.split("/api/trpc/")[1].split(",");
      if (names.includes("account.cancelAppointment")) {
        requested = true;
        await responseReady;
        cancelled = true;
      }
      const data: Record<string, unknown> = {
        "auth.me": user,
        "account.me": {
          user,
          client: {
            id: 7,
            name: user.name,
            phone: null,
            smsConsent: false,
            hasCardOnFile: false,
          },
        },
        "account.appointments": {
          upcoming: cancelled ? [] : [appointment],
          past: [],
        },
        "account.intakeForms": [],
        "account.waitlist": [],
        "account.orders": [],
        "account.balance": null,
        "account.referralInfo": null,
        "account.packages": {
          packages: c.package
            ? [
                {
                  id: 8,
                  name: "Synthetic package",
                  status: "active",
                  sessionsTotal: 5,
                  sessionsUsed: 1,
                },
              ]
            : [],
          membership: null,
        },
        "account.cancelAppointment": {
          success: true,
          refunded: c.refund,
          withinFreeWindow: c.hours >= 24,
          refundNeedsReview: c.review,
          refundError: c.name.includes("failure") ? "Synthetic failure" : null,
        },
      };
      expect(
        names.every(name => name in data),
        `Unexpected API ${names}`
      ).toBeTruthy();
      const body = names.map(name => ({
        result: { data: superjson.serialize(data[name]) },
      }));
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(url.searchParams.has("batch") ? body : body[0]),
      });
    });
    await page.goto("/account");
    await page
      .getByRole("button", { name: "Cancel Session", exact: true })
      .first()
      .click();
    const dialog = page.getByRole("alertdialog");
    if (c.paid) await expect(dialog).toContainText("24 hours");
    await expect(dialog).not.toContainText(
      /will be refunded|deposit is retained|no charge for cancelling/
    );
    await expect(dialog).toContainText(
      c.paid
        ? c.hours >= 24
          ? "attempt an automatic refund"
          : "automatic refund is not available"
        : "No paid card deposit amount is recorded"
    );
    await page
      .getByRole("button", { name: "Yes, cancel", exact: true })
      .click();
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByText(/refund request was accepted/)).toHaveCount(0);
    release();
    const feedback = page
      .getByRole("status")
      .filter({ hasText: "Appointment cancelled." });
    await expect(feedback).toBeVisible();
    if (c.refund)
      await expect(feedback).toContainText("refund request was accepted");
    else
      await expect(feedback).not.toContainText("refund request was accepted");
    if (c.review) {
      await expect(feedback).toContainText(
        "automatic refund has not been confirmed"
      );
      await expect(
        feedback.getByRole("link", {
          name: "Contact the practice about this payment",
        })
      ).toHaveAttribute("href", "/contact");
    }
  });
