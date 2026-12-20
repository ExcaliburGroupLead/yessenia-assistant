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

test.beforeEach(async ({ page }) => {
  await page.context().route("**/*", route =>
    ["localhost", "127.0.0.1"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort()
  );
});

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

  test("a client cannot enter Settings through a direct link", async ({ page }) => {
    await page.goto(await mintMagicLink(QA_CLIENT_EMAIL));
    await expect(page).toHaveURL(/\/account$/);
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByLabel("Business Name")).toHaveCount(0);
  });

  test("owner sign-in and Studio Console open Business settings", async ({ page }) => {
    await page.goto("/api/dev-login");
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("tab", { name: "Business", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Business Name")).toBeEditable();
    await page.goto("/login");
    await expect(page).toHaveURL(/\/settings$/);
    await page.goto("/services");
    await page.getByRole("link", { name: "Studio Console" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole("button", { name: "Overview", exact: true }).click();
    await expect(page).toHaveURL(/\/overview$/);
    await page.getByRole("link", { name: "Yessie's Bodywork", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });
});
