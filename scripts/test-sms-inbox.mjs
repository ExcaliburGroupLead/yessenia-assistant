// Called only by test:trial after the temporary MySQL container has been created.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import twilio from "twilio";
import { expect } from "@playwright/test";

const path = "/api/webhooks/twilio/inbound";
const from = "+12025550101";
const line = "+12025550100";
const reply = "Synthetic reply about the practice visit";

export async function testSmsInbox({
  owner,
  guest,
  customer,
  base,
  vars,
  query,
  rows,
}) {
  assert.equal(vars.DASHBOARD_MODE, "local-synthetic");
  assert.equal(vars.RESTORED_FIXTURE, "local-only");
  assert.equal(
    vars.DATABASE_URL,
    "mysql://root@127.0.0.1:" + vars.TEST_MYSQL_PORT + "/practice_copy"
  );
  assert.equal(new URL(base).hostname, "localhost");

  const form = {
    From: from,
    To: line,
    Body: reply,
    MessageSid: "SM" + "b".repeat(32),
    AccountSid: "AC" + "0".repeat(32),
  };
  // Test the deployed profile's route boundary, including the same-origin
  // case, so that origin rejection alone cannot mask a mounted receiver.
  for (const endpoint of [path, "/api/webhooks/twilio/status"]) {
    for (const headers of [{}, { Origin: base }]) {
      const res = await guest.request.post(base + endpoint, { headers, form });
      assert.equal(res.status(), 403);
      assert.equal(await res.text(), "");
    }
  }
  assert.deepEqual(await query("id FROM $schema.messages"), []);
  await rows(
    "INSERT INTO yessie_owner_trial_v1.clients (name, phone, channel) VALUES ('SMS Fixture', '+12025550101', 'sms')"
  );
  const [client] = await query(
    "id FROM $schema.clients WHERE name='SMS Fixture'"
  );

  // Exercise the ordinary Express route on a separate ephemeral loopback
  // listener. No production credentials, real message history or online API.
  const token = randomBytes(24).toString("hex");
  const child = fork(
    new URL("./fixture-sms-receiver.mjs", import.meta.url),
    [],
    {
      execArgv: ["--import", "tsx"],
      silent: true,
      env: {
        RESTORED_FIXTURE: "local-only",
        TEST_MYSQL_PORT: vars.TEST_MYSQL_PORT,
        NODE_ENV: "production",
        AUTOMATED_MESSAGING_ENABLED: "false",
        TWILIO_AUTH_TOKEN: token,
        TWILIO_ACCOUNT_SID: form.AccountSid,
        TWILIO_PHONE_NUMBER: line,
      },
    }
  );
  let logs = "";
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", c => (logs += c));
  const exit = once(child, "exit");
  try {
    const [port] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(20000) }),
      exit.then(() => {
        throw Error("Local receiver failed to start");
      }),
    ]);
    assert(Number.isInteger(port) && port > 0 && port < 65536);
    const url = "http://127.0.0.1:" + port + path;
    const post = signature =>
      fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: { "X-Twilio-Signature": signature },
        body: new URLSearchParams(form),
      });
    assert.equal((await post("invalid")).status, 403);
    assert.deepEqual(await query("id FROM $schema.messages"), []);
    const response = await post(
      twilio.getExpectedTwilioSignature(token, url, form)
    );
    assert.equal(response.status, 200);
    assert.match(await response.text(), /^<\?xml[^>]+><Response><\/Response>$/);
    // The HTTP acknowledgement precedes the asynchronous processing.
    await expect
      .poll(
        async () =>
          (
            await query(
              "id FROM $schema.audit_log WHERE channel='sms' AND chosenAction='hand_off'"
            )
          ).length
      )
      .toBe(1);
    const messages = await query(
      "clientId, direction, channel, status, action, body, draftReplyToClient FROM $schema.messages"
    );
    assert.deepEqual(messages, [
      {
        clientId: client.id,
        direction: "inbound",
        channel: "sms",
        status: "pending_review",
        action: "hand_off",
        body: reply,
        draftReplyToClient: null,
      },
    ]);
    assert.deepEqual(
      await query(
        "id FROM $schema.notification_log WHERE channel IN ('sms','email')"
      ),
      []
    );
  } finally {
    child.kill();
    await exit;
  }
  assert(!logs.includes("TEST unexpected outbound"));
  // The real owner-only dashboard can read this local fixture. It cannot
  // receive SMS through its own HTTP server or send the displayed reply.
  for (const page of [guest, customer]) {
    for (const url of [
      "messages.inbox",
      "messages.thread?input=" +
        encodeURIComponent(JSON.stringify({ json: { clientId: client.id } })),
    ]) {
      const r = await page.request.get(base + "/api/trpc/" + url);
      assert.equal(r.status(), 403);
      assert(!(await r.text()).includes(reply));
    }
  }
  await owner.reload();
  await owner.getByRole("button", { name: /^Inbox/ }).click();
  await expect(owner.getByText(reply, { exact: false })).toHaveCount(1);
  await owner.getByRole("link", { name: /SMS Fixture conversation/ }).click();
  await expect(owner).toHaveURL(base + "/inbox/" + client.id);
  await expect(owner.getByText(reply, { exact: true })).toBeVisible();
  await expect(owner.getByLabel("Reply to client")).toBeDisabled();
  await expect(
    owner.getByRole("button", { name: "Send reply" })
  ).toBeDisabled();
  await expect(
    owner.getByRole("button", { name: /Forward to owner/i })
  ).toHaveCount(0);
  console.log(
    "PASS trial webhook denial, isolated signed SMS to owner Inbox and thread, no delivery or customer access"
  );
}
