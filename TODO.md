# What's Left Before Launch

Status as of July 8, 2026: the core platform is built and tested (69 automated tests).
Everything below is either the final build task, account setup only the owner can do,
or work that's intentionally parked for later.

Each service turns itself on automatically the moment its keys are filled in —
there are no separate "enable" switches to flip. Until then those features stay
safely dormant. `RUNBOOK.md` and `.env.example` walk through every step.

## 1. Build work

- [ ] **UI overhaul** — waiting on the full design export. The design is a
      9-page document, but `design/yessies-shop-design-guide.html` only
      contains the shop page; the first overhaul attempt (built from that one
      page) was reverted. Need the remaining pages exported from the design
      tool (or full-page screenshots of each), then rebuild to match exactly.
      The multi-item cart backend from that attempt was kept and is ready.
- [x] TypeScript cleanup — `tsc` compiles with zero errors (also fixed a
      latent bug in AI receipt parsing found during the cleanup)

## 2. Account setup (owner — follow RUNBOOK.md)

- [ ] **Stripe** — create the account, fill in `STRIPE_SECRET_KEY` and
      `STRIPE_WEBHOOK_SECRET`. Unlocks deposits, shop checkout, card-on-file,
      and no-show fees. Deposit amount is `STRIPE_DEPOSIT_AMOUNT_CENTS`
      (currently $20.00).
- [ ] **Twilio** — fill in `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
      `TWILIO_PHONE_NUMBER`. Unlocks confirmation texts, reminders, and
      waitlist notifications.
- [ ] **Resend** — fill in `RESEND_API_KEY` and `RESEND_FROM`. Unlocks the
      email side of confirmations and notifications.
- [ ] **Google Calendar** — create a service account, share Yessenia's calendar
      with it, fill in `GOOGLE_SERVICE_ACCOUNT_KEY` and `GOOGLE_CALENDAR_ID`.
      Unlocks calendar sync and the hourly reconciliation check.
- [ ] **Deploy to Railway** with the env vars above. Database migrations run
      automatically on every deploy.
- [ ] *(Optional)* **Sentry** — fill in `SENTRY_DSN` / `VITE_SENTRY_DSN` for
      automatic error alerting.

## 3. After the keys exist (together)

- [ ] **Validate every Stripe money path in TEST MODE before real cards:**
      deposit at booking, 48-hour auto-refund on cancellation, shop order,
      saving a card on file, charging a no-show fee.
- [ ] Decide when to move the agent from **review-everything** to **auto**
      (Settings page; it launches in review-everything on purpose).
- [ ] Decide whether to turn on **win-back reminders** (promotional texts to
      lapsed clients — OFF by default on purpose).

## 4. Parked backlog (build when wanted)

- [ ] Inventory tracking for shop products (stock counts, low-stock alerts)
- [ ] SOAP session notes on client profiles
- [ ] New-client specials / intro offers
