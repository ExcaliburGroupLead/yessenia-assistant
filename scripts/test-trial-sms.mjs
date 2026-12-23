// Only called from test:trial, after the temporary local MySQL and mock
// Google sessions have been created. No provider endpoints or credentials.
import assert from "node:assert/strict";
import { once } from "node:events";
import { identities } from "./sms-bridge-fixture.mjs";
import { bridgeClient, workerBridge } from "./sms-bridge.mjs";
import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import twilio from "twilio";
import { newFixture, canary } from "./sms-drill-transfer.mjs";
import { supervisor } from "./test-sms-recovery.mjs";
import { provision } from "./retained-sms-fixture.mjs";

export async function testTrialSms({
  entry,
  options,
  rows,
  query,
  base,
  run,
  stop,
  noJobs,
  logs,
  owner,
  open,
  guest,
  customer,
  post,
  invoke,
  prepare,
}) {
  assert.equal(options.RESTORED_FIXTURE, "local-only");
  assert.equal(options.DASHBOARD_MODE, "local-synthetic");
  assert.equal(
    options.DATABASE_URL,
    "mysql://root@127.0.0.1:" + options.TEST_MYSQL_PORT + "/practice_copy"
  );
  assert.match(base, /^https:\/\/localhost:\d+$/);
  const key = randomBytes(32).toString("hex");
  const url = base + "/api/webhooks/twilio/inbound";
  const schema = "yessie_owner_trial_v1";
  const sql = statement => rows(statement.replaceAll("$schema", schema));
  const sid = () => "SM" + randomBytes(16).toString("hex");
  const form = {
    AccountSid: "AC" + "0".repeat(32),
    MessageSid: sid(),
    To: "+12025550100",
    From: "+12025550191",
    SmsStatus: "received",
    NumMedia: "0",
    Body: "Synthetic inbox rehearsal • 2 + 3 & Tuesday?",
    ExtraField: "check signed extras",
  };
  const signature = data => twilio.getExpectedTwilioSignature(key, url, data);
  const deliver = async (data, expected = 200, signed = signature(data)) => {
    const r = await guest.request.post(url, {
      form: data,
      headers: { "X-Twilio-Signature": signed },
      maxRedirects: 0,
    });
    assert.equal(r.status(), expected);
    if (expected === 200) {
      assert.match(r.headers()["content-type"], /^text\/xml/);
      assert.equal(await r.text(), "<Response></Response>");
    } else assert.equal(await r.text(), "");
  };
  const api = base + "/api/studio/inbox/sms";
  await deliver(form, 403);
  assert.equal((await owner.request.get(api)).status(), 204);
  await stop();
  noJobs();

  // Two contacts, two existing appointments, one canonical shared SMS
  // sender. Deliberately different profile and consent states.
  const fixture = process.argv.includes("--inbox-source")
    ? newFixture()
    : undefined;
  const db = await provision(options.TEST_MYSQL_PORT, form.To, fixture);
  const env = {
    ...options,
    ...db.options,
    LOCAL_SMS_FIXTURE_KEY: key,
    OWNER_EMAIL: options.OWNER_EMAIL + ",delegate@example.test",
    SMS_INBOX_OWNER_SUBJECT: "google_owner",
  };
  const archive = await supervisor(db, fixture);
  let sealed = false;
  // Test adapter only. The combined local UI delegates over IPC to the
  // synthetic harness. Each operation then traverses the same TLS boundary
  // as the separate services, without giving the browser either identity.
  const { service, receiver, owner: reviewer, client } = identities();
  const bridge = workerBridge(service, archive.request).listen(0, "127.0.0.1");
  await once(bridge, "listening");
  const { port } = bridge.address();
  const rx = bridgeClient(client(receiver, port));
  const review = bridgeClient(client(reviewer, port));
  const forward = async ({ operation, change, result }) => {
    const rpc =
      operation === "check" || change?.kind === "remove" ? review : rx;
    await rpc(operation, change, result);
    return true;
  };
  const start = () => run(entry, env, ["--owner-trial"], forward);
  const finish = async () => {
    await stop();
    noJobs();
    for (const value of [
      form.From.slice(1),
      "Synthetic inbox rehearsal",
      key,
      signature(form),
      "fixture-fault",
      "fixture generation requested",
      form.MessageSid,
      ...Object.values(db.options),
    ])
      assert(
        !logs().includes(value),
        "Unexpected sensitive output or provider activity"
      );
  };
  const fault = table =>
    db.query(
      "CREATE TRIGGER sms_fault BEFORE INSERT ON " +
        table +
        " FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture-fault'"
    );
  const heal = () => db.query("DROP TRIGGER sms_fault");
  const count = async table =>
    (await db.rows("SELECT COUNT(*) AS n FROM " + table))[0].n;
  const page = async () => {
    const response = await owner.request.get(api);
    assert.equal(response.status(), 200);
    assert.match(response.headers()["cache-control"], /no-store/);
    return (await response.json()).items;
  };
  const remove = (who, ref, origin = base) =>
    who.request.delete(api, { headers: { Origin: origin }, data: { ref } });
  try {
    for (const patch of [
      { SMS_INBOX_OWNER_SUBJECT: "" },
      { SMS_INBOX_OWNER_SUBJECT: "google_owner,google_delegate" },
      { DATABASE_URL: options.DATABASE_URL },
      { SMS_INBOX_MASTER_KEY: randomBytes(32).toString("hex") },
      { SMS_INBOX_OWNER_URL: env.SMS_INBOX_WRITER_URL },
      {
        SMS_INBOX_WRITER_URL: env.SMS_INBOX_WRITER_URL.replace(
          "/yessie_sms_v1",
          "/yessie_owner_trial_v1"
        ),
      },
    ]) {
      const test = invoke("--owner-trial", { ...env, ...patch });
      assert.equal(test.status, 1);
      assert.match(test.stderr, /Dashboard refused startup/);
      assert(!test.stderr.includes(key));
    }
    await sql(
      "INSERT INTO $schema.clients (name,email,phone,status,smsConsent,marketingSmsAt,marketingSmsPhone,channel) VALUES ('One','one@example.test','+12025550191','vip',1,NOW(),'+12025550191','both'),('Two','two@example.test','(202) 555-0191','active',0,NULL,NULL,'email')"
    );
    await sql(
      "INSERT INTO $schema.appointments (clientId,serviceType,startTime,endTime,status) SELECT id,'SMS test',NOW()+INTERVAL id DAY,NOW()+INTERVAL id DAY+INTERVAL 1 HOUR,'confirmed' FROM $schema.clients WHERE email IN ('one@example.test','two@example.test')"
    );
    const state = async () =>
      Promise.all(
        [
          "clients",
          "appointments",
          "messages",
          "audit_log",
          "notification_log",
          "campaigns",
          "invoices",
          "client_packages",
        ].map(t => query("* FROM $schema." + t + " ORDER BY id"))
      );
    const initial = await state();
    assert.equal(
      initial[0].filter(c =>
        ["one@example.test", "two@example.test"].includes(c.email)
      ).length,
      2
    );
    assert.equal(
      initial[1].filter(a => a.serviceType === "SMS test").length,
      2
    );
    await start();
    console.log(
      "PASS scoped runtime grants, sibling binding and key guards, hosted-default denial"
    );
    await deliver(form, 403, "invalid");
    await deliver({ ...form, Body: "edited" }, 403, signature(form));
    await deliver({ ...form, ExtraField: "edited" }, 403, signature(form));
    await deliver({ ...form, AccountSid: "AC" + "1".repeat(32) }, 403);
    await deliver({ ...form, To: "+12025550102" }, 403);
    for (const change of [
      { MessageSid: "" },
      { SmsStatus: "sent" },
      { NumMedia: "1" },
      { From: "+12025550001" },
    ])
      await deliver({ ...form, ...change }, 422);
    assert.equal(await count("sms_receipts"), 0);
    await fault("sms_inquiries");
    await deliver(form, 503);
    assert.equal(await count("sms_receipts"), 0);
    assert.equal(await count("sms_inquiries"), 0);
    await heal();
    archive.blockArchive(true);
    await deliver(form, 503);
    assert.equal(await count("sms_receipts"), 1);
    assert.equal(await count("sms_inquiries"), 1);
    assert.throws(() => archive.sequence());
    await deliver(form, 503);
    archive.blockArchive(false);
    await Promise.all([deliver(form), deliver(form), deliver(form)]);
    assert.equal(archive.sequence(), 1);
    console.log(
      "PASS archive insert failure after SQL commit and duplicate refusal, recovery on identical retry"
    );
    const [first] = await page();
    assert.equal(first.body, form.Body);
    assert.equal(first.from, form.From);
    assert.equal(first.stopped, false);
    assert.deepEqual(Object.keys(first).sort(), [
      "body",
      "from",
      "receivedAt",
      "ref",
      "stopped",
    ]);
    assert.equal(await count("sms_receipts"), 1);
    assert.equal(await count("sms_inquiries"), 1);
    const [encrypted] = await db.rows("SELECT sealed FROM sms_inquiries");
    for (const value of [form.Body, form.From, form.MessageSid])
      assert(!encrypted.sealed.includes(value));
    await finish();
    await start();
    await deliver(form);
    await deliver({ ...form, Body: "same SID, different text" }, 409);
    assert.deepEqual(await page(), [first]);
    console.log(
      "PASS signed exact HTTPS destination, rollback, concurrent duplicate and replay across restart"
    );
    const delegate = await open("delegate");
    await expect(
      delegate.getByRole("tab", { name: "Business", exact: true })
    ).toBeVisible();
    assert.equal((await delegate.request.get(api)).status(), 403);
    assert.equal((await remove(delegate, first.ref)).status(), 403);
    await delegate.context().close();
    console.log(
      "PASS second managed admin has Settings but cannot read or delete the owner's retained SMS"
    );
    for (const who of [guest, customer]) {
      for (const route of [
        api,
        base + "/api/trpc/messages.inbox",
        base +
          "/api/trpc/messages.thread?input=" +
          encodeURIComponent(JSON.stringify({ json: { clientId: 1 } })),
      ]) {
        const r = await who.request.get(route);
        assert.equal(r.status(), 403);
        assert(!(await r.text()).includes(form.Body));
      }
      assert.equal((await remove(who, first.ref)).status(), 403);
      await who.goto(base + "/inbox");
      await who.waitForURL(base + (who === guest ? "/login" : "/account"));
      await expect(who.getByText(form.Body)).toHaveCount(0);
    }
    assert.equal(
      (await remove(owner, first.ref, "https://other.example.test")).status(),
      403
    );
    assert.equal((await remove(owner, "invalid")).status(), 400);
    for (const action of [
      "sendReply",
      "forwardToOwner",
      "ingest",
      "updateStatus",
    ]) {
      const denied = await post(owner, "messages." + action, {
        id: 1,
        status: "sent",
        clientId: 1,
        messageId: 1,
        body: "Synthetic",
        channel: "sms",
      });
      assert.equal(denied.status(), 404);
    }
    await owner.goto(base + "/settings");
    await owner.getByRole("button", { name: /^Inbox/ }).click();
    const heading = owner.getByRole("heading", { name: "Unassigned texts" });
    await expect(heading).toBeVisible();
    const openMessage = () =>
      owner.locator("summary").filter({ hasText: "0191" }).first().click();
    await openMessage();
    await expect(owner.getByText(form.Body, { exact: true })).toBeVisible();
    await expect(
      owner.getByText(/one@example.test|two@example.test/)
    ).toHaveCount(0);
    await expect(
      owner.getByRole("link", { name: /conversation/i })
    ).toHaveCount(0);
    await expect(
      owner.getByRole("button", {
        name: /Send reply|Forward to owner|Process with AI/i,
      })
    ).toHaveCount(0);
    console.log(
      "PASS owner triage through Inbox, no client guess, guest/customer denial and no outbound or status actions"
    );
    const other = {
      ...form,
      MessageSid: sid(),
      From: "+12025550192",
      Body: "Separate number",
    };
    await deliver(other);
    await archive.base();
    const baseline = archive.sequence();
    const stopForm = {
      ...form,
      MessageSid: sid(),
      OptOutType: "STOP",
      Body: "Custom opt-out",
    };
    await fault("sms_opt_out");
    await deliver(stopForm, 503);
    assert.equal(await count("sms_opt_out"), 0);
    assert.equal(await count("sms_receipts"), 2);
    await heal();
    archive.fault("afterSQL");
    await deliver(stopForm, 503);
    assert.equal(await count("sms_opt_out"), 1);
    assert.throws(() => archive.sequence());
    await finish();
    archive.restart();
    await start();
    assert.equal((await owner.request.get(api)).status(), 503);
    await deliver(other, 503);
    archive.fault("afterArchive");
    await deliver(stopForm, 503);
    assert.equal(archive.sequence(), baseline + 1);
    await finish();
    archive.restart();
    await start();
    await Promise.all([deliver(stopForm), deliver(stopForm)]);
    assert.equal(archive.sequence(), baseline + 1);
    console.log(
      "PASS SQL commit before archive and lost archive acknowledgment across restarts, pending reads and unrelated work denied, one durable STOP"
    );
    assert.equal(await count("sms_opt_out"), 1);
    assert.equal(await count("sms_receipts"), 3);
    const [otherItem, stopped] = await page();
    assert.equal(otherItem.stopped, false);
    assert.equal(stopped.stopped, true);
    await deliver({ ...form, MessageSid: sid(), Body: "  sToP " });
    await deliver({ ...form, MessageSid: sid(), Body: "CANCEL" });
    assert.equal(await count("sms_opt_out"), 1);
    assert.equal(await count("sms_receipts"), 5);
    assert.deepEqual(await state(), initial);
    console.log(
      "PASS shared-number STOP once, exact sender scope and unchanged emails, consent, profiles, bookings and trial records"
    );
    await finish();

    // Only the sibling on the fresh tmpfs instance survives this trial reset.
    // The outer harness checked that the trial did not exist at the outset.
    assert.equal(
      (await db.rows("SELECT version FROM inbox_guard"))[0].version,
      1
    );
    await db.query("DROP DATABASE yessie_owner_trial_v1");
    assert.match(prepare(), /Fresh owner trial ready/);
    assert.deepEqual(await query("id FROM $schema.clients"), []);
    await start();
    await deliver(stopForm);
    await deliver(form);
    assert.equal(await count("sms_receipts"), 5);
    assert.deepEqual(await page(), [otherItem, stopped]);
    await owner.setViewportSize({ width: 375, height: 812 });
    await owner.reload();
    await expect(heading).toBeVisible();
    await expect(owner.getByText("SMS opted out")).toHaveCount(1);
    await openMessage();
    await expect(owner.getByText(form.Body, { exact: true })).toBeVisible();
    assert(
      await owner.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    );
    console.log(
      "PASS trial reset and cold restart preserve unassigned inbox, receipts and suppression on mobile"
    );

    const button = name => owner.getByRole("button", { name, exact: true });
    await button("Remove text").click();
    await button("Keep text").click();
    assert.equal(await count("sms_inquiries"), 2);
    await fault("sms_removed");
    assert.equal((await remove(owner, first.ref)).status(), 503);
    assert.equal(await count("sms_inquiries"), 2);
    await heal();
    await button("Remove text").click();
    await button("Confirm removal").click();
    await expect(owner.locator("summary")).toHaveCount(1);
    assert.equal((await remove(owner, first.ref)).status(), 204);
    await deliver(form);
    assert.deepEqual(await page(), [otherItem]);
    assert.equal(await count("sms_removed"), 1);
    assert.equal(await count("sms_opt_out"), 1);
    await deliver({
      ...form,
      MessageSid: sid(),
      Body: "START",
      OptOutType: "START",
    });
    assert((await page())[0].stopped);
    // Exhaust the first page and verify the only oldest text. A failed
    // refresh must hide stale data, then recover without submitting anything.
    for (let i = 0; i < 24; i++)
      await deliver({
        ...form,
        MessageSid: sid(),
        Body: "Synthetic page " + i,
      });
    await button("Refresh").click();
    await expect(owner.locator("summary")).toHaveCount(25);
    await button("Older texts").click();
    await expect(owner.locator("summary")).toHaveCount(1);
    await owner.locator("summary").click();
    await expect(owner.getByText(other.Body, { exact: true })).toBeVisible();
    await owner.route(api, route => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await button("Refresh").click();
    await expect(owner.getByText(/Texts couldn’t be loaded/)).toBeVisible();
    await expect(owner.locator("summary")).toHaveCount(0);
    await button("Refresh").click();
    await expect(owner.locator("summary")).toHaveCount(25);
    assert.equal(await count("sms_inquiries"), 26);
    console.log(
      "PASS private pagination and failed-read recovery without extra writes"
    );
    const beforeCanary = await state();
    await deliver({ ...form, MessageSid: sid(), Body: canary });
    assert.deepEqual(await state(), beforeCanary);
    await finish();
    const recovery = await archive.seal(canary, first.ref);
    sealed = true;
    return recovery;
  } finally {
    await new Promise(resolve => bridge.close(resolve));
    if (!sealed) archive.discard();
    await db.close();
  }
}
