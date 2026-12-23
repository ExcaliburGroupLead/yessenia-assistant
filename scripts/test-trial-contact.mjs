// Called by the disposable owner trial harness. Inspect the link, never follow mailto.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function checkPolicyInbox(guest, base) {
  const inbox = "yessiesbodywork@gmail.com";
  const expectedDraft =
    "mailto:" + inbox + "?subject=Account%20deletion%20request";
  const initial = guest.viewportSize();
  const failures = [];
  for (const width of [375, 1366]) {
    await guest.setViewportSize({ width, height: 850 });
    await guest.goto(base + "/");
    await guest.getByRole("link", { name: /Explore Services/ }).click();
    await expect(guest).toHaveURL(base + "/services");
    const footer = guest.locator("footer");
    await expect(footer).toBeVisible();
    console.log(
      width,
      "Services footer links",
      await footer.getByRole("link").allTextContents()
    );
    for (const [link, heading] of [
      ["Terms", "Terms of Service"],
      ["Privacy", "Privacy Policy"],
    ]) {
      const navLink = footer.getByRole("link", { name: link, exact: true });
      if (await navLink.count()) {
        await navLink.click();
        await expect(guest).toHaveURL(base + "/" + link.toLowerCase());
      } else if (link === "Terms") {
        console.log(
          width,
          "No footer Terms link. Checking the public /terms URL directly."
        );
        await guest.goto(base + "/terms");
      } else {
        console.log(
          width,
          "No footer Privacy link. Following Terms → Privacy Policy."
        );
        await guest
          .locator("main")
          .getByRole("link", { name: "Privacy Policy", exact: true })
          .click();
        await expect(guest).toHaveURL(base + "/privacy#sms");
      }
      const main = guest.locator("main");
      await expect(
        main.getByRole("heading", { name: heading, exact: true })
      ).toBeVisible();
      const text = await main.innerText();
      if (
        !text.includes("Email: " + inbox) ||
        text.includes("hello@yesseniasbodywork.com")
      )
        failures.push(width + " " + link + " contact");
      else
        await expect(
          main.getByText("Email: " + inbox, { exact: false })
        ).toBeVisible();
      if (link === "Privacy") {
        await expect(main).toContainText(
          "When enabled, we send transactional emails"
        );
        const draft = main.getByRole("link", {
          name: "Draft an account deletion request",
          exact: true,
        });
        await expect(draft).toBeVisible();
        if ((await draft.getAttribute("href")) !== expectedDraft)
          failures.push(width + " unsent draft recipient or subject");
      } else {
        await expect(main).toContainText(
          "Contact the studio to arrange an appointment."
        );
        await expect(main).toContainText(
          "This website does not take payments."
        );
      }
    }
  }
  if (initial) await guest.setViewportSize(initial);
  assert.deepEqual(failures, [], "Public policy contact verification");
  console.log(
    "PASS 375 and 1366 px signed-out policy pages, both visible contacts, exact unsent deletion draft and trial copy"
  );
}
