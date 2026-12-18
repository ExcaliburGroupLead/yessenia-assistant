# Disposable local Stripe deposit test

This is opt-in test tooling for PR52, independent of the private Railway preview.
It never enables Stripe in Railway or provisions/claims a Stripe account. Default
`05-stripe-payment.spec.ts` skips unless `STRIPE_LOCAL_TEST=disposable-only`.
An opted-in missing/unsupported configuration fails; a key alone never enables it.

## What is checked

The dedicated launcher uses only `http://127.0.0.1:3017` and a **new empty** local
MySQL database named `yessenia_stripe_<suffix>`. It refuses existing tables, strips
inherited application/provider variables, rejects dotenv files (except the example),
and builds the client without provider keys. It imports the real router and webhook
handler, not the normal server entrypoint: no scheduler, reminder, campaign or other
background jobs start. Provider HTTP is blocked; only the explicit Stripe test
transport can access `https://api.stripe.com`. The only customer identity used is
`Synthetic Review Customer`, `customer@example.test`, reserved synthetic phone.
The server-resolved $115 service charge recorded in deposit fields, disabled intake gate and Stripe mode are **fixture settings**,
not business-policy changes. Fixtures are never imported from existing databases.

The browser uses Book → service/slot/contact → Continue to Payment → Checkout →
return, then Account and reload. SQL must show exactly one appointment with the
matching Checkout session, payment intent, $115 payment and `paid` status. A bad
signature must leave it pending. One repeated, previously validated signed event
must leave the appointment and notification count unchanged. External SMS/email
sent count must remain zero. A success redirect alone cannot pass.

The harness checks account ID and `balance.livemode === false` **before Checkout**.
Temporary keys must start `rkcs_test_`; live, ordinary existing-account keys and
missing keys are refused. Returned Checkout objects must also be test-mode,
`cs_test_`, USD/$115, and match the appointment. A received completion must have a
valid local listener signature, test-mode event, matching stored session, matching
paid session retrieved from Stripe and matching payment intent. These are additional
**test harness guards**, not new production webhook guarantees. Replay coverage is
sequential delivery after success, not concurrency/crash/exactly-once certification.

## Local fixture rehearsal (no Stripe connection)

Create a new empty synthetic database on a disposable local MySQL instance. Do not
use an existing app database or copy its configuration. With Node22/pnpm10.4.1:

```sh
node --test scripts/stripe-test/contract.test.mjs
STRIPE_LOCAL_TEST=disposable-only STRIPE_LOCAL_MODE=fixture \
  STRIPE_LOCAL_DATABASE_URL=mysql://root@127.0.0.1:3307/yessenia_stripe_UNIQUE \
  sh scripts/stripe-test/start.sh
```

Replace `UNIQUE` with a lowercase unused suffix (the uppercase placeholder refuses).
Keep that process running. In a separate shell:

```sh
STRIPE_LOCAL_TEST=disposable-only \
  STRIPE_TEST_MANIFEST=/tmp/yessenia-stripe-local-manifest.json \
  pnpm exec playwright test --config=e2e/stripe-local.config.ts
```

The manifest is mode0600 and contains local credentials/session material. Never
commit/upload it, browser traces, CLI output or database dumps. Stop the local
launcher after testing and remove the manifest; keep/drop only that disposable DB
according to local test cleanup policy. The fixture Checkout page explicitly says
synthetic and uses a test-signed event through the real webhook route and real SQL.
It does **not** prove a real Stripe Checkout/listener round-trip.

## Later temporary-key sandbox check — requires separate authorization/access

Stripe's [CLI sandbox documentation](https://docs.stripe.com/cli/sandbox) describes
login-free temporary `rkcs_test_` credentials and seven-day expiry. Creation requires
an email or `--from-git`; the latter transmits inferred identity. Do neither as part
of this tooling work. Do not reuse a logged-in CLI profile: its sandbox creation can
copy live-account settings/data. Do not claim a sandbox. First obtain approval for
the disposable sandbox and identity submission, then use an entirely isolated disposable CLI container with no mounted host
home directory, credentials or keychain and a new profile. Never inspect/reuse current Stripe credentials or profiles.

Required capabilities to verify, not an assertion about granted permissions:

- Read current account and test balance (account-ID/mode preflight).
- Create/read Checkout Sessions and their inline price/product/customer/payment
  intent setup used by this app; the session saves a test payment method.
- Read PaymentIntent and PaymentMethod objects for the existing webhook card-save.
- CLI listener access to this same temporary sandbox and only
  `checkout.session.completed` forwarding to
  `http://127.0.0.1:3017/api/webhooks/stripe`.

The isolated CLI environment must share the app’s loopback network (for example,
a Linux container with host networking and no host home/credential mounts). A
separate container’s default localhost will not reach the app. Verify that local
route first; do not expose the test server publicly to work around it. Inside
that newly authorized isolated CLI environment/profile, the intended
[listener](https://docs.stripe.com/cli/listen) is (never add `--live`):

```sh
stripe listen --events-from @self \
  --events checkout.session.completed \
  --forward-to http://127.0.0.1:3017/api/webhooks/stripe
```

Take its `whsec_` locally without printing/storing it in project files. Supply
`STRIPE_LOCAL_MODE=sandbox`, `STRIPE_LOCAL_TEST=disposable-only`, a new empty local
`STRIPE_LOCAL_DATABASE_URL`, explicit `STRIPE_LOCAL_KEY`, `STRIPE_LOCAL_ACCOUNT`
and matching `STRIPE_LOCAL_WEBHOOK_SECRET` to the same launcher. No fallback to
`STRIPE_SECRET_KEY`, CLI profile or ambient credentials exists. Run the same browser
spec; it uses only the Stripe test card 4242 and synthetic customer. Any permission,
unsupported temporary-key API, account mismatch, hosted UI change or missing webhook
must fail, not skip or pass on redirect. Do not broaden permissions automatically.

No temporary sandbox, real listener permission or real hosted payment has been
verified in this task. The custom SDK transport hook is test-process-only and
coupled to the installed Stripe SDK; revalidate it on SDK upgrades. The sandbox
browser allows Stripe-owned HTTPS domains only; additional hosted resources/fields
may require an explicit reviewed test update. No live-provider readiness claim.
