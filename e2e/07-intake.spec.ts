/** Synthetic customer journey: book, complete every required form, confirm. */
import { expect, test } from "@playwright/test";
import { appointmentsForEmail, availableDate, cleanupEmail, db, mintMagicLink } from "./helpers";
import type { IntakeFormTemplate } from "../drizzle/schema";

const email = `e2e.intake.${Date.now()}@example.com`;

test.afterAll(async () => { await cleanupEmail(email); });

test("booking success link enforces required intake and confirms the appointment", async ({ page, request }) => {
  const target = await availableDate(request, 8);
  await page.goto("/book");
  await page.getByRole("heading", { name: "Deep Tissue Massage" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const now = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", month: "2-digit", year: "numeric" }).formatToParts(new Date());
  const currentMonth = Number(now.find((p) => p.type === "month")!.value);
  const currentYear = Number(now.find((p) => p.type === "year")!.value);
  for (let i = 0; i < (target.year - currentYear) * 12 + target.month - currentMonth; i++) {
    await page.getByRole("button", { name: "Next month" }).click();
  }
  await page.getByRole("button", { name: String(target.day), exact: true }).click();
  await page.getByRole("button", { name: /^\d{1,2}:\d{2} (AM|PM)$/ }).first().click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Full Name").fill("Intake QA");
  await page.getByLabel("Phone Number").fill("(713) 555-0187");
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirm Booking" }).click();

  await expect(page.getByRole("heading", { name: "Your booking is saved." })).toBeVisible();
  await expect(page.getByText("Booking saved", { exact: true })).toBeVisible();
  await expect(page.getByText("Confirmed", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Zelle at your visit", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage my appointment" })).toBeVisible();
  const intakeLink = page.getByRole("link", { name: "Fill out my forms now" });
  await expect(intakeLink).toBeVisible();
  const intakePath = (await intakeLink.getAttribute("href"))!;
  const token = intakePath.split("/").pop()!;
  const [appointment] = await appointmentsForEmail(email);
  expect(appointment.status).toBe("scheduled");
  const [tokenRows] = await db().execute("SELECT appointmentId FROM intake_tokens WHERE token = ?", [token]);
  expect((tokenRows as Array<{ appointmentId: number }>)[0].appointmentId).toBe(appointment.id);

  const input = encodeURIComponent(JSON.stringify({ json: { token } }));
  const loaded = await request.get(`/api/trpc/intakePublic.load?input=${input}`);
  expect(loaded.ok()).toBeTruthy();
  const templates = (await loaded.json()).result.data.json.templates as IntakeFormTemplate[];
  expect(templates.length).toBeGreaterThan(0);
  await intakeLink.click();

  let lastSubmitted: { token: string; templateId: number; responses: Record<string, unknown> } | undefined;
  for (const [index, template] of templates.entries()) {
    const responses: Record<string, unknown> = {};
    await page.getByRole("button", { name: new RegExp(template.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
    const submit = page.getByRole("button", { name: `Submit ${template.name}`, exact: true });
    if (index === 0) {
      await submit.click();
      await expect(page.getByRole("alert")).toContainText(/required|checked|answer whether you have new issues/);
      expect((await appointmentsForEmail(email))[0].status).toBe("scheduled");
    }
    for (const field of template.fields) {
      if (!field.required || field.type === "heading" || field.type === "paragraph") continue;
      if (field.type === "checkbox") {
        responses[field.id] = true;
        await page.locator(`[id="${field.id}"]`).check();
      }
      else if (field.type === "select" || field.type === "radio") {
        responses[field.id] = field.options![0];
        await page.getByRole("button", { name: field.options![0], exact: true }).click();
      } else if (field.type === "signature") {
        responses[field.id] = "Intake QA";
        await page.getByPlaceholder("Type your full legal name as signature").fill("Intake QA");
      } else {
        responses[field.id] = field.type === "date" ? "2026-11-03" : "QA synthetic answer";
        await page.locator(`[id="${field.id}"]`).fill(responses[field.id] as string);
      }
    }
    lastSubmitted = { token, templateId: template.id, responses };
    await submit.click();
    await expect(submit).not.toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Forms for this link completed." })).toBeVisible();
  expect((await appointmentsForEmail(email))[0].status).toBe("confirmed");
  await expect(page.getByText(/These forms are saved/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to my account" })).toBeVisible();
  const [submissions] = await db().execute("SELECT templateId, signedAt FROM intake_submissions WHERE clientId = ?", [appointment.clientId]);
  const rows = submissions as Array<{ templateId: number; signedAt: Date | null }>;
  expect(rows).toHaveLength(templates.length);
  for (const template of templates.filter((t) => t.fields.some((f) => f.type === "signature" && f.required))) {
    expect(rows.find((r) => r.templateId === template.id)?.signedAt).not.toBeNull();
  }
  // Simulate a lost final response: resend the accepted answers after token use.
  const identicalRetry = await request.post("/api/trpc/intakePublic.submit", { data: { json: lastSubmitted } });
  expect(identicalRetry.ok()).toBeTruthy();
  expect((await identicalRetry.json()).result.data.json).toEqual({ success: true, allCompleted: true });
  const [afterRetry] = await db().execute("SELECT id FROM intake_submissions WHERE clientId = ?", [appointment.clientId]);
  expect(afterRetry).toHaveLength(templates.length);
  const replay = await request.post("/api/trpc/intakePublic.submit", {
    data: { json: { token, templateId: templates[0].id, responses: {} } },
  });
  expect(replay.ok()).toBeFalsy();
  expect((await replay.json()).error.json.message).toMatch(/already been used/);
  // Synthetic magic-link delivery completes the forms → account handoff.
  await page.goto(await mintMagicLink(email));
  await expect(page.getByText(/Appointment status:.*confirmed/)).toBeVisible();
  await expect(page.getByText("No unpaid invoices. Session payment may still be due at your visit.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reschedule", exact: true })).toBeVisible();
});
