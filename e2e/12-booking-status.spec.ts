import { expect, test } from "@playwright/test";
import { mintMagicLink, QA_CLIENT_EMAIL, availableDate } from "./helpers";

test("a Stripe success query cannot claim paid or confirmed", async ({
  page,
}) => {
  await page.goto("/book?deposit=success");
  await expect(
    page.getByRole("heading", { name: "Check your appointment status." })
  ).toBeVisible();
  await expect(
    page.getByText("Payment status unverified", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText(/Returning from checkout does not verify payment/)
  ).toBeVisible();
  await expect(page.getByText("Confirmed", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Manage my appointment" })
  ).toHaveAttribute("href", "/account");
  await page.getByRole("button", { name: "Book Another Session" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose your service" })
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("deposit")).toBeNull();
});
test("customer account separates invoice balance from visit payment and shows appointment status", async ({
  page,
}) => {
  await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
  await expect(page.getByText(/Appointment status:/)).toBeVisible();
  await expect(
    page.getByText(
      "No unpaid invoices. Session payment may still be due at your visit."
    )
  ).toBeVisible();
  await expect(page.getByText(/Nothing owed/)).toHaveCount(0);
});

test("failed account queries do not claim no appointments or zero invoices", async ({
  page,
}) => {
  await page.route("**/api/trpc/**", async route => {
    const url = new URL(route.request().url());
    if (
      url.pathname.includes("account.appointments") ||
      url.pathname.includes("account.balance")
    )
      return route.abort("failed");
    return route.continue();
  });
  await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
  await expect(
    page.getByText(
      "We couldn't load your appointments. Please retry before booking again."
    )
  ).toBeVisible();
  await expect(
    page.getByText("We couldn't load your invoice balance.")
  ).toBeVisible();
  await expect(
    page.getByText("No upcoming appointments.", { exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByText(
      "No unpaid invoices. Session payment may still be due at your visit."
    )
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Retry appointments" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry invoice balance" })
  ).toBeVisible();
});

test("availability failures offer a retry instead of claiming no open times", async ({
  page,
  request,
}) => {
  const target = await availableDate(request, 10);
  await page.route("**/api/trpc/booking.availability*", route =>
    route.abort("failed")
  );
  await page.goto("/book");
  await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());
  const month = Number(parts.find(p => p.type === "month")!.value);
  const year = Number(parts.find(p => p.type === "year")!.value);
  for (let i = 0; i < (target.year - year) * 12 + target.month - month; i++)
    await page.getByRole("button", { name: "Next month" }).click();
  await page
    .getByRole("button", { name: String(target.day), exact: true })
    .click();
  await expect(
    page.getByText("We couldn't check available times. Please try again.")
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry available times" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue", exact: true })
  ).toBeDisabled();
});
