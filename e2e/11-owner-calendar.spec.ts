/** Synthetic owner UI fixture: all appointment reads/writes intercepted; no sends. */
import { test, expect } from "@playwright/test";
import superjson from "superjson";

test("owner sees requirements, handles update errors and manages confirmed bookings", async ({ page }) => {
  const now = new Date();
  const rows = [
    { id: 990011, clientId: 990011, serviceType: "Synthetic owner booking", startTime: now, endTime: new Date(now.getTime() + 3600000), durationMinutes: 60, price: 115, status: "confirmed", notes: null, homework: null },
    { id: 990012, clientId: 990011, serviceType: "Synthetic completed visit", startTime: now, endTime: new Date(now.getTime() + 3600000), durationMinutes: 60, price: 115, status: "confirmed", notes: null, homework: null },
    { id: 990013, clientId: 990011, serviceType: "Synthetic cancelled visit", startTime: now, endTime: new Date(now.getTime() + 3600000), durationMinutes: 60, price: 0, status: "confirmed", notes: null, homework: null },
    { id: 990014, clientId: 990011, serviceType: "Synthetic manual confirmation", startTime: now, endTime: new Date(now.getTime() + 3600000), durationMinutes: 60, price: 115, status: "scheduled", notes: null, homework: null },
  ];
  let rejectUpdate = true;
  let failRequirements = false;
  const writes: Array<{ id: number; status: string }> = [];
  await page.route("**/api/trpc/**", async route => {
    const url = new URL(route.request().url());
    const procedures = decodeURIComponent(url.pathname.split("/api/trpc/")[1]).split(",");
    const targets = new Set(["appointments.list", "appointments.readiness", "appointments.update", "clients.list", "timeBlocks.list"]);
    if (!procedures.some(name => targets.has(name))) return route.continue();
    let existing: any[] = [];
    if (procedures.some(name => !targets.has(name))) {
      const response = await route.fetch();
      const body = await response.json(); existing = Array.isArray(body) ? body : [body];
    }
    const result = procedures.map((name, index) => {
      if (!targets.has(name)) return existing[index];
      let data: unknown;
      if (name === "appointments.list") data = rows;
      if (name === "clients.list") data = [{ id: 990011, name: "Synthetic Owner Client" }];
      if (name === "timeBlocks.list") data = [];
      if (name === "appointments.readiness") {
        if (failRequirements) return { error: { json: { message: "Synthetic requirements unavailable", code: -32603, data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 } } } };
        data = rows.map(row => ({ appointmentId: row.id, paymentLabel: row.id === 990013 ? "Covered by package" : "Zelle at visit", formsOnFile: 1, activeForms: 2, intakeComplete: false, intakeRequired: true }));
      }
      if (name === "appointments.update") {
        const body = route.request().postDataJSON();
        const input = superjson.deserialize<any>(body[index] ?? body);
        writes.push(input);
        if (rejectUpdate) return { error: { json: { message: "Synthetic edit rejected. Please refresh and try again.", code: -32603, data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 } } } };
        const row = rows.find(row => row.id === input.id)!; row.status = input.status;
        data = { success: true };
      }
      return { result: { data: superjson.serialize(data) } };
    });
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(url.searchParams.has("batch") ? result : result[0]) });
  });
  await page.goto("/api/dev-login");
  await page.goto("/calendar");
  const first = page.getByTestId("owner-appointment-990011");
  await expect(first.getByText("Zelle at visit", { exact: true })).toBeVisible();
  await expect(first.getByText("Forms on file: 1/2", { exact: true })).toBeVisible();
  await expect(first.getByRole("link", { name: "Record visit payment in Invoices" })).toHaveAttribute("href", "/invoices");
  await expect(first.getByText("Intake forms still needed")).toBeVisible();
  await expect(first.getByRole("link", { name: /Client record & forms/ })).toHaveAttribute("href", "/clients/990011");
  await expect(page.getByTestId("owner-appointment-990013").getByText("Covered by package")).toBeVisible();
  page.on("dialog", dialog => dialog.accept());
  await first.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Synthetic edit rejected" })).toBeVisible();
  await expect(first.getByText("confirmed", { exact: true })).toBeVisible();
  rejectUpdate = false;
  await first.getByRole("button", { name: "Mark No-show" }).click();
  await expect(first.getByText("no show", { exact: true })).toBeVisible();
  await page.getByTestId("owner-appointment-990012").getByRole("button", { name: "Mark Complete" }).click();
  await expect(page.getByTestId("owner-appointment-990012").getByText("completed", { exact: true })).toBeVisible();
  await page.getByTestId("owner-appointment-990013").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByTestId("owner-appointment-990013").getByText("cancelled", { exact: true })).toBeVisible();
  const manual = page.getByTestId("owner-appointment-990014");
  await expect(manual.getByText("Manual confirmation does not complete forms or record payment.")).toBeVisible();
  await manual.getByRole("button", { name: "Confirm manually" }).click();
  await expect(manual.getByText("confirmed", { exact: true })).toBeVisible();
  await expect(manual.getByText("Intake forms still needed")).toBeVisible();
  expect(writes.map(write => write.status)).toEqual(["cancelled", "no_show", "completed", "cancelled", "confirmed"]);
  failRequirements = true;
  await page.reload();
  await expect(page.getByRole("button", { name: "Retry requirements" })).toBeVisible({ timeout: 20000 });
  failRequirements = false;
  await page.getByRole("button", { name: "Retry requirements" }).click();
  await expect(first.getByText("Zelle at visit", { exact: true })).toBeVisible();
});
