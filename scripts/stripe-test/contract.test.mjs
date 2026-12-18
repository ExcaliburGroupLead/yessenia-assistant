import { test } from "node:test";
import assert from "node:assert/strict";
import { configuration, preflight, checkout, paidRow } from "./contract.mjs";
const env = {
  STRIPE_LOCAL_TEST: "disposable-only",
  STRIPE_LOCAL_MODE: "fixture",
  STRIPE_LOCAL_DATABASE_URL:
    "mysql://root@127.0.0.1:3307/yessenia_stripe_guard",
};
test("default off and unsafe/unsupported local configuration fails", () => {
  for (const patch of [
    { STRIPE_LOCAL_TEST: undefined },
    { STRIPE_LOCAL_MODE: "other" },
    { RAILWAY_PROJECT_ID: "x" },
    { NODE_ENV: "production" },
    { STRIPE_LOCAL_ORIGIN: "https://example.com" },
    {
      STRIPE_LOCAL_DATABASE_URL:
        "mysql://root@example.com/yessenia_stripe_guard",
    },
    { STRIPE_LOCAL_DATABASE_URL: "mysql://root@127.0.0.1/original" },
  ])
    assert.throws(() => configuration({ ...env, ...patch }));
});
test("temporary key explicit; reject live, ordinary test, absent and missing listener/account", () => {
  const base = {
    ...env,
    STRIPE_LOCAL_MODE: "sandbox",
    STRIPE_LOCAL_ACCOUNT: "acct_synthetic",
    STRIPE_LOCAL_WEBHOOK_SECRET: "whsec_synthetic",
  };
  for (const key of [
    undefined,
    "sk_live_synthetic",
    "rk_live_synthetic",
    "sk_test_synthetic",
    "bad",
  ])
    assert.throws(() => configuration({ ...base, STRIPE_LOCAL_KEY: key }));
  assert(configuration({ ...base, STRIPE_LOCAL_KEY: "rkcs_test_synthetic" }));
  for (const field of ["STRIPE_LOCAL_ACCOUNT", "STRIPE_LOCAL_WEBHOOK_SECRET"])
    assert.throws(() =>
      configuration({
        ...base,
        STRIPE_LOCAL_KEY: "rkcs_test_synthetic",
        [field]: undefined,
      })
    );
});
test("account and returned test mode checked rather than prefix alone", () => {
  preflight({ id: "acct_x" }, { livemode: false }, "acct_x");
  assert.throws(() =>
    preflight({ id: "acct_other" }, { livemode: false }, "acct_x")
  );
  for (const value of [true, undefined])
    assert.throws(() =>
      preflight({ id: "acct_x" }, { livemode: value }, "acct_x")
    );
});
const session = {
  id: "cs_test_x",
  livemode: false,
  mode: "payment",
  metadata: { appointmentId: "7" },
  currency: "usd",
  amount_total: 11500,
  status: "complete",
  payment_status: "paid",
  payment_intent: "pi_x",
};
test("matching signed event/session and persisted payment identity required", () => {
  const row = {
    id: 7,
    stripeCheckoutSessionId: "cs_test_x",
    stripePaymentIntentId: "pi_x",
    depositStatus: "paid",
    depositAmountCents: 11500,
  };
  paidRow(row, session);
  for (const patch of [
    { livemode: true },
    { metadata: { appointmentId: "8" } },
    { amount_total: 1 },
    { payment_status: "unpaid" },
    { status: "open" },
  ])
    assert.throws(() => paidRow(row, { ...session, ...patch }));
  for (const patch of [
    { depositStatus: "pending" },
    { stripeCheckoutSessionId: "cs_test_other" },
    { stripePaymentIntentId: "pi_other" },
    { depositAmountCents: 1 },
  ])
    assert.throws(() => paidRow({ ...row, ...patch }, session));
  checkout({ ...session, payment_status: "unpaid", status: "open" }, 7);
});

test("credential failures do not include supplied secret values", () => {
  const secret = "sk_live_DO_NOT_PRINT_SYNTHETIC";
  try {
    configuration({
      ...env,
      STRIPE_LOCAL_MODE: "sandbox",
      STRIPE_LOCAL_KEY: secret,
    });
    assert.fail("Must reject");
  } catch (error) {
    assert(!String(error).includes(secret));
  }
  assert.throws(() => configuration({ ...env, STRIPE_LOCAL_KEY: secret }));
  assert.throws(() =>
    configuration({
      ...env,
      STRIPE_LOCAL_ORIGIN: "http://secret@127.0.0.1:3017",
    })
  );
  assert.throws(() =>
    configuration({
      ...env,
      STRIPE_LOCAL_DATABASE_URL:
        env.STRIPE_LOCAL_DATABASE_URL + "?socketPath=/tmp/no",
    })
  );
});
