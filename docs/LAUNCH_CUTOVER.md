# Public launch cutover (Zelle path)

Written 2026-12-27. Goal: the public booking app live as soon as possible.
This file is a plan. Nothing here has been deployed or changed in Railway,
Twilio, Resend or Google.

## Launch scope

| Area | At launch | After launch |
| --- | --- | --- |
| Booking | Public `/book`, Central-time slots, intake forms, customer Account | |
| Payment | Zelle at the visit (default payment mode) | Stripe deposit + balance with tip (#53), no second cutover |
| Sign-in | Google sign-in, plus email sign-in links through Resend | |
| Texting | Twilio confirmations and reminders; AI replies auto-send, hand-offs alert Yessenia (dashboard + owner SMS, #62) | |
| Calendar | Off. Leave `GOOGLE_SERVICE_ACCOUNT_KEY` unset. Yessenia blocks personal time with the app's time blocks | Private Busy blocks only, after the privacy and destination fixes |
| Gmail ingestion, campaigns | Off | Separate acceptance |

## Merge order

1. #63 (this branch): main's Dec 23 design pass, security fixes #62 and the
   studio contact inbox #55, on top of `codex/yessenia-delivery-foundations`.
2. #52: release line into `main`. After #63 it merges without conflicts.
3. #53 (Stripe): bring up to `main` after launch.

Close as superseded: #54, #55 (folded into #63), #56, #57, #58, #61.
Hold #59 (trial-only inbound store); the full app receives texts at
`/api/webhooks/twilio/inbound`.

## Owner steps, in order

Times are hands-on estimates.

1. **Choose the database path (5 min).** The original MySQL service holds
   client data at schema 0016/0017 and has no current backup (the last manual
   backup expired 2026-12-14). Either:
   - *Keep it:* upgrade the Railway workspace to Pro (manual backups need it),
     take a manual backup of the original MySQL service, and run the read-only
     schema report (step 2). Never choose in-place restore.
   - *Start fresh:* add a new empty MySQL service for the app. The original
     database stays untouched as an archive.
2. **Read-only schema report (10 min, keep path only).** From a checkout of
   this branch with an authorized Railway SSH session:
   `node scripts/studio-schema-report.mjs | railway ssh --project "$PROJECT_ID" --environment "$ENVIRONMENT_ID" --service "$APP_SERVICE_ID" -- node --input-type=module`.
   It reads journal and schema metadata inside a rolled-back read-only
   transaction and prints no client data. If the journal is an exact prefix of
   the committed migrations, `node dist/migrate.js` applies 0017 onward. If it
   is not, the app refuses to start and a baseline migration must be written
   and rehearsed on a restored copy first.
3. **Move Railway settings off `railway.json` (20 min, before 2027-01-01).**
   Railway stops reading `railway.json` for new deployments on January 1, 2027.
   Set these on the production app service: build `pnpm build`; start
   `node dist/migrate.js && pnpm start`; healthcheck `/api/health`, 120 s;
   one replica; Node 22. Leave the current deployment running.
4. **Resend sender domain (15 min, then DNS wait).** Verify the sending domain
   in Resend and add its DNS records. DNS can take up to 48 hours, so start
   this early. Email sign-in links do not work until it verifies.
5. **Test service for Yessenia's walkthrough (30 min).** New Railway service
   from this branch with its own empty MySQL, `MESSAGING_MOCK=on`, no Twilio,
   Resend, Stripe or AI keys, and `OWNER_EMAIL` set to the business Google
   account. Yessenia then does the 30-minute walkthrough in
   [RUNBOOK.md](../RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
   and approves the 48-hour cancellation wording and the Zelle details.
6. **Production variables (20 min).** On the production app service:
   `NODE_ENV=production`, `DATABASE_URL` (path chosen in step 1),
   `JWT_SECRET` (new, `openssl rand -base64 48`), `PUBLIC_BASE_URL`,
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OWNER_EMAIL`,
   `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`,
   `OWNER_PHONE`, `RESEND_API_KEY`, `RESEND_FROM`, `ANTHROPIC_API_KEY` or
   `OPENAI_API_KEY`, `AUTOMATED_MESSAGING_ENABLED=true`, optional
   `ZELLE_RECIPIENT_NAME` / `ZELLE_RECIPIENT_PHONE`, optional `SENTRY_DSN`.
   Remove `DASHBOARD_MODE`, `STUDIO_OWNER_TRIAL`, `REVIEW_PROFILE` and
   `MESSAGING_MOCK`. Leave `STRIPE_*`, `GOOGLE_SERVICE_ACCOUNT_KEY` and
   `GMAIL_*` unset.
7. **Approve the merges (30 min).** #63 into the release branch, then #52
   into `main`.
8. **Cutover (60 min, studio closed).** Record the current deployment
   (`7cd3672`) as the rollback point. Point the production service at `main`
   with the step 3 settings and deploy. In Twilio, set the number's incoming
   message webhook to `https://<public domain>/api/webhooks/twilio/inbound`
   (POST). Smoke test: Home and Services load signed out; `/book` shows open
   slots; one test booking from your phone reaches Account and the owner
   Calendar; Yessenia signs in with Google and lands in Settings; a text to
   the studio line shows in the owner Inbox.
   Rollback: redeploy `7cd3672` with its previous settings and set the Twilio
   webhook back. Do not roll the database back.
9. **Old booking links (15 min).** Replace GlossGenius booking links on
   Instagram, Google Business and anywhere else, then open one signed out and
   confirm where it lands.

## Earliest date

With steps 1–6 done by Wednesday 2026-12-30 and the walkthrough on 12-30 or
12-31, cutover can happen Saturday 2027-01-02. If the schema report shows
the original journal is not a clean prefix, add about two days for a
baseline migration and a restore rehearsal, or take the fresh-database path.
