# Public launch cutover (Zelle path)

Written 2026-12-27, revised 2027-01-02. Goal: the public booking app live as soon as possible.
This file is a plan. Nothing here has been deployed or changed in Railway,
Twilio, Resend or Google.

## Launch scope

| Area | At launch | After launch |
| --- | --- | --- |
| Booking | Public `/book`, Central-time slots, intake forms, customer Account | |
| Payment | Zelle at the visit (default payment mode) | Stripe deposit + balance with tip (#53), no second cutover |
| Sign-in | Google sign-in, plus email sign-in links through Resend | |
| Texting | Off: `AUTOMATED_MESSAGING_ENABLED=false`. Incoming texts reach the owner Inbox | Confirmations, reminders and AI replies (hand-offs alert Yessenia, #62) after the handset and retention check (#59) |
| Calendar | Off. Leave `GOOGLE_SERVICE_ACCOUNT_KEY` unset. Yessenia blocks personal time with the app's time blocks | Private Busy blocks only, after the privacy and destination fixes |
| Gmail ingestion, campaigns | Off | Separate acceptance |

## Merge order

1. #63 (this branch): main's Dec 23 design pass, security fixes #62, the
   studio contact inbox #55 and the deployed trial work #61, on top of
   `codex/yessenia-delivery-foundations`. Do not merge #61 again.
2. #52: release line into `main`. A trial merge of #63's head into `main`
   on 2027-01-02 had no conflicts.
3. #53 (Stripe): bring up to `main` after launch.

Close as superseded once #63 merges: #54, #55, #56, #57, #58. Keep #61 open
as the record of the live trial until cutover. Hold #59 (trial-only inbound
store); the full app receives texts at `/api/webhooks/twilio/inbound`.
#66 is a separate design study, not part of this launch.

## Owner steps, in order

Revised 2027-01-02. Times are hands-on estimates. The plan builds two new
Railway services and leaves the live trial service (#61, `3590de1`) running
untouched as the rollback.

**Hosting config (checked 2027-01-02 against
[Railway's Config as Code page](https://docs.railway.com/deploy/config-as-code)).**
Railway ended support for `railway.json` on 2027-01-01. Services that already
have a Config File path keep reading that file until they are migrated, and
no service can start using one. So the live trial service, pinned with
`/trial/railway.json`, keeps working as it is. A new service ignores
`railway.json`, so every setting below is typed into the service's Settings
page. A rollback that needs a different file path, such as the older
`/setup/railway.json`, can't rely on the file either: type those values into
Settings if that rollback is ever used.

### Needs nothing from Yessenia or a domain

1. **Record the live service (10 min, read only).** In the live service's
   Settings, write down in private notes its Config File path, builder,
   build, pre-deploy and start commands, healthcheck and the active
   deployment ID. Change nothing.
2. **Back up the original database (10 min).** Manual backups need the
   Railway Pro plan. Create a backup of the original MySQL service. Never
   choose in-place restore. The launch uses a fresh database; the original
   stays untouched as the archive.
3. **Test service (30 min).** New MySQL `launch-test-db` and a new service
   `booking-test` from this branch. Settings: build `pnpm build`, empty
   pre-deploy, start `node dist/migrate.js && pnpm start`, healthcheck
   `/api/health` with 120 s, one replica, restart on failure. Railpack reads
   Node 22 from `.node-version` and pnpm 10.4.1 from `package.json`; check
   both in the build log. Variables: `DATABASE_URL=${{launch-test-db.MYSQL_URL}}`,
   `NODE_ENV=production`, a new `JWT_SECRET`, `MESSAGING_MOCK=on`,
   `AUTOMATED_MESSAGING_ENABLED=false`, `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` from the current service, `OWNER_EMAIL` with the
   developer's Google account for now (add Yessenia's business account,
   comma separated, once she sends it), and `PUBLIC_BASE_URL` set to the
   service's generated Railway domain. Add
   `<that domain>/api/auth/google/callback` to the Google OAuth client's
   authorized redirect URIs, keeping every existing URI. No Twilio, Resend,
   Stripe or AI keys.
4. **Walk the test site (20 min).** Signed out at phone width: Home,
   Services, `/book` to a confirmed request. Signed in as owner: Settings
   then Business, save, reload. Packages still says "Buy package" while
   Zelle mode has no online checkout; that wording is open until Yessenia
   confirms her package payment and refund policy.

### Waits for a domain

5. **Resend sender domain (15 min, then DNS wait).** Add a sending subdomain
   such as `send.<domain>` in Resend, copy each record into the DNS provider
   exactly, and verify. Resend says this often takes 15 minutes and can take
   up to 72 hours. Guests can book without signing in, so this only gates
   email confirmations and email sign-in links.
6. **Production service, built idle (30 min).** New MySQL `booking-db` and a
   new service `booking-app`, same settings as step 3. Variables as step 3
   minus `MESSAGING_MOCK`, plus `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
   `TWILIO_PHONE_NUMBER` (from the current service), `OWNER_PHONE`,
   `RESEND_API_KEY`, `RESEND_FROM`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`,
   and `PUBLIC_BASE_URL` set to the real https domain. Check that
   `https://<domain>/api/auth/google/callback` is an authorized redirect URI
   on the same OAuth client (Google matches it exactly), and keep the old
   callback for rollback. Keep `AUTOMATED_MESSAGING_ENABLED=false`, no custom
   domain and no Twilio webhook change until cutover. Leave `STRIPE_*`,
   `GOOGLE_SERVICE_ACCOUNT_KEY` and `GMAIL_*` unset.

### Waits for Yessenia

7. **Yessenia's check (30 min).** On the test URL she confirms services,
   prices, hours and the cancellation wording (the app and Terms say 24
   hours; her approval is still needed), chooses how Zelle shows at the
   visit (the default banking-app instruction, or her own name, phone or QR
   in the private `ZELLE_RECIPIENT_NAME`, `ZELLE_RECIPIENT_PHONE` and
   `ZELLE_QR_PNG_BASE64` variables, entered privately and never in GitHub),
   confirms how package payment, credits and refunds work, sends her Google
   account, and signs in and saves in Settings then Business herself.
8. **Approve the merges (15 min).** #63 into the release branch, then #52
   into `main`.
9. **Cutover (60 min, studio closed), one writer at a time.**
   1. Confirm the backup and the step 1 rollback record. Automatic texts
      stay off.
   2. Pause GlossGenius online booking, including its deep links, before the
      new site takes any booking.
   3. After the pause, pull her current GlossGenius appointments, pending
      requests and blocks, and block those times in `booking-app` in Central
      time with buffers. Check one booked slot and the open slot next to it.
   4. Only then point `booking-app` at `main`, move the custom domain to it
      and set the Twilio number's incoming webhook to
      `https://<domain>/api/webhooks/twilio/inbound` (POST).
   5. Smoke test without fake customer bookings or real messages: Home and
      Services load signed out, `/book` shows the right open and blocked
      slots, Yessenia signs in with Google on the real domain and opens
      Settings.
   6. Rollback: before any new booking, move the domain and webhook back.
      After a new booking lands, keep both databases and copy those
      bookings over by hand; never switch back to stale data.
10. **Old booking links (15 min).** Replace GlossGenius links on Instagram,
    Google Business and elsewhere.

## Earliest date

Steps 1 to 4 fit in one sitting with nothing from Yessenia or a domain.
Steps 5 and 6 start once the domain and its DNS provider are known. Cutover
can follow Yessenia's check by a day.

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
