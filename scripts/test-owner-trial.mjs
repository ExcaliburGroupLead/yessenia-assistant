import Stripe from "stripe";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { expect } from "@playwright/test";

// Called only by the disposable MySQL + stubbed Google harness.
export async function testTrial({
  entry,
  vars,
  before,
  snapshot,
  rows,
  open,
  post,
  run,
  stop,
  base,
  noJobs,
}) {
  const options = { ...vars, DASHBOARD_ORIGINAL_DATABASE: "practice_copy" };
  const invoke = (flag, env = options) =>
    spawnSync(
      process.execPath,
      ["--import", "./scripts/restored-admin-stubs.mjs", entry, flag],
      { env, encoding: "utf8", timeout: 45000 }
    );
  const prepare = () => {
    const result = invoke("--prepare-owner-trial");
    assert.equal(result.status, 0, result.stderr.slice(-225));
    assert.doesNotMatch(result.stdout, /TEST |scheduler/);
    return result.stdout;
  };
  assert.equal(invoke("--owner-trial").status, 1);
  assert.equal(
    invoke("--prepare-owner-trial", {
      ...options,
      DASHBOARD_ORIGINAL_DATABASE: "other",
    }).status,
    1
  );
  assert.equal(
    invoke("--prepare-owner-trial", { ...options, RAILWAY_PROJECT_ID: "wrong" })
      .status,
    1
  );
  const schema = "yessie_owner_trial_v1";
  assert.equal(
    (await rows("SHOW DATABASES LIKE 'yessie_owner_trial_v1'")).length,
    0
  );
  const first = prepare();
  assert.match(first, /Fresh owner trial ready/);
  assert.match(first, /trial.connections/);
  assert.match(first, /test-key-required/);
  assert.deepEqual(await snapshot(), before);
  console.log("PASS isolated fresh schema and preserved prior database");
  const start = () => run(entry, options, ["--owner-trial"]);
  await start();
  const guest = await open();
  await guest.goto(base + "/settings");
  await guest.waitForURL(base + "/login");
  await guest.goto(base + "/services");
  await expect(
    guest.getByRole("link", { name: /Text to book/ }).first()
  ).toHaveAttribute("href", "sms:+12025550100");
  await expect(guest.locator("main")).toContainText("Therapeutic Massage");
  const customer = await open("first");
  await expect(
    customer.getByRole("heading", { name: "My visits" })
  ).toBeVisible();
  for (const page of [guest, customer]) {
    for (const op of ["check", "messages", "checkout", "verify"]) {
      const res = await page.request.post(base + "/api/studio/trial/" + op, {
        headers: { Origin: base },
      });
      assert.equal(res.status(), 403);
    }
    for (const path of [
      "packages.recordSale",
      "appointments.create",
      "invoices.update",
    ])
      assert.equal((await post(page, path, {})).status(), 403);
    assert.equal(
      (await page.request.get(base + "/api/trpc/packages.list")).status(),
      403
    );
  }
  await customer.goto(base + "/settings");
  await customer.waitForURL(base + "/account");
  const owner = await open("owner");
  await expect(owner.getByLabel("Business Name", { exact: true })).toHaveValue(
    "Yessie's Bodywork"
  );
  await expect(
    owner.getByRole("tab", { name: "Business", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  for (const path of [
    "messages.sendReply",
    "booking.create",
    "campaigns.send",
    "clients.chargeFee",
    "seed.reset",
    "account.payInvoice",
  ])
    assert.equal((await post(owner, path, {})).status(), 404);
  console.log(
    "PASS common homepage sign-in to Business or My visits, signed-out and customer denial"
  );
  const failed = [];
  owner.on("response", r => {
    if (r.url().includes("/api/trpc") && r.status() >= 400)
      failed.push(new URL(r.url()).pathname);
  });
  await owner.getByRole("tab", { name: "Packages", exact: true }).click();
  await owner.getByRole("button", { name: "Add package" }).click();
  const form = owner.locator("#package-management form");
  await form.getByLabel("Name", { exact: true }).fill("Test pair");
  await form.getByLabel("Price (USD)", { exact: true }).fill("100");
  await form.getByLabel("Number of sessions").fill("2");
  await form.getByRole("button", { name: "Save package" }).click();
  await expect(owner.getByRole("heading", { name: "Test pair" })).toBeVisible();
  await owner.goto(base + "/clients");
  await owner.getByRole("button", { name: "Add Client" }).click();
  const box = owner.getByRole("dialog");
  await box.getByPlaceholder("Full name").fill("Test Client");
  await box.getByPlaceholder("email@example.com").fill("test@example.test");
  await box.getByRole("button", { name: "Add Client" }).click();
  await owner.getByRole("link", { name: /Test Client/ }).click();
  const profile = owner.url();
  await owner.getByRole("button", { name: "Record package sale" }).click();
  const offers = owner.getByLabel("Offer purchased");
  const option = offers.getByRole("option").filter({ hasText: "Test pair" });
  await offers.selectOption(await option.getAttribute("value"));
  await owner.getByLabel(/I received/).check();
  const saved = owner.waitForRequest(r =>
    r.url().includes("packages.recordSale")
  );
  await owner.getByRole("button", { name: "Save paid purchase" }).click();
  await expect(owner.getByText("2 of 2 sessions remaining")).toBeVisible();
  const replay = async request => {
    const r = await request;
    const res = await owner.request.post(r.url(), {
      headers: { Origin: base },
      data: r.postDataJSON(),
    });
    assert.equal(res.status(), 200);
  };
  await replay(saved);
  const query = async fields =>
    rows("SELECT " + fields.replaceAll("$schema", schema));
  assert.equal(
    (await query("id FROM $schema.invoices WHERE status='paid'")).length,
    1
  );
  const purchases = await query("id FROM $schema.client_packages");
  assert.equal(purchases.length, 1);
  console.log("PASS one sale, one invoice after replay");
  for (const n of [1, 2]) {
    await owner.goto(base + "/calendar");
    await owner
      .getByRole("button", { name: "New Appointment", exact: true })
      .click();
    await box.getByRole("combobox").nth(0).click();
    await owner
      .getByRole("option", { name: "Test Client", exact: true })
      .click();
    await box.getByRole("combobox").nth(1).click();
    await owner
      .getByRole("option", { name: /Deep Tissue Massage.*60 Min/ })
      .first()
      .click();
    await box
      .locator("input[type=date]")
      .fill(
        new Date(Date.now() + (n + 14) * 86400000).toISOString().slice(0, 10)
      );
    await box.locator("input[type=time]").fill("12:00");
    await box
      .getByLabel("Use a package session")
      .selectOption(String(purchases[0].id));
    await expect(box.getByLabel("Price ($)")).toHaveValue("0");
    const save = owner.waitForRequest(r =>
      r.url().includes("appointments.create")
    );
    await box
      .getByRole("button", { name: "Schedule Appointment", exact: true })
      .click();
    await expect(box).not.toBeVisible();
    await replay(save);
    await owner.goto(profile);
    await expect(
      owner.getByText(
        n === 1 ? "1 of 2 sessions remaining" : "0 sessions remaining"
      )
    ).toBeVisible();
    assert.equal((await query("id FROM $schema.appointments")).length, n);
  }
  assert.deepEqual(
    await query("sessionsUsed,status FROM $schema.client_packages"),
    [{ sessionsUsed: 2, status: "completed" }]
  );
  console.log("PASS Calendar deductions 2 to 1 to 0 with retries");
  await owner.goto(base + "/settings");
  await owner.getByRole("tab", { name: "Integrations" }).click();
  await owner.getByRole("button", { name: "Check connections" }).click();
  await expect(
    owner.getByText("A Stripe sandbox key is required. Live keys are excluded.")
  ).toBeVisible();
  await expect(
    owner.getByText("Choose a specific studio calendar before testing.")
  ).toBeVisible();
  for (const label of [
    "Booking text",
    "Reminder text",
    "Booking email",
    "Reminder email",
  ]) {
    const summary = owner.locator("summary").filter({ hasText: label });
    await summary.click();
    await expect(summary.locator("..")).toContainText("Deep Tissue Massage");
  }
  await expect(owner.getByText("Open Stripe test checkout")).toHaveCount(0);
  assert.equal(
    (
      await owner.request.post(base + "/api/studio/trial/checkout", {
        headers: { Origin: base },
      })
    ).status(),
    503
  );
  console.log(
    "PASS owner-only readiness, four previews and blocked checkout without sandbox access"
  );
  await owner.goto(base + "/invoices");
  await owner.getByRole("button", { name: "New Invoice" }).click();
  await box.getByRole("combobox").click();
  await owner.getByRole("option", { name: "Test Client", exact: true }).click();
  await box.getByLabel("Invoice date").fill("2024-12-23");
  await box.getByLabel("Service / Description").fill("Earlier visit");
  await box.getByLabel("Amount").fill("94.25");
  await box
    .getByRole("button", { name: "Create Invoice", exact: true })
    .click();
  const card = owner
    .locator('[data-slot="card"]')
    .filter({ hasText: "2024-12-23" });
  await card.getByRole("combobox").click();
  await owner.getByRole("option", { name: "Paid", exact: true }).click();
  await box.getByLabel(/Payment received on/).fill("2025-01-01");
  await box.getByRole("button", { name: "Confirm received payment" }).click();
  await expect(card).toContainText("Paid 2025-01-01 CT");
  await stop();
  noJobs();
  const stripeEnv = { ...options, TRIAL_STRIPE_KEY: "sk_test_fixture" };
  const installed = invoke("--prepare-owner-receipts", stripeEnv);
  assert.equal(installed.status, 0, installed.stderr.slice(-170));
  assert.match(installed.stdout, /installed/);
  const sealed = await query(
    "LOCATE('whsec_',sealed) AS exposed FROM $schema.studio_trial_endpoint"
  );
  assert.deepEqual(sealed, [{ exposed: 0 }]);
  const verified = invoke("--prepare-owner-receipts", {
    ...stripeEnv,
    FIXTURE_ENDPOINT: "installed",
  });
  assert.equal(verified.status, 0);
  assert.match(verified.stdout, /verified/);
  const repeat = prepare();
  assert.match(repeat, /Existing owner trial verified/);
  assert.doesNotMatch(repeat, /trial.connections/);
  await run(entry, stripeEnv, ["--owner-trial"]);
  const stripe = new Stripe("sk_test_fixture");
  const webhook = base + "/api/webhooks/stripe";
  const send = async (obj, live = false, secret = "whsec_fixture") => {
    const payload = JSON.stringify({
      type:
        obj.object === "checkout.session"
          ? "checkout.session.completed"
          : "payment_intent.succeeded",
      livemode: live,
      data: { object: obj },
    });
    const sig = stripe.webhooks.generateTestHeaderString({ payload, secret });
    const res = await guest.request.post(webhook, {
      headers: { "content-type": "application/json", "stripe-signature": sig },
      data: payload,
    });
    return res.status();
  };
  const intent = {
    object: "payment_intent",
    id: "pi_fixture",
    livemode: false,
    currency: "usd",
    metadata: { purpose: "studio_sandbox_only" },
  };
  const session = {
    ...intent,
    object: "checkout.session",
    id: "cs_test_demo",
    amount_total: 100,
    status: "complete",
    payment_status: "paid",
    payment_intent: intent.id,
  };
  assert.equal(await send(intent, false, "wrong"), 400);
  assert.equal(await send(intent, true), 400);
  assert.equal(await send({ ...session, amount_total: 101 }), 400);
  assert.equal(await send({ ...intent, metadata: {} }), 204);
  assert.deepEqual(
    await query("intent FROM $schema.studio_trial_receipts"),
    []
  );
  assert.deepEqual(
    await Promise.all([send(intent), send(session), send(intent)]),
    [204, 204, 204]
  );
  assert.deepEqual(await query("intent FROM $schema.studio_trial_receipts"), [
    { intent: intent.id },
  ]);
  await owner.goto(base + "/settings");
  await owner.getByRole("tab", { name: "Integrations" }).click();
  await owner.getByRole("button", { name: "Check connections" }).click();
  await expect(
    owner.getByText(/Verified .* sandbox receipts: 1/)
  ).toBeVisible();
  await expect(
    owner.getByRole("button", { name: "Open Stripe test checkout" })
  ).toBeVisible();
  console.log(
    "PASS sandbox setup and signed duplicate receipt via HTTPS, no live or unrelated events"
  );
  await owner.goto(base + "/invoices");
  await owner.reload();
  await owner.getByRole("button", { name: /^Closed/ }).click();
  await owner.getByLabel(/Payment year/).selectOption("2025");
  await expect(card).toContainText("Paid 2025-01-01 CT");
  assert.deepEqual(failed, []);
  assert.equal((await query("id FROM $schema.notification_log")).length, 0);
  assert.deepEqual(await snapshot(), before);
  await stop();
  noJobs();
  console.log(
    "PASS dated receipt across restart, original records unchanged and outbound blocked"
  );
}
