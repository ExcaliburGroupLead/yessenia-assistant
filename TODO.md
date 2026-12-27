# Delivery baseline and development handoff

## Website launch review · draft #61 · 2026-12-27

Start from `e0407a0` on `codex/yessenia-trial-invoice-safety`, based on the
running studio trial `7cd3672`. Recheck the 45 [Foundations](docs/FOUNDATIONS.md)
items against the actual public build, alongside [v1 activation](RELEASE.md).
Compare the hosted public paths with the local trial, address visitor-facing
gaps and test with synthetic data only. Keep separate evidence for website
readiness, full booking, and the retained inbox in #59. The full app also
needs the safeguards in #62 before activation.

Railway reports a healthy pinned trial and rollback available. The only
listed original database backup expired Dec 14. No real-data restore,
owner acceptance, receiving line, delivery, paid service or cutover verified.
Do not promote a trial to full booking or send anything on this evidence.
The first trial browser run timed out at customer sign-in. With the local
Google 302 intercepted before any redirect, the disposable harness passed
all 22 groups in a scratch copy. The harness now checks the provider URL,
scope and callback locally while preserving the browser state cookie.
Rerun the committed version after the booking changes. The saved Dec 13–16
Messages review and the 21 requests in the owner walkthrough are in scope.
No newer iMessage source was available here. Next check consent, forms,
service prices, package credits, invoices and visitor contact reliability.

Add the booking regression cases from #62 through `25a5037` and test a
separate fresh waitlist attempt after STOP. Confirm the baseline first,
then adapt its booking and browser protections here. Do not import changes
that send additional notices. Keep the retained inbox and Stripe separate.

At `43d5873` three intake cases failed. A new anonymous booking and a
fresh waitlist attempt each cleared a recorded STOP on disposable MySQL.
Adapted #62 through `25a5037` for origin checks, human-only routing, and
private form links. No extra delivery paths. Only new profiles take text
preferences from public forms. Existing clients manage them in Account.
The focused 32 tests and booking SQL suite passed. The waitlist harness
correctly received 403 with a mismatched origin during route replay. Set
its trusted URL to the synthetic TLS listener. Rerun with a fresh build.

The user selected 24 elapsed hours for both cancellation notice and
automatic card-refund eligibility. Keep manual deletion requests pending
owner review. Three focused failures and the 30-hour SQL regression
preceded the shared decision in Account, server, transaction and held events.
12 policy/messaging tests, 19 outbox checks, 7 frozen-clock browser cases
and typecheck passed. Includes the exact cutoff, daylight-saving changes,
failed/missing mock references and concurrent retries. Waitlist retry passed
on the corrected local origin. No historical changes or live refunds.
The 34 practice browser tests and the separate owner intake rehearsal passed,
along with 17 database suites, the 38-table restore and legacy recovery drill.
Matched the saved Messages capture and original 21-item list. Preserve the
existing photos, approved palette and private owner-only Zelle details.

Trial changes give visitors the existing studio inbox beside the text line,
include targeted area limits, keep contact usable without the catalog, link
to manual deletion and correct heading, navigation and opt-in copy. Tested
535 unit/API cases, both builds, 23 trial groups, delayed and failed images
and 36 local axe page/width combinations. Fixed a duplicate test variable
caught by lint. Lint passed with 57 warnings, typecheck passed. Registry
retry passed at high severity with 20 moderate and 3 low findings.
Fee amount remains pending owner review. Leave the percentage out of new
drafts and check existing waivers before release. No old waivers changed.

The user expects a bot to handle inbound booking requests automatically,
with routine appointments summarized in an evening brief for tomorrow and
the week. Email delivery, incoming SMS and the original database remain
unverified. Next address the full app processing and summary, retain
trial isolation and repair older browser selectors that matched multiple
appointments and stale payment wording. Do not activate providers.

Evening delivery replaces the morning summary and individual owner alerts
on routine booking. Default to 7 PM Central, with a restart window until
9 PM. Display the live preview in full-app Overview. Send one summary
with counts and times, no names, via configured owner SMS or private push.
Separate failures and exceptional handoffs remain visible. One mock
receipt in six simultaneous attempts, with no repeat one hour later.
Time, hold and owner checks passed (15). Corrected the scheduler event
and preserved the prior export after the broader tests caught an import
failure. Typecheck passed. Four stale appointment and intake assertions
failed in the 27-case run. Targeted retries now pass all four, including
lost-response recovery and form completion. Next verify the Gmail monitor,
agent booking against the exact service and time, and the full rerun.

Gmail polling is opt-in for the full app. Use a designated studio mailbox,
verified OAuth, server automation and the owner start control to establish
a future-only baseline. No history import or replacement after cursor loss.
Filter metadata before downloading booking bodies. 64 focused tests,
Gmail SQL, test:assistant and typecheck passed. This session did not connect
an account or send a message. The private branch tracks progress because
the PR description edit was declined. Next test an actual booking via
synthetic incoming mail, SMS and a repeated delivery.

Automatic scheduling now books explicit service, duration and Houston time
against current availability. Directly check SMS signatures and recipients
before recording a receipt and inbound message together. A second,
additive migration in drizzle/full is required for SMS. The pinned shared
journal stays unchanged. No install on a live service. Synthetic signed
SMS and Gmail each booked the correct visit with a customer confirmation
and no owner approval. Replays, alternatives, missing details, STOP, wrong
destination and wrong signed URL were exercised. Migration suite passed.
Fixed the proposed time type and an absent-service type in the trial
example. Next rerun everything after updating the lockfile.

Lockfile update within existing dependency ranges reduced the audit from
20 moderate and 3 low to 4 moderate and 2 low. Frozen install, lint
(56 warnings), typecheck, 553 tests, full and trial builds, 23 trial groups,
the 36-page accessibility sample, 4 private review cases, restart guards
and isolated legacy upgrade passed. A repeated customer browser test still
expected an individual booking alert. Update it to check the new brief,
the Central date crossing and absence of an immediate owner ping. Next
verify the browser rerun and final checklist.

Both updated booking cases, 14 related customer cases and 16 Central-time
cases passed. The timezone suite blocks port 3017 by design and passed
on its required port 3000. CI passed at `780705e`. The assistant rehearsal
revealed two confirmations for a client set to both channels. Restrict
direct bookings to one confirmation, preserve channel preferences and
point changes to Account. Do not pick between duplicate client emails.
After renaming a duplicate test binding, SQL showed one email for the
email request and one text for the SMS. Next close Calendar privacy and sync gaps.

Google Calendar no longer starts from Gmail credentials alone. Sync is
off until a dedicated destination is verified and pinned. Public, owner
and direct message bookings share private Busy blocks. Move the original
event in place. Block destination changes while active. Save uncertain
updates for Overview and count them separately in the evening brief.
Routine reschedules also use the brief. Time-sensitive cancellations
retain the existing alert with names and service details removed.

Five synthetic Calendar cases exposed identifying text in change notices.
Updated the notices and reran 92 focused cases successfully. Mock-only
Calendar isolation, strict typecheck and lint passed. The assistant SQL
case now verifies changes, sync failures, dual-channel preferences and
delivery counts. Account moves, rescheduling, waitlist, public booking,
owner, outbox and Gmail SQL checks passed. No Google permissions or
host settings changed. 557 tests passed. Next finish both builds and the activation checklist.

## Waitlist response loss · draft #61

The full booking app at `239a4e2` on `codex/yessenia-trial-invoice-safety`
duplicated a signup if the reply was lost. Test `2d48a10` reproduced it
before application changes. After selecting a 60-minute service on a
30-minute day, Chromium intercepted a successful batched POST, checked
for the committed row on another MySQL connection, then dropped only the
reply. Clicking Join again left the following totals.

| Step | DB rows | Owner Waitlist | Linked Account | Recorded owner calls |
| --- | ---: | ---: | ---: | ---: |
| Original retry for Jan 1, 2027 | 2 | 2 | 2 | 2 |
| Original plus Jan 2 | 3 | 3 | 3 | 3 |
| Fixed retry for Jan 1 | 1 | 1 | 1 | 1 |
| Fixed plus Jan 2 | 2 | 2 | 2 | 2 |

Fix `717d6d2` keeps an unacknowledged attempt in memory, using only an
opaque ID and scoped fingerprint in session storage for reload. Without
storage, a reload cannot guarantee the same identity. Unkeyed legacy
submissions still stand alone. The server commits the ID and validated
form digest alongside the client, consent and entry. Only the winning
commit attempts an owner notice. No delivery guarantee or automatic
retry if a process stops between commit and notification.

**Reproduce locally** with Node 22.24.0, pnpm 10.4.1, local Docker with
`mysql:9` preloaded, OpenSSL and Chromium. From a clean shell without
provider or DB variables, run `pnpm build` then
`PLAYWRIGHT_CHROMIUM_PATH=/path/to/chromium pnpm test:waitlist:retry`.
The HTTPS harness uses real tRPC, synthetic signed sessions, tmpfs MySQL
and a recording fetch adapter. The second customer sees zero requests.
Six concurrent copies created one new client, row and notice attempt.
An intentional identical submission with a new ID succeeded. Eight
mismatches returned 409. Replay preserved cancellation and a later
opt-out. A forced insert error rolled back the client and receipt.
Retry after rollback committed once, even with a 503 from the adapter.

**Review before any full booking release.** Use the full application's
`pnpm db:migrate` on a disposable copy. It now also applies
`drizzle/full` under `__drizzle_full_migrations`. The shared journal
remains pinned for studio builds. The migration and its repeat preserved
the historical waitlist row without inferring a receipt. No live changes.
The separate local trial still showed Request a session at /book. Guest
and owner POSTs to waitlist.join returned 404.

Both builds, typecheck, lint (57 warnings), 525 unit tests in 56 files,
the migration and active, closeout and availability suites, the retry
harness, and 22 trial checks passed. The trial used simulated providers.
[Fix CI](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51877280652)
passed. See draft #61 for the final review SHA and CI. The database and
browser checks run separately from Actions. Next review this batch only.

## Homepage delivery check · draft #61

On `codex/yessenia-trial-invoice-safety` at `59255b5`, measure cold
mobile and desktop requests, LCP and navigation with photos pending in
the local trial build. The three .jpg paths contain PNG files identical
to `cf3c1c9`. Compare responsive encodings only if warranted. Preserve the
originals, crops, styling, copy and destinations. No release, hosted
resource changes, provider calls or additional package testing.

[Homepage results and reproduction](docs/HOMEPAGE_PERFORMANCE.md) cover
six cold loads per profile per build. The Perform image was LCP in all
24 runs. The candidate at `1721f38` reduced median LCP from 7,486 to
2,022 ms on the phone profile and 2,632 to 940 ms on desktop. Each load
requested three photos. Clicks with all images pending and forced WebP
failure controls passed. The original blobs still match July. These are
local browser results. No hosted measurement or release took place.
Review the separate photo commit and the head CI results on #61.

## Owner package session check · draft #61

At `3fa475a` on `codex/yessenia-trial-invoice-safety`, extend the disposable
HTTPS trial after the two covered bookings. Move one future visit, cancel
it, replay the cancellation and schedule a replacement. Verify the owner
profile and linked My visits after reload at each step, with an unrelated
customer control and the single paid package invoice intact. Check for
unexpected payment, refund and notice effects. No live records, provider
activity, policy changes or deployment.

The test exercises the Calendar buttons for the specific appointment,
accepts its confirmation, then replays the authenticated cancellation.
It compares the returned-session marker, held observations, package
invoice and both reloaded views. A matching but unlinked account remains
a control before the later invoice isolation fixture links it. Reproduce
with `pnpm build:trial` and `pnpm test:trial` using local Chromium, the
cached mysql:9 image and no provider credentials.

The build, focused lint, formatting and 21 disposable HTTPS browser and
database checks passed with the test at `85b85a6`. Both views showed
2 → 1 → 0 after scheduling. Moving the second $0 visit to a different
day at 2 pm Central left zero available. Cancelling that future visit
restored one session. The identical retry preserved one and the same
return marker. A new covered booking used it once and left zero. My
visits shows zero as no active packages with sessions remaining. The
other visit and unlinked account were unchanged. The original $100
package invoice was the sole invoice through the replacement. No new
payment, refund review or notification was recorded. The outbox held
record-only observations with zero attempts. No product defect surfaced
in this case. This check covers the tested owner flow only and makes
no general promise about cancellations. See the draft for final CI.

## Trial invoice review · standalone integration

Branch `codex/yessenia-trial-invoice-safety` targets the pinned live trial
`7cd3672`. #56 and #57 are preserved as their original commits through
`a9d0441`. Carry the manual numbering fix from #52, then the per-visit
guard, shared numbering and disabled notification checks from #53. The
trial has no post-visit balance route. Exercise that service separately
on synthetic records and keep it outside the trial entry points. Retain
signed receipt handling, existing roles and package accounting. Test
against disposable local MySQL and provider stubs. No release, schema,
provider, spend or inbound SMS changes. Do not merge the older drafts.

Applied the #52 server diff from `b13e3b4` onto identical source and
its two-owner HTTPS regression onto #57. This excludes the unrelated
#52 rehearsal and sender scripts. The three server files match the
verified #52 implementation byte for byte at d43dae4. The next change
extracts the shared writer in server/db.ts for #53's separate safeguards.
No trial checkout, webhook or appointment invokes the balance service.
The service needs an explicit notice adapter and refuses trial/review.

The pinned install, trial bundle and HTTPS Chromium run passed with
two owners, separate linked customers and stubbed providers. One signed
sandbox receipt remained after overlapping events and a restart retry,
with no invoice changes or notices. The ten targeted unit tests and
standalone disposable balance fixture also passed. Eight parallel calls
created one $95 invoice and the two distinct visits plus a manual draft
got INV-10000 through INV-10002.

[Draft #61](https://github.com/ExcaliburGroupLead/yessenia-assistant/pull/61)
is the consolidated review against the pinned trial. The application
revision b85ed09 passed [CI](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51506340556),
522 tests in 55 files, typecheck, both builds and the high-severity audit
gate (20 moderate, 3 low findings and 57 lint warnings remain). The
combined test:trial passed in isolation after a startup check timed out
under concurrent builds. Docker's npm step needed the Cloud CA. Stopped
the image build for VFS disk pressure. A network-disabled, unprivileged
Node 22.24.0 container with the frozen dependencies built identical
trial files and rejected missing opt-in. A fresh online image remains
unverified.

The final test-only follow-up checks customer credit visibility after
each Calendar scheduling retry and the one-year total after replaying a
manual receipt. Credits here are consumed on booking with the purchased
package. The separate completed-visit fixture exercises balance rules.
See #61 for exact final head checks and restart instructions. Review
the limited diff against 7cd3672. Do not deploy the old #52 or #53
bases. Any payment integration, SMS reception and #59 hosting decisions
remain separate. No production approval or migration is part of #61.

## Trial footer navigation · stacked on draft #56

Start `codex/yessenia-trial-footer` at #56 head `6651d48`. The trial
Services footer offers Education only. Restore Contact, Privacy and
Terms on the public trial footer while keeping Education and existing
destinations intact. Keep admin navigation, policy text, the contact
patch, providers, and other build modes unchanged. Exercise the four
links through signed-out narrow and desktop layouts, then verify role
isolation with local synthetic accounts. No release or sends.
On #56 the signed-out Services footer was missing all three links at
375 and 1366 px. Added the trial mode to the existing public-only link
condition and retained the Education condition. The trial build and
focused lint passed. A local Chromium check using Home → Explore Services
and each footer link passed all four mobile taps and four desktop clicks
without any write requests. Both contact blocks and the exact unsent
deletion link passed. The new `pnpm test:trial` regression uses the
disposable HTTPS and MySQL rehearsal. It passed on the built trial,
including all four links at each width, common sign-in with simulated
Google roles, signed-out and customer denial, all six Settings tabs,
AI limits, package credit retries and dated receipts. The setup build
and trial server bundle matched #56 byte for byte.
[Application CI](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51342677949)
passed on `b531a84`. Review [draft #57](https://github.com/ExcaliburGroupLead/yessenia-assistant/pull/57)
above #56. Retest through Home → Explore Services → footer on any
subsequently approved release. No live sign-in, deployment or provider
testing was performed.

## Model draft rehearsal · draft #52

Starting at `b550faa` on `codex/yessenia-delivery-foundations`, check
whether the existing provider can draft one synthetic service and hours
reply. Keep the deployed trial and its template intact. No deployment,
credential changes, client data, delivery or billing changes. Exercise
the owner boundary, pause, strict prompt inputs and a finite cost cap.
The isolated provider check verified one real synthetic OpenAI
response with the required 30-minute service, $50 price and Monday
9 AM to 6 PM Central hours. This check ran independently of the website.
The hosted tab at `c02e609` still uses only a template.

Added a separate owner-initiated test on the branch. A locked studio
row and content-free audit markers cap usage at three attempts for this
trial. The model receives no editable text. No customer messages, model
output or edits are stored by the app. The ordinary agent stays outside
this flow. Local tests use a stub in place of OpenAI. Trial build, 12
focused tests, lint (existing warnings), TypeScript and synthetic shell
argument checks passed. The first browser run found two status messages
in the agent panel. Scoped the saved-mode assertion. The second run
checked the post-restart counter before restarting. Moved that check
to the actual restart and asserted three calls before it and zero new
calls after it. Also exercised Paused with every prerequisite satisfied.

**Ready for review, not deployed.** [CI for the application at
`ac5de5f`](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51153071699)
passed. The follow-up changes only this receipt and the browser test.
Both `test:trial` and `test:dashboard` passed in Chromium with disposable
MySQL. The owner edited and discarded a stub reply using the updated $51
price and Monday 8:30 AM opening. One rejected provider request counted
and only one of three simultaneous final requests succeeded. Paused,
other accounts, page loads and malformed requests made zero calls.
Package, dated payment and duplicate receipt checks passed. The isolated
real-provider test used the same model adapter. The integrated hosted
owner flow still requires a separately approved site-only rollout.
See the [proposed owner test](RUNBOOK.md#proposed-owner-model-draft-test)
for the release gate and rollback.

## Deployed owner AI Agent and Settings retest · c02e609 · draft #52

Started from `3f8e38f` on `codex/yessenia-delivery-foundations` and
reproduced the disabled tab in Chromium. Railway now pins only the site
to `c02e609`. The existing trial and sandbox receipt setup both verified
on startup. No reset, provider changes or contact patch. The previous
site revision `7130dec` retains the same trial profile for rollback.

Use the [owner transaction retest](RUNBOOK.md#owner-transaction-retest).
From Home sign in with the authorized business Google account. In Settings
open AI Agent, choose Draft for review, save if changed, and preview,
edit and discard the sample. Verify Paused survives reload. Draft edits
are local. The preview uses the existing built-in template and saved
prices without touching the inbox, an AI provider or outbound queues.
The ordinary agent can choose Auto even in handoff mode. Resolve that
separate behavior before enabling real delivery.

- Typecheck, 21 focused tests, both builds, `test:trial`, `test:dashboard`
  and [application CI](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51150452237)
  passed. Disposable MySQL and mocked Google accounts covered owner and
  customer isolation, all six tabs at 375px, saved Business, Hours,
  Services, agent pause and review, server refusal while paused, package
  sale and deductions, backdated payment and duplicate sandbox receipts.
- All three Railway checks verified. Hosted Chromium saw the text banner,
  shared Google login, signed-out redirects and both service groups.
  Signed-out draft, message and checkout requests returned 403. The served
  JavaScript matched the synthetic owner browser build byte for byte.
  Next verify the walkthrough under the owner's personal Google session.
  No hosted owner identity was used in these checks.

## Previous owner retest · 7130dec

The previous site pinned `7130dec`, following `cc26003`. The latter
created a fresh schema beside the original on the same MySQL service.
The receipt release verified the existing trial before adding its own
sandbox tables and Stripe test endpoint. No original schema migration,
journal repair or deletion. Keep the named rollback settings in the runbook.

GitHub CI and all five Railway checks passed. The hosted browser reached
Google sign-in from Home and verified the text link, three photos and two
service groups. Signed-out checks confirmed the OAuth redirect and denied
access to protected pages, visits and previews. Google returned the exact
calendar ID and an edit-capable role on a read-only metadata request.
Stripe confirmed the sandbox destination and one $1 intent across retries.
One signed delivery returned HTTP 204 and recorded one trial receipt.
The earlier independent $1 test preceded webhook installation and did not
post a receipt. Neither exercise changed client invoices or charged real money.

Personal Google sign-in and the hosted interactive Checkout return still
need owner testing. Package, dated receipt and four message previews passed
locally with mocked identities. An isolated Calendar exercise with a stub
created, moved and removed a busy block exactly once each on repeated actions.
Sixty calendar and reminder tests passed. Next, use a designated test calendar,
a controlled recipient and a verified sender to check actual delivery.
Do not assume the working studio calendar or a public email is a test target.
The test site does not activate online client payments or automated sending.

## Owner transaction tests · draft #52

Starting at `b19f622` on `codex/yessenia-delivery-foundations`. Railway
reports setup release `13550f2`. The test reset is authorized. Use a
fresh schema in the same MySQL service to preserve the old setup and its
rollback. Keep one public Google login, owner Settings and customer isolation.
Exercise owner sale, two bookings, receipt dates and integration readiness
with synthetic data. Never charge a card, send customer messages or write
to the studio calendar during these tests. Credential names alone cannot
confirm working integrations.

`pnpm build:trial`, `pnpm check` and `pnpm test:trial` passed. A fresh
sibling schema on local MySQL preserved the full old synthetic snapshot.
Chromium clicked Sign In from Home. Mock Google routed owner to Business,
customer to My visits. Denied customer and signed-out writes. Recorded
one invoice and sale after replay, redeemed two credits through Calendar
including retries and verified the dated receipt after a second prepare
and restart. No provider activity. The ordinary public site still uses
setup at the time of that check.

Follow-up to `6ecc6cb` adds owner-only Integrations and the
[step-by-step transaction retest](RUNBOOK.md#owner-transaction-retest).
First schema creation checks calendar free/busy, business number capability
and Stripe test access with status codes only. Neither restart nor repeat
preparation makes that check. Recheck on demand from Integrations. The
four message previews use an upcoming test visit. No recipient is used.
The standalone $1 sandbox check is independent from studio invoices.
The production payment and outbound workers stay disconnected.

Passed trial build, typecheck, lint (59 warnings), six focused provider
and transport tests, five Stripe harness contract tests and one separate
Playwright fixture checkout. Its signed synthetic webhook persisted the
deposit across reload and replay. This is not evidence of provider delivery.
The final MySQL/Chromium trial also passed, including all four previews,
blocked checkout without test credentials and no repeated probe. Verify the
hosted health, Studio testing notice, real account roles, sender and test
credentials separately. Calendar writes require a private test destination.
Delivery tests require controlled recipients. No changes to the contact PR.


Hosted checkpoint `cc26003` succeeded. Public Railway browser and access
checks passed, including clicking the shared sign-in link and denial of
signed-out studio and Account access. The first preparation confirmed Calendar
read access, SMS capability, Stripe test access and a missing email sender.
A $1 test-mode Stripe PaymentIntent succeeded and returned the same ID on retry.
The sandbox destination check failed with no matching endpoint. Next, add
a dedicated test receipt, check a signed event and retries, and keep all
invoice, customer and real payment data separate. No normal-calendar writes.

The sandbox receipt candidate passed `pnpm build:trial`, typecheck, lint
(58 warnings), eight focused tests and `pnpm test:trial`. The first browser
run exposed a case-sensitive Authorization header comparison in the Stripe
fixture. With that fixed, the real HTTPS route rejected a bad signature,
live event and incorrect total, ignored unrelated events and recorded one
receipt across three concurrent notifications. The owner saw the count
and test Checkout action. The endpoint registration and event provider
were stubbed. Confirm the test destination and a real sandbox notification
separately after release. See the [rollback steps](RUNBOOK.md#release-and-recovery-for-this-test).

## Owner walkthrough for setup release 13550f2 · draft #52

Started at `13550f2` on `codex/yessenia-delivery-foundations`. The public
site has editable private studio settings and a read-only schedule. Its
[owner walkthrough](RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
now separates business Google sign-in and the package session count from
disposable sales, redemption and receipt demos. No live change.

[Two proposed labels](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/c5105da934ff5ddbf4d62204a0f2ca306363fb78)
are isolated on `codex/yessenia-setup-wording`. The old setup build failed
the new hint assertion. The proposal passed the setup and dashboard
rehearsals with local MySQL, Chromium and mocked Google roles, plus lint
(existing warnings), typecheck and all three builds. The setup rehearsal
confirmed six requested writes only, private policy persistence, the
session count after restart, unchanged signed-out menu and Terms, customer
isolation and no jobs or providers. Both original labels passed in ordinary
development mode. No personal sign-in was attempted.

The two full-app package demos timed out waiting for Add package. Changing
only the URL fragment left Business selected after owner sign-in. At
`ae0766c` both tests check Business and click Packages. A separate direct
link from the client profile remains covered. No app navigation changed.

On fresh local MySQL with messaging mocked and automation off, all three
[walkthrough checks](RUNBOOK.md#sales-credits-and-receipts--disposable-demo-only)
passed in Chromium with no skips. The same sale request returned one
purchase and paid invoice. A separate two-session purchase went from two
credits to one via Calendar, stayed at one on retry and reached zero via
Account. A December 2024 invoice kept its issue date and a January 2025
payment after reload on a Tokyo device. CI passed at `ae0766c`. Checked
the rendered walkthrough links and confirmed the command lists three tests.

Next, review the two labels independently of the contact-only draft #55.
The proposed wording is absent from the deployed setup release. Keep
all sales, deductions and receipt rehearsals on disposable data.

## Editable studio setup on the existing database · draft #52

Starting at `274e8d7` on `codex/yessenia-delivery-foundations`. Check whether
the observed 0017 layout supports Google owner login directly to Business,
package setup and the public site's existing schedule and Account boundaries.
Rehearse an independent schema-pinned startup on disposable MySQL. No
migration, ledger edits, seed, jobs, outbound automation or payment changes.
The unreconciled history still blocks the separate migration-based profile.
[Setup-only release](docs/STUDIO_DASHBOARD.md#owner-settings-on-the-original-layout)
is separate from the held migration profile. Frozen-lockfile setup build,
typecheck, 500 tests, lint (existing warnings) and the two MySQL / Chromium
rehearsals passed. The setup test saved Business and a two-session package,
restarted, changed the count, added a service and saved hours. Six requested
writes, no journal, credit, customer, provider or background changes. Mocked
Google roles passed. The local Docker build could not resolve the npm registry.
Node 22.24 in the offline container refused unconfigured startup correctly.
Pending hosted build, live HTTPS checks and the owner's own sign-in.

## Studio read-only verification · draft #52

Started from `3c54e28` on `codex/yessenia-delivery-foundations`. Verified
the original MySQL service and the existing successful public deployment
at `83fee0d`. The approved script stopped in the driver phase before a
database connection. The packaged mysql2 comparison passed locally but
exceeded Railway's 64,000-character script limit even after sizing. No
replacement verifier was created. The experiment is retired and the
original reviewed report is unchanged. No integrity result, migration,
provider call, release exception or deploy.

All 22 disposable checks passed after the local MySQL container became
ready. The Node standard-input exercise from an app checkout matched the
expected synthetic aggregate and rejected missing, fallback-only, local
and review targets. Real shell access and database integrity remain
unverified.

Next use the [operator handoff](docs/STUDIO_DASHBOARD.md#one-read-only-integrity-comparison-pending-authorization)
only with separate authorization for one read-only run in the existing
public app container. There is no authenticated Railway CLI session on
this task. Do not repeat the script verifier. The older notes below
describe prior stages.

## Historical evidence handoff · draft #52

Resume from `7ed517d` on `codex/yessenia-delivery-foundations`. The scoped
failed-deploy logs contain the whole ordered ledger digest and both index
lists. They omit the second entry's individual fingerprint and application
integrity checks. No completed database verifier is available. The existing
public release is unchanged. Prepare the narrow read-only handoff locally,
use a synthetic digest and disposable MySQL for tests and keep the normal
report metadata-only. No hosted check, access request, production exception,
schema work, journal edit or deployment.

The [scoped comparison](docs/STUDIO_DASHBOARD.md#one-read-only-integrity-comparison-pending-authorization)
is prepared. Disposable MySQL 9 passed `node scripts/test-studio-release.mjs`
including exact aggregate output, rollback, 6 review cases, rejection of
a lookalike ledger and changed defaults before application reads, and the
12 canonical histories. Node 22 also refused missing, fallback-only, local
and synthetic review URLs. The normal report remains metadata-only.
No hosted read of MySQL or Railway verifier execution. The next step
needs one scoped approval or an authorized operator session. No launch
gate or app code changed. A matching digest alone cannot identify the SQL.

The first check on `f017ab3` passed all 500 tests, lint, typecheck and
build but failed the high-severity audit on GHSA-wp8c-jm64-5g84. The
lockfile-only follow-up updates both compatible HTML parser paths under
Streamdown to parse5 8.1.1. Frozen installation, identical bundled rendering
of sample Markdown, inline HTML and link handling, and the high-severity
audit passed locally. 19 moderate and 3 low advisories remain. Check the
latest PR verification separately. No direct dependency or runtime settings
changed.

## Historical dashboard rehearsal · draft #52

Start from `e6c37f0` on `codex/yessenia-delivery-foundations`. The newer
operator-provided pre-deploy check stopped before migration. The reported
schema matches through 0017 apart from definition order in appointments
and business settings. Both journal comparisons returned 0000, an
unrecognized entry, then 0001–0014. All precede 0018. The earlier
16-row assumption and request for another schema report are superseded.

Reconstruct this evidence with disposable local MySQL, check the data
effects of 0015–0017 and exercise only the later additive changes with
preservation checks. No release exception, hosted action, ledger repair,
provider contact or retry. The last verified public app was `83fee0d`.
The dashboard is held. The MySQL 9 exercise in
`node scripts/test-studio-release.mjs` passed all 12 canonical starts,
the populated 0014 control, the reported history reconstruction and
negative controls. The scratch-only independent journal applied 0018–0027
once and preserved all existing fields and counts in 29 tables. The real
startup and release checks still rejected the reconstructed history.
Lint passed with existing warnings. The dashboard build and separate
canonical HTTPS browser control passed, including mocked Google sign-in,
owner Settings save, two-session package, 16 dashboard routes, customer
isolation, offline credits and no provider or scheduler activity.

Next follow the [historical hold](docs/STUDIO_DASHBOARD.md#historical-database-hold).
Pin the private ledger digest from the existing operator diagnostic, review
the unknown provenance and in-boundary data invariants, then review a
separate proposal for both gates before any activation. The prior indices alone do not include the digest. The newer handoff above supersedes this evidence request. No hosted action was taken, no
placeholder belongs in a release and no historical SQL should be replayed.

## Deployable studio profile on draft #52

Operator confirmed the original website MySQL including imports is test
data. No backup purchase. Keep `83fee0d` as rollback. The separate
packaging branch was rejected before staging and will not be deployed.
Use only `codex/yessenia-delivery-foundations` and the
[opt-in dashboard profile](docs/STUDIO_DASHBOARD.md). Preserve the public
website, approved Google roles and provider holds from `342f270`. Keep
the retired database out of scope. Pin source and check settings before
any deployment. The regular server and migration commands must refuse
this profile even if the wrong Railway config is picked up.

The separate pre-deploy process checks the original service and private
DB identity, takes a lock, validates the complete schema and journal
before any DDL, and applies only missing additive steps 0017–0027. All
12 synthetic prefixes 17–28 passed on disposable MySQL 9, with unchanged
row counts, balance preservation and repeat runs. Bad hashes, partial
DDL and review markers stopped. Both builds passed. The normal server
and migrator exited with status 1 under the dashboard mode, as required.
The dashboard server bundle digest matches the earlier tested image. The
offline container rejected missing opt-in and wrong service configuration.
HTTPS rehearsal and CI passed. Railway built the exact `31c49ed` app.
Pre-deploy rejected the original schema before DDL. Of 16 journal rows,
only the first forms an exact ordered prefix. Three tables differ from
the 17-row baseline and there are three additional tables. The prior
public deployment stayed successful. No data changes or traffic switch.
The extended diagnostic compares against 0017 per definition and
reports only known schema differences, journal fingerprint and matching
migration indices. In synthetic MySQL an order-only difference with the
wrong history was identified and stayed blocked. The later comparison
above supersedes that initial result. Do not mark past steps as applied.

## Public site with editable administration · draft #52

Start from `00cb3f1` on `codex/yessenia-delivery-foundations`. Prepare a
separate dashboard release with the public menu, Google sign-in, owner
Settings, isolated customer Accounts and no automatic jobs, seed, migrations,
booking, payments or provider integrations. Verify with synthetic MySQL and
mocked OAuth. Preserve existing launchers. Target dataset provenance is
unconfirmed. No hosted schema, billing or deployment changes.

The standalone [calendar checks](RUNBOOK.md#separate-calendar-checks) passed
with a mock only. Busy, empty and unavailable stayed distinct across DST.
Repeating create, move and cancel produced one write per action and no
attendees. No authorized app shell or dedicated test calendar was available.
The separate dashboard build passed a local Chromium and HTTPS reverse
proxy rehearsal. An early test caught a redirect loop caused by rechecking a
claim already validated by the session verifier. Corrected it to use the
public release's verified Google identity check. Signed-out Home, Services,
text header, blocked actions, OAuth state and identity controls, customer
isolation and 16 additional admin routes passed. The owner saved Business
and reopened a two-session package after restart. Across both starts the
only writes were one requested update and one requested insert. Google was mocked and MySQL was disposable.

Final checks after the HTTP provider restrictions and launch guards passed.
The Google sign-in client reached only the mocked exchange and certificate
routes. With the dashboard stopped, the separate sale and booking procedures
showed two → one → one on retry → zero credits, no duplicate sale, and
denial for another client or an exhausted package. These actions stay
disabled on the dashboard. Both dashboard and restored-admin rehearsals
passed, including two starts and the normal startup positive control.
Typecheck, lint (58 warnings), 500 tests in 50 files, and normal,
restored-admin and dashboard builds passed. The Docker network could not
resolve npm. An offline build with cached matching dependencies produced
the same server digest as the HTTPS rehearsal. The unprivileged image
rejected missing opt-in and excluded regular, migration and review entries.
An online image build and hosted OAuth remain unverified.

Resume with [the deployment guide](docs/STUDIO_DASHBOARD.md). Keep the
current public release in place pending confirmation of the original
website database including imports, then inspect schema and journal before
any separate migration. No plan upgrade, provider activation or rollout.
The seven-day studio availability result remains unknown until the
read-only check can run within the authorized service.

## Restored database startup rehearsal · draft #52

Start `codex/yessenia-delivery-foundations` at `4587ba2`. Prepare an explicit
isolated admin launcher independent of regular startup, migration and review
seeding. Prove two starts preserve existing settings, empty catalogs and
synthetic account ownership, with no job or integration calls. Verify a
deliberate Business edit across restart and run positive controls. Local
disposable data only. No changes to live systems, billing,
default launchers or provider activation. Private recovery remains pending.

Added a loopback-only launch command and a disposable MySQL 9 and Chromium
test. Separate builds and typecheck passed. The first test read MySQL log
verbs as binary. After decoding them as text, both starts passed. Normal
startup filled three catalogs, ran the scheduler and reached the Calendar
stub. The isolated path did none of these. One Business edit survived restart.
Signed fixture sessions exercised the real verifier and owner/customer
routing. No Google authentication or hosted access tested.

Final [replay instructions and launcher comparison](docs/PRIVATE_RECOVERY.md#isolated-settings-rehearsal).
The new process rejects hosted mode, a public origin, inherited database or
session secret, mixed review mode, marked review data, missing opt-in, an
empty database and a mismatched journal. The configuration negatives used a
prepared database. Two customers, including a stored admin outside the
allowlist, returned to Account even from a direct Settings URL. A signed-out
visitor and an unlinked fixture could not retrieve a customer schedule or
create a link. A cross-origin Settings save failed. Both starts together
recorded zero inserts or DDL, one deliberate settings update, no job timer
or Calendar lookup and no external traffic. The final snapshot matched all
38 tables and 28 migration entries except the edited name and timestamp.

Typecheck, both builds, formatting of new code and 498 tests in 49 files
passed. Lint passed with 58 existing warnings and none in the new code.
Rendered the two runbooks and checked the section links, five source links
and commands against the draft and public rollback revision. No original
records, live service overrides or restore were inspected. Next, after
private recovery is available, verify the isolated recovery point and
schema against the journal. Keep migrations separate. The loopback test
does not authorize or implement hosted sign-in or a full dashboard cutover.

## Admin sign-in and Google Calendar verification · draft #52

On `codex/yessenia-delivery-foundations` from `4c52787`, route approved admins to Settings → Business on sign-in and from Studio Console. Keep customer Account routing and existing access rules. Check Calendar access against an explicit studio destination using synthetic tests. Configuration names alone cannot verify the calendar. Keep activation separate from verification.

The mocked Google callback and Chromium owner login both reproduced the old Overview redirect before the fix. The shared destination now takes admins to Settings and customers to Account. Overview is still a separate navigation item. Session and role rules did not change.

Node 22.24.0, pnpm 10.4.1. Typecheck and 14 focused login and role tests passed. With disposable MySQL 9, mocked messaging and no provider credentials, five Chromium auth checks and four launch checks passed. The owner edited the synthetic business name, reloaded and restored it. A customer following the direct Settings link went to Account. Google itself and the hosted dashboard remain untested. The hosted site remains the read-only release. A current private backup, isolated restore, migration checks and an approved cutover are still required. No live changes in this work.

The new admin-only **Check Calendar access** action compares the displayed destination with saved settings, checks Google’s exact ID and requests only the access role. It never tries to save a test event. Settings no longer returns the Google refresh token. [Owner instructions](RUNBOOK.md#confirm-the-exact-destination-before-any-event-test). The current production launcher omits Calendar credentials. Railway variable names alone cannot establish the destination, user identity or permissions.

Fourteen Calendar access tests and the disposable Chromium Calendar save, check and clear workflow passed with mocked Google responses. Full suite 498 tests across 49 files, typecheck and build passed. Lint passed with 58 warnings. No grants or live account, booking, configuration, schema, provider or billing changes. Next, compare the owner-confirmed ID and verify access in an authorized runtime. The private content, destination and recovery checks below still gate sync.

## Google Calendar rehearsal · draft #52

Start from `31a513f` on `codex/yessenia-delivery-foundations`. Check event
content independently of invite settings. Rehearse changing the destination
calendar between creation and later edits or cancellation, including failed
provider calls. Document the privacy and event ownership gates in the owner
walkthrough. Mocked Google and synthetic records only.

[Calendar launch tests](server/calendarLaunch.test.ts) reproduced client details
in event bodies and summaries in logs with invites disabled. A changed calendar
can leave a stale visit, two blocks, or a lost link despite local success.
Keep Calendar off. The 11 characterization cases passed in a 39-test focused
run. Lint passed with 58 warnings. All 484 tests passed across 48 files.
Formatting, rendered section, owner checklist link and five source links
passed. [Owner walkthrough](RUNBOOK.md#google-calendar-launch-checks) now
requires private busy-only events, destination ownership, failure visibility
and a check of both calendars. No real Google, browser or database exercise
in this checkpoint. The observed failures remain open. Next, before any
authorized Calendar pilot, implement and verify the two gates and replace
the corresponding defect assertions. No runtime or deployment changes.
The separate recovery hold remains.

## Recovery planning · 2026-12-18 · draft #52

Resume `codex/yessenia-delivery-foundations` at `905a6f1`. Leave the
public website pinned to `83fee0d`. Assess the least risky private
recovery path for booking, intake and package writes. Verify current
Railway plan and backup metadata, rehearse restore and migration with
disposable synthetic data, then document go/no-go checks and rollback.
Hobby has no current verified original database backup. No permission
to provision, copy live records, change database or site, enable providers
or change billing. See [private recovery](docs/PRIVATE_RECOVERY.md) for the
decision and rehearsal. Prefer Pro with a private restore to a new service
after approval for billing and data handling. A separate encrypted logical
archive is possible with approved private storage and key custody. Existing
TCP proxy untouched. Do not use it. Record the operator, spend ceiling,
retention and backup choice before any private operation. Live migration and
write activation require a separate verified plan. Continue from this branch
without changing the pinned public website.

Synthetic MySQL 9.7.4, original 0016 fixture → encrypted in-memory dump →
fresh copy. Rejected tamper, truncation and wrong key. A deliberately
conflicting final 0027 statement left earlier DDL in place on the failed
copy. A new restore migrated 26 to 38 tables twice with matching journal
hashes and unchanged old fields. Real intake, guest and package transaction
helpers replayed safely on the recovered copy. Source unchanged. Run
`node --import tsx scripts/test-recovery-cutover.mjs` only against the
documented disposable local fixture after a fresh build. No production use.
Existing SQL groups passed (5 migration, 3 restore, 15 package, 7 booking,
9 intake). Build passed. Lint had 58 warnings and no errors. Formatting
and refusal of a supplied database URL passed.

## Launch preparation · 2026-12-18 · draft #52

Continue `codex/yessenia-delivery-foundations` at `3ca4ab71`. The goal is
the working application with Google sign-in, the studio line above navigation,
private payment and forwarding details, and automatic messages off. Keep the
existing rollback point. Work on the normal application, independent of the
temporary review launcher. Verify authentication, provider boundaries and
booking through the real entry points with synthetic records, then document
the cutover and remaining gates.

Railway metadata confirms a separate review DB, a previous website backup,
Google and owner setting names, and a matching business line via an in-place
comparison. It does not prove Google sign-in or grant access to an owner's
account. The only listed original DB backup expired December 14. No usable
restore point verified. Keep the original DB intact. No review credentials, personal contacts or provider secrets in Git.

The release header uses the configured business SMS line. No legacy phone
fallback or instant-reply promise. Production holds automatic replies, alerts,
confirmations, reminders, cancellation offers, scheduled campaigns and Google
invitation requests by default. Owner actions and requested login links are
separate. Startup no longer promotes AI mode, merges legacy clients or permits
a production reset. Rehearse any legacy menu conversion before cutover.

Local MySQL 9 passed five migration groups and a 38-table synthetic dump,
restore, repeat migration and linkage check. Typecheck and 467 unit/API tests
passed. After using the pinned local dev launcher to resolve a nested pnpm
startup issue, Playwright 37, 39–41 passed 17/17 with automatic messaging off
and mocked providers, including mobile/desktop header, owner-only Zelle,
manual workflows and zero package confirmations. Railway verified the
configured origin and owner-list syntax only. Next verify Google authentication
and role isolation in the normal app and review database rollback readiness.

### Google login and public release

Google sign-in now binds the callback to the initiating browser, checks the
signed ID token and verified email, and redirects owners by the existing
approved list. Production no longer grants access to the first user or
a matching email-link login. Old Google sessions require sign-in again.
Google and email sign-in links use a trusted origin. The production Google
flow needs its registered callback and an actual owner sign-in after publish.
Identity tests used a mocked Google exchange, including negative controls.

Public publication is requested on the existing domain. Use a migration-free
deployment from this release revision until a verified original DB recovery
point and data cutover are available. No private review paths or synthetic data.
No automatic sends, provider activation, payments or schema changes.

473 tests passed, plus typecheck, production build and lint (58 warnings, zero errors).

## Studio follow-up — ready for owner review on draft #52

Start from `codex/yessenia-delivery-foundations`, not the deployment branch.
The [owner walkthrough](RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
covers the menu, linked receipts, sessions, portal, intake, contact options,
calendar and education. Use only synthetic records. No publication, provider
changes, real payments or outreach.

### What changed since b98bef31

- Verified the six colors, three original photos and Maintenance / Targeted
  menu. Check Settings → Services for missing lengths or older prices before
  approving an existing catalog. No saved catalog was overwritten.
- Zelle stays at the visit. Public assets, booking data, confirmations and
  reminders no longer include recipient details. Owners reveal them only on
  request in Settings or Calendar. The private review profile blocks them.
- Settings → Packages asks for Number of sessions. For a two-session sale,
  owner Calendar debited one and the customer used the last one via Account.
  Replaying the owner request left one appointment, one confirmation and a
  single deduction. Wrong-client and non-admin requests failed.
- Closed invoices group dated payments by Central year. A Tokyo device
  recorded a December 2024 invoice as paid in January 2025, including
  cents and reload. Invalid dates and conflicting retries failed. No
  retrospective package credits or transfers. An initial invoice isolation
  run timed out. The local-only browser guard resolved the delay.
- At 73b17937 a paid linked invoice still left a Zelle prompt in Calendar.
  At 5674a3ac a partial paid invoice led to the exact closed receipt. An
  unrelated client's mismatched link and a draft did not suppress the prompt.
  Booking, deposit and package fields stayed unchanged.
- Optional screened studio calls are off. The real local HTTP routes passed
  18 signed, invalid and disabled configuration cases with synthetic inputs.
  No provider route, call quality or delivery was verified.

### Verification

- 5674a3ac passed [CI](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/50182409377), typecheck, build, 460 unit/API tests and lint (58 warnings,
  zero errors). Checked 453 tracked files and 17 build files for the former
  recipient number and QR. The three built photos match f6487bc5 byte for byte.
- 73b17937 passed GitHub Verify application, 46 browser cases (14/16/20/31/32/
  33 education/37–40), eight intake trigger cases and four built private-review
  cases. The final application revision 5674a3ac passed the 12 affected cases
  (14/37/40), eight Calendar/Account trigger checks and four built review
  checks including access isolation and a persisted Zelle booking. These are
  overlapping runs. No hosted environment was exercised.
- Disposable MySQL passed 15 package scenarios, six intake transaction groups,
  visit recurrence and saved-trigger checks. Repeated the trigger suite after
  the Calendar change. Local copies adjusted only hardcoded loopback ports
  and scratch paths. Use the repository scripts with their default local
  ports on a fresh isolated database. For e2e/40 use the e2e/37 practice
  setup with a synthetic-only recipient and a one-pixel PNG as detailed in
  the spec and runbook.

### Next

Review the owner sequence against an approved synthetic build. Check the
public business line, configure private payment details only after approval
or keep using the banking app, and address prior hosted copies and caches
at cutover. Historical messages and private Git history are unchanged.
Confirm the form roles and prices, any forwarding service and cost, and
the 24/48-hour policy. Leave voice, provider activation and CE-credit claims
on hold. Earlier integration, restore and cutover gates still apply.

## Foundations and bodywork — draft ready for owner review

Continue draft #52 on `codex/yessenia-delivery-foundations`. Started from
f6487bc5. The [45 checks and owner steps](docs/FOUNDATIONS.md) cover every
visible screenshot row. The Scale image repeats structured logs and the
building queue. The hosted dashboard and full separate pasted record were
unavailable here. No share, production service or provider setting changed.

- The six-color theme, keyboard-accessible service choices, mobile navigation,
  Maintenance and Targeted menus and optional additions for existing catalogs
  are ready to review. Check the four extra lengths in Settings → Services,
  the proposed icon, the existing additional services and prices before saving.
- Added operational events, request budgets, production headers, a security
  policy, dependency monitoring, CI, lint and refreshed packages. The first
  CI run caught a Map iteration error. Corrected and verified on GitHub.
- [CI for application revision 01d96acf](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/50177359137)
  passed. Local frozen install, typecheck, build, 435 unit/API tests, 53 targeted
  Chromium checks, one separate owner rehearsal and four built private review
  checks passed across the documented checkpoints. Lint has 61 warnings.
  Remaining registry findings are 19 moderate and 3 low. No hosted rescan.
- Next verify the monitored privacy/security channel, retention and account
  re-linking before any self-service erasure. Account currently helps draft a
  request only. Hosted preview automation needs authorization, proxy and DNS
  checks need the actual target. Neither the private deployment branch nor
  hosted environments were changed. Resume the existing owner walkthrough and
  open policy decisions below. Keep external messages, payments and historical
  data changes out of testing.

## Practice workflow checklist — ready for owner review

Start with the [seven checks](RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
on the existing draft branch. All 21 requests have a tested application path
or a stated scope limit. The attached review deployment branch is unchanged.
The mobile purchase result for the last card appeared 2,633 pixels above a
390 × 844 viewport. The corrected card placed it at y=469–549. The browser
now verifies both feedback and Contact are fully visible. TypeScript, build
and the final service-sale browser case passed after that last change.

Evidence across this work, counting each browser case once. The first
combined run passed 51, had two ambiguous locators for matching package
balances, skipped eight missing trigger fixtures and correctly refused the
owner rehearsal on the wrong database name. All eleven passed with explicit
ordered balance checks, generated trigger fixtures and the dedicated fresh
owner database. Five more practice workflows and four built private review
cases passed, for 71 distinct Chromium cases across targeted runs. This is
not a single full suite run. The private launcher passed before the final
mobile copy/layout change. Build still warns about large bundles.
Other receipts below include 427 unit/API passes and five migration checks.

Restart from draft #52 with Node 22 and pinned pnpm. For browser 37 use a
new loopback yessenia_practice_* database, migrate and seed QA, then start
the dev server and Playwright against that same database with NODE_ENV set
to development, MESSAGING_MOCK=1, synthetic OWNER_PHONE=+17135550197 and
no provider keys. Use only a synthetic JWT secret. Browser 34 needs its own
new yessenia_owner_rehearsal_* database. Browser 33 intake uses the fixture
from test:intake:triggers via TRIGGER_FIXTURE_PATH. For the separate built
launcher follow [private review](docs/PRIVATE_REVIEW.md).

Next obtain owner approval of package prices, offline receipt reconciliation,
form and sharing choices, marketing permission language, forwarding destination
and educational material. Manual forwarding applies to selected
incoming texts. Optional call forwarding remains off. History remains capped at 20. Free
learning includes no CE or certification. Verify authorized Google Calendar,
auth/email, messaging, AI and optional card integrations separately. The
24/48-hour policy decision and release, data and deployment approvals remain
open. No live provider, payment, merge or deployment action was taken.

### Session checkpoints in reverse order

Draft #52, codex/yessenia-delivery-foundations, base d129eb2. Work locally on the
new seven-area owner checklist. Verify invoice links, dates and groups, service
packages, linked client history, note privacy and messaging, intake frequency,
SMS drafting and forwarding, Google Calendar and public learning materials.
Existing functionality counts when verified. Use fresh local MySQL and synthetic
browser accounts only, keep provider activation and payment behavior unchanged.
No deployment, merges, real sends or changes to the separate review deployment.
External provider access, owner-approved content and credited course decisions
remain open.

Delivery checks. SMS estimates and sends use the same permission rules.
A fresh permission check runs immediately before the SMS adapter. The
mocked recipient count went 0 → 1 → 0 across opt-in and withdrawal. All 427
unit/API tests passed, including nine new campaign checks. TypeScript, build,
15 package SQL cases and four private launcher checks passed. Separated
Calendar status loading from unrelated settings. Owner could open the package
catalog and invoice links behind the gate. Anonymous access, checkout,
forwarding and campaign sends stayed denied. See the consolidated seven-area
walkthrough in RUNBOOK.md. Next check mobile purchase feedback in context.

End-to-end checkpoint. All five new browser workflows in e2e/37 passed
against a dedicated local MySQL database with simulated providers. The tests
cover duplicate paid-sale requests, wrong-client and stale price rejection,
two independent balances, linked dated invoices, staff notes and direct
messages, opt-in and withdrawal, explicit Calendar save/clear with a simulated
service account, and a signed-out Journal article. A material edit creates
a new catalog ID and keeps prior checkout terms intact. The mixed-eligibility
regression now checks every eligible link, with the newest still first.
TypeScript and production build passed. Next reconcile owner checks and
validate that campaign estimates and the actual recipient guards agree.

Owner and learning checkpoint. Two free self-paced courses now cover
research literacy and how to open a stretching workshop with participant
choice. Journal links to Education. No treatment instructions or CE awards.
Signed-out synthetic Journal article and all three education viewport checks
passed. Profile → direct conversation now has a named Send reply button.
A first test used plain Enter (a newline). Clicking Send reply passed with
a mock SMS after waiting for the real saved note. The portal showed only
the shared edit and removed it after deletion. Actual disposable SQL tests
passed for recurrence and saved triggers, plus eight replayed Account and
Calendar projections and the owner retirement browser rehearsal on its own
fresh database. Final package, marketing and combined checks in progress.

Workflow checkpoint. TypeScript passed. The draft includes client-scoped invoice
links, date and status groups, Settings → Packages, offers under Services,
manual paid receipts with credits, linked sign-ins and selective portal sharing,
message shortcuts and owner SMS forwarding, separate SMS promotion consent,
owner-only AI suggestions and a Calendar target editor. Isolated review allows
the local record operations, with provider and settings actions still blocked.
Browser checks against fresh QA data are in progress. Confirm actual visibility,
permissions, failure handling and duplicate receipt behavior before review.
Do not treat this checkpoint as integration or release sign-off.

Storage checkpoint. Migration 0027 adds optional links and issue dates for
invoices, a unique manual receipt, private-by-default note sharing with soft
deletion, and separate phone-bound marketing permission. All five disposable
MySQL migration checks passed including repeat, historical upgrade, partial
schema and legacy refusal. Next verify the new workflows from the browser.
No existing record was promoted to shared or opted in.

Education checkpoint. Journal and owner blog editor already exist. Added three
free guides, a research reading list and a scored interpretation exercise with
retry and feedback. Three synthetic Chromium cases passed at 390, 820 and 1440
pixels, including Journal and Contact navigation. No CE, enrollment or medical
claims. Invoice, CRM, package and messaging work in progress, validation pending.

## Disposable local Stripe test harness — prior checkpoint

Base4dff7e2b, draft52/local codex/owner-review. Prepare opt-in local test tooling
for temporary rkcs_test_ credentials, verified sandbox/test-mode preflight, actual
booking/Checkout/webhook/SQL/reload and sequential duplicate delivery assertions.
Prove with synthetic adapters now; no Stripe provisioning, profile/key reuse,
identity transmission, Railway changes or deploy-branch edits. Jobs and external
communications disabled; real provider round-trip remains unverified.

Implemented scripts/stripe-test shell launcher, strict contract/guard tests and
loopback-only app harness. Real router/webhook/database/auth and browser UI are
used; Stripe HTTP/Checkout/listener are synthetic in the validated run. Future
sandbox mode requires explicitly supplied temporary rkcs_test_ key, account ID,
listener secret; verifies account/test balance before Checkout and test-mode
session/amount/appointment/payment intent before forwarding a signed completion.
No CLI/profile lookup/provisioning. Existing app/provider credentials are stripped
before Node, no normal startup/scheduler, no non-Stripe HTTP. Browser05 now checks
persisted state and Account reload plus sequential duplicate delivery, not only
redirect. Main Playwright config refuses payment opt-in; dedicated config required.

Evidence: fresh empty local MySQL and clean client build passed; Chromium Book →
synthetic Checkout → real signed webhook → paid SQL row → Account/reload → repeated
signed event passed (1 test,6.9s). Bad signature left pending; one appointment,
matching session/payment intent, unchanged notification count on repeat and zero
sent email/SMS asserted. Invalid inherited NODE_OPTIONS was stripped on this run.
Typecheck passed. Guard tests cover default-off, local-only, live/unsupported keys,
missing listener/account, account mismatch, unknown/live responses and missing or
mismatched paid persistence. Explicit missing manifest and ordinary-config opt-in
both failed collection rather than skipping/starting the normal server.

Corrections during verification: public Stripe booking resolves the full selected
service price ($115 synthetic 60min), stored in deposit fields; the initial $20
harness assumption failed before Checkout and was corrected without policy change.
A second run passed payment/reload but failed a test SQL table name; corrected to
notification_log, then reran fresh. Clean pnpm build initially tried a tool download
under isolated HOME; harness now directly uses the already installed Vite binary
with a clean environment, no dependency install. Fixture rehearsal is not a real
Stripe round-trip, runtime production webhook hardening or concurrency/crash
idempotency certification. Docs: docs/STRIPE_LOCAL_SANDBOX_TEST.md (CLI sources,
minimum capabilities, independent sandbox authorization/identity and listener gates,
repeat commands/cleanup). CLI isolation must share the local app network; separate
container localhost is not an app route. No production code/business settings changed; fixture
settings live only in new local synthetic DBs. No live/client records, external
sends, Stripe/Railway access, deploy-only branch edits, merge or deployment.


## Exact existing test-site review — active

Base89f1959, draft52/local codex/owner-review. Owner authorized replacing the
existing test app URL for one week; coordinator alone operates Railway. Add an
explicit exact project/environment/service/origin exception to the review guard,
preserve the environment label, enforce clean isolated build artifacts, and retain
fresh synthetic DB/access/provider protections. Existing app DB/data/secrets are
not read or changed. Test refusals before DB connection, fresh MySQL/browser and
build isolation; document staged config and rollback without old-DB migration.
Implemented exact opt-in REVIEW_EXISTING_TEST_SITE=hfc-test-one-week for the
specified Railway project/environment/service and exact canonical HTTPS origin.
Wrong/missing identity or opt-in refuses before DB; generic production-label refusal
remains. The actual platform label is retained, never spoofed. Exact-target startup
requires the isolated Docker artifact marker. Docker accepts no service-variable
ARGs, copies only allowed source and uses a fixed shell entrypoint to strip inherited
variables (including NODE_OPTIONS) before Node. Fresh private synthetic DB, independent
secrets, anonymous gate, provider denial, paused AI and disabled jobs remain required.
Default production start/root config unchanged. See docs/EXISTING_TEST_REVIEW.md:
custom /review/railway.json, Docker path, empty pre-deploy, fixed shell start, health,
and staged-only rollback preserving the previous source/config/DB/secrets.

Validation: 409 unit/API tests across38 files and typecheck passed. Fresh Docker
install/build succeeded with pinned Node22.24.0/pnpm10.4.1. Cloud-only temporary
Dockerfile adaptation mounted the session CA for install; no CA or proxy values
were committed. Initial Corepack/proxy attempts failed; pinned npm installation
succeeded. Nonroot image inspection exposed source-mode permissions; final COPY
ownership corrected this. Image scan passed allowed runtime contents, marker, and
absence of dummy VITE/provider build-arg, dotenv and old-export canaries. All dummy
files removed. Final tested image af64d9139ac42bb85e3a59f685bbffcc1e94161fcb04b917b22ea91d457cac7b.

Real compiled-image refusal matrix: ten wrong/missing target cases plus wrong build
marker rejected with zero connections to a local DB trap. Correct target booted a
fresh synthetic MySQL DB with deliberately invalid inherited NODE_OPTIONS and fake
provider keys, proving pre-Node isolation. Four Chromium/TLS/HTTP/MySQL tests passed:
anonymous health/browser entry plus signed-out HTTP denial, separate customer/owner
flows/admin denial, integration denial, actual Zelle booking → Account reload →
owner Calendar. One appointment, AI paused, Zelle, zero campaigns and sent SMS/email
records verified in that fixture. Original DATABASE_URL was a connection trap;
positive review never connected to it. Existing business/payment policies untouched.

Browser limit: an initial canonical-host attempt failed at the Cloud proxy tunnel;
no deployed page loaded. Final tests use localhost TLS, block all non-local browser
requests, and project Origin through the local TLS proxy. Signed-out HTTP checks
use the same local TLS entry because the headless Basic challenge stalls fetch.
API responses and DB writes are real synthetic fixtures; actual Railway routing,
TLS, effective config/variables, original data and live providers remain unverified.
Docker lifecycle overhead required one-container refusal checks rather than short
per-container timeouts. Docs/config/link/diff checks passed. No Railway mutations,
real data/secrets, customer communications, merge or deployment.

Next: coordinator stages all source/custom-config/review variables atomically before
applying. Never apply review variables with the old startup or run a standalone
migration first. Verify effective /review/railway.json (legacy precedence until
2027-01-01), no old data mount/old-app overlap, and keep old DB/credentials intact.
Coordinator alone deploys and verifies the actual HTTPS URL under the approved
one-week scope, then stops/revokes access at its end. Rollback settings can be staged;
old source boot runs bootstrap/jobs and is not approved for automatic reactivation.

## Private review launcher — active

Base a2fc733, existing draft52/local codex/owner-review. Add an explicitly opt-in
review launcher, outer authentication for pages/assets/API, synthetic owner/customer
identities, isolated database guard and stripped provider environment. Production
start remains unchanged. Test actual browser roles and denied paths; no deploy,
resources, real records/providers or credentials. Parent verified existing Railway
HFC-Recovery has production only; staging usage/access approval remains pending.
Implemented `pnpm start:review`: explicit synthetic target/marker validation before
migrations, environment allowlist/no dotenv, independent reviewer secrets, first
middleware Basic-auth gate, fixed synthetic identities ignoring app cookies,
same-origin writes, explicit API allowlist, browser CSP and outbound HTTP/fetch
block. Review-only bootstrap pauses AI/Zelle; no scheduled jobs. Direct app start
cannot bypass launcher preparation. Default production start remains unchanged.
Single listener is protected before static/API/body-parser routes; there is no
public upstream listener. Sole unauthenticated route is empty HTTP200
`/__review_health`, not booking/DB acceptance. See docs/PRIVATE_REVIEW.md for exact
Railway recipe, secret variables, role access/revocation and limits.

Validation: 408 unit/API tests across38 files, typecheck and build passed under
Node22.24/pnpm10.4.1. Four real Chromium/HTTP/MySQL tests passed against a fresh
synthetic database and compiled review launcher: anonymous pages/assets/API denied,
separate customer/owner sessions and customer admin denial, provider/auth/checkout
routes denied, actual public Zelle booking → Account reload → owner Calendar with
one persisted unpaid visit. Injected fake provider variables do not enable sends.
Guard script passed nonempty-unmarked DB refusal (sentinel table preserved), wrong
marker/production-environment refusal, same-DB restart preserving the visit, paused
AI/Zelle and zero sent SMS/email records. HTTP/fetch denial and cross-origin/mixed
batch/cookie-spoof guards have focused tests. Existing in-app push alert rows are
preserved; those are not external delivery proof. Early test corrections: supplied
the missing synthetic phone, used the full accessible Calendar client label, and
separated internal push records from external SMS/email in the assertion. No
booking/provider business behavior was changed to satisfy those fixtures.
Documentation relative links, start commands and diff checks passed. Full historical
browser suite, Railway Railpack build/HTTPS/credentials/sharing/health routing and
real providers remain unverified. No deploy, resource, live settings/data, messages,
merge or owner contact. Integration/deferred screens intentionally fail closed.

Restart: follow docs/PRIVATE_REVIEW.md. Local harness creates a new disposable DB
on127.0.0.1:3307 and ephemeral mode0600 credentials; run the separate review browser
config, stop harness, then run `node scripts/test-review-guards.mjs`, then remove
temporary credentials and stop the local DB. Next: approval for incremental Railway
staging usage, provision/verify isolated nonproduction service+DB and independent
secrets, then separately authorized deployment and actual reviewer-URL checks.
Stripe sandbox remains a separate access/configuration gate; no preview publish
or connected account is implied.

## Railway staging preflight — active 2026-12-15

Base58d6930, existing draft52/local codex/owner-review. Docs-only: verify current
Railway Config-as-Code retirement, Railpack/runtime settings, candidate/main startup
difference and isolated reviewer acceptance. No hosting changes, deployment, live
data, account/provider access or new resources. Runbook rendering/link and source
checks complete; staging access remains unavailable. Railway official Config-as-Code,
IaC migration, healthcheck and Railpack Node docs checked. RUNBOOK preflight records
new-service restriction/2027-01-01 cutoff, explicit effective Railpack/Node22/pnpm10.4.1
checks, build/start/health settings, source SHA vs main legacy startup, pre-start
synthetic DB/provider isolation and actual reviewer-URL acceptance. Candidate file
still declares NIXPACKS; no config conversion was performed or implied.

Validation: local GFM rendering in Chromium passed README → RUNBOOK → preflight
anchor → HTTP source; all new relative/anchor links resolve, external source pages
opened, six settings rows/commands match package.json, railway.json, migration and
HTTP entry points. Remote main dc42574b verified before comparison. Git diff check
passed; only RUNBOOK/TODO changed. No app tests/build or hosted acceptance rerun for
this docs-only checkpoint. Actual Railway target/settings/Railpack build, isolated
hosted DB, reviewer grants/URL and Stripe connection remain unverified. No deploy,
settings changes, provider/live data access, new host, merge or client contact.

## Isolated review publication — active 2026-12-15

Candidate660eb6c, existing draft52. User requests publication for review, not live
booking cutover. Check authorized hosting/access and Stripe sandbox evidence; build
exact candidate with isolated synthetic DB and outbound providers/payments disabled.
No billed resource, production access/settings, real communications, merge or client
contact. Cloud status currently has no HTTP/SSH portals; Railway documented but no
CLI/session/variables available here. Stripe secrets absent and connection unverified.
Hosting investigation complete: Cloud has no HTTP/SSH portal and no forwarding
capability was offered. Sites contains an existing Bodywork Design Study (version1,
Cloudflare, custom access, zero external visitor grants); it is a demonstration, not
this candidate, and was left unchanged. Sites requires static or fetch-handler
Worker output with no raw TCP; this candidate is Express plus MySQL. Publishing it
there unchanged is unsupported. No alternative/billed resource was created.

Exact application tree660eb6c rebuilt under Node22.24; fresh isolated MySQL database
yessenia_private_preview_1215 migrated/seeded with synthetic fixtures. Production
build ran behind a local authenticated gateway on3000 with separate synthetic owner
and customer sessions, provider credentials excluded, AI paused, Zelle default,
webhooks/provider-auth/dev-login/checkout paths blocked. Three Playwright checks
passed: anonymous pages/API401 and malformed-auth rejection; customer Account and
owner-API403; owner Calendar/Forms and correct effective roles, with disabled endpoint
403 for both. No hosted URL exists; local gateway verification is not hosted access
verification, Stripe connectivity, or external-recipient approval. No credentials
were printed or committed. Local review harness stayed outside the app checkout;
private session material was removed after verification and processes stopped.

Stripe: no Stripe secret/webhook credentials in runtime, configured Cloud secrets,
or either checkout dotenv (neither exists). No Stripe account/API call was made;
previous payment tests are mocks. An invitation alone does not connect the app.
Smallest shareable-release next step: authorize/connect an existing nonproduction
Railway app plus isolated MySQL and its access-control configuration; no current
staging target/access is available here. Provide sandbox credentials through approved
secret storage separately if Stripe verification is wanted. For owner-only Cloud
review, add HTTP Previews port3000 in Edit Environment and Apply to this chat, then
restart/reverify; Cloud owner-only access is not a Yessenia-shareable link. Keep the
live booking host, integrations and existing design study unchanged.

## Owner-to-customer intake rehearsal — active 2026-12-15

Basefb2dc34, local codex/owner-review, existing draft52. Close the remaining
real-HTTP/browser gap for owner Forms preservation errors and customer missing-form
recovery: synthetic returning client, saved yes, retire check-in/full intake, verify
Calendar and Account, follow actual intake link → Contact without sending, restore
full intake and complete the correct visit. New empty local DB/providers disabled;
no policy, production, merge or deployment. Baseline real-HTTP browser reproduction found a handled server rejection escaping
Forms.saveAll as an unhandled promise after displaying its error. Catch the mutation
rejection, retain edits and omit success/invalidation until saves succeed. No server
or policy change. New spec34 passes the actual owner error/retirement → customer
Account/link warning → Contact → restored full-intake completion flow. It checks
unchanged appointment/payment/waiver history and no extra inbox/notification rows.
One synthetic 390px customer and820px owner, local API/MySQL (not replayed).
Payment checks07/14 passed over local HTTP/SQL: Zelle booking/intake confirmation
and owner paid-invoice/customer balance, with no money transfer. Education31 passed
at390/820/1440 via mocked reads and actual footer/Contact/Journal navigation. All404
unit/API cases pass; typecheck and production build pass. Final receipt: six browser
cases (one real owner/customer recovery, two real booking/invoice flows, three
mocked-read education sizes),404 unit/API cases, fresh migration,check/build. The
baseline failure was an unhandled form-save rejection; fixed real-HTTP rerun passed.
No provider access, messages, payments, policy change, merge or deployment. Synthetic
database retained. Implementation9728a15 pushed/verified. Restart spec34 against a
new isolated database named yessenia_owner_rehearsal_* with MESSAGING_MOCK and
external credentials scrubbed; test owns only that synthetic DB. The owner checklist in
RUNBOOK now maps the three requested areas to these entry points and external gates.
Seven original screenshots remain visible in this task; the newer reference to four
was not accompanied by a distinct accessible attachment batch. Intake/waiver,
payment onboarding and education are the three asks mapped from available evidence.
No client transcript or screenshot contents are included in the PR. Existing owner
policy/access/activation gates remain; cancellation clarification requested.

## Saved new-issues trigger preservation — active 2026-12-14

Base647f201, same draft52 and local codex/owner-review. Reproduce Calendar/Account
readiness after retiring or repurposing a check-in containing a saved yes. Preserve
explicit appointment triggers without rewriting submissions or inferring unrelated
history. Validate no/no-answer/other-visit controls, correct-visit completion,
unchanged confirmation/payment/waiver history. Synthetic fixtures and mocked
providers only; no merge/deploy. Confirmed on pinned647f201 via real synthetic routers/MySQL and browser replay:
retirement and role change both cleared pending full intake in Calendar/Account
(four expected browser failures). Fix uses all retained template roles for trigger
provenance while only active forms are requested. To avoid rewriting historical
submissions or guessing unrelated answers, used forms cannot change to/from
check-in and used check-ins cannot be deleted; retire/create a new purpose instead.
Missing active full intake produces explicit review in Account, Calendar and link
page; confirmation/payment remain separate. No schema migration or historical
backfill. A role already changed/deleted outside these guards cannot be reconstructed
confidently; owner review would be needed, not a guessed trigger.

Final checks:404 unit/API tests across36 files, typecheck/build, disposable trigger
and recurrence suites, and all six existing intake-transaction groups pass. All24
browser cases pass:12 Account query/error/retry controls,4 visit signing/editor
controls and8 Calendar/Account trigger states at tablet width. Baseline647f201 real
router projections produced four expected failures in these views (retirement and
role-change × Calendar/Account); fixed projections pass. Projections are replayed
into the current UI, not a live-provider or end-to-end HTTP certification. Missing
full-intake review is checked through the actual token API; its separate link-page
warning was not independently browser-tested. No submission/status/payment/waiver
history rewrite; no notifications recorded in disposable trigger tests. No schema
change. Implementation380e770 pushed and remote verified; final receipt follows.
Restart: `TRIGGER_FIXTURE_PATH=/tmp/trigger-fixed.json pnpm test:intake:triggers`,
then use that fixture with Playwright spec33 against isolated Vite. Fixture contains
synthetic real-router projections; browser API responses are replayed, providers
blocked. Specs28/32 cover existing failure/retry/signing paths. Full browser suite
and live integrations are not claimed. Owner activation gates remain unchanged.

## Client-requested intake, education and readiness — 2026-12-14

User approved starting all reviewed items after the pause. Base 2eefd61, same
draft #52. Implement explicit per-appointment intake recurrence and one-time waiver
separation with historical records preserved; initial proposed full-intake default superseded by user: short visit check-in,
full intake for new issues, existing confirmation rules unchanged. Existing custom forms need owner
recurrence selection. Add education-interest page (not paid/credited courses), tablet
checks and Stripe/advertising readiness assessment. No live providers/payments,
settings, accreditation claims, merge or deployment. User target is ASAP (no fixed date); CE recognition unknown and a message draft
was supplied for owner clarification. Education /education and footer/landing
navigation pass 390/820/1440 browser checks, plus mobile visual recheck; Contact
and Journal clicks work, no inquiry submitted. Integration/advertising research
in docs/INTEGRATION_READINESS.md identifies external access/approval gates. Intake
implementation now uses explicit full-intake/check-in roles, per-appointment submissions
and owner-configured recurrence. A yes answer requires that visit’s full intake; no
reuses prior full intake, never substitutes for a first intake. A missing full-intake
configuration fails safely. Booking confirmation/payment rules remain separate.

Validation: 401 tests across 36 unit/API files; typecheck and production build pass.
Fresh synthetic migrations/seed pass. Disposable MySQL suites cover new recurrence
and role semantics, six intake transaction groups and seven public-booking groups
(including eight concurrent requests yielding one appointment/effect set). Two real
browser flows pass: booking → intake → confirmation → Account, and owner invoice
bookkeeping → customer-owned balance. All providers mocked; no money moved.
Browser check-in/editor and prior Account/Calendar regression receipts are recorded
in the final verification section below. No complete all-browser-suite run claimed.

Restart: install pinned dependencies; apply committed migrations only to an empty
isolated database, run `pnpm test:intake:recurrence`, `pnpm test:intake:transactions`
and `pnpm test:public-booking:transactions`; run unit/check/build and targeted
Playwright specs 07, 14, 28, 31, 32 with synthetic fixtures. Follow the six-step
owner review at the top of RUNBOOK.md. Existing practices need explicit form role
configuration; no historical reclassification or automatic live activation occurred.
Next gates: approve actual form content/roles, resolve cancellation policy, verify
transactional auth/email and optional Stripe/account eligibility, confirm CE status
and delivery format, approve any ad budget, and separately approve cutover.
Education interest is implemented; paid/credited courses and campaigns stay deferred.

### Final targeted browser verification

- Education spec31: 3 passes at 390/820/1440, plus mobile visual recheck.
- Owner Calendar spec16: 16 passes in UTC and America/Chicago, including DST
  gaps/folds, create/reschedule exact instants and block boundaries.
- Account forms spec28: 11 passes in the combined run; one desktop case timed out
  during its initial fixture heading, before the link-failure action. Unchanged
  trace-enabled isolated rerun passed (1/1); no assertion or app change masked it.
- New scoped intake spec32: 4 passes with normal batching, tablet/desktop yes/no
  branches, initial full-intake control and owner purpose editor. APIs mocked.
- Real disposable-DB specs07/14: 2 passes for customer booking/forms/confirmation
  and owner invoice bookkeeping/customer balance. Outbound providers mocked.

These are targeted checks (37 distinct cases), not a full-browser-suite claim or
live-provider certification. Test runtimes stopped; disposable databases retained.
Migration0025/0026 apply only in the release draft until an approved restore/cutover.

## Owner review package — current revision

Base `1a7c173199cadb1b3ce07e7c26d4491bb788bf16`, existing draft #52.
Reconciled newer conditional cutover notes; isolated worktree `yessenia-review`
preserves the original checkout. Goal: run synthetic booking/owner entry points,
fix confirmed blockers without policy changes, and consolidate a short review
sequence separating confirmed visits, slot approvals and waitlist requests.
Conditional legacy Reception, holds, prepaid/gift balances and alerts require owner
scope confirmation. Runtime/dependencies restored; current synthetic smoke receipts
and the short review sequence supersede the earlier pending status.
No production activation, providers, customer data, payments, merge or deployment.

## Prepaid session walkthrough prep — 2026-12-05

Base `c56ee5b6059dc9a697f0f4da4e33d438204aea75`, draft #52. Documented the two synthetic
[legacy credit timing cases](RUNBOOK.md#conditional-walkthrough-legacy-prepaid-session-already-promised)
for the existing owner walkthrough. A promised visit and an already-debited visit
must each leave one new-booking credit in the five-session example. Live provider
use, balances, and a transfer method are all unverified. Docs only; no runtime or
migration tests run. Next: owner confirms scope and single-debit responsibility.

## Existing appointment walkthrough prep — 2026-12-03

Base `57186a77ffde60fb520d41f5a675d49fe97bbddd`, draft #52. Added a conditional owner-side
GlossGenius CSV sample and cutover fallback to the [runbook](RUNBOOK.md#owner-walkthrough-existing-appointments-at-the-switch).
Public vendor material supports the report and CSV route, not actual future
coverage or fields in this account. Next: owner confirms current calendar and
authorizes the short sample during the existing walkthrough. This is docs-only;
no runtime tests rerun, export requested, account accessed, or switch scheduled.

## Reschedule request storage resilience — 2026-12-01

Base 7df3d55fca4e8b3e8d86999d61bcb04a669c4206, draft #52. Reproduce denied
reads, quota writes and lost cleanup access through synthetic Account. Make cleanup
best effort and preserve exact-operation request identity within an Account mount
when storage fails, with session-backed replay where available. Verify lost-response
retry, recovery precedence and refreshed appointment truth. Three baseline browser
regressions failed as expected. Added mount-local canonical-operation identity;
memory takes precedence, session storage reads/writes/cleanup are best effort.
10 helper tests cover denied storage/getter/quota, canonical offsets, operation
separation, recovered conflicting storage, cleanup and cross-mount limitations.
395 unit/API tests, typecheck/build pass. Initial browser run: 27 pass, one existing
narrow refresh assertion timed out waiting for retry exhaustion. Unchanged clean
rerun: all 28 browser cases pass (12 new storage cases plus existing alternatives
and move/reload controls). Denied read/quota/cleanup no longer block success;
lost-response retry after conflicting recovered storage sends the same receipt and
commits exactly once. Persisted reload replay and unpersisted reload recovery from
refreshed appointment truth pass. Invalid alternatives still issue zero mutations.
Normal batching, mocked APIs/receipt store only; no database/provider validation.
Restart `pnpm exec playwright test e2e/30-account-reschedule-storage.spec.ts e2e/29-account-reschedule-choices.spec.ts e2e/21-account-move.spec.ts`
against isolated Vite; helper tests: `pnpm test -- server/rescheduleRequests.test.ts`.
Next: owner walkthrough and existing release gates. Without persisted storage,
receipt identity cannot survive reload; no cross-device retry guarantee is made.
No server/provider/auth/policy changes. Unpublished experiments remain untouched.

## Same-date Account reschedule choices — 2026-11-30

Base e7bbdfd68ce84fa59a01db4b261c82ba79f18d21; draft #52. Reproduce original-only
empty state and stale selection during same-date availability refresh. Derive one
filtered alternative list for rendering and guarded confirmation, preserve valid
selection. Baseline: three browser regressions failed (original-only, equivalent
original offset, enabled confirmation during refresh). Implemented one filtered
list, fetching/error guards for button AND handler, valid selection retention and
removed-selection clearing after successful refresh. No backend/policy/provider
changes. Existing unpublished experiments remain untouched.
Final 24 browser cases pass: 12 new desktop UTC/touch Tokyo controls plus existing
move/reload and all-upcoming flows. Removed/failed/in-flight choices issue zero
writes even when test invokes the handler directly; valid refresh retains choice
and sends exactly one POST targeting second visit with original expected-start and
request ID. 385 unit/API tests, typecheck/build and diff check pass (existing bundle
warning). APIs/persistence mocked, normal batched transport; no live verification.
Restart `pnpm exec playwright test e2e/29-account-reschedule-choices.spec.ts e2e/25-account-upcoming.spec.ts e2e/21-account-move.spec.ts`
against isolated local Vite. Node 22/pnpm 10.4.1 restored after workspace restart.
Next: owner walkthrough and existing release approval gates; no merge/deploy.

## Account forms lookup and signing-list actions — 2026-11-30

Base `64d01ad6c5da7f05865810ffe1e9cfda9ef8b921`, existing draft #52.
Verify delayed/failed intake lookup and misleading completed-document action in
synthetic Account browser. Add lookup states/read-only Retry and honest pending
signing-list navigation; retain completed names/status without a viewer action.
No token/auth/storage/provider changes or signed-document viewer. Browser baseline
and regression evidence: baseline missing loading assertion failed; two explicit
baseline reproductions passed (failed lookup hides section, completed View Document
mints a signing link then reaches a disabled completed item). Account now has
loading/error/read-only Retry/known-empty states, suppresses stale statuses on
failed refresh, labels pending action Open forms to sign, and removes completed
viewer action. Final 12 browser checks pass (desktop1440 and touch390): delayed
lookup→error→Retry to mixed, failed cached refresh→Retry, actual pending navigation,
link failure feedback, all-completed and empty; Retry/completed states send zero
mutations. 385 unit/API tests, typecheck/build and diff check pass (existing bundle
size warning). Browser APIs are mocked; test-only unbatching isolates forms latency,
not production batch timing or database/token persistence. Unpublished experiments
remain untouched. Restart `pnpm exec playwright test e2e/28-account-form-states.spec.ts`
against an isolated local Vite server; no live server/providers needed.
Next: owner release walkthrough; signed-document viewing remains a separate
product/security decision, and existing activation/cutover approval gates stay open.

## Account redeemable package offer — 2026-11-30

Base583016dacf7c621eb12ead948c38894781784f0f; existing draft52. Reproduce
stored-active expired/exhausted package CTA; align with existing locked transaction
status/expiry/credit checks via shared predicate, preserving order/error semantics.
No ownership/locking/finalvalidation/API/membership/policy changes. Browser fixed-
clock and shared/transaction boundary tests planned, pending/error/Retry regression.
No live data/providers/payment, migration, refresh cadence, merge or deployment.
Baseline3 browser failures reproduced wrong expired-ID offer and expired-only/
exhausted offers. Added shared packageRedemptionIssue mirroring status/expiry<=now
then sessionsUsed>=sessionsTotal. Account selects first eligible in response order;
ineligible-only records retain neutral unavailable state (no empty/purchase prompt).
consumeLockedPackage uses same checks with unchanged exact errors, ownership/locks,
final-time revalidation and credit updates. Membership policy/cadence unchanged.
34 focused helper/locked-consumer tests and15 disposable MySQL groups pass, including
expiry exact/1ms-before/null, status/error precedence, count bounds/no writes on
rejection, lastcredit completion, ownership/concurrency/idempotency. Historical
negative-count comparisons are preserved rather than introducing validation policy.
Final 385 unit/API tests (34 files), typecheck and build pass (existing bundle-size
warning). 28 browser cases pass: 18 eligibility checks in UTC desktop/Tokyo touch
and 10 pending/error/read-only Retry/empty/failed-refresh/membership controls.
Baseline three failures were observed before the fix. New eligibility cases use
normal batched transport; prior query-state tests isolate latency with test-only
unbatching. All browser API data mocked; no real customer records/providers/payment.
Screenshots reviewed; newest eligible package42 has4remaining and membership3credits.
Restart browser checks with `pnpm exec playwright test e2e/27-account-package-eligibility.spec.ts e2e/26-account-package-states.spec.ts`.
Next: owner release walkthrough and existing approval gates; no new package policy.
Restart `pnpm test -- server/packageEligibility.test.ts`; disposable SQL suite
`NODE_OPTIONS='--import tsx --import ./server/testEnv.ts' pnpm test:packages:transactions`
with local MySQL3307 scrubs provider credentials before script imports.

## Account package lookup states — 2026-11-30

Base36b1250d981d4714f55559eb26d78ac6b7b8bdc6; existing draft52. Verify pending/
failed packages look like absence despite successful appointment/invoice reads.
Implement loading/error+read-onlyRetry/known-empty/loaded UI; suppress stale
entitlements after failed refresh. Preserve selectedpackage/booklink/membership
credits and all API/checkout/provider/policy behavior. Synthetic browser baseline
and recovery/empty/refresh checks. Baseline two browser failures confirmed Browse
Packages appeared while packages were pending or failed. Release V1-04 requires
errors instead of false absence. Query status now gates package/membership UI;
error priority suppresses stale credits/Use link and exposes read-only refetch.
Known active package selection and /book?pkg= link unchanged; only successful
packages[]+membershipnull offers Browse. Nonempty inactive or membership-only
results do not prompt purchase. 351 unit/API tests, typecheck/build pass (existing
bundle-size warning). Final10 browser cases pass: desktop/touch delayed package
lookup→error→explicit Retry restores package42 (2of6 used,4remaining) and membership
(3credits); cached success→failed focus refresh hides stale entitlements and retries
successfully; verified empty, inactive and membership-only controls pass. Existing
appointment and$25invoice remain visible; everyAPI request is GET, zeroPOSTs. Exact
UseaSession href remains /book?pkg=42. No API/database/provider/
checkout/policy changes, live data/payment/outreach, merge or deploy.

Browser limitation: to hold only account.packages independently of other successful
reads, the test intercepts served main.tsx and sets httpBatchLink maxItems1. Source
transport/default retries are untouched; production batch latency is not verified.
All API responses are synthetic and nonlocal traffic blocked. Restart with Node22,
pnpm10.4.1 and `pnpm exec playwright test e2e/26-account-package-states.spec.ts`
on local Vite :3000; fixtures intercept API/provider traffic and mutate no backend.

## All upcoming Account visits — 2026-11-30

Base c7bb148bd81811ae5320156c40b322e1d5740249; existing draft52. Reproduce
three-appointment truncation and missing second cancellation. Retain nearest-visit
prominence, render all other visits chronologically, reuse targeted dialogs and
existing rules/copy. Verify distinct mutationIDs, dismissal, stateful refresh and
zero/one/two controls in synthetic browser; providers blocked. Baseline desktop
and touch reproduced only1 Cancel Session control and missing third visit. Replaced
single alsoBooked row with all later visits; sort a copy of upcoming by instant/id,
retain nearest prominence. Named sections include service plus Central date/time
and year for repeated-service accessible context. Both existing dialogs receive
that section's appointment; their rules/copy and mutation handlers are unchanged.
351 unit/API tests, typecheck/build pass (existing bundle-size warning). Initial
check launch encountered missing temporary Node22/pnpm runtime after environment
restart; restored it outside repository and reran successfully with Node22/pnpm10.4.1.
Final18 browser cases pass on Node22:8 new desktopUTC/touch390Tokyo cases plus
existing cancellation-copy6 and Account-move4. Reversed API ordering renders
chronologically; all3 repeated-service visits accessible. Dismiss bothdialogs sends
zeroPOSTs, cancellation submits only990252, reschedule only990253 with expected
old/new timestamps and requestID. First990251 unchanged; stateful refetch/reload
retain results. Zero/one/two controls pass. Restart browser on local QA:
`pnpm exec playwright test e2e/25-account-upcoming.spec.ts e2e/21-account-move.spec.ts e2e/15-cancellation-copy.spec.ts`.
Rehearsal used Vite-only :3000, systemChromium and intercepted stateful API routes;
all nonlocal traffic blocked. No real backend/provider/auth/payment test here;
stateful APIs simulate authoritative refresh and reload, not real persistence.
No API/policy/payment/provider changes, real data, merge or deploy.

## Waitlist active display across Chicago midnight — 2026-11-29

Base dea23ecdfea88125ccdcf75edb8a75df95e916c6, existing draft52. Verify past
preferred dates remain active in Account/owner lists; fix read-time only using
Chicago civil date. Preserve stored status and owner history, same-day/undated
rows, all offer/notification/consent/close-out behavior. Real router/disposableSQL
and foreign-timezone browser checks planned with fixed clocks; no live traffic.
Baseline actual Account/owner active queries included Jan4 rows after06:00Z.
Shared activeWaitlistEntries now applies existing businessWallInput Chicago date
once per read, keeping same-day/undated open rows and excluding past/terminal rows.
Owner Show all/default history and offer lookup are unchanged. No persisted write.
Three real-router/MySQL groups pass:05:59Z versus06:00Z Jan5 2027, UTC/Chicago/Tokyo
runtime consistency, client isolation/auth, all13 owner-history rows retained,
full SQL row/timestamp snapshot unchanged, notification rows0/fetch attempts0.
Backend checkpoint eece7d9a328bf709563882cad8b3f73af2c60f32 pushed/verified.
Four Tokyo browser cases pass using real-router synthetic snapshots, covering
Account active entries/book-soon count and owner active→Show all→active controls
at both clocks. A separately labeled reconstruction of the old status-only
response contract failed all four cases; it was not an old backend rerun.
Browser transport is intercepted (GET only, no mutation/provider traffic), separate
from live SQL/router verification. Fixture e2e/fixtures/waitlist-active.json retains
generator provenance (notes-base16767fd + working tree now committed ineece7d9).
Full351 unit/API tests, typecheck/build pass (existing bundle warning).
Restart `pnpm test:waitlist:active` on disposable local MySQL3307, optionally
WAITLIST_TEST_DATABASE_URL localhost override. Script emits /tmp/yessenia-waitlist-active.json;
copy only verified synthetic output into e2e/fixtures/waitlist-active.json when
refreshing fixtures. Browser command: `pnpm exec playwright test e2e/24-waitlist-active-read.spec.ts`
on local QA; rehearsal used Vite-only :3000 and temporary one-worker systemChromium
config. No production, real authentication,
live provider/customer traffic, merge or deployment. Read-time only: an already
rendered page requires refresh/refetch; no midnight timer/polling added.

## Waitlist outreach-attempt ceiling — 2026-11-28

Base afeca9e83c09777d2a70f9b52bd745c5eb61c466, existing draft52. Reproduce
15 older incompatible requests starving eligible position16. Count at most15
eligible attempted people per invocation, before provider calls, irrespective of
acceptance/channel count. Preserve oldest-first, strict availability, permissions
and notification accounting. Synthetic helper/router/disposableSQL tests planned.
No live data/providers/messages, dependency changes, backfill, merge or deployment.
Both actual SQL entry points reproduced notified0 for position16 before the fix.
Helper now counts attempted entries after fit/channel eligibility and before any
provider call; provider rejection/throw still spends one of15, two channels spend
one. Synchronous/asynchronous errors are isolated per provider, preserving another
channel's acceptance. Rows without acceptance stay waiting. No new row scan cap.
No configured contact skips expensive probing; client permissions remain after
availability, before sends. Positive fit is not cached across provider awaits;
negative fit is also rechecked rather than assuming the schedule cannot change.
Eight disposable SQL groups pass: prior availability controls plus position16 and
16-all-fit controls through actual exact-start helper and owner-date router. Both
all-fit paths attempt exactly15; newest remains waiting. Zero fetch attempts,
synthetic adapters only. Final34 focused waitlist tests,351 total unit/API tests,
typecheck/build/diff check pass (existing bundle-size warning).
Restart: `pnpm test:waitlist:availability`, `pnpm test -- server/waitlist.test.ts`.
No browser UI changed or new real-auth/provider-delivery test; existing acceptance
and strict-calendar tests cover boundaries with synthetic adapters. Large no-fit
queues can require many probes; no stale-positive cache or hidden truncation added.

## Conservative waitlist close-out — 2026-11-28

Base365d1b0134c03f40a155eff15de345cdfcf6aaeb; existing draft52. Reproduce
real booking route closing unrelated waitlist rows via disposable MySQL/Account.
Add nullable server-resolved selection metadata if needed; close only confident
service/variant/enhancement matches for same client/date or open-date. Preserve
ambiguous legacy rows without backfill/reopen, and all offer/payment/consent rules.
Baseline actual router/MySQL reproduction confirmed one Massage60 booking closed
an unrelated OtherTherapy60 request. Added nullable selectionKey (draft0024) from
server-resolved base/variant and enhancement multiset; same client/date/open-date
and open status still required. No price identity, duration-only match, fuzzy
label guess, legacy backfill or historical reopen. Unknown/duplicate/delimiter-
ambiguous selections and mismatched requested duration get null metadata and stay
open; join/offer rules unchanged. Menu has no stableIDs: rename/duration edits
conservatively stop matching. Owner review may be needed for older null-key rows.

Four disposable MySQL groups pass through real join, public booking and Account:
legacy pre0024 row preserved with null key; repeated migration unchanged; exact
service/open-date positives; equal/unequal other services, variant/addon, client,
date/cancelled/legacy separation; retention in Account and future-offer lookup;
identical booking replay preserves a new matching request; Heat75 versus Cold75
remains distinct. Credentials scrubbed, messaging mocks, zero fetch attempts.
25 metadata unit tests +10 pricing tests pass; final full suite339 tests,
typecheck/build/diff check pass (existing bundle-size warning).
Five migration safety groups pass (fresh/repeat, historic upgrade, partial-schema
and two legacy refusal cases). No production schema changes.

Restart: `pnpm test:waitlist:closeout` with disposable local MySQL3307; override
WAITLIST_TEST_DATABASE_URL only to localhost. `pnpm test:migrations`
verifies draft migration behavior. Fixed clock2027-01-01, synthetic Zelle bookings;
real router/database/Account query exercised, no new browser UI or live auth test.
No real provider/delivery verification. RELEASE.md now includes approved-cutover
signed-out sampling of an old exact-service GlossGenius link if one exists; no
real links/settings accessed. No real sends, production, merge or deployment.

## Waitlist date link and duration fit — 2026-11-28

Base f792b57f66874c8163bba5d20ed825fa5dc6563a; existing draft #52.
Implement selectable Central-date deep links, strict shared availability checks
for total waitlist duration, exact freed start versus manual whole-date semantics.
Preserve service choice, final booking checks, permissions, acceptance accounting
and existing activation. Fixed-clock synthetic browser/helper/disposable database
validation planned; no production/providers/live messages, merge or deploy.
Implemented: shared queryOpenSlots with strict configured-calendar verification,
per-row total duration, exact cancellation start versus explicit manual-date mode.
Historical notified rows remain untouched. Fixed-clock real MySQL/helper/owner
route rehearsal passes four groups: Jan4 2027 hours09–17, occupied09–14:45 and
15:45–17, buffer15 → only30 fits15:00, not45/60/90; 45 is stored30+15 enhancement.
Noon cancellation does not advertise another opening; manualdate does; repeated
notified row skipped; newly occupied slot and disabled day send nothing. Two mock
email acceptances, zero fetch attempts, credentials scrubbed, fresh database
retained. No live calendar or delivery verified. Run `pnpm test:waitlist:availability`
with local MySQL3307 (WAITLIST_TEST_DATABASE_URL override, localhost only).

Browser implementation preserves service/slot choice and ref/pkg context; date
hint applies once after hours load with shared strict Central civil-date parsing
and existing enabled-day rules. No new future booking horizon (none exists).
Backend checkpoint `b7e6736f8014f49bf1ee0107939d920b9ff72110` pushed/verified.
Final validation:22 focused cases,314 total unit/API tests, four MySQL groups,
typecheck/build and diff check pass (existing bundle-size warning).28 browser
cases pass:12 date-link/competition plus16 existing customer-timezone controls.
New cases cover Tokyo/Chicago/UTC cross-year link, preserved ref/pkg in request,
manual date override, malformed/nonexistent/out-of-format/past/disabled dates,
Central today when Tokyo is already tomorrow, and conflict after page open with
no false confirmation. Browser APIs are intercepted; SQL/helper verification is
separate. Fixed clocks; no live delivery/calendar verification. Restart browser:
`pnpm exec playwright test e2e/23-booking-date-link.spec.ts e2e/17-customer-timezone.spec.ts`
on local QA; this rehearsal used Vite-only :3000, temporary systemChromium config,
no backend, all API requests mocked and nonlocal requests aborted.
Final transactional booking check,
channel permissions and provider activation unchanged.

## Waitlist provider acceptance accounting — 2026-11-28

Base `98668a52e430a159a7421a12d4c007e2b651e6da`, existing draft PR #52.
Goal: retain waiting status/count zero unless an eligible provider accepts; count
once for two successes. Verify actual helper and owner action with synthetic
adapters/browser mocks, preserve eligibility/channel permissions and activation.
Owner copy must distinguish acceptance from delivery. Separately record existing
/book?date= preselection and service-duration fit limitations; no scope expansion.
Implemented: only an eligible adapter returning success advances status/time and
count; two channels count once. Owner toast/subtitle distinguish submission
acceptance from delivery and no longer mistake zero acceptance for an empty list.
Historical notified rows remain untouched and are not retried.

Baseline actual helper/router tests reproduced five failures (disabled providers,
blocked/opted-out SMS with email disabled, both returned failures, both rejected).
All 14 focused tests now pass, including mixed rejection/success in both directions,
two successes, later eligibility, no notified replay, cap/past-date and owner guards.
These run the actual helper and admin router with stateful fake DB and provider
adapters (real SMS permission predicate); no SQL or live delivery verification.
Two owner browser cases pass (desktop1440/touch390): actual Notify click/tap,
zero acceptance retains waiting, later acceptance updates one row, exact toast,
refetch and reload. All browser APIs are intercepted, nonlocal requests aborted;
this is UI-contract testing separate from real-router tests, not end-to-end SQL.
Final checks: 306 unit/API tests, typecheck, build and diff check pass (existing
bundle-size warning). Restart: `pnpm test -- server/waitlist.test.ts` and
`pnpm exec playwright test e2e/22-waitlist-accounting.spec.ts` on the local QA stack.
Rehearsal browser runner used Vite-only :3000 and a temporary Playwright config
with one worker/system Chromium, no application backend or providers.
No production, real providers/messages,
merge or deploy. Separate source-confirmed gaps are recorded in RUNBOOK.md:
/book?date= is not consumed, and freed-slot duration fit is not checked by helper.
Next owner acceptance must account for those gaps and existing activation gates;
neither is silently fixed or approved in this bounded checkpoint.

## Account move visibility rehearsal — 2026-11-28

Verified base `79199825f0e784ed92216365140a71e0bfc10ae0`; notes checkpoint
`6c02912e4e1d2007390db5d6d4400fedac9861d4`. No application change required:
Account already refreshes the authoritative appointment list after success.

- Four stateful browser cases pass: UTC desktop1440 and Tokyo touch390, successful
  move and rejected move. Actual Account controls submit Dec4 6PM Central
  (`2026-12-05T00:00Z`) → Dec7 3PM Central (`2026-12-07T21:00Z`). Pending state
  retains the old card; success/refetch/reload shows one appointment at the new
  date; failure/reload preserves the original and never shows a success toast.
- Three real-router/disposable-MySQL groups pass: advertised availability, exact
  persisted start/end and fresh Account reads, three identical UUID retries with
  one revision increment/receipt/local owner notification, ownership/read isolation
  and anonymous denial. Providers unconfigured; fetch attempts zero; customer
  SMS/email records zero; recovery intents held. This is separate from browser
  API mocks, not a full browser-to-database test or real authentication test.
- Owner walkthrough now distinguishes Account visibility, optional Calendar
  invite, later reminder and an immediate receipt. Self-service sends no immediate
  customer SMS/email; adding that receipt remains an owner decision.

Restart: `pnpm test:account:reschedule` creates and retains a new synthetic database
on localhost:3307 (override via ACCOUNT_RESCHEDULE_TEST_DATABASE_URL, local only).
Browser: `pnpm exec playwright test e2e/21-account-move.spec.ts` against the local QA
stack. This rehearsal used Vite only on :3000 plus a temporary Playwright config
(testDir=e2e, testMatch=21-account-move.spec.ts, workers=1, system Chromium);
all API requests were intercepted and nonlocal requests aborted. No live identity,
Calendar invite/delivery, production data or deployed scheduler verified. No
runtime, auth, provider, payment or policy changes. Existing activation/owner gates
remain open. Validation: 292 unit/API tests, typecheck, build and diff check pass;
build retains the existing bundle-size warning. Four browser cases and three
real-router/MySQL groups pass as detailed above.

## Login Contact recovery navigation — 2026-11-28

Verified base27487a9239e3b311fd07e9a32e370a30ea6c7215. Scope: accessible Login
Contact link and booking-email hint; click/tap Account→Login→unavailable sign-in
email→Contact on desktop/narrow screens. Existing callback emits link_expired for
missing, used or expired tokens, so targeted recovery copy can use that signal.
Implemented a permanent native Contact anchor with an accessible touch target,
visible email label and associated booking-email hint. Existing link_expired gets
invalid/expired recovery wording; other auth errors retain generic wording. Auth
and send-request handlers are untouched; no account-existence disclosure added.

Baseline desktop and touch390 cases reproduced the missing Contact exit after the
existing mocked503 email-unavailable response. Five callback tests pass against the
real registered handler with fakeDB: missing/unknown/used/expired → link_expired;
lookup exception → auth_failed, without token/user/session/cookie writes or sends.
All 11 focused Chromium cases pass: desktop1440 and touch390 Account→Login→mocked
unavailable-email→Contact by click/tap, invalid/expired and generic-error recovery,
existing signed-in Contact entry and four Contact outcomes. Exactly one synthetic
email request is captured; recovery navigation sends no Contact form. All 292
unit/API tests, typecheck and build pass (existing bundle warning); diff check passes.

Limits: mock API/auth/provider responses and emulated touch viewport, not physical
handset, real mailbox/login, provider activation or full historical browser suite.
No real sign-in links or Contact forms delivered. Reviewer limits are in RUNBOOK;
next remains existing owner/provider/cutover gates. No auth protocol, account-existence,
provider/policy changes, real data, merge or deployment. Unpublished experiments remain
outside this checkpoint.

## Contact fallback outcomes — 2026-11-28

Verified base46acf4891b3a67072ab299239ddddfb8dd955e82. Scope: Contact received-only
confirmation, no reply-time/cancellation promise, existing Privacy notice link, and
uncertain-receipt error retaining form with configured direct contact guidance.
Persistence/processing/provider/policy behavior stays unchanged. Contact now confirms
inquiry receipt without reply timing or confirmation of appointment changes. Error
copy says receipt is uncertain, keeps every field, and offers configured phone/email
links or an explicit missing-details fallback. The existing Privacy notice replaces
the blanket no-sharing claim; no disclosure/policy content was changed.

Baseline configured success/error browser cases failed against prior copy. All12
focused browser cases pass: six existing cancellation scenarios, two Contact-entry
checks, and four Account→Contact success/error × configured/missing details cases.
Each new case follows the actual Account refund-review Contact link, records exactly
one synthetic inquiry payload, checks pending disablement, and verifies error fields
remain intact without auto-resubmission. All four Contact cases passed again with
the final receipt-only wording. All 287 unit/API tests, typecheck and final build
passed (existing bundle-size warning). Error screenshot visually confirms retained
fields, receipt uncertainty, direct links and the Privacy notice. Diff check passed.

Reviewer note in RUNBOOK separately explains that ingestAndProcess can insert the
message before later processing throws; retries may duplicate inquiries. This is
source inspection, with error-after-capture emulated in browser fixtures, not a DB
failure injection. Real login/provider delivery, production persistence and full
historical browser suite were not verified. Form retention lasts only on this page.
Next remains owner walkthrough and separately authorized provider/cutover gates;
no backend, policy, real sends/data, merge or deployment changes.

## Reminder reschedule race — 2026-11-28

Base481762e108fa80d5ca56e58616af7745f13a1be7 verified. Goal: condition reminder
success markers on the observed schedule/effects revision and eligible row; recheck
before a later channel while preserving ordinary both-channel sends. Keep accepted
old-slot message evidence accurate; no recall claim. Existing reschedules clear the
marker and advance effectRevision. Implemented atomic marker predicate across ID,
client, start/end, revision, eligible status and unset marker. Revalidation before
both providers allows an existing marker for unchanged same-pass email. Accepted
old-slot SMS/email bodies are recorded even when the comparison rejects the marker.

Baseline real-worker tests reproduced three races: SMS A→B, SMS A→B→A and email
acceptance during a move. All eight new deferred-provider cases and the existing
13 reminder-date/eight SMS-guidance cases pass (29 focused). Five disposable MySQL
regression groups pass with actual customer rescheduling: eight concurrent marker
writes succeed once; moved/returned schedules fence stale writes; overlapping move
and mark leave new slot unmarked; identity/time/revision/status checks preserve
unrelated rows; completed/confirmed eligibility is unchanged. Both DB helpers reject
unavailable DB. Synthetic database retained: yessenia_reminder_races_1795832097552.
All 287 unit/API tests, typecheck and build pass (existing bundle-size warning);
diff check passes. The prior date wording and Account/Contact SMS checks remain green.

Limits: revalidation cannot recall a provider-accepted old message, nor prevent a
move in the gap between recheck and acceptance. This patch fences marker writes,
not distributed delivery across concurrent workers. Real providers/data, deployed
scheduler and browser flows were not exercised. Use pnpm test:reminders:transactions
for local synthetic DB checks; next remains existing owner/provider/cutover gates.
No schema, policy, payment, provider, production, merge or deployment change.

## Reminder actual appointment date — 2026-11-28

Verified basec5cbd64afb0525c9aebe9119c48e25e70528c328. Scope: replace unconditional
tomorrow in reminder SMS/email subject/plain/HTML with appointment Central date/time.
Keep the 1–26h window, quiet hours, gates, status, markers/retries, payment/policy and Account/Contact
guidance unchanged. Implemented actual Central weekday/date/time in all four
customer surfaces, including removal of the email closing's tomorrow claim.
The scheduler/worker implementation and existing cancellation guidance are untouched.

Evidence: the new worker regression reproduced six failures before the template fix.
All 13 worker cases now pass: both requested sending clocks under UTC and Tokyo;
UTC-next-date/Central-evening control; Gmail fallback; recipients/channels; successful
markers and repeat-pass skip; quiet hours; failed sends retry; opt-out/email independence;
cancelled/no-show suppression. All 279 unit/API tests, typecheck and build pass
(existing bundle-size warning); diff check passes. Fake DB returns appointment rows
through the worker's actual queried window; providers capture all outbound payloads.

Limits: no live sends, provider access, real database, deployed scheduler, email-client
rendering or full browser suite verification. This patch changes message copy only;
no scheduling, payment, cancellation-policy or opt-out behavior changes. Next remains
owner walkthrough and separately authorized policy/provider/cutover gates. No merge
or deployment; original unpublished communications experiments remain untouched.

## SMS cancellation guidance — 2026-11-27

Verified base0e3078ef380ed5bb3b12be47de24060f649a0ce9, draftPR52. Goal: replace
reply-CANCEL appointment SMS instructions with existing Account cancellation and
Contact fallback; preserve status, forms/payment and cancellation policy wording.
Twilio documents CANCEL as a default long-code opt-out keyword; actual production
sender configuration is unknown. Inspect/correct runbook STOP/texts-switch/Blocked
claims against actual guards without changing handling. Implemented canonical
/account and /contact SMS directions via the existing configured-base/Railway resolver;
without a base, use explicit website navigation rather than inventing a URL. Booked
versus confirmed wording, pending forms/intake links, Zelle/payment and policy text
are unchanged. Incoming keyword handling remains unchanged; misleading comments
now acknowledge Twilio's independent CANCEL semantics and SMS-only switch scope.

Runbook review distinguishes guarded SMS, campaign/bulk email and unguarded email
paths; STOP, Appointment texts and Blocked are not universal email suppression.
It also corrects the existing Review everything recommendation: current resolveAction
still permits automatic replies in that mode; Paused/Human only stop automatic
conversation replies but not unrelated sends. No AI behavior or experiment changed.

Validation: six focused assertions failed against old templates; after correction,
all266unit/API tests pass, including eight new mocked outbound/template cases for
booked/confirmed, reminders, canonical/Railway/no-base fallback, SMS guard and intake
preservation. All8browser cases pass (six existing cancellation scenarios and two
Account sign-in/missing-visit Contact entry checks); typecheck/build/diff checks pass.
An initial missing serviceType in the synthetic fixture was corrected before final
passes. Browser APIs/auth and outbound providers were mocked; no real messages.

Limits: live sender/opt-out configuration, phone link rendering, live sign-in/provider
delivery and full historical browser suite were not verified. No database mutation
or policy/guard/provider behavior change. Existing24/48-hour owner decision and all
activation/cutover gates remain open. Next: owner walkthrough and separately approved
provider verification; no production, real sends, policy decisions, merge or deploy.

## Full-year customer completion summary — 2026-11-27

Base98631ecbf224ab99be2982219df2953511660938 verified; preserve owner walkthrough.
Goal: replace capped-list Account totals with server-side client-scoped Central-year
aggregates, keep recent history capped at20 and avoid implying scheduled time was
measured attendance. Calendar has an explicit owner Mark Complete action and stored
completed status; count only that recorded status, without reclassifying legacy
confirmed/scheduled visits. The server now returns three scalar annualSummary fields
from SQL COUNT/SUM over clientId + completed + Central year [start,nextStart).
Account labels visits marked complete and scheduled hours for those visits; no
favorite or measured-hours claim is derived from the capped recent list. No profile
returns explicit zero; missing/error summary renders unavailable, not false zero.
Legacy unmarked treatment is an owner question added to the existing walkthrough.

Baseline browser reproduced24completed visits displayed as19sessions/19hrs; the
upcoming-only account claimed1session/1hr. All258unit/API tests, typecheck and build
passed (existing bundle warning). All21Chromium tests passed, preserving16Tokyo/Chicago
timezone cases and adding repeat/upcoming-only/fractional/missing/error summaries.
Four real disposable MySQL/API groups pass:24completed visits=1440scheduled minutes;
Central inclusive/exclusive boundaries and rollover under UTC/Chicago/Tokyo; own-client
scalars/rows and20recent cap; excluded statuses, upcoming-only/unlinked zero,
anonymous denial and missingDB rejection. No outbox rows were written. Latest synthetic
DB retained:yessenia_account_summary_1795796420002. Screenshot visually confirms
24marked-complete visits/24scheduled hours while20past rows remain displayed.

Restart: `pnpm test:account:summary` with local disposable MySQL on127.0.0.1:3307;
customer browser cases are e2e17 and18 with all APIs/providers mocked. Live login,
actual attendance, production legacy data and provider delivery were not verified;
full historical browser suite was not rerun. Next: owner decides evidence/process for
legacy completion and existing cancellation/activation/cutover gates in RUNBOOK.
No production, backfill, providers, policy changes, merge or deployment.

## Customer Central calendar correction — 2026-11-27

Starting from verified PR #52 head 614b22e058675e81956f7dcd0119435cd73c6fe1;
the pushed owner cancellation walkthrough is preserved. Goal: Central calendar-day
Today/Tomorrow badges, booking month/past-day controls and Account reschedule minimum;
align the adjacent Account annual summary to the same Central year. Stored instants,
server slot authority and payment/cancellation policies remain unchanged. Synthetic
Tokyo/Chicago fixed-clock browser regressions will cover year rollover and DST.
Implementation: shared Central civil-day distance replaces elapsed-hour rounding;
booking initializes/resets to the Central month and compares past dates against the
Central day; Account uses Central date minimum and year grouping. No timestamps,
server availability rules or ordering changed. No production/provider access needed.

Baseline browser evidence: Tokyo opened January instead of December and used a
January 1 reschedule minimum at December 31 10AM Central. Same-day Today badges
failed in both zones. Tokyo annual summary failed; Chicago booking/year controls
passed. Actual booking/reschedule mutation fixtures retain server-provided timestamps.
Validation: all 258 unit/API tests, typecheck and build passed (existing bundle-size
warning). All 16 focused Chromium cases passed in Tokyo and Chicago: same-day Today,
tomorrow under 24 hours, spring/fall DST, true Central midnight, annual year grouping,
booking query/create and reschedule minimum/submit. An independent baseline replay
also reproduced December 31 disabled after navigating back from the wrong month;
the exact fixed BookingPage source was restored and both targeted booking cases
passed again (2/2).

Limits: all browser auth/API responses are synthetic and external requests blocked;
no live login, database persistence, provider delivery or full historical browser
suite was exercised. Fixed-clock cases load the flow at each boundary, not a tab
kept open through midnight. Next: owner walkthrough/policy decisions and separately
authorized integration/cutover gates in RELEASE/RUNBOOK; no merge or deployment.
Original unpublished communications experiments remain in the separate checkout.


## Owner calendar Central timezone — 2026-11-27

Base36b3428bad5c657060a6fa0c2fe6dbd9c632dd55 verified against PR branch.
Scope: owner calendar grouping/display and wall-time form conversion, admin-create
push, strict DST input handling and affected block regressions. Existing instants
remain authoritative. Work in isolated cancellation worktree; original unpublished
experiments untouched. No production, providers, payment/policy/preference changes or real sends.

Implementation checkpoint: shared browser-safe Central helpers drive owner calendar
month/day arithmetic, labels and forms. New gap/fold wall inputs fail explicitly;
unchanged reschedules retain authoritative start/end instants, including seconds
and the second fold. UTC admin-create push uses established Central formatters.
Blocks appear on every overlapping Central day; query end is exclusive next Central
midnight. First recurrence preserves the saved instant. Future recurrence explicitly
retains UTC-baseline forward-gap/earlier-fold behavior independently of host timezone;
its elapsed duration is unchanged. Final weekly midnight tails survive DB selection.
No historical records were rewritten and no production incident is established.

Checkpoint validation: typecheck, all 256 unit/API tests and build pass (existing
bundle warning). Block tests 10/10 pass under UTC, Los Angeles and Tokyo; synthetic
MySQL spring/fall midnight-tail/cutoff checks pass. Admin 7 and reschedule 13 database
scenario groups pass, retaining duration/conflict/package semantics. Browser UTC
cases pass and Chicago/extra overnight display checks are finishing; final browser
results will follow in a separate documented checkpoint. Initial clock-shim failures
were test artifacts: native browser helper checks passed and the shim was removed.
New ambiguous wall inputs intentionally require choosing an unambiguous time; no
first/second-occurrence picker is added. Provider/production validation remains gated.

Final browser checkpoint: implementation 790a8baa9db681ba5a9facaf679cd2a0190ab22d
was pushed and remotely verified. All 16 focused Chromium cases now pass (8 each in
UTC and America/Chicago), using native browser Date and synthetic owner API fixtures.
Actual form submits are decoded/asserted for exact UTC start/end instants: winter
Dec 4 18:00→Dec 5 00:00Z; summer Jul 4 18:00→Jul 4 23:00Z. Display/day grouping,
reschedule prefill and changed submit, block start/end/until, exclusive month query
bounds across DST, overnight blocks on both days, gap/fold rejection with no writes,
and unchanged second-fold seconds/ms/end all pass. Final typecheck also passed.
No application bug remained after removal of the test-only clock shim.

Limits: browser API/provider responses were mocked; actual database range/transaction
semantics were separately verified on newly created synthetic MySQL databases.
Real owner login, production data, provider calendar sync/notifications and a full
live-style end-to-end suite were not exercised. Prior unpublished experiments are
unchanged. Owner policy/activation/cutover gates remain open; no merge or deployment.


## Email-first booking and Central alerts — 2026-11-25

Base: verified a0bee1b856c86a32f994fae0e2d74c33b608f01c. Scope: optional SMS
consent on normal Review only and Central date/time on owner online-booking alerts.
Preserve waitlist consent, prior preferences/opt-outs, stored instants, payments and
package/cancellation rules. Use a new synthetic database and mocked providers;
Unpublished experiments remain untouched in the separate original checkout.
Policy/activation gates stay open.

Implemented: normal Review permits unchecked optional appointment texts. Fresh
unchecked guests use email-only, checked guests use both; existing customer channels,
consent timestamps and opt-outs are not overwritten by an unchecked box. Waitlist
requirements and shared provider defaults were not changed. Owner push and persisted
booking-alert description use existing Central date/time formatters; stored instant
and availability/calendar date remain unchanged.

Evidence: 242 unit/API tests passed; the two owner-alert API cases also explicitly
pin UTC. Seven isolated MySQL public-booking groups passed, including preservation
of prior consent/channel/opt-out on unchecked repeat bookings. Two real local browser
journeys (fresh Zelle guest unchecked/checked) passed: exactly one appointment and
one mock confirmation email each, zero SMS unchecked and one SMS checked. Friday 6PM
Central equals midnight Saturday UTC; persisted alert and customer-selected time agree.
The mocked API captures both owner push and persisted alert using that same instant.
No real owner push/provider delivery was exercised. Existing bootstrap runs only in
the new synthetic fixture DB; no production or unpublished experiment was used.
Initial browser fixture used unavailable 6:15PM; corrected to offered 6PM grid slot.
Old UTC owner-alert behavior was reproduced by temporarily running the new regression
against baseline router code, then restoring and passing the fix. The original Review UI was also reproduced blocking unchecked Confirm Booking;
fixed sources were restored afterward. Final typecheck and production build passed
(existing bundle-size warning). Real email/SMS delivery, owner push and calendar
provider mutation were not tested or enabled. Next: retain open owner-policy and
activation gates; no payment, cancellation, package or campaign changes in this patch.
Implementation checkpoint138c8c0 was pushed and verified. Follow-up makes the two
browser controls choose distinct standard-time Fridays in any season; both focused
browser journeys passed again (2/2). This follow-up changes fixtures/notes only.


## Documentation portability — 2026-11-25

Base: verified PR #52 and feature-branch head `08fbfd4d42ba9ea2ee92413b48b90aa4a485b7c0`.
Goal: retain uppercase TODO.md as the restart document and remove its redundant
case-colliding lowercase pointer. Tracked-reference search found no consumers of
the lowercase path; README, RUNBOOK and AGENTS already use uppercase TODO.md.
The existing cancellation and release handoff content is preserved. Prior unpublished
communications experiments remain untouched in the separate original checkout.
Validation: fresh Git-tree export passes README → TODO restart/handoff checks; all
5 relative links in the five root entry-point documents resolve, and 337 tracked paths
have no case-fold collisions. Previous TODO content is retained except the obsolete
pointer note. No Windows/macOS filesystem was available; this verifies path
representability, not a native case-insensitive OS checkout. Runtime suites were
not rerun for this docs-only change. The 240 unit/API and six targeted synthetic
browser passes belong to cancellation checkpoint 08fbfd4d, not this documentation
checkpoint. Owner cancellation-policy and live activation/cutover gates remain open.


## Cancellation messaging — 2026-11-24

Verified baseline `20127db1aa562bf60493be1f9414ac0398e8c5df`; isolated worktree
/workspace/yessenia-cancellation. The original checkout retains unpublished AI/campaign
experiments; none belong in this patch. Goal: truthful pre-cancel and refund-result
copy and owner notifications with synthetic browser/API regressions. No change to
refund actions, 48h cutoff, counters or package returns. The general 24h copy versus
card-refund 48h decision remains owner-owned and is recorded in RUNBOOK.md.

Completed: confirmation describes eligibility/attempts rather than promised money;
post-response feedback reports accepted refund requests without claiming bank posting.
Failed/missing-reference refunds surface a persistent /contact link. Owner notices
use paid status and refund outcome, never infer retained money from cutoff alone.
A presentation-only refundNeedsReview response flag also handles cancelled retries.

Validation: typecheck/build and all 240 unit/API tests passed (8 new cancellation
cases); all 6 synthetic browser cases passed. API mocks assert unchanged refund calls,
refund-status writes and cancellation helper invocation. Browser tests intercept all
API requests and block external requests; no database or application API server is
needed (local Vite only). No providers, payments or notifications were contacted.
Initial test harness errors (unsupported matcher, wrong button label) were corrected;
final suites passed without skips/retries. Full database/browser suites were not rerun
because accounting/payment implementations were unchanged. Build retains bundle warning.
Next: owner resolves 24h general-policy versus 48h automatic-card-refund discrepancy;
other release/provider/cutover gates remain unchanged. Publish only this scoped diff
and preserve the separate unpublished communications experiments in the original checkout.


## Active session — 2026-11-03

Goal: continue delivery from current main with a PMO assessment and tested local
fixes; preserve customer data and Zelle-at-visit payment design. Starting tree was
clean at `dc42574b2c5ff76698333f4db26924c1bcb4dd9f`, also verified as remote main.
Working branch: `codex/yessenia-delivery-foundations`. No AGENTS.md or repository
.agents/skills instructions were present initially; AGENTS.md now preserves the
requested continuity workflow for future sessions. Granola research is complete for
available access: no relevant notes in the last 30 days on the Pariveda account;
transcript access denied by plan. Older requirements remain unknown.
Completion target is a finished usable product. This work prepares a production-ready
release candidate; actual provider activation and live cutover remain separately gated.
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

## Continuation — durable postcommit recovery (mock execution only)

Base: clean `f8e51e5287a7a0ffdd5765fbeac2df0221ca6a60`, same branch.
Goal: persist revisioned future-effect records atomically with appointment changes,
then verify bounded leasing/retry/crash recovery through injected mock adapters.
Existing inline provider paths remain unchanged. New records are permanently tagged
record_only and held; they are not an authorization to replay historical sends or
refunds. Only explicit localhost synthetic fixtures use the mock execution lane.
No worker startup hook, real adapter, credentials or provider settings will be added.
Refund eligibility is recorded for review under existing rules, never executed by
this worker. Implementation also moves own-account cancellation counters into the
transaction using the existing 48-hour/three-strike rules. Owner policy remains pending.

### Recovery checkpoint implementation and evidence

- Migration 0021 adds effectRevision, held appointment_outbox records and a worker
  claim mutex. Booking, customer/admin move/status, cancellation and intake/conditional
  confirmation hooks record atomically; identical/no-op retries add no effects.
  Gate confirmation records a confirmation_observation without superseding pending
  booking work. Historic rows start at revision 0; no historical effects are backfilled.
- Records contain IDs, lifecycle times/status and cancellation eligibility only;
  no clinical answers/notes, contact details, credentials or payment references copied.
  Per-channel message preparation/recipient consent belongs to the next live adapter
  migration. Existing inline provider calls remain unchanged and can still fail after
  commit; record_only is not a delivered status and never becomes runnable automatically.
- Mock worker imports no provider integration, has no server startup hook, verifies
  actual mysql2 connection host is loopback and rejects production/custom streams/sockets.
  It only executes explicit mock fixtures, always excludes refund_review, bounds claims
  and leases, caps attempts at five (default three), backs off and fences acknowledgements.
  Stable outbox IDs deduplicate idempotent mock delivery across restarts.
- Ambiguous non-idempotent outcomes, exhausted ambiguity, changed provider contracts,
  and effects accepted after a revision change require reconciliation. Older uncertain
  or pending-ambiguous effects block newer same-kind dispatch, including during backoff.
  Do not reset those states blindly. No exactly-once live-delivery claim is made.
- Own-account cancellation counters and existing three-strike auto-flagging now commit
  with cancellation/package return. Refund review captures the existing 48-hour boundary
  at cancellation time; the new worker cannot refund, including in mock mode.
- Verified: 19 synthetic MySQL recovery groups (rollback, commit-before-worker crash,
  eight workers, lost acknowledgement, stable-key replay, pre-dispatch crash, stale
  lease/revision, ambiguity/backoff/exhaustion, channel partial success, cancellation
  conservation and policy preservation); 13 move groups; 6 intake groups; 15 package
  groups; 5 migration groups. Full browser suite: 17 pass / 1 optional Stripe skip.
  Unit/API suite: 163 tests including 11 worker boundary checks. Typecheck/build pass;
  pre-existing client bundle-size warning remains. Only local synthetic databases used.

## Continuation — Gmail trust boundaries and existing booking/admin integrity

Base: clean `96fe9bb99c4790b3b1aaa96c16c4889b9cb91757`, existing feature branch.
Confirmed flaws: Gmail OAuth start/callback lack admin and state checks, accept a
request-selected origin, and overwrite the business email; push accepts unsigned
requests and uses notification historyId as its starting cursor, acknowledges failed
fetches and launches untracked processing. Planned fix: session-bound single-use
OAuth state, pinned origin, verified Pub/Sub identity/audience/subscription, dedicated
mailbox/cursor plus durable message receipts, bounded pagination and explicit expired
cursor/uncertain-processing states. No automatic historical full sync or new grants.
Existing broad OAuth scopes are retained pending owner least-privilege review.
Independent package: atomically apply admin time/status edits with synthetic tests.
Nonpackage retry identity will be assessed within this bounded delivery scope.
No mailbox/provider/security settings changes; all verification uses mocks/synthetic data.
Held recovery records and disabled live recovery remain unchanged.

### Gmail/admin/public-booking checkpoint — implementation and evidence

- Migration 0022 adds hashed, expiring, single-use OAuth state tied to effective admin,
  exact session and configured origin; dedicated Gmail mailbox/cursor/generation and
  durable inbox receipts. Callback stores the mailbox separately and never overwrites
  business contact email. Start/callback reject nonadmins, replay and request-chosen origins.
- Push verifies Google-signed ID token, exact audience, verified service-account email,
  issuer/expiry, subscription and mailbox before provider reads. Fetch starts at the
  stored cursor, paginates/deduplicates, and commits all messages with cursor advancement.
  Transient failures return retryable503; expired/uninitialized history requires explicit
  resync. Downstream crash/ambiguous outcomes become visible uncertain receipts, not
  blindly replayed sends. Concurrent ingestion now uses its actual insert ID rather than
  the latest message for a client. No real Gmail/LLM/send calls used in verification.
- Watch response persistence cannot overwrite an unprocessed cursor or silently repair
  expired history; an approved new baseline invalidates in-flight sync claims. Watch
  setup/renewal helpers are validated but not automatically wired or invoked. Old mailbox
  identity and scope are not guessed from business email. Broad existing OAuth scopes
  remain unchanged pending owner grant review; no credentials/grants were configured.
- Atomic admin update derives time range from the locked original, then commits combined
  edits, package draw/return, once-only no-show count and one effect revision together.
  Failed status/credit/effect writes cannot leave a partial time move. Existing owner
  hours override and local buffer/conflict policies remain unchanged.
- Migration 0023 adds ordinary public request receipts. Client resolution/create, booking,
  request receipt and held effects commit together under schedule guard. Full normalized
  contacts/selection/consent/referral/notes must match for replay; request ID alone never
  reveals booking details. Mismatched existing contacts require sign-in/contact correction.
  Identical retries suppress provider effects and preserve pending-payment recovery state.
  The browser persists UUIDs across failures/reloads for ordinary and package bookings.
- Stripe interruption replay does not recreate checkout or claim payment confirmation.
  Configured Stripe's existing upfront-charge behavior was preserved; Zelle stays default.
  Historical bookings are not backfilled; held recovery execution mode remains unchanged.
- Validation: 209 unit/API tests, including39 mocked Gmail adapter/HTTP/ingestion cases;
  9 Gmail SQL groups,6 admin SQL groups,6 public-booking SQL groups,5 migration groups,
  6 intake groups,13 rescheduling groups,15 package groups,19 recovery groups; typecheck
  and build passed (existing bundle-size warning). Final combined browser suite:
  **18 passed,1 optional Stripe skip**. An earlier socket-disconnect in intake load
  passed both its focused rerun and the final full suite. No expected-failure marker
  or test retry setting was added. Implementation checkpoint0451435 was pushed and
  remote-verified; this follow-up records the completed combined verification.
  Synthetic databases only. One browser startup attempt raced server readiness and hit
  the environment's pnpm auto-start path; rerun uses the health-checked stable server.

## Continuation — finite finished-product v1 release candidate

Base: clean7552c689c965d7942b3a7e7d0c4d96ed3d45c571 on the existing feature branch.
User clarified finished usable product; stop asking generic test-ready/live questions.
Goal: finite practice-management v1 contract, coherent truthful customer booking/forms/
payment instructions/account states, usable owner schedule/intake/payment visibility
and visit controls, explicit manual recovery, role verification, actual synthetic backup
restore rehearsal. Existing Zelle-at-visit design remains. Optional commerce/automation
is retained but not represented as verified v1 production capability. No new provider
settings, credentials, real sends/payments, production data access, merge or deployment.
Historical customer records are not reclassified. See RELEASE.md for the finite matrix.

### Finished-product candidate checkpoint — implementation and evidence

- RELEASE.md defines ten finite core acceptance areas, conditional/deferred features,
  recommended owner defaults, and exact activation gates. The finished-product goal
  is settled; optional automation and commerce are not expanded to fill the backlog.
- Customer booking, intake and account screens distinguish saved/confirmed/paid,
  surface load failures, and avoid unverified email/payment promises. Package-covered
  visits never request a second Zelle payment. Redirect query strings cannot prove
  paid or active purchases, and cannot erase a saved cart.
- Owner Calendar now exposes forms-on-file and payment readiness, client/forms and
  invoice links, explicit manual confirmation, cancel/no-show/complete controls, and
  visible errors. Historical form presence semantics are preserved. Invoice Paid is
  bookkeeping only; RUNBOOK describes daily operations and manual recovery.
- Public contact no longer overwrites existing client names/phones. It waits for the
  persistence pipeline and returns a sanitized failure rather than false success.
- Shop Zelle checkout is explicitly a manual inquiry: no order, reserved stock or
  package activation is promised. Contact the practice before paying for selections.
- Verification on Node22: typecheck, 232 unit/API tests and production build passed.
  Migration5, admin7 and public-booking6 SQL scenario groups passed this checkpoint.
  Earlier intake/package/reschedule/outbox/Gmail suites remain unchanged and passing
  at their documented checkpoints. Build retains its large-client-bundle warning.
- Actual mysqldump/restore rehearsal passed3 groups: all38 tables including migration
  journal preserved byte-equivalent row snapshots; repeat migrate was a no-op;
  package balance and appointment/intake links intact. Synthetic databases retained:
  yessenia_restore_1793670956780_source and _restored. Private local artifact
  /tmp/yessenia_restore_1793670956780.sql, SHA256
  f0e6a51578410362ac032a0e22d142adf1cf46379f744d0fb97a22509d5cc168.
  No production backup or data was accessed, and no dump is committed.
- Combined browser validation:25 passed,1 optional Stripe skip (no credentials).
  Includes actual synthetic owner invoice draft→sent→paid, persisted paidAt/total,
  separate customer balance isolation and customer admin-write denial. No notification
  or provider transfer occurred. This is not live-provider or production-readiness proof.
- Candidate acceptance: V1-01 through V1-09 have local executable evidence; V1-10
  operating documentation is complete, with owner walkthrough/acceptance pending.
  RELEASE.md lists the remaining real-provider, historical-data and cutover gates.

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
| Admin | CRM and owner tools; time/status/package/no-show edits now atomic with held effect records | Owner workflow acceptance, provider effects and financial reconciliation |
| Payments | Zelle at visit; Stripe checkout/webhooks/refund/card plumbing | Zelle shop returns instructions without saved order; manual package fulfillment undecided; live/test-provider verification absent |
| Communications | Twilio signature checks, Resend/Gmail sends, calendar sync and AI review modes | Gmail authorization/push/cursor protections tested with mocks; approved baseline, watch lifecycle wiring and provider readiness remain |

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
- [x] Atomic record-only effect intents and mock-only crash/retry worker with fencing.
- [x] Own-account cancellation counters/flags commit once with the cancellation.
- [ ] Production postcommit recovery: prepare per-channel payloads, migrate inline calls,
  provider-specific idempotency/reconciliation, and authorized integration validation.
- [x] Customer reschedule availability parity, including concurrent conflict tests.
- [x] Gmail admin/session-state authorization, authenticated push, durable cursor/inbox and mocked regressions.
- [ ] Approved Gmail initial/history-resync scope, watch setup/renewal wiring and authorized provider checks.
- [x] Atomic combined admin edits/package transitions/no-show counters.
- [x] Durable ordinary public booking identity and complete-request-bound retry recovery.
- [ ] Zelle shop/package fulfillment decision and implementation.
- [ ] Authorized provider test-mode checks and owner customer/admin walkthrough.
- [ ] Live-target/schema/journal verification, restore rehearsal and deployment approval.

Remaining acceptance gates are now consolidated in RELEASE.md. Core local v1
implementation is bounded by its ten acceptance areas. The next actionable package
is an owner synthetic walkthrough and policy/contact review, followed by explicitly
authorized configuration/provider and isolated live-copy migration/restore checks.

Material decisions: keep Zelle-at-visit and manual shop/package inquiries; approve
consistent cancellation/intake policy (implemented refund boundary48h versus some
seed/reference copy24h); choose one verified customer email/auth channel; explicitly
map any historical intake/entitlement corrections. Keep optional Gmail/AI/live recovery
inactive until accepted. Automatic recovery would require deliberate per-channel
migration, consent and provider idempotency/reconciliation; held observations must
never be promoted into historical sends. This is conditional activation work, not
an open-ended requirement to add more features before reviewing the candidate.

## Decisions and risks

1. Finished usable v1 is the target. Older meeting requirements were not recovered;
   owner acceptance of RELEASE.md is the remaining scope confirmation.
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
   `pnpm test:reschedule:transactions`, `pnpm test:outbox:transactions`,
   `pnpm test:gmail:transactions`, `pnpm test:admin:transactions`,
   `pnpm test:public-booking:transactions`, `pnpm test:restore`, `pnpm build`.
   Transaction suites also create and retain their own localhost-only synthetic DBs.
   Migration tests default to mysql://root@127.0.0.1:3307/mysql or use
   MIGRATION_TEST_DATABASE_URL (localhost only). They create unique databases and
   retain them for inspection, never dropping an existing database.
6. `pnpm dev`, then `pnpm test:e2e`. Set PLAYWRIGHT_CHROMIUM_PATH if using a system
   Chromium. Browser tests mutate synthetic QA data only; Stripe remains skipped
   without explicitly authorized test credentials.
7. Follow RELEASE.md activation gates: owner walkthrough and policy decisions first,
   then explicitly authorized integration/cutover verification. Update this note and
   push coherent checkpoints. Do not run schema push or automatic reconciliation
   against production.

The redundant lowercase pointer was removed to support case-insensitive checkouts.
Older TODO claims remain in Git history, not in the active execution backlog.
RUNBOOK contains the migration/cutover restrictions.
