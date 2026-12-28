# Yessie's Bodywork launch checklist

**December 28, 2026 · Website online · Self-service booking held**

The [public website](https://yessenia-assistant-production.up.railway.app)
runs the updated contact-only trial at [`3590de1`](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/3590de1c3ad2837ad162fd7eccceb19f13421f53).
A visitor can start a request. The site does not reserve a slot, process
incoming requests or deliver a daily brief. Railway reports a successful
pinned deployment with rollback available. See the [deployment receipt](LAUNCH_CUTOVER.md#interim-deployment-receipt--december-28-2026).

The [private review branch](https://github.com/ExcaliburGroupLead/yessenia-assistant/tree/codex/yessenia-booking-readiness-20261228) at [tested code `f494486`](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/f494486a16b19d1309cedc1cee11d342ebfb51b1)
combines the [launch design and security draft](https://github.com/ExcaliburGroupLead/yessenia-assistant/pull/63),
the [booking and trial work](https://github.com/ExcaliburGroupLead/yessenia-assistant/pull/61)
and the [updated release plan](https://github.com/ExcaliburGroupLead/yessenia-assistant/pull/65).
The full app booked synthetic visits through web, email and SMS. No app
merge, deployment, payment, account connection or outbound message was
made for this reconciliation. Connecting the studio's real channels needs
one-time authorization. Routine bookings need no individual approval.

**Next step** — Review the private app with synthetic records, then
complete [steps 1–4 for web booking](LAUNCH_READINESS.md#before-switching-on-public-web-booking)
and [steps 5–6 for the assistant](LAUNCH_READINESS.md#before-switching-on-the-booking-assistant).
The test results below cover local builds with simulated customers and
providers. Only the signed-out site and deployment state were checked live.

## What Yessenia will see

- **Routine bookings need no owner approval.** The assistant checks the exact
  service, duration, price, Houston time, occupied slots, blocks and buffer.
  It saves the visit once and sends the customer the next steps. A saved
  slot can still be pending until confirmation requirements are met.
- **One evening brief at 7 PM Houston time.** This is the proposed default.
  Overview shows a live preview. The brief counts new bookings, lists
  tomorrow's times with pending labels, and gives the daily totals for
  the next seven days, starting tomorrow. It includes reschedules and
  counts of unresolved messages, failed deliveries and uncertain Calendar
  updates. Names, phone numbers and notes stay out of the brief.
- **Exceptions stay visible.** Missing details go back to the client.
  If a slot is gone the bot can suggest options, without reserving a
  different time. Human-only conversations, safety concerns and failed
  deliveries can still need review. Cancellations retain timely alerts.
  Pause the assistant to stop new automatic booking decisions.
- **Payment stays at the visit by Zelle.** No automatic late fee. Use
  24 elapsed hours for cancellation notice and automatic card refund
  eligibility, including the exact cutoff. Cards stay off. A successful
  refund still depends on the payment record and provider. Keep deletion
  requests manual until identity, retention and financial records are reviewed.

## The 21 requests

These are findings for the private full app. Use the [owner walkthrough](../RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
for acceptance. The saved iMessage screenshot and notes through December 16
cover the original photos, dark olive palette, two service groups and
exploratory forwarding request. Live Messages was unavailable. Later
changes in that conversation could not be checked.

| # | Request | What to verify or use |
|---|---|---|
| 1 | Invoices for visits | Link the client's appointment and reopen its receipt from Calendar. |
| 2 | Invoices for packages | Link a purchased series. An external paid sale creates the receipt and starts credits once. |
| 3 | Invoice dates | Issue date and payment date are separate. Older records retain their fallback date. |
| 4 | Open and closed invoices | Open holds draft, sent and overdue. Closed holds paid and cancelled. |
| 5 | Move packages out of Shop | Services lists package offers and shares the cart. |
| 6 | Purchase packages | Zelle selection starts an inquiry. Record a paid sale only after receipt. No automatic online purchase or new credit from a cart selection. |
| 7 | Manage packages | Settings → Packages edits offers. Hiding a package preserves existing credits. |
| 8 | Sessions remaining | Account shows each purchase and its remaining credits. |
| 9 | Connect clients to the portal | Link the unique booking email and check the owner profile. Verify real sign-in and ambiguous accounts before launch. |
| 10 | Session history | Account shows the most recent 20 history entries. |
| 11 | Client-visible notes | Only explicitly shared notes appear. Verify removal on reload. |
| 12 | Edit and delete notes | Use the client's profile and check that private notes stay private. |
| 13 | Message from a profile | Message client opens that conversation. Delivery still needs a verified channel. |
| 14 | Intake frequency | Forms → Completion frequency. First full intake, one waiver and return check-ins. New issues require a full intake for that visit. |
| 15 | Text marketing | Separate consent and withdrawal checks work with synthetic recipients. Live campaigns remain off. |
| 16 | AI writing for texts | Suggestions require deliberate acceptance. No live model or campaign was used. |
| 17 | Forwarding | A selected text can be forwarded with confirmation. Call routing needs separate approval. Routine bookings require neither. |
| 18 | Gmail and Google Calendar | New booking mail, private Busy blocks and conflict checks work with mocks. Verify the real mailbox and separate calendar below. |
| 19 | Blog | Check a published test article signed out through Journal. |
| 20 | Research and education | Education has a reading list and links to resources. Owner content review remains. |
| 21 | Instructional content | Two free mini-courses include practice feedback. No certification, course payments or enrollment. |

**Menu check.** Preserve the three existing photos and six-color palette.
Maintenance covers Assisted Stretching (30/60/90 min at $50/$95/$140)
and Deep Tissue (60/90/120 min at $115/$170/$230). Targeted Therapeutic
and Sports Massage are each 60/90/120 min at $125/$190/$250 with limits
of 2/3/4 areas. Check the saved catalog and placement of Scraping/Cupping
before changing any older menu. No full-body promise for targeted work.

## Evidence collected

- [x] Read-only trial checks found a healthy HTTPS site, HTTP redirect,
  security headers, icons, social image and a real 404. Twelve signed-out
  routes fit at 390 px. The fresh December 28 check saw the new headings,
  footer links and booking email action. The contact line alone proves no delivery.
- [x] [All 45 Impeccable items](FOUNDATIONS.md) reviewed. Ten of twelve
  originally flagged items have changes. Manual deletion is the chosen hold.
  A hosted preview per pull request remains separate. No hosted score claimed.
- [x] Frozen install, strict TypeScript, lint (zero errors, 56 warnings),
  561 tests in 60 files, full and trial builds. The lockfile audit returned
  four moderate and two low findings, zero high or critical.
- [x] On the combined app, all 34 practice browser cases passed with
  automation off. All 24 trial test groups passed, including owner Overview,
  Inbox, restart, receipts and balance checks. The restricted trial skips
  the full app's brief preview. The private rehearsal confirmed a saved
  Zelle visit after reload with outgoing delivery blocked.
- [x] The final private build passed 36 signed-out checks across 12 routes
  at 320, 390 and 1280 px. Automated axe checks found no violations and
  no page overflowed horizontally. At 390 and 1440 px, original photos
  loaded after simulated WebP failures and visitors could reach Services
  and Book Session while images were pending.
- [x] Synthetic Gmail replay and three concurrent copies of a signed SMS
  each produced one visit per distinct request. The customer received one
  mock confirmation per booking with both channels available. Wrong signature,
  wrong destination, opt-out, clarification, unavailable slot, paused delivery,
  cursor expiry and repeat brief attempts were exercised. Six simultaneous
  workers claimed a single evening brief. Restart did not duplicate it.
  In the `167647a` rerun on Houston, UTC and Tokyo hosts, the 10 AM email
  and 2 PM text bookings appeared together in one 7 PM Houston brief.
  The mock customer confirmations matched both times. No early send,
  repeated send or immediate routine owner alert was recorded.
- [x] Calendar tests used mocks for permissions, private blocks, refusal to
  switch active destinations, move, cancel, failure reporting and busy time.
  On the booking source at `3590de1`, 16 browser cases passed in Tokyo
  and Chicago, including daylight saving and year rollover. Four private
  review cases passed,
  including persisted booking, role separation and provider isolation.
- [x] The final write checks the latest one-time and recurring blocks even
  when a customer loaded the booking page before the studio blocked the time.
  A 14-minute gap failed and a 15-minute gap passed on either side of the
  synthetic visit. Verified with servers set to UTC, Chicago and Tokyo.
- [x] Synthetic database checks covered intake privacy, SMS opt-outs, retries,
  packages, invoices, availability, scheduling and recovery. A 38-table
  dump restored with its rows and journal intact. An older synthetic copy
  upgraded from 26 to 41 tables while preserving the original source.

## Before switching on public web booking

Use the [cutover plan](LAUNCH_CUTOVER.md) and [release gates](../RELEASE.md#exact-activation-gates).
The selected order allows web booking with Zelle first. Until separately
approved, keep provider automation, Calendar sync and cards off.

1. [ ] **Business review.** Confirm real sign-in, owner access to Settings,
   hours, menu, intake frequency, Zelle details and approved cancellation
   wording. Resolve the late fee and existing waiver language before
   publishing a fee. Leave deletion requests manual.
2. [ ] **Recovery and routing.** The only listed original backup expired
   December 14. No backup schedule was listed on December 28. Obtain an
   authorized fresh protected copy and test restoration separately. Confirm
   cost approval, isolated test and full app services, the actual public
   address and rollback owner. Keep the original database intact. Rehearse
   the shared journal and full-app waitlist and SMS receipt migrations on
   the separate database. Historical client migration is a later task.
3. [ ] **Schedule reconciliation — Yessenia.** With approval, pause the
   old scheduler, including saved links, and verify it cannot accept visits.
   Yessenia will refresh the schedule after the pause and reconcile future
   appointments, movements, cancellations, pending requests, blocks and
   buffers in Houston time. Check every occupied slot and valid adjacent
   openings before allowing the new app to accept bookings. She can confirm
   completion without sharing client details. Bot tests on an isolated
   schedule can proceed independently.
4. [ ] **Release.** Verify authorized customer login and the configured
   transactional email path, the approved release revision, routing and
   rollback. Obtain explicit authorization for release. Recheck public
   services, legacy links, availability and owner access after cutover.
   After any live writes, preserve and reconcile data before changing back.

## Before switching on the booking assistant

5. [ ] **Delivery and privacy.** Confirm a controlled sender, consent, SMS
   retention, mailbox scope, a monitored privacy contact and SPF, DKIM
   and DMARC on the sending domain. Follow the [Gmail steps](../RUNBOOK.md#gmail-activation-and-recovery-boundary).
   [Compare the routing settings privately](../RUNBOOK.md#check-the-sms-destination-without-sharing-credentials).
   The previous SMS destination points to a trial without a receiver.
   Current routing is unverified. Use an isolated test line and full app
   to verify the signed HTTPS route `/api/webhooks/twilio/inbound`.
   Test a dedicated [private Calendar](../RUNBOOK.md#google-calendar-launch-checks)
   separately before enabling sync. Do not import past mail or enable
   forwarding, cards or campaigns as part of the booking test.
6. [ ] **Controlled end-to-end test.** Review queued jobs and recipients
   before enabling shared automation. Verify an email and a text, a
   conflict, a single customer receipt, correct pending status and
   schedule readback. Confirm receipt of the 7 PM brief on the approved
   owner destination and no immediate routine ping. Test failure recovery
   with controlled accounts before enabling customer traffic.

For local reproduction use the [project checks](../README.md#checks),
`pnpm test:assistant`, `pnpm test:trial`, `pnpm test:restore` and
[private review](PRIVATE_REVIEW.md) on a fresh disposable environment.
No live customer data or provider credentials belong in those tests.
