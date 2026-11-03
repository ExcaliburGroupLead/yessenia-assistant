# Delivery baseline and development handoff

## Active session — 2026-11-03

Goal: continue delivery from current main with a PMO assessment and tested local
fixes; preserve customer data and Zelle-at-visit payment design. Starting tree was
clean at `dc42574b2c5ff76698333f4db26924c1bcb4dd9f`, also verified as remote main.
Working branch: `codex/yessenia-delivery-foundations`. No AGENTS.md or repository
.agents/skills instructions were present. Granola requirements are pending.
Completion target (test-ready or live customer use) and deadline need owner input.
No live service, customer data, or provider account was accessed.

User workflow: keep these notes current, commit and push coherent checkpoints to
GitHub for other machines. Ordinary commits are sufficient; cryptographic signing
is not required. Do not merge or deploy without approval.

## Current changes and validation

- Reproduced missing paymentMode/homework/campaign image columns and missing
  application tables on fresh MySQL 8.4 using committed migrations through 0016.
- Added generated additive migration 0017 and snapshot: blog_posts, media_uploads,
  time_blocks plus those three columns and the scheduling index. No existing
  migration SQL rewritten; no customer data transformed.
- Migration entrypoint now fails on duplicates rather than suppressing the entire
  run. Legacy client_packages is refused before mutation. Connection closes on
  error. MySQL DDL is not transactionally reversible; inspect a restored copy
  before repairing any partial migration.
- Railway startup uses the committed migrator, not automatic reconcile + forced
  schema push. Removed the force-push production script. This is a proposed code
  change, not a deployment; historical production without a matching migration
  journal requires an explicitly reviewed cutover, not this automatic path.
- Fixed confirmation gating: Zelle and package-covered bookings do not require
  another Stripe payment, but still require intake when enabled.
- Reproduced three stale Playwright expected-failure markers and removed them;
  unavailable-time assertions now check the intended rejection message. Browser
  fixtures now find an open date rather than assume a fixed offset has enough slots.
- Migration regression suite passed: fresh schema (all mapped columns/indexes),
  no-op repeat, historical upgrade preserving purchase balances, partial-schema
  nonzero failure with journal unchanged, legacy and legacy-collision refusal.
- Checkpoint 1 validation on Node 22: typecheck and production build passed;
  107 unit tests passed; 15 browser tests passed with 1 optional Stripe skip.
  Migration suite passed all five scenarios. Earlier browser failures were
  reproduced and resolved, not skipped. Build warns about large client bundles.
- Next active package: intake integrity and authenticated package redemption.
  These are not fixed by the foundation checkpoint.

## Verified code baseline, not proof of production readiness

| Journey | Implemented | Missing evidence or defects |
| --- | --- | --- |
| Discover → book | Public services, server-authoritative pricing, Central-time availability, transactional overlap guard, Zelle default and optional Stripe | Full booking → intake → confirmed acceptance coverage; package authorization issue below |
| Intake/waivers | Token links, editable templates, submissions, admin views | Required answers/signatures not validated server-side; used token submit not rejected; success-page token omits appointmentId |
| Customer portal | Magic-link/Google login, own sessions, reschedule/cancel, forms, profile/packages/balances | Reschedule API bypasses business hours/time blocks/calendar checks |
| Admin | CRM, inbox, schedule, forms, invoices, settings, shop/marketing/analytics guarded by admin procedures | End-to-end owner workflow coverage and money/balance reconciliation |
| Payments | Zelle at visit; Stripe checkout/webhooks/refund/card plumbing | Zelle shop returns instructions without saved order; manual package fulfillment undecided; live/test-provider verification absent |
| Communications | Twilio signature checks, Resend/Gmail sends, calendar sync and AI review modes | Gmail connect/push security and watch lifecycle incomplete; actual provider readiness unverified |

## Prioritized execution plan

| Priority / package | Acceptance criteria | Dependency / owner |
| --- | --- | --- |
| P0 foundations (this branch) | Fresh install + repeat + additive upgrade + legacy refusal; preserved balances; truthful test results; no forced startup sync | Engineering; production cutover is separate |
| P0 intake integrity | Reject expired/used tokens and unknown/inactive templates; enforce required responses and actual signatures; bind booking success token to appointment; full synthetic booking→forms→confirmed test | Engineering; owner confirms intake/signature policy |
| P0 package authorization | Redeem only authenticated owner's package; spoofed contact details cannot spend another client's sessions; concurrency/retry/cancellation preserve balances once | Engineering; service eligibility/cancellation rules need owner confirmation |
| P0/P1 reschedule parity | Public booking and account API apply identical hours/grid/buffer/time-block/calendar rules; exclude moved appointment; concurrent requests have one winner | Engineering; admin override policy separate |
| P0 before Gmail connect | Admin-only OAuth with session-bound single-use state; authenticated Pub/Sub; persisted cursor/pagination/dedupe/retries; watch setup/renewal; mocked tests | Engineering, then owner-authorized provider setup |
| P1 Zelle fulfillment | Decide inquiry-only versus purchase for shop/packages; if purchase, persist order, verified-payment record, audited idempotent fulfillment | Owner decision then engineering |
| P1 optional Stripe | Mock signatures/retries/refunds/expiry; define slot-hold expiry; then owner-authorized Stripe test-mode journeys | Stripe is not required for Zelle booking |
| Release gate | Owner walkthrough, required channels verified, backup restore rehearsal, explicit live target/schema/journal review and deployment approval | Owner + engineering |

Primary evidence: `server/routers.ts` intakePublic.submit, booking.create,
account.reschedule, shop checkout; `server/db.ts` hasClientCompletedTemplate and
rescheduleAppointment; `server/webhooks.ts` Google OAuth/Gmail push and
maybeConfirmAppointment; `server/integrations/gmail.ts` watch helper.
These findings are code inspection unless explicitly identified as tested above.

## Decisions and risks

1. Owner: finish target/deadline; authoritative requirements once Granola connects.
2. Owner: Zelle shop/package workflow, service eligibility, cancellation policy,
   required intake/signature policy and initial communication channels.
3. Keep AI in review mode and promotional reminders off pending owner acceptance.
4. Actual Railway deployment branch, schema, journal, backups and provider readiness
   are unverified. Legacy purchase data must be mapped/reconciled before cutover;
   archiving a table alone does not restore customer entitlements in the new portal.
5. Existing claims of “keys only” or test counts are not launch criteria. Unresolved
   authorization/intake/Gmail issues prevent a live-readiness claim.

## Restart on another machine

1. Fetch and check out this branch; use Node 22 and pnpm 10.4.1 from package.json.
2. `pnpm install --frozen-lockfile`.
3. Start disposable local MySQL 8.4, e.g. port 3307 with a synthetic QA database.
   Set DATABASE_URL only to that local database, JWT_SECRET to a local test value,
   MESSAGING_MOCK=on; leave all real provider credentials absent.
4. `pnpm db:migrate`, `pnpm db:seed:qa`; seed prints synthetic login links.
5. `pnpm check`, `pnpm test`, `pnpm test:migrations`, `pnpm build`.
   Migration tests default to mysql://root@127.0.0.1:3307/mysql or use
   MIGRATION_TEST_DATABASE_URL (localhost only). They create unique databases and
   retain them for inspection, never dropping an existing database.
6. `pnpm dev`, then `pnpm test:e2e`. Set PLAYWRIGHT_CHROMIUM_PATH if using a system
   Chromium. Browser tests mutate synthetic QA data only; Stripe remains skipped
   without explicitly authorized test credentials.
7. Continue P0 intake/package/reschedule/Gmail work above, update this note and push
   coherent tested checkpoints. Do not run schema push or automatic reconciliation
   against production.

`todo.md` now points here. Older TODO claims remain in Git history, not in the
active execution backlog. RUNBOOK contains the migration/cutover restrictions.
