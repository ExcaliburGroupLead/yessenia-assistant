# Public launch cutover (Zelle path)

Written 2026-12-27; safety correction 2026-12-28. Goal: the public booking app live as soon as possible without losing existing appointments or creating two independent booking writers.
The full app in this draft is not deployed. The existing owner trial is a separate release lane (see interim deployment receipt below).

## Launch scope

| Area | At launch | After launch |
| --- | --- | --- |
| Booking | Public `/book`, Central-time slots, intake forms, customer Account | |
| Payment | Zelle at the visit (default payment mode) | Stripe deposit + balance with tip (#53), no second cutover |
| Sign-in | Google sign-in, plus email sign-in links through Resend | |
| Texting | Keep all unverified delivery and automation held; retain manually controlled contact paths. | Enable Twilio confirmations/reminders and AI auto-send only after independent real handset/retention/owner approval and idempotency checks. |
| Calendar | Off. Leave `GOOGLE_SERVICE_ACCOUNT_KEY` unset. Yessenia blocks personal time with the app's time blocks | Private Busy blocks only, after the privacy and destination fixes |
| Gmail ingestion, campaigns | Off | Separate acceptance |

## Merge order

1. #63 (this branch): main's Dec 23 design pass, security fixes #62 and the studio contact inbox #55, on top of `codex/yessenia-delivery-foundations`.
2. Reconcile applicable #61 changes into the exact launch candidate and re-run CI, migration and relevant trial/full-booking regression tests. #61 is not superseded: #63 does not contain `server/waitlistJoin.ts`, `drizzle/full/meta/_journal.json`, the optimized homepage WebP assets or `server/visitBalance.ts`. Do not blindly merge incompatible work or activate optional/held features.
3. After explicit review of the integrated candidate, #52 release line into `main`.
4. #53 (Stripe): bring up to `main` after launch.

Close as superseded only after exact content reconciliation: #54, #55 (folded into #63), #56, #57, #58. Retain #61 for review until integrated.
Hold #59 (trial-only inbound store); the full app receives texts at
`/api/webhooks/twilio/inbound`.

## Owner steps, in order

Times are hands-on estimates. The full cutover requires isolated test and production app/database services; get resource-cost approval before creating them. Keep the existing trial and original database untouched. As of December 28, the original backup listed by Railway expired December 14; there is no usable recovery point established. The only current public site domain is Railway-generated, not a custom domain. Verify an actual agreed public-domain/routing path rather than assume a movable custom domain.
Railway does not let new services read `railway.json`, so every setting
below goes in the service's Settings page.

1. **Resend sender domain (15 min, then DNS wait).** Add a sending subdomain
   such as `send.<domain>` in Resend, copy each record from its Records tab
   into the DNS provider exactly, and verify. Resend says this often takes
   15 minutes and can take up to 72 hours. Guests can book without signing
   in, so this only gates email confirmations and email sign-in links.
2. **Back up the original database (10 min).** Manual backups need the
   Railway Pro plan. Create a backup of the original MySQL service. Never
   choose in-place restore. The launch uses a fresh database; the original
   stays untouched as an archive.
3. **Test service (30 min).** New MySQL `launch-test-db` and a new service
   `booking-test` from this branch. Settings: build `pnpm build`, start
   `node dist/migrate.js && pnpm start`, healthcheck `/api/health` with
   120 s, one replica. Variables: `DATABASE_URL=${{launch-test-db.MYSQL_URL}}`,
   `NODE_ENV=production`, a new `JWT_SECRET`, `MESSAGING_MOCK=on`,
   `AUTOMATED_MESSAGING_ENABLED=false`, `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` from the current service, `OWNER_EMAIL` (comma
   separated: Yessenia's business Google account and the developer's), and
   `PUBLIC_BASE_URL` set to the service's generated Railway domain. Add
   `<that domain>/api/auth/google/callback` to the Google OAuth client's
   authorized redirect URIs. No Twilio, Resend, Stripe or AI keys.
4. **Production service, built idle (30 min).** New MySQL `booking-db` and a
   new service `booking-app`, same settings as step 3. Variables as step 3
   minus `MESSAGING_MOCK`, plus `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
   `TWILIO_PHONE_NUMBER` (from the current service), `OWNER_PHONE`,
   `RESEND_API_KEY`, `RESEND_FROM`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`,
   and `PUBLIC_BASE_URL` set to the real domain. Keep
   `AUTOMATED_MESSAGING_ENABLED=false`, no custom domain and no Twilio
   webhook change until cutover. Leave `STRIPE_*`,
   `GOOGLE_SERVICE_ACCOUNT_KEY` and `GMAIL_*` unset.
5. **Content and owner check.** Parth approved moving the interim release forward without waiting for design feedback. Record Yessenia’s editable Settings acceptance as not verified until she tests it herself. Verify effective pricing/hours and intended payment/cancellation scope before taking bookings. Independently obtain an authoritative, current inventory of upcoming GlossGenius appointments and blocks through a permitted source. This snapshot is preparation only, not the final reconciliation.
6. **Approve the exact integrated revision and merges.** Do not deploy from an unpinned or unreviewed branch. Validate on the isolated test target with provider sends held.
7. **Single-writer cutover (studio closed).** Keep new public booking unavailable and automation held. Obtain authorization to pause GlossGenius self-booking including saved deep links. Confirm the old public booking route cannot create a new visit. Freeze other old appointment writers or establish a controlled single-writer handoff. Refresh the authoritative old calendar *after the pause*; reconcile all upcoming appointments, recent moves/cancellations/pending requests, Central-time start/end and buffers privately into new availability blocks. Verify every upcoming occupied slot is unavailable and a valid adjacent slot is still available in the new app; ensure manual booking authority is unambiguous. If access, pause, reconciliation, backup, or routing is unverified, stop: the existing contact-only site remains public and the new app remains closed. No new live customer fixture booking just to smoke-test.
8. **Open only after single-writer checks pass.** Switch the agreed public address and update old links only within approved scope. Keep automatic SMS/AI, unverified sender, Calendar, Gmail and payments held. Validate Home and Services signed out, public booking availability, Google login and owner Calendar/Settings through approved use; record actual provider acceptance separately from UI/DB evidence. Do not claim her Settings is verified by somebody else's account. Route incoming SMS only after explicit effective Messaging Service routing and safe delivery rehearsal. No external communications or redirects before approval.
9. **Rollback.** Before new writes, an approved reversal of traffic to the retained service is possible after confirming old availability and routing. After any new writes, even sign-ins, freeze new bookings and jobs; preserve both stores and any in-flight/accepted effects. Keep the new data authoritative; reconcile identities, bookings, time blocks, submissions, receipts, invoices, credits and outbound effects before reopening. Never move traffic onto a stale database or replay notices blindly. See [PRIVATE_RECOVERY.md](PRIVATE_RECOVERY.md#rollback). Use maintenance/contact-only view if needed rather than opening a second booking writer.

## Design and policy acceptance for the full launch candidate

- The existing Impeccable v4.13.8 design framework is already vendored in the exact #63 candidate: [skill](https://github.com/ExcaliburGroupLead/yessenia-assistant/blob/228010c4e5bf1bfb54952106971dfc2a4172c228/.claude/skills/impeccable/SKILL.md), [PRODUCT.md](https://github.com/ExcaliburGroupLead/yessenia-assistant/blob/228010c4e5bf1bfb54952106971dfc2a4172c228/PRODUCT.md), [DESIGN.md](https://github.com/ExcaliburGroupLead/yessenia-assistant/blob/228010c4e5bf1bfb54952106971dfc2a4172c228/DESIGN.md). No reinstall or redesign required. Use its critique/audit references on the exact integrated candidate, including a rendered 390px synthetic signed-out visitor journey and Yessenia's actual editable owner Settings walkthrough. Preserve the approved existing design, assets and palette. Design review is separate from the [release acceptance matrix](../RELEASE.md); neither a visual score nor the existence of the skill is evidence that the actual provider and cutover gates pass.
- Confirm distinct studio policy decisions before real booking activation: cancellation/reschedule notice period and discretionary fees/no-show treatment ([Terms currently says 24 hours](https://github.com/ExcaliburGroupLead/yessenia-assistant/blob/228010c4e5bf1bfb54952106971dfc2a4172c228/client/src/pages/Terms.tsx#L61-L67)); separately, the [48-hour automatic paid-card refund cutoff](https://github.com/ExcaliburGroupLead/yessenia-assistant/blob/228010c4e5bf1bfb54952106971dfc2a4172c228/client/src/pages/Account.tsx#L869-L878) for a later card-enabled flow. These may intentionally differ. Resolve the owner's policy, then align public Terms, booking, and Account copy to the approved Zelle-first launch. Do not globally replace 24 with 48, imply automatic Zelle refunds, or activate payments. Do not contact Yessenia without Parth's authorization.

## Earliest date

No committed launch date. The Dec 28 owner instruction removes the design-feedback hold for the existing trial update only; the technical single-writer, recovery, provider and actual scheduling gates must remain in force for the full booking launch.

## After launch (owner decision, 2026-12-27)

Parth chose to launch first and add these after:

- Private Google Calendar create, move and cancel round trip on an approved
  test calendar, then private Busy-block sync.
- A migration of the original database that keeps its client records,
  rehearsed on a restored copy. Only the first journal row matches the
  committed history, so this needs a baseline migration. The original stays
  untouched until then.
- Handset SMS and inbox retention verification (#59 decisions).
- Stripe deposit and balance (#53).


## Interim deployment receipt — December 28, 2026

Parth instructed to deploy the developed improvements rather than wait for design feedback. The safe existing contact-only trial was updated, **not** the full write-enabled booking app. We selected #61 because its base was the exact deployed trial and its reviewed trial config and launcher are byte-identical. Original database schema migration and full booking remain held.

- Live service: [Yessie's Bodywork](https://yessenia-assistant-production.up.railway.app/), Railway project `4298b741-8b04-4e97-8b05-3a68b034d90c`, production `b8a68353-02e6-4cc8-a671-f33b6bead1e3`, app service `40cfcf09-3f3a-4357-978d-b384ff709f4c`.
- Before: `7cd36729c7578598aedf7b4b2b056156880db88a`, deployment `e149c8f2-9498-4ff5-a03b-2e6f6099767f` (now REMOVED, previous build still available to redeploy).
- After: [#61 exact commit](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/3590de1c3ad2837ad162fd7eccceb19f13421f53), branch `codex/yessenia-trial-invoice-safety`, pinned deployment `f7303c50-7e0e-491a-b158-20784ca59daa`, SUCCESS 2026-12-28 20:22:15 UTC. [Exact CI](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/52178276565) success. No PR merges, new services, databases, DNS, payments, user contacts or provider activation.
- Effective build remains DOCKERFILE, `trial/Dockerfile`, config `/trial/railway.json`, start `/bin/sh /app/trial.sh --owner-trial`, predeploy `/bin/sh /app/trial.sh --prepare-owner-receipts`, health `/api/health`, one replica, port 8080, zero overlap. Variable names/references and domain unchanged. Existing owner trial predeploy log at 20:21:52 UTC confirmed existing guarded schema, and existing Stripe sandbox verification (not a new installation or a payment). No original database migration. Original MySQL and synthetic review database deployment IDs and volume IDs unchanged, no staged work. No customer rows read or modified for verification.
- Live verification on exact deployment: 200 for Home, Services, Book, Login, health, public booking info; anonymous visits 401, schedule/Settings API 403, waitlist.join 404. New `/landing/perform-900.webp` 200 and content type image/webp (60,794 bytes). Railway browser verifier `dc246495-5f24-4187-b4b4-3dacf8dec28a` VERIFIED actual Home → Book Session → Request a session, confirmation-required copy, email draft link and Google login button. Script verifier `d24d9282-3ef6-4a39-b02b-9577ee256f77` VERIFIED exact 11 HTTP checks. No messages sent or login credentials used. Real Yessenia sign-in/Settings persistence, phone delivery and cross-provider/Google Calendar are not established by these checks.
- Existing site remains contact-only: it does not open self-service booking or waitlist writes. Latest deployed contact/footer/homepage performance and trial invoice/package behavior are distinct from the unlaunched full-app booking lane; source tests are not live invoice/package use proof.

### Interim rollback, if needed

For an actual regression, first pause trial writes and check whether the same-schema release can be rolled back while retaining every new record. Do not restore any database volume or delete records. Original live build and source pin remain recorded above. When rollback is authorized and compatible, repin only the existing service to the previous exact `7cd3672` commit on its original branch `codex/yessenia-delivery-foundations`, retaining all existing trial configuration, credentials, domain and database reference. Never use root application startup or the old nontrial migrator. Verify terminal SUCCESS, existing schema guard, no new provider endpoint, same HTTPS path/access checks, and no stale write exposure. If a regression involves writes whose reverse interpretation is unverified, freeze affected workflows and preserve the current guarded schema until reconciliation. Do not activate the full app as a rollback.
