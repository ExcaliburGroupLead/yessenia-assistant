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

Times are hands-on estimates. The plan builds two new Railway services and
leaves the current `7cd3672` service running untouched as the rollback.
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
5. **Yessenia's check (30 min).** On the test URL she confirms services,
   prices, hours, the 48-hour cancellation wording and the Zelle details,
   and lists appointments already booked through GlossGenius so those
   times get blocked in the new app (calendar sync is off at launch).
6. **Approve the merges (15 min).** #63 into the release branch, then #52
   into `main`.
7. **Cutover (60 min, studio closed).** Point `booking-app` at `main`, set
   `AUTOMATED_MESSAGING_ENABLED=true`, block the GlossGenius-booked times,
   move the custom domain from the old service to `booking-app`, and set the
   Twilio number's incoming message webhook to
   `https://<domain>/api/webhooks/twilio/inbound` (POST). Smoke test: Home
   and Services load signed out; `/book` shows open slots; one booking from
   a phone reaches the owner Calendar; Yessenia signs in with Google; a text
   to the studio line shows in the owner Inbox. Rollback: move the domain
   and the Twilio webhook back to the old service.
8. **Old booking links (15 min).** Turn off GlossGenius online booking and
   replace its links on Instagram, Google Business and elsewhere.

## Earliest date

Steps 1–4 can be done in one sitting on 2026-12-27. With Yessenia's check
the next day, cutover can happen Monday 2026-12-28 or Tuesday 2026-12-29.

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
