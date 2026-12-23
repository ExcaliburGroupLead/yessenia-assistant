// Only called from test:trial, after the temporary local MySQL and mock
// Google sessions have been created. No provider endpoints or credentials.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import twilio from "twilio";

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
  guest,
  customer,
  post,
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
  const start = () =>
    run(entry, { ...options, LOCAL_SMS_FIXTURE_KEY: key }, ["--owner-trial"]);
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
    ])
      assert(
        !logs().includes(value),
        "Unexpected sensitive output or provider activity"
      );
  };

  // A signed request still fails with the normal launcher configuration.
  const audit = () => query("id FROM $schema.audit_log ORDER BY id");
  const before = await audit();
  await deliver(form, 403);
  await finish();
  await sql(`CREATE TABLE $schema.studio_sms_receipts (
    sid VARBINARY(34) PRIMARY KEY, tag BINARY(32) NOT NULL,
    messageId INT UNIQUE, receivedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  await start();
  await deliver(form, 403, "invalid");
  await deliver({ ...form, Body: "Edited" }, 403, signature(form));
  await deliver({ ...form, ExtraField: "edited" }, 403, signature(form));
  await deliver({ ...form, AccountSid: "AC" + "1".repeat(32) }, 403);
  await deliver({ ...form, To: "+12025550102" }, 403);
  await deliver({ ...form, MessageSid: "" }, 422);
  await deliver({ ...form, SmsStatus: "delivered" }, 422);
  await deliver({ ...form, NumMedia: "1" }, 422);
  assert.deepEqual(await query("id FROM $schema.messages"), []);
  assert.deepEqual(await query("sid FROM $schema.studio_sms_receipts"), []);

  // Break the final write. The preceding client/message inserts must
  // disappear. Retry the identical request after the simulated outage.
  const fault = () =>
    sql(
      "CREATE TRIGGER $schema.sms_fault BEFORE INSERT ON $schema.studio_sms_receipts FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture-fault'"
    );
  const heal = () => sql("DROP TRIGGER $schema.sms_fault");
  const senders = () =>
    query(
      "id, smsConsent, humanOnly FROM $schema.clients WHERE phone='" +
        form.From +
        "'"
    );
  await fault();
  await deliver(form, 503);
  assert.deepEqual(await senders(), []);
  assert.deepEqual(await query("id FROM $schema.messages"), []);
  await heal();
  await Promise.all([deliver(form), deliver(form), deliver(form)]);
  const clients = await senders();
  assert.equal(clients.length, 1);
  const clientId = clients[0].id;
  assert.deepEqual(clients[0], { id: clientId, smsConsent: 0, humanOnly: 1 });
  const getMessages = () =>
    query(
      "id,clientId,direction,channel,body,senderType,status,action,draftReplyToClient,sentAt FROM $schema.messages ORDER BY id"
    );
  const [msg] = await getMessages();
  assert.deepEqual(await getMessages(), [
    {
      id: msg.id,
      clientId,
      direction: "inbound",
      channel: "sms",
      body: form.Body,
      senderType: "client",
      status: "new",
      action: "hand_off",
      draftReplyToClient: null,
      sentAt: null,
    },
  ]);
  await finish();
  await start();
  await deliver(form);
  await deliver({ ...form, Body: "different message, same SID" }, 409);
  assert.deepEqual(await getMessages(), [msg]);
  assert.deepEqual(await query("messageId FROM $schema.studio_sms_receipts"), [
    { messageId: msg.id },
  ]);
  console.log(
    "PASS signed HTTPS SMS, rollback, concurrent retry, restart replay and conflict"
  );

  for (const page of [guest, customer]) {
    for (const [route, input] of [
      ["inbox"],
      ["thread", { clientId }],
      ["get", { id: msg.id }],
    ]) {
      const suffix = input
        ? "?input=" + encodeURIComponent(JSON.stringify({ json: input }))
        : "";
      const r = await page.request.get(
        base + "/api/trpc/messages." + route + suffix
      );
      assert.equal(r.status(), 403);
      assert(!(await r.text()).includes(form.Body));
    }
    for (const suffix of ["/inbox", "/inbox/" + clientId]) {
      await page.goto(base + suffix);
      await page.waitForURL(base + (page === guest ? "/login" : "/account"));
      await expect(page.getByText(form.Body)).toHaveCount(0);
    }
  }
  await owner.goto(base + "/settings");
  await owner.getByRole("button", { name: /^Inbox/ }).click();
  await expect(
    owner.getByText(/Automatic drafts, replies and forwarding are off/)
  ).toBeVisible();
  await expect(
    owner.getByText("“" + form.Body + "”", { exact: true })
  ).toHaveCount(1);
  await expect(owner.getByText("New", { exact: true })).toBeVisible();
  await owner.getByRole("link", { name: /SMS contact conversation/ }).click();
  await expect(owner).toHaveURL(base + "/inbox/" + clientId);
  await expect(owner.getByText(form.Body, { exact: true })).toBeVisible();
  await expect(owner.getByLabel("Reply to client")).toBeDisabled();
  await expect(
    owner.getByRole("button", { name: "Send reply" })
  ).toBeDisabled();
  await expect(owner.getByTitle("Process with AI")).toBeDisabled();
  await expect(
    owner.getByRole("button", { name: /Forward to owner/i })
  ).toHaveCount(0);
  for (const route of [
    "sendReply",
    "forwardToOwner",
    "ingest",
    "updateStatus",
  ]) {
    const denied = await post(owner, "messages." + route, {
      id: msg.id,
      status: "sent",
      clientId,
      messageId: msg.id,
      body: "Synthetic",
      channel: "sms",
    });
    assert.equal(denied.status(), 404);
  }
  console.log(
    "PASS owner Inbox and thread, customer and signed-out isolation, outbound and false status denied"
  );

  const visits = () => query("id,status FROM $schema.appointments ORDER BY id");
  const initialVisits = await visits();
  assert(initialVisits.length);
  await sql(
    `UPDATE $schema.clients SET smsConsent=1,marketingSmsAt=NOW(),marketingSmsPhone=phone WHERE id=${clientId}`
  );
  const consent = async () =>
    (
      await query(
        "status,smsConsent,smsOptOutAt,marketingSmsAt,marketingSmsPhone FROM $schema.clients WHERE id=" +
          clientId
      )
    )[0];
  const initial = await consent();
  assert.equal(initial.smsConsent, 1);
  const unsubscribe = {
    ...form,
    MessageSid: sid(),
    OptOutType: "STOP",
    Body: "Custom opt-out",
  };
  await fault();
  await deliver(unsubscribe, 503);
  assert.deepEqual(await consent(), initial);
  await heal();
  await deliver(unsubscribe);
  const blocked = await consent();
  assert(blocked.smsOptOutAt);
  assert.deepEqual(blocked, {
    status: "blocked",
    smsConsent: 0,
    smsOptOutAt: blocked.smsOptOutAt,
    marketingSmsAt: null,
    marketingSmsPhone: null,
  });
  await deliver(unsubscribe);
  await deliver({ ...form, MessageSid: sid(), Body: "  sToP " });
  await deliver({ ...form, MessageSid: sid(), Body: "CANCEL" });
  assert.deepEqual(await getMessages(), [msg]);
  assert.equal(
    (
      await query(
        "sid FROM $schema.studio_sms_receipts WHERE messageId IS NULL"
      )
    ).length,
    3
  );
  await deliver({
    ...form,
    MessageSid: sid(),
    Body: "START",
    OptOutType: "START",
  });
  assert.deepEqual(await consent(), blocked);
  // A shared phone must not pick an arbitrary thread. An opt-out must
  // still suppress both matching profiles, including a formatted US phone.
  await sql(
    "INSERT INTO $schema.clients(name,phone,smsConsent) VALUES ('Other fixture','(202) 555-0191',1)"
  );
  const ambiguous = { ...form, MessageSid: sid() };
  await deliver(ambiguous, 503);
  assert.deepEqual(
    await query(
      "sid FROM $schema.studio_sms_receipts WHERE sid='" +
        ambiguous.MessageSid +
        "'"
    ),
    []
  );
  await deliver({ ...form, MessageSid: sid(), Body: "STOP" });
  assert.deepEqual(
    await query(
      "smsConsent,status FROM $schema.clients WHERE name='Other fixture'"
    ),
    [{ smsConsent: 0, status: "blocked" }]
  );
  assert.equal((await getMessages()).length, 2);
  assert.deepEqual(await visits(), initialVisits);
  assert.deepEqual(await audit(), before);
  assert.deepEqual(await query("id FROM $schema.notification_log"), []);
  assert.deepEqual(
    await query(
      "id FROM $schema.messages WHERE direction='outbound' OR status<>'new' OR aiResponse IS NOT NULL OR sentAt IS NOT NULL"
    ),
    []
  );
  await finish();
  console.log(
    "PASS transactional opt-out, no implicit resubscribe, appointment changes, jobs, outbound or log leaks"
  );
}
