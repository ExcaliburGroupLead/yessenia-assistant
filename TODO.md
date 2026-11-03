# Delivery baseline and development handoff

## Active session — 2026-11-03

Goal: continue delivery from current main with a PMO assessment and tested local
fixes; preserve customer data and Zelle-at-visit payment design. Starting tree was
clean at `dc42574b2c5ff76698333f4db26924c1bcb4dd9f`, also verified as remote main.
Working branch: `codex/yessenia-delivery-foundations`. No AGENTS.md or repository
.agents/skills instructions were present initially; AGENTS.md now preserves the
requested continuity workflow for future sessions. Granola research is complete for
available access: no relevant notes in the last 30 days on the Pariveda account;
transcript access denied by plan. Older requirements remain unknown.
Completion target (test-ready or live customer use) and deadline need owner input.
No live service, customer data, or provider account was accessed.

User workflow: keep these notes current, commit and push coherent checkpoints to
GitHub for other machines. Ordinary commits are sufficient; cryptographic signing
is not required. Do not merge or deploy without approval.

## Continuation started — atomic correctness

Base: clean `5c9fa809a380a2b47fc21b9c09890bf1064f9044` on the same feature branch.
Goal: serialize intake writes and retain retry receipts so repeated/concurrent
requests cannot duplicate submissions; preserve historical records and their
current treatment. Then make package draw/booking/cancellation transactional.
Checkpoint 3 committed/pushed: `b925f46` (remote verified). Combined validation passed.
Review found and closed a request-retry boundary: natural matching only found active
bookings, so a delayed retry after cancellation could look new. Checkpoint 4 now uses
persistent per-request IDs/fingerprints; full combined verification passed.
No historical rows were backfilled or changed.
Intended changes: additive receipt schema, transaction helpers, synthetic MySQL
concurrency/retry tests and API regressions. Owner product decisions remain pending;
they do not block this correctness work. No production or provider access.

## Continuation — customer rescheduling

Base: clean `77b99175dd3d504fc3ab3801f7184442f82488b9`, same feature branch.
Goal: apply existing booking hours/grid/duration/buffer/time-block/calendar policies
on customer rescheduling, with atomic moves, durable retries, ownership checks and
synthetic race tests. Preserve appointment/package/intake identifiers and do not
invent cancellation cutoffs or owner override policy. Assess postcommit recovery
separately; any provider verification uses mocks only. Planned changes: shared local
schedule lock, reschedule receipts, protected availability endpoint, calendar exact-
event exclusion and client retry identity. Owner policy decisions remain pending.

### Rescheduling checkpoint implementation

- Migration 0020 adds a single-practitioner scheduling mutex and unique per-client
  reschedule receipts. Local slot writers share the mutex and buffered conflict
  checks; moves atomically release the old slot, reserve the new slot and record
  the retry receipt. Invalid attempts roll back without a receipt.
- Protected customer availability derives duration/ownership server-side and
  excludes only the current appointment. Customer mutation rechecks hours, grid,
  duration, buffers, weekly blocks and local conflicts under the schedule lock.
  Expected old start rejects stale competing moves. Browser retries retain their
  request UUID, cleared after acknowledged success. Errors are visible.
- External availability is fetched before locking, fails closed for customer
  moves and excludes only the exact owned calendar event using paginated events.
  Unrelated overlaps and all-day/DST boundaries remain busy. Event-list permissions
  are needed; offsetless provider dateTime values fail closed. No provider called.
- Existing public booking calendar-failure fallback is unchanged. External changes
  after a snapshot cannot be locked by MySQL; postcommit calendar/messages can still
  be lost or arrive out of order. No cross-provider atomicity claim is made.
- Admin time moves retain their existing hours override behavior, but obey local
  buffered conflicts. Owners can still add a block overlapping an existing booking;
  resolving that policy is separate. Historical receipts/data are not backfilled.
- Fixed confirmation checkout generation for package-covered appointments; mocked
  regressions preserve optional Stripe checkout for uncovered appointments.
- Validation: 152 unit/API tests; 5 migration groups; 5 intake and 15 package MySQL
  groups; 12 rescheduling MySQL groups; full browser suite 17 passed / 1 optional
  Stripe skip. Retry-specific customer browser checks: 3 passed, including failed
  transport followed by the same request ID. Final typecheck and build passed;
  existing large-client-bundle warning remains. Local QA schema migrated through 0020.
  Checkpoint is reviewable on this feature branch; no merge or deployment.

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
- Checkpoint 1 pushed and verified: `245ee9128e75a4e5c3dc0a9042b34b0a064ea9c5`.
- Checkpoint 2: intake submission validates required answers, checkbox consent,
  choices, dates and populated typed signatures against active templates; rejects
  expired/used tokens and unknown/inactive templates; ignores claimed isSigned.
  Success-page intake tokens now link their appointment, and validation errors are
  shown in the form. Typed signatures are not identity verification.
- Package redemption now requires a signed-in client matching both the submitted
  contact identity and purchased package. Anonymous ordinary bookings still work.
- Checkpoint 2 validation: 135 unit/API tests pass (28 added); typecheck and build
  pass. Full browser suite: 16 passed, 1 optional Stripe test skipped.
  Migration suite also passed under the required Node 22 runtime.
- README now uses Node 22, pinned pnpm and committed migrations; AGENTS.md records
  the persistent delivery goal and notes/checkpoint workflow.
- Checkpoint 3: additive 0018 introduces new intake retry receipts and a package
  return timestamp. Intake answers/receipt/token/confirmation commit together;
  identical requests replay safely, conflicting answers never overwrite, invalid
  new submissions cannot add completion, and historical rows/treatment stay intact.
- Package debit+appointment insertion and cancellation return are transactional.
  Exact authenticated retries of active bookings reuse the appointment and recover
  missing intake links. Cancellation returns once; reactivation re-debits and checks
  conflicts. A stale confirmation cannot reactivate a cancelled appointment.
- Node 22 validation: 131 unit/API tests, 16 browser passes + 1 optional Stripe skip,
  typecheck/build and 5 migration scenarios passed. Real MySQL suites passed 5 intake
  groups (including 8-way repeated clicks, lost response, rollback and preservation)
  and 11 package scenarios (races, scarce balance, insert rollback, cancellation,
  ownership, expiry, reactivation, stale confirmation and missing-link recovery).
  Unit count changed because mocked intake tests were replaced by transaction tests.
- An intermediate browser attempt was disrupted by competing file-watch servers;
  the final full suite passed against one stable local server. No integration
  credentials, production data or real sends were used.
- Checkpoint 4: additive 0019 adds nullable appointment request ID/hash and a unique
  client/request constraint. New package attempts require an ID; its fingerprint
  is immutable. Same-key payload conflicts and delayed retries after cancellation,
  reschedule or completion cannot create a new booking/debit. Legacy rows unchanged.
  Browser attempts survive failed sends/reloads; explicit new booking rotates the
  ID, acknowledged success clears persistence for future visits. Removed obsolete
  non-transactional intake writers and verified error logs omit clinical SQL details.
- Focused verification: package API 14/14; 15 real-MySQL package scenario groups;
  browser retry lifecycle 1/1; migration groups 5/5 through 0019. Final combined
  Node 22 checks passed: typecheck, build, 136 unit/API tests, 17 browser tests with
  1 optional Stripe skip. Build retains the existing large-client-bundle warning.
  The browser request-ID test intercepts booking responses (no package spent);
  real balance/retry invariants are verified separately against isolated MySQL.

## Verified code baseline, not proof of production readiness

| Journey | Implemented | Missing evidence or defects |
| --- | --- | --- |
| Discover → book | Public services, server-authoritative pricing, Central-time availability, overlap guard, Zelle default and optional Stripe; atomic package debit+booking with exact retry recovery | External notifications/calendar/refunds lack durable recovery after a crash |
| Intake/waivers | Validated atomic new submissions, retry receipts and transactionally linked confirmation | Historical invalid submissions retain prior treatment pending owner decision |
| Customer portal | Magic-link/Google login, own sessions, reschedule/cancel, forms, profile/packages/balances | Customer moves now enforce booking policy atomically; provider recovery remains postcommit |
| Admin | CRM, inbox, schedule, forms, invoices, settings, shop/marketing/analytics guarded by admin procedures | End-to-end owner workflow coverage and money/balance reconciliation |
| Payments | Zelle at visit; Stripe checkout/webhooks/refund/card plumbing | Zelle shop returns instructions without saved order; manual package fulfillment undecided; live/test-provider verification absent |
| Communications | Twilio signature checks, Resend/Gmail sends, calendar sync and AI review modes | Gmail connect/push security and watch lifecycle incomplete; actual provider readiness unverified |

## Prioritized execution plan

| Priority / package | Acceptance criteria | Dependency / owner |
| --- | --- | --- |
| P0 foundations (this branch) | Fresh install + repeat + additive upgrade + legacy refusal; preserved balances; truthful test results; no forced startup sync | Engineering; production cutover is separate |
| Intake transaction integrity (delivered) | Validated answers, one row per token/form, exact retry recovery, rollback and atomic confirmation; historical records untouched | Owner still decides historical completion treatment |
| Package balance integrity (delivered) | Atomic debit+booking; exact authenticated retry; cancellation return once; reactivation re-debits with conflict guard; missing intake link recovered | Owner service eligibility and completed/no-show correction policy still pending |
| P1 durable effects | Persist work for calendar, messages and refunds with idempotent retry/reconciliation; crash after booking/cancel commit must not lose required effects | Engineering; mock providers first |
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

## Durable completion checklist

- [x] Reproducible fresh database plus data-preserving additive upgrade tests.
- [x] Startup fails on schema drift; no forced sync/automatic legacy rename.
- [x] Browser regressions report real results; local customer/admin smoke paths pass.
- [x] Zelle/package confirmation gating and authenticated package ownership.
- [x] New intake validation and synthetic booking→forms→confirmed journey.
- [x] Atomic/idempotent intake submission and confirmation; invalid new forms rejected.
- [ ] Owner decision on historical intake completion (records not changed).
- [x] Transactional package booking/cancellation and durable request-ID retry conservation,
  including delayed retries after cancellation, reschedule and completion.
- [ ] Owner service eligibility and completed/no-show correction policy acceptance.
- [ ] Durable postcommit effects for notification/calendar/refund recovery.
- [x] Customer reschedule availability parity, including concurrent conflict tests.
- [ ] Gmail OAuth/push hardening and watch lifecycle before connection.
- [ ] Zelle shop/package fulfillment decision and implementation.
- [ ] Authorized provider test-mode checks and owner customer/admin walkthrough.
- [ ] Live-target/schema/journal verification, restore rehearsal and deployment approval.

Next actionable package: durable future-effect intents, first for appointment calendar
synchronization and notifications with a mocked worker. Insert unique intents in the
same domain transaction; add appointment revisions, bounded leases, retry state and
provider receipts. Suppress obsolete revisions. Split confirmation preparation from
channel delivery before enabling retries: the existing whole confirmation function
can create intake tokens/checkouts. Do not automatically replay historical effects.
Provider calls remain disabled during this package; no live integration approval implied.

Recovery acceptance: injected crashes before/after commit and provider acceptance,
concurrent workers, expired leases, partial channel success, cancellation/move
supersession, unavailable providers. Use deterministic Calendar event IDs, Stripe
idempotency keys plus persisted refund receipts and verified Resend idempotency
semantics. Interrupted Twilio/Gmail/owner notification dispatch without verified
provider deduplication must become uncertain, not blindly resent. Cancellation
counters also need transactional conservation. Gmail OAuth/push hardening remains
an independent next package before any owner-authorized connection.

## Decisions and risks

1. Owner: finish target/deadline and requirements not recovered from available Granola history.
2. Owner: Zelle shop/package workflow, service eligibility, cancellation policy,
   required intake/signature policy and initial communication channels.
3. Keep AI in review mode and promotional reminders off pending owner acceptance.
4. Actual Railway deployment branch, schema, journal, backups and provider readiness
   are unverified. Legacy purchase data must be mapped/reconciled before cutover;
   archiving a table alone does not restore customer entitlements in the new portal.
5. Existing intake rows were not rewritten and retain prior completion semantics.
   New writes are validated and transactional. Package cancellations recorded before
   return markers cannot safely reactivate without reconciliation. Completed/no-show
   package cancellation corrections require owner policy rather than guessing a credit.
   Calendar/messages/refunds are postcommit effects: a process crash can omit them;
   retries suppress duplication but durable recovery is still needed. New committed
   package requests now retain identity across cancellation/reschedule/completion.
   Pre-commit failures leave no booking/receipt, and historical bookings have no
   request IDs; neither case is silently backfilled.
6. Existing claims of “keys only” or test counts are not launch criteria. Unresolved
   authorization/intake/Gmail issues prevent a live-readiness claim.

## Restart on another machine

1. Fetch and check out this branch; use Node 22 and pnpm 10.4.1 from package.json.
2. `pnpm install --frozen-lockfile`.
3. Start disposable local MySQL 8.4, e.g. port 3307 with a synthetic QA database.
   Set DATABASE_URL only to that local database, JWT_SECRET to a local test value,
   MESSAGING_MOCK=on; leave all real provider credentials absent.
4. `pnpm db:migrate`, `pnpm db:seed:qa`; seed prints synthetic login links.
5. `pnpm check`, `pnpm test`, `pnpm test:migrations`,
   `pnpm test:intake:transactions`, `pnpm test:packages:transactions`,
   `pnpm test:reschedule:transactions`, `pnpm build`.
   Transaction suites also create and retain their own localhost-only synthetic DBs.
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
