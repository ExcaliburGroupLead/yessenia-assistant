# Private review deployment

**Deployment branch only.** Use the [exact test-site checklist](EXISTING_TEST_REVIEW.md)
for this branch. It requires the guarded Docker artifact and the named test
site. The following general staging and local Railpack instructions describe
the source PR only. They cannot start this deployment branch.

## General staging profile on the source PR

This is a deployable **review profile**, not production activation. `pnpm start`
remains unchanged. Do not run the review launcher against an existing practice DB.
No host, Railway service, resource, invitation or live integration was created by
this change. The coordinator verified the existing Railway project has production
only; separate staging usage/resources still need approval.

For the separately authorized replacement of the existing test URL, use the
[exact-target exception and clean build](EXISTING_TEST_REVIEW.md). It supersedes
the separate-environment requirement only for that explicit target.

## Future authorized Railway recipe

1. Follow the [Railway preflight](../RUNBOOK.md#railway-staging-preflight--before-an-authorized-review-deploy)
   for builder/runtime/source verification. Pin the exact reviewed commit from
   TODO.md in a **separate staging service**. Use Railpack, Node22.x, pnpm10.4.1 and
   explicit `pnpm build`. Do not change the current main-backed production service.
2. Provision/verify a distinct empty MySQL database and least-privilege credentials
   restricted to that database. Name it `yessenia_review_<unique_suffix>` (lowercase
   letters/digits/underscores). Do not copy a production DB, secrets or variables.
   The name/acknowledgement is a guard, not proof of infrastructure isolation: verify
   the target in Railway before first start. A test database alongside production
   with broad production credentials does not meet this requirement.
3. Configure the following **only on staging**, through approved secret storage:

   | Variable | Value |
   | --- | --- |
   | `REVIEW_PROFILE` | `isolated-synthetic` |
   | `REVIEW_DATABASE_ACK` | `isolated-synthetic-only` |
   | `REVIEW_DATABASE_URL` | Separate synthetic MySQL URL; no production permission |
   | `REVIEW_PUBLIC_URL` | Exact HTTPS reviewer origin, no path/query |
   | `REVIEW_OWNER_PASSWORD` | Independent random secret, at least32 characters |
   | `REVIEW_CUSTOMER_PASSWORD` | Different random secret, at least32 characters |
   | `REVIEW_JWT_SECRET` | Third independent random secret, at least48 characters |

   Railway supplies `PORT`. No reviewer email, real client details, provider keys,
   OAuth grants, webhook credentials or production JWT secret belong here. Never
   paste credentials into Git, PR comments, logs or chat. Build must also use a clean
   staging environment: do not inherit production `VITE_*` values or frontend
   telemetry configuration. The review CSP blocks external browser requests.
4. **Override start with `pnpm start:review`**, not `pnpm start` and not a preceding
   standalone migration. The launcher validates the target, refuses a nonempty
   unmarked DB, binds a synthetic marker to its independent JWT secret, then runs
   committed migrations before seeding/starting. Repeated launches accept only the
   same marker. Failed/partial migration stops startup; inspect/reconcile only this
   disposable database. Never force-push schema or delete a marker to bypass refusal.
   Verify the actual effective start command; the existing legacy Railway config
   does not select this profile automatically.
5. Set health path **`/__review_health`**, timeout120 seconds. This is the sole
   unauthenticated exception: HTTP200 with an empty body, no application or DB
   details. Every page, asset and application API (including `/api/health`) requires
   Basic authentication. Startup health does not demonstrate working bookings.
6. After separate deployment approval, verify the actual HTTPS URL signed out,
   then in separate browser profiles/private sessions using username `customer`
   or `owner` and the corresponding securely delivered password. Close the browser
   session to discard cached Basic credentials; app Logout does not revoke the
   outer credential. Rotate a role password/restart to revoke it. Do not share the
   owner credential with customer reviewers. Everyone using a role shares that
   synthetic identity/data; this is not individually audited production login.
7. Walk `/book` → Account → intake and owner `/calendar` → `/forms`/Invoices.
   Use the supplied synthetic customer name/email/phone from Account (fixture:
   Synthetic Review Customer, customer@example.test, +17135550199). Confirm one
   database-backed visit after reload and in the owner calendar. Verify customer
   owner-API denial, anonymous asset/API denial, provider/webhook/checkout denial,
   and no external sends. Record deployed commit and pass/fail at this real URL.

## Boundaries and recovery

The launcher allowlists its process environment, ignores `.env`, pins synthetic
owner identity, and excludes all provider/telemetry/heartbeat credentials. It disables
Node HTTP/HTTPS outbound requests and fetch before application initialization;
MySQL remains available. This is defense in depth, not an OS network firewall or
permission to add arbitrary outbound libraries. Startup/scheduled jobs do not run.
Review seed pauses AI and selects Zelle at visit, with no deposit requirement.
Provider/auth/upload/configuration/checkout APIs and unlisted procedures fail closed;
allowed tRPC methods keep their existing ownership and transaction checks. A mixed
batch containing a disabled method is denied in full. External browser content is
blocked by CSP. Some deferred integration screens therefore intentionally cannot
work. No email-login flow, card payment or provider integration is certified here.

Incoming app cookies are ignored: the outer role determines the synthetic session.
Writes require the configured same-origin browser header. Test/API clients must
supply that Origin too. Never put this launcher in front of production data. The
bootstrap marker prevents accidental reuse of an existing unmarked database; it
cannot prove that an operator has never manually imported data into a marked DB.
Passwords may rotate independently; changing the review JWT secret intentionally
fails the existing database marker. For a reset, provision another approved empty
synthetic DB and new independent secrets; retain/delete the old DB only under the
applicable resource approval. No automatic destructive reset is provided.

## Local reproduction

Use Node22 and pinned pnpm. With an already authorized **local disposable** MySQL
on127.0.0.1:3307 (test root with no password), run `pnpm build`, then
`node scripts/test-review-local.mjs`. This creates a new uniquely named synthetic DB
and random role secrets, writes mode0600 access material to
`/tmp/yessenia-review-test-access.json`, and starts the real compiled review profile
on3000. It deliberately injects fake provider env values to test isolation.
In another terminal run `pnpm exec playwright test -c e2e/review.config.ts`.
The regular Playwright suite excludes this explicit profile test. Stop the harness
with SIGTERM, then run `node scripts/test-review-guards.mjs` to verify refusal and
restart against that local fixture. Delete its temporary access file and stop the
local DB when finished.
Generated credentials, browser artifacts and databases must not be committed.
