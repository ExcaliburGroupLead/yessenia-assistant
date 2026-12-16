import assert from "node:assert/strict";
function safeUrl(value) {
  try {
    return new URL(value);
  } catch {
    throw new Error("Invalid local test URL");
  }
}
export function configuration(env) {
  assert.equal(
    env.STRIPE_LOCAL_TEST,
    "disposable-only",
    "Explicit disposable-only opt-in required"
  );
  assert(
    ["fixture", "sandbox"].includes(env.STRIPE_LOCAL_MODE),
    "Choose fixture or sandbox explicitly"
  );
  assert(
    !env.RAILWAY_PROJECT_ID && env.NODE_ENV !== "production",
    "Local execution only"
  );
  const app = safeUrl(env.STRIPE_LOCAL_ORIGIN || "http://127.0.0.1:3017");
  assert.equal(
    app.origin,
    "http://127.0.0.1:3017",
    "Only fixed loopback test origin supported"
  );
  assert(
    !app.username &&
      !app.password &&
      app.pathname === "/" &&
      !app.search &&
      !app.hash,
    "Plain local origin required"
  );
  const db = safeUrl(env.STRIPE_LOCAL_DATABASE_URL || "");
  assert.equal(db.protocol, "mysql:");
  assert(!db.search && !db.hash, "Database URL overrides refused");
  assert.equal(db.hostname, "127.0.0.1");
  assert.match(
    db.pathname,
    /^\/yessenia_stripe_[a-z0-9_]+$/,
    "Independent synthetic DB name required"
  );
  const fixture = env.STRIPE_LOCAL_MODE === "fixture";
  if (fixture)
    assert(
      !env.STRIPE_LOCAL_KEY && !env.STRIPE_LOCAL_WEBHOOK_SECRET,
      "Fixture mode refuses supplied provider credentials"
    );
  const key = fixture ? "rkcs_test_synthetic_fixture" : env.STRIPE_LOCAL_KEY;
  assert(
    /^rkcs_test_[A-Za-z0-9_]+$/.test(key || ""),
    "Only explicitly supplied temporary sandbox key supported; no existing profiles/keys"
  );
  const account = fixture ? "acct_synthetic_fixture" : env.STRIPE_LOCAL_ACCOUNT;
  assert.match(
    account || "",
    /^acct_[A-Za-z0-9_]+$/,
    "Explicit sandbox account ID required"
  );
  if (!fixture)
    assert(
      /^whsec_.+/.test(env.STRIPE_LOCAL_WEBHOOK_SECRET || ""),
      "Matching local listener secret required"
    );
  return { origin: app.origin, database: db.toString(), fixture, key, account };
}
export function preflight(account, balance, expected) {
  assert.equal(account.id, expected, "Sandbox account mismatch");
  assert.equal(balance.livemode, false, "Test-mode balance required");
}
export function checkout(session, appointmentId, { paid = false } = {}) {
  assert.equal(session.livemode, false, "Live or unknown Checkout mode");
  assert.match(session.id, /^cs_test_/);
  assert.equal(session.mode, "payment");
  assert.equal(session.metadata?.appointmentId, String(appointmentId));
  assert.equal(session.currency, "usd");
  assert.equal(session.amount_total, 11500);
  if (paid) {
    assert.equal(session.payment_status, "paid");
    assert.equal(session.status, "complete");
    assert.match(session.payment_intent, /^pi_/);
  }
}
export function paidRow(row, session) {
  checkout(session, row.id, { paid: true });
  assert.equal(row.stripeCheckoutSessionId, session.id);
  assert.equal(row.stripePaymentIntentId, session.payment_intent);
  assert.equal(row.depositStatus, "paid");
  assert.equal(row.depositAmountCents, 11500);
}
