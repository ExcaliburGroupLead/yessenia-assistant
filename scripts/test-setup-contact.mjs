// Called by the disposable setup harness. Inspect the link, never follow mailto.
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
    await guest.goto(base + "/services");
    for (const [link, heading] of [
      ["Privacy", "Privacy Policy"],
      ["Terms", "Terms of Service"],
    ]) {
      await guest
        .locator("footer")
        .getByRole("link", { name: link, exact: true })
        .click();
      await expect(guest).toHaveURL(base + "/" + link.toLowerCase());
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
    "PASS 375 and 1366 px signed-out footer navigation, both visible contacts, exact unsent deletion draft and setup copy"
  );
}
