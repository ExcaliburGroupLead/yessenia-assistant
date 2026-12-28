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
  logs,
}) {
  const options = {
    ...vars,
    DASHBOARD_ORIGINAL_DATABASE: "practice_copy",
    TRIAL_DRAFT_KEY: "model-fixture",
  };
  const generations = () =>
    (logs().match(/fixture generation requested/g) ?? []).length;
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
  await guest.goto(base + "/book");
  await expect(
    guest.getByRole("heading", { name: "Request a session" })
  ).toBeVisible();
  await expect(
    guest.getByRole("button", { name: /Join the waitlist/ })
  ).toHaveCount(0);
  assert.equal((await post(guest, "waitlist.join", {})).status(), 404);
  console.log(
    "PASS trial /book stays contact-only and has no waitlist signup route"
  );
  const emailDraft = guest.locator('main a[href^="mailto:"]');
  const request = "mailto:yessiesbodywork@gmail.com?subject=Session%20request";
  await expect(emailDraft).toHaveAttribute("href", request);
  await expect(guest.locator("main")).toContainText("once the studio confirms");
  await guest.goto(base + "/book?service=Sports%20Massage");
  for (const [minutes, price, count] of [
    [60, 125, 2],
    [90, 190, 3],
    [120, 250, 4],
  ]) {
    const row = guest.locator("main li").filter({ hasText: minutes + " min" });
    await expect(row).toContainText("$" + price);
    await expect(row).toContainText("Up to " + count + " areas");
  }
  await expect(guest.locator("main")).toContainText("excludes full-body");
  const menu = /\/api\/trpc\/[^?]*booking\.info/;
  await guest.route(menu, r => r.abort());
  await guest.goto(base + "/services");
  await expect(
    guest.getByRole("button", { name: "Reload services" })
  ).toBeVisible({ timeout: 20000 });
  await guest.locator('main a[href="/contact"]').first().click();
  await expect(emailDraft).toHaveAttribute(
    "href",
    "mailto:yessiesbodywork@gmail.com?subject=Studio%20inquiry"
  );
  await guest.goto(base + "/book?service=private-test-data");
  await expect(emailDraft).toHaveAttribute("href", request);
  await expect(guest.locator("main")).toContainText(
    "yessiesbodywork@gmail.com"
  );
  await guest.unroute(menu);
  console.log(
    "PASS contact fallback, static email draft, targeted prices and area limits"
  );
  await guest.goto(base + "/services");
  await expect(guest.locator('header a[href^="sms:"]')).toHaveAttribute(
    "href",
    "sms:+12025550100"
  );
  await expect(guest.locator("main")).toContainText("Therapeutic Massage");
  const viewport = guest.viewportSize();
  const footer = guest.locator("footer");
  for (const width of [375, 1366]) {
    await guest.setViewportSize({ width, height: 812 });
    await guest.goto(base + "/");
    await expect(guest.locator("main h1")).toHaveCount(1);
    await expect(footer.locator('a[href="/privacy"]')).toBeVisible();
    await guest.getByRole("link", { name: /Explore Services/ }).click();
    await expect(guest).toHaveURL(base + "/services");
    for (const [name, heading] of [
      ["Contact", "Contact the studio"],
      ["Privacy", "Privacy Policy"],
      ["Terms", "Terms of Service"],
      ["Education", "Learn with Yessie."],
    ]) {
      await footer.getByRole("link", { name, exact: true }).click();
      await expect(guest).toHaveURL(base + "/" + name.toLowerCase());
      await expect(
        guest.getByRole("heading", { name: heading, exact: true })
      ).toBeVisible();
      if (name === "Privacy" || name === "Terms")
        await expect(guest.locator("body")).toContainText(
          "yessiesbodywork@gmail.com"
        );
      if (name === "Privacy")
        await expect(guest.locator('a[href^="mailto:"]')).toHaveAttribute(
          "href",
          "mailto:yessiesbodywork@gmail.com?subject=Account%20deletion%20request"
        );
      await guest.goBack();
      await expect(guest).toHaveURL(base + "/services");
    }
  }
  if (viewport) await guest.setViewportSize(viewport);
  console.log("PASS signed-out trial footer navigation at 375 and 1366 px");
  const customer = await open("first");
  await expect(
    customer.getByRole("heading", { name: "My visits" })
  ).toBeVisible();
  await expect(
    customer.getByRole("link", { name: "Request account deletion" })
  ).toHaveAttribute("href", "/privacy#account-requests");
  for (const page of [guest, customer]) {
    for (const op of [
      "check",
      "messages",
      "checkout",
      "verify",
      "draft",
      "model",
      "model-status",
    ]) {
      const res = await page.request.post(base + "/api/studio/trial/" + op, {
        headers: { Origin: base },
      });
      assert.equal(res.status(), 403);
    }
    assert.equal(
      (await post(page, "settings.update", { agentMode: "paused" })).status(),
      403
    );
    for (const path of [
      "packages.recordSale",
      "appointments.create",
      "appointments.update",
      "invoices.create",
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
  await expect(owner.locator('footer a[href="/privacy"]')).toHaveCount(0);
  const tab = name => owner.getByRole("tab", { name, exact: true });
  await expect(tab("AI Agent")).toBeEnabled();
  for (const path of [
    "messages.sendReply",
    "booking.create",
    "waitlist.join",
    "campaigns.send",
    "clients.chargeFee",
    "seed.reset",
    "account.payInvoice",
    "appointments.requestBalance",
  ])
    assert.equal((await post(owner, path, {})).status(), 404);
  console.log(
    "PASS common homepage sign-in to Business or My visits, signed-out and customer denial"
  );
  for (const forbidden of [
    { agentMode: "auto" },
    { autoReplyThreshold: 0.5 },
    { handOffThreshold: 0.6 },
    { agentMode: "paused", automaticMessages: true },
  ]) {
    assert.equal(
      (await post(owner, "settings.update", forbidden)).status(),
      400
    );
  }
  const draftEndpoint = base + "/api/studio/trial/draft";
  assert.equal(
    (
      await owner.request.post(draftEndpoint, {
        headers: { Origin: "https://wrong.example.test" },
      })
    ).status(),
    403
  );
  const model = base + "/api/studio/trial/model";
  const generate = () =>
    owner.request.post(model, { headers: { Origin: base } });
  assert.equal(
    (
      await owner.request.post(model, {
        headers: { Origin: "https://wrong.example.test" },
      })
    ).status(),
    403
  );
  assert.equal(
    (
      await owner.request.post(model, {
        headers: { Origin: base },
        data: { message: "Do not use" },
      })
    ).status(),
    400
  );
  assert.equal(
    (
      await owner.request.post(model + "?text=anything", {
        headers: { Origin: base },
      })
    ).status(),
    400
  );
  assert.equal((await generate()).status(), 422);
  assert.equal(generations(), 0);
  const failed = [];
  owner.on("response", r => {
    if (r.url().includes("/api/trpc") && r.status() >= 400)
      failed.push({ path: new URL(r.url()).pathname, status: r.status() });
  });
  const go = async name => {
    await expect(tab(name)).toBeEnabled();
    await tab(name).click();
    await expect(tab(name)).toHaveAttribute("aria-selected", "true");
    await expect(
      owner.getByRole("tabpanel", { name, exact: true })
    ).toBeVisible();
  };
  const button = name => owner.getByRole("button", { name, exact: true });
  const save = async () => {
    const saved = owner.waitForResponse(
      r =>
        r.url().includes("settings.update") && r.request().method() === "POST"
    );
    await button("Save Changes").click();
    assert.equal((await saved).status(), 200);
    await owner.reload();
  };
  const names = [
    "Business",
    "AI Agent",
    "Hours",
    "Services",
    "Packages",
    "Integrations",
  ];
  const width = owner.viewportSize();
  await owner.setViewportSize({ width: 375, height: 812 });
  await expect(owner.getByRole("tab")).toHaveCount(6);
  for (const name of names) {
    await go(name);
    const bounds = await tab(name).boundingBox();
    assert(
      bounds.x >= 0 && bounds.x + bounds.width <= 375,
      name + " is clipped"
    );
    // No silent disabled actions. The saved mode button needs a change
    // first and explains the current selection in its status text.
    const panel = owner.getByRole("tabpanel", { name, exact: true });
    const disabled = panel.locator("button:visible:disabled");
    if (name === "AI Agent") {
      await expect(disabled).toHaveCount(1);
      await expect(disabled).toHaveText("Save test mode");
      await expect(
        panel.getByRole("status").filter({ hasText: "Saved mode" })
      ).toContainText("Saved mode · Draft for review");
    } else await expect(disabled).toHaveCount(0);
    if (name === "Integrations") {
      await expect(panel).toContainText("separate test calendar");
      await expect(panel).toContainText("controlled recipient");
    }
  }
  await go("Business");
  await owner
    .getByLabel("Business Name", { exact: true })
    .fill("Synthetic Studio");
  await save();
  await expect(owner.getByLabel("Business Name", { exact: true })).toHaveValue(
    "Synthetic Studio"
  );
  await go("AI Agent");
  await expect(owner.getByText(/Saved mode · Draft for review/)).toBeVisible();
  await expect(owner.getByText(/built-in template/)).toBeVisible();
  await expect(owner.getByText(/Check Services for one/)).toBeVisible();
  await button("Preview draft").click();
  const draft = owner.getByLabel("Draft for review", { exact: true });
  await expect(draft).toHaveValue(/Synthetic Studio/);
  await expect(
    owner.getByRole("button", { name: /^(Send|Forward|Approve)/ })
  ).toHaveCount(0);
  await expect(draft).toHaveValue(/Assisted Stretching/);
  const edited = "Private example edit";
  await draft.fill(edited);
  await button("Discard draft").click();
  await expect(draft).toHaveCount(0);
  await owner.getByRole("radio", { name: /Paused/ }).check();
  await button("Save test mode").click();
  await expect(owner.getByText("Saved mode · Paused")).toBeVisible();
  await owner.reload();
  await go("AI Agent");
  await expect(owner.getByRole("radio", { name: /Paused/ })).toBeChecked();
  await expect(button("Preview draft")).toHaveCount(0);
  await expect(button("Generate AI draft")).toHaveCount(0);
  assert.equal((await generate()).status(), 409);
  assert.equal(generations(), 0);
  assert.equal(
    (
      await owner.request.post(draftEndpoint, { headers: { Origin: base } })
    ).status(),
    409
  );
  await owner.getByRole("radio", { name: /Draft for review/ }).check();
  await button("Save test mode").click();
  await expect(button("Preview draft")).toBeVisible();
  await go("Hours");
  const opening = owner.getByLabel("monday opening time", { exact: true });
  await opening.fill("08:30");
  await save();
  await go("Hours");
  await expect(opening).toHaveValue("08:30");
  await owner.setViewportSize(width);
  await go("Services");
  const price = owner.getByLabel(/Assisted Stretching price, slot/).first();
  await price.fill("51");
  await price.blur();
  await save();
  await go("Services");
  await expect(price).toHaveValue("51");
  await expect(
    owner.getByRole("link", { name: /Manage in Shop/ })
  ).toHaveAttribute("href", "/products");
  await go("AI Agent");
  await button("Preview draft").click();
  await expect(draft).toHaveValue(/Assisted Stretching .*51/);
  await expect(draft).not.toHaveValue(new RegExp(edited));
  await expect(owner.getByText(/remaining: 3 of 3/)).toBeVisible();
  // Also check pause when every other prerequisite is satisfied.
  await owner.getByRole("radio", { name: /Paused/ }).check();
  await button("Save test mode").click();
  await expect(owner.getByText("Saved mode · Paused")).toBeVisible();
  assert.equal((await generate()).status(), 409);
  await owner.getByRole("radio", { name: /Draft for review/ }).check();
  await button("Save test mode").click();
  await expect(owner.getByText(/remaining: 3 of 3/)).toBeVisible();
  assert.equal(generations(), 0);
  await button("Generate AI draft").click();
  const reply = owner.getByLabel("AI draft for review", { exact: true });
  await expect(reply).toHaveValue(
    /30-minute Assisted Stretching.*[$]51.*Monday.*8:30 AM to 6:00 PM Central/
  );
  await expect(
    owner.getByRole("button", { name: /^(Send|Forward|Approve)/ })
  ).toHaveCount(0);
  await expect(owner.getByText(/remaining: 2 of 3/)).toBeVisible();
  await reply.fill("Private example edit");
  await button("Discard AI draft").click();
  await expect(reply).toHaveCount(0);
  await button("Generate AI draft").click();
  await expect(owner.getByText(/No verified draft came back/)).toBeVisible();
  await expect(owner.getByText(/private provider detail/)).toHaveCount(0);
  await expect(reply).toHaveCount(0);
  assert.equal(generations(), 2);
  const results = await Promise.all([generate(), generate(), generate()]);
  assert.deepEqual(results.map(r => r.status()).sort(), [200, 429, 429]);
  assert.equal(generations(), 3);
  await owner.reload();
  await go("AI Agent");
  await expect(owner.getByText(/used all three/)).toBeVisible();
  await expect(button("Generate AI draft")).toHaveCount(0);
  await button("Preview draft").click();
  await expect(draft).toHaveValue(/Assisted Stretching .*51/);
  const markers = await rows(
    "SELECT input,output,rawResponse,draftToYessenia,clientId,messageId FROM " +
      schema +
      ".audit_log WHERE intent='trial_ai_sample'"
  );
  assert.equal(markers.length, 3);
  assert(
    markers.every(row => Object.values(row).every(value => value === null))
  );
  assert.doesNotMatch(
    logs(),
    /Private example edit|model-fixture|private provider detail/
  );
  console.log(
    "PASS isolated model stub, editable review, provider error, no spend on mount, pause or customer access, concurrent trial limit"
  );
  await guest.reload();
  await expect(guest.locator("main")).toContainText("$50");
  await go("Packages");
  console.log(
    "PASS all six Settings tabs at phone width, saved Business, Hours, Services, agent mode and catalog draft, private access enforced"
  );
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
  await box.getByPlaceholder("email@example.com").fill("first@example.test");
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
  // Create the immutable customer link only in this disposable schema.
  const [{ clientId }] = await query("clientId FROM $schema.client_packages");
  await rows(
    "INSERT INTO " +
      schema +
      ".users (openId,email,clientId) VALUES ('google_first','first@example.test'," +
      clientId +
      ")"
  );
  const visits = base + "/api/studio/visits";
  assert.equal((await guest.request.get(visits)).status(), 401);
  assert.equal((await owner.request.get(visits)).status(), 403);
  await customer.goto(base + "/account");
  await expect(
    customer.getByText(/Test pair · 2 of 2 sessions remaining/)
  ).toBeVisible();
  console.log("PASS one sale, one invoice after replay");
  const unrelated = await rows(
    "INSERT INTO " +
      schema +
      ".clients (name,email) VALUES ('Other fixture','second@example.test')"
  );
  // A matching email alone must not give this Google identity access.
  // The pre-existing invoice isolation test explicitly links it later.
  const otherProfile = () =>
    query(
      "id, status, updatedAt FROM $schema.clients WHERE id=" +
        unrelated.insertId
    );
  const unchanged = await otherProfile();
  const unlinked = await open("second");
  const expectUnlinked = async () => {
    assert.deepEqual(await otherProfile(), unchanged);
    await unlinked.reload();
    await expect(
      unlinked.getByText(/This Google account is not linked/)
    ).toBeVisible();
    assert.deepEqual(await (await unlinked.request.get(visits)).json(), {
      owner: false,
      linked: false,
    });
  };
  await expectUnlinked();
  const paidSale = () =>
    query(
      "id,clientId,clientPackageId,invoiceNumber,status,total,paidAt,stripePaymentIntentId FROM $schema.invoices"
    );
  const originalSale = await paidSale();
  assert.equal(originalSale.length, 1);
  assert.equal(originalSale[0].clientId, clientId);
  assert.equal(originalSale[0].status, "paid");
  assert.equal(originalSale[0].invoiceNumber, "PKG-" + purchases[0].id);
  assert.equal(originalSale[0].clientPackageId, purchases[0].id);
  assert.equal(originalSale[0].total, 100);
  assert.equal(originalSale[0].stripePaymentIntentId, null);

  const today = Date.now();
  const future = days =>
    new Date(today + days * 86400000).toISOString().slice(0, 10);
  const bookCovered = async date => {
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
    await box.locator("input[type=date]").fill(date);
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
  };
  const checkCredits = async (remaining, upcoming) => {
    // Fetch both pages afresh so a stale client cache cannot pass the check.
    await owner.goto(profile);
    await owner.reload();
    await expect(
      owner.getByText(
        remaining ? "1 of 2 sessions remaining" : "0 sessions remaining"
      )
    ).toBeVisible();
    await customer.reload();
    await expect(
      customer.getByText(
        remaining
          ? "Test pair · 1 of 2 sessions remaining"
          : "No active packages with sessions remaining."
      )
    ).toBeVisible();
    await expect(
      customer.locator("main li").filter({ hasText: "Deep Tissue Massage" })
    ).toHaveCount(upcoming);
    assert.deepEqual(
      await query("sessionsUsed,status FROM $schema.client_packages"),
      [
        {
          sessionsUsed: 2 - remaining,
          status: remaining ? "active" : "completed",
        },
      ]
    );
    assert.deepEqual(await paidSale(), originalSale);
    assert.deepEqual(await query("id FROM $schema.notification_log"), []);
    // Lifecycle observations are retained but must never dispatch or queue a refund.
    assert.deepEqual(
      await query(
        "id FROM $schema.appointment_outbox WHERE kind='refund_review' OR executionMode!='record_only' OR state!='held' OR attempts!=0 OR dispatchStartedAt IS NOT NULL OR providerReceipt IS NOT NULL"
      ),
      []
    );
    await expectUnlinked();
  };
  const coveredVisits = () =>
    query(
      "id,clientId,clientPackageId,price,status,startTime,endTime,packageSessionReturnedAt,effectRevision,depositStatus,stripePaymentIntentId,stripeCheckoutSessionId FROM $schema.appointments ORDER BY id"
    );
  for (const n of [1, 2]) {
    await bookCovered(future(n + 14));
    assert.equal((await coveredVisits()).length, n);
    await checkCredits(2 - n, n);
  }
  console.log("PASS Calendar deductions 2 to 1 to 0 with retries");

  const [untouched, target] = await coveredVisits();
  const selectCovered = async date => {
    await owner.goto(base + "/calendar");
    const day = owner.getByRole("button", { name: date, exact: true });
    await expect(
      owner.getByRole("button", { name: "Next month" })
    ).toBeVisible();
    if (!(await day.count()))
      await owner.getByRole("button", { name: "Next month" }).click();
    await day.click();
    const visit = owner.getByTestId("owner-appointment-" + target.id);
    await expect(visit.getByText("Covered by package")).toBeVisible();
    return visit;
  };
  const original = await selectCovered(future(16));
  await original.getByRole("button", { name: "Reschedule" }).click();
  await expect(box.getByLabel("New date")).toHaveValue(future(16));
  await box.getByLabel("New date").fill(future(17));
  await box.getByLabel("New time").fill("14:00");
  await box.getByRole("button", { name: "Move Appointment" }).click();
  await expect(box).not.toBeVisible();
  await checkCredits(0, 2);
  await expect(
    customer.locator("main li").filter({ hasText: /\b2:00\s+PM CT\b/ })
  ).toHaveCount(1);
  const moved = await selectCovered(future(17));
  await expect(moved).toContainText("2:00 PM — 3:00 PM");
  const [, afterMove] = await coveredVisits();
  assert.equal(afterMove.id, target.id);
  assert.equal(afterMove.packageSessionReturnedAt, null);
  assert.equal(afterMove.price, 0);
  assert.equal(afterMove.clientPackageId, purchases[0].id);
  console.log(
    "PASS same covered visit moved, no extra credit consumed or returned"
  );

  owner.once("dialog", dialog => dialog.accept());
  const cancellation = owner.waitForRequest(
    r => r.method() === "POST" && r.url().includes("appointments.update")
  );
  await moved.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(moved.getByText("cancelled", { exact: true })).toBeVisible();
  await checkCredits(1, 1);
  await expect(
    customer.locator("main li").filter({ hasText: /\b2:00\s+PM CT\b/ })
  ).toHaveCount(0);
  const afterCancel = await coveredVisits();
  assert.equal(afterCancel.length, 2);
  assert.deepEqual(afterCancel[0], untouched);
  assert.equal(afterCancel[1].id, target.id);
  assert.equal(afterCancel[1].status, "cancelled");
  assert.ok(afterCancel[1].packageSessionReturnedAt);
  await replay(cancellation);
  await checkCredits(1, 1);
  assert.deepEqual(await coveredVisits(), afterCancel);
  console.log(
    "PASS owner cancellation returned one session in both views, identical retry stayed at one"
  );

  await bookCovered(future(18));
  await checkCredits(0, 2);
  const replaced = await coveredVisits();
  assert.equal(replaced.length, 3);
  assert.deepEqual(replaced.slice(0, 2), afterCancel);
  assert.equal(replaced[2].status, "scheduled");
  assert.equal(replaced[2].packageSessionReturnedAt, null);
  for (const visit of replaced) {
    assert.equal(visit.clientPackageId, purchases[0].id);
    assert.equal(visit.clientId, clientId);
    assert.equal(visit.price, 0);
    assert.equal(visit.depositStatus, "none");
    assert.equal(visit.stripePaymentIntentId, null);
    assert.equal(visit.stripeCheckoutSessionId, null);
  }
  await unlinked.context().close();
  noJobs();
  console.log(
    "PASS replacement used the returned credit, one paid package invoice, no charge, refund or notice, unlinked account unchanged"
  );
  assert.equal((await generate()).status(), 429);
  assert.equal(generations(), 3);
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
  const payment = owner.waitForRequest(r =>
    r.url().includes("invoices.update")
  );
  await box.getByRole("button", { name: "Confirm received payment" }).click();
  await expect(card).toContainText("Paid 2025-01-01 CT");
  await replay(payment);
  await owner
    .getByRole("group", { name: "Invoice status" })
    .getByRole("button", { name: "Open (0)", exact: true })
    .click();
  await expect(card).toHaveCount(0);
  // Force independent drafts to overlap in the disposable schema. Sending
  // different descriptions models two saves, not a retry of one request.
  const [{ id: appointmentId }] = await query(
    "id FROM $schema.appointments ORDER BY id"
  );
  const secondOwner = await open("owner");
  const createDraft = (page, description, links = {}) =>
    post(page, "invoices.create", {
      clientId,
      clientPackageId: purchases[0].id,
      appointmentId,
      ...links,
      invoiceDate: "2025-01-02",
      lineItems: [{ description, quantity: 1, unitPrice: 5, total: 5 }],
      subtotal: 5,
      total: 5,
    });
  await rows(
    "INSERT INTO " +
      schema +
      ".users (openId,email,clientId) VALUES ('google_second','second@example.test'," +
      unrelated.insertId +
      ")"
  );
  for (const links of [
    { clientId: unrelated.insertId, appointmentId: undefined },
    { clientId: unrelated.insertId, clientPackageId: undefined },
    {
      clientId: unrelated.insertId + 1000,
      clientPackageId: undefined,
      appointmentId: undefined,
    },
  ]) {
    assert.equal(
      (await createDraft(owner, "Invalid association", links)).ok(),
      false
    );
  }
  // Hold the client until both requests actually overlap. A timed insert
  // delay alone does not guarantee the browser connections overlapped.
  await rows("START TRANSACTION");
  let saves,
    waiting = 0;
  try {
    await rows(
      "SELECT id FROM " +
        schema +
        ".clients WHERE id=" +
        clientId +
        " FOR UPDATE"
    );
    saves = Promise.all([
      createDraft(owner, "Fixture A"),
      createDraft(secondOwner, "Fixture B"),
    ]);
    for (let n = 0; n < 80 && waiting < 2; n++) {
      const [result] = await rows(
        "SELECT COUNT(DISTINCT REQUESTING_ENGINE_TRANSACTION_ID) n FROM performance_schema.data_lock_waits"
      );
      waiting = Number(result.n);
      if (waiting < 2) await new Promise(resolve => setTimeout(resolve, 50));
    }
  } finally {
    await rows("ROLLBACK");
  }
  const responses = await saves;
  await secondOwner.context().close();
  assert.equal(waiting, 2, "Both writers reached the client lock");
  assert.deepEqual(
    responses.map(response => response.status()),
    [200, 200]
  );
  const drafts = await query(
    "invoiceNumber, clientId, clientPackageId, appointmentId FROM $schema.invoices WHERE status='draft' ORDER BY invoiceNumber"
  );
  assert.deepEqual(
    drafts,
    ["INV-0002", "INV-0003"].map(invoiceNumber => ({
      invoiceNumber,
      clientId,
      appointmentId,
      clientPackageId: purchases[0].id,
    }))
  );
  assert.deepEqual(await query("sessionsUsed FROM $schema.client_packages"), [
    { sessionsUsed: 2 },
  ]);
  console.log(
    "PASS two simultaneous linked drafts, distinct numbers, unchanged package usage"
  );
  // Disarm the 30-second Inbox poll only during the intentional outage.
  // Assert the real routes on either side while the application is running.
  const overview = owner.waitForResponse(r =>
    r.url().includes("admin.overview")
  );
  const inbox = owner.waitForResponse(r => r.url().includes("messages.inbox"));
  await owner.goto(base + "/overview");
  assert.equal((await overview).status(), 200);
  assert.equal((await inbox).status(), 200);
  await expect(owner.locator("#brief-title")).toHaveCount(0);
  assert.deepEqual(failed, []);
  await owner.goto("about:blank");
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
  assert.equal((await generate()).status(), 429);
  assert.equal(generations(), 0);
  const ledger = () =>
    query(
      "id, invoiceNumber, status, total, paidAt FROM $schema.invoices ORDER BY id"
    );
  const beforeEvents = await ledger();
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
  const manualId = beforeEvents.find(i => i.status === "draft").id;
  assert.equal(
    await send({
      ...session,
      metadata: { type: "invoice_payment", invoiceId: String(manualId) },
    }),
    204
  );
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
  await expect(
    owner.getByText("2025 · 1 dated payment · $94.25 received")
  ).toBeVisible();
  await expect(card).toContainText("Paid 2025-01-01 CT");
  assert.deepEqual(failed, []);
  console.log(
    "PASS trial Overview and Inbox before restart, no full-app brief route and no failed owner RPCs"
  );
  assert.equal((await query("id FROM $schema.notification_log")).length, 0);
  assert.deepEqual(await snapshot(), before);
  await owner.goto("about:blank");
  await stop();
  noJobs();
  await run(entry, { ...stripeEnv, TRIAL_DRAFT_KEY: "" }, ["--owner-trial"]);
  assert.equal(await send(session), 204);
  assert.deepEqual(await query("intent FROM $schema.studio_trial_receipts"), [
    { intent: intent.id },
  ]);
  assert.deepEqual(await ledger(), beforeEvents);
  assert.deepEqual(await query("id FROM $schema.notification_log"), []);
  await customer.reload();
  await expect(customer.getByText("INV-0001 · $94.25 · paid")).toBeVisible();
  const mine = await (await customer.request.get(visits)).json();
  assert.deepEqual(mine.packages, []);
  assert.deepEqual(mine.invoices.map(i => i.invoiceNumber).sort(), [
    "INV-0001",
    "PKG-" + purchases[0].id,
  ]);
  const other = await open("second");
  await expect(other.getByRole("heading", { name: "My visits" })).toBeVisible();
  const theirs = await (await other.request.get(visits)).json();
  assert.equal(theirs.linked, true);
  assert.deepEqual(theirs.invoices, []);
  assert.deepEqual(theirs.packages, []);
  console.log(
    "PASS signed retry after restart, no invoice changes or notices, two distinct linked customers"
  );
  await owner.goto(base + "/settings");
  await go("AI Agent");
  await expect(owner.getByText(/needs an OpenAI connection/)).toBeVisible();
  assert.equal((await generate()).status(), 503);
  await button("Preview draft").click();
  await expect(draft).toHaveValue(/Assisted Stretching .*51/);
  await owner.goto("about:blank");
  await stop();
  noJobs();
  console.log(
    "PASS dated receipt across restart, original records unchanged and outbound blocked"
  );

  // The balance service is deliberately absent from the trial. Run it only
  // after stopping the app, isolated from trial credentials and records.
  const balances = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/test-visit-balances.ts"],
    {
      env: {
        TEST_MYSQL_PORT: vars.TEST_MYSQL_PORT,
        RESTORED_FIXTURE: "local-only",
        NODE_ENV: "test",
        TZ: "UTC",
      },
      encoding: "utf8",
      timeout: 60000,
    }
  );
  assert.equal(balances.status, 0, balances.stderr.slice(-900));
  assert.doesNotMatch(balances.stdout, /TEST /);
  process.stdout.write(balances.stdout);
}
