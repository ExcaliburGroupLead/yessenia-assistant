/**
 * Sign-up and log-in through the magic-link flow.
 *
 * The sign-in email is mock-logged to the server console in dev, so tests
 * read the token the app wrote to magic_link_tokens instead of an inbox —
 * everything else (request endpoint, callback, session cookie, redirects)
 * is the real path.
 */
import { expect, test } from "@playwright/test";
import {
  QA_CLIENT_EMAIL,
  cleanupEmail,
  latestMagicTokenFor,
  mintMagicLink,
} from "./helpers";

test.describe("sign up (new visitor via magic link)", () => {
  const email = `e2e.signup.${Date.now()}@example.com`;

  test.afterAll(async () => {
    await cleanupEmail(email);
  });

  test("requesting a sign-in link and following it creates an account", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("you@email.com").fill(email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.getByText("Check your inbox")).toBeVisible();

    const token = await latestMagicTokenFor(email);
    expect(token, "the request should have written a magic_link_tokens row").toBeTruthy();

    await page.goto(`/api/auth/magic/callback?token=${token}`);
    await expect(page).toHaveURL(/\/account/);
    // A brand-new account has no client record yet — the portal should still
    // render (not crash / not bounce back to /login).
    await expect(page.getByRole("button", { name: "Sign Out" })).toBeVisible();
  });
});

test.describe("log in (seeded client)", () => {
  test("magic-link callback lands on /account with the seeded appointments", async ({ page }) => {
    await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByText("Next session")).toBeVisible();
    await expect(page.getByText(/Deep Tissue Massage|Sports Massage/).first()).toBeVisible();
  });

  test("sign out returns to the login page", async ({ page }) => {
    await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
    await expect(page).toHaveURL(/\/account/);
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("owner dev-login is separate and lands on the admin overview", async ({ page }) => {
    await page.goto("/api/dev-login");
    await expect(page).toHaveURL(/\/overview/);
  });
});
