# RUNBOOK — Yessie's Bodywork Assistant

## Cutover: pointing the EXISTING live site at `main` (one time)

The Railway project **HFC-Recovery** already runs the site from the old
branch `claude/plan-auth-messaging-TJcqU` with real customer data. `main`
now contains everything that branch had (magic-link login, privacy/terms,
contact page, OpenAI-compatible AI, trust proxy) plus all newer work, and
its deploy sequence was verified against a replica of the live schema:
`reconcile.js` sets aside the old `client_packages` table as
`client_packages_legacy` (data preserved), then `drizzle-kit push` adds the
new tables/columns without touching existing rows.

1. Railway → HFC-Recovery → the app service → **Settings → Source**: change
   the tracked branch to `main`. Leave build/start settings alone —
   `railway.json` in the repo takes precedence.
2. **Variables** to add (keep every existing one, especially
   `OPENAI_API_KEY` and `DATABASE_URL`):
   - `OWNER_EMAIL` = the Gmail Yessenia signs in with (grants admin on
     first sign-in — magic-link or Google)
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` if Google sign-in is
     wanted alongside magic-link (see the Google OAuth steps below)
3. Deploy. Watch the logs for `[Reconcile]` and `[Bootstrap]` lines. If the
   deploy fails, the previous build keeps serving — nothing breaks.
4. Verify: open the site, sign in by magic link, check a known client's
   appointments and waivers, and confirm the admin dashboard loads.
5. Old data reference: `client_packages_legacy` and `service_packages`
   still hold the April-era package purchases/definitions (read-only);
   recreate the definitions in **Settings → Packages** when convenient.

## First deploy — activating the site on a FRESH project (not the current situation)

1. Go to https://railway.app and sign in with your GitHub account.
2. **New Project → Deploy from GitHub repo** → pick `yessenia-assistant`
   (branch `main`). Railway reads `railway.json` and builds automatically.
3. In the same project: **+ New → Database → MySQL.**
4. Open the app service → **Variables** and add:
   - `DATABASE_URL` = `${{ MySQL.MYSQL_URL }}` (use the purple "reference"
     picker so it points at the database you just created)
   - `JWT_SECRET` = any long random string (40+ characters)
   - `NODE_ENV` = `production`
   - `OWNER_EMAIL` = the Gmail address Yessenia will sign in with —
     that account becomes the admin automatically on first login
5. App service → **Settings → Networking → Generate Domain.** Copy the
   `https://….up.railway.app` URL, then add one more variable:
   - `PUBLIC_BASE_URL` = that URL
6. Google sign-in (needed to log into the dashboard):
   1. https://console.cloud.google.com → create a project →
      **APIs & Services → OAuth consent screen** (External, add your email).
   2. **Credentials → Create Credentials → OAuth client ID → Web application.**
   3. Authorized JavaScript origin: your Railway URL.
      Authorized redirect URI: `https://YOUR-RAILWAY-URL/api/auth/google/callback`
   4. Copy the Client ID and Client Secret into Railway variables
      `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
7. Railway redeploys after each variable change. When it's green, open the
   site: the database migrates itself and Yessenia's real services, hours,
   forms, shop products, and packages are created automatically on first
   boot — the site is bookable immediately.
8. Sign in with the `OWNER_EMAIL` Google account → you land on the admin
   Overview. Later, add Stripe/Twilio/Resend/Calendar keys from `TODO.md`
   to switch on payments, texts, email, and calendar sync — each feature
   activates the moment its keys exist.


Plain-language operations guide. Written so anyone (Yessenia or a stand-in)
can keep the system healthy without the developer. Commands are one per line —
copy and paste them exactly, in order.

The app runs on **Railway** (one web service + one MySQL database). The AI
texting agent, booking site, shop, and dashboard are all the same service.

---

## 1. Emergency: STOP the AI from texting clients

Three options, strongest first — use the first one that works for you.

**A. From the dashboard (normal way)**
1. Log in at the website → **Settings** → **AI** tab.
2. Under **Agent Mode**, pick **Paused** (the red option).
3. Click **Save AI Settings**.
4. Result: the AI stops entirely. Incoming texts are still logged and
   forwarded to Yessenia's phone; nothing is auto-answered.

**B. If the dashboard is unreachable (environment override)**
1. Open the Railway project → the app service → **Variables**.
2. Add a variable: name `AGENT_MODE_OVERRIDE`, value `paused`
   (exact spelling — `AGENT_MODE` alone does nothing).
3. Railway redeploys automatically; this beats whatever is saved in Settings.
   Remove the variable later to return to normal.

**C. Nuclear option: stop the whole app**
1. Railway → the app service → **Settings** → **Remove deployment**
   (or scale replicas to 0).
2. Booking site, dashboard, and all texting stop until you redeploy.

To silence texts for **one person only**: **Clients** → open the client →
turn on **Human only** (agent always hands the conversation to Yessenia) or
set status to **Blocked** (no sends of any kind).

## 2. Restart the app

1. Railway → the app service → **Deployments** tab.
2. Open the ⋮ menu on the latest deployment → **Restart**.
3. Wait about a minute, then visit `https://<your-domain>/api/health` and
   confirm it shows `{"status":"ok"}`.

Database migrations run automatically every time the app starts — never run
them by hand.

## 3. Find the logs

1. Railway → the app service → **Logs** tab (live tail).
2. Useful search words: `[Twilio]` (texting), `[Stripe]` (payments),
   `[Calendar]` (Google Calendar sync), `[Reminders]` (scheduler),
   `[Auth]` (logins), or just `error`.
3. If Sentry is connected (the `SENTRY_DSN` variable is set), errors also
   appear at sentry.io under this project — that view is easier to search
   and groups repeated errors together.

## 4. Manage environment variables (secrets and settings)

1. Railway → the app service → **Variables** tab.
2. Add, edit, or remove a value, then click the check mark.
3. The app redeploys automatically after any variable change.
4. `.env.example` in the repo lists every variable the app reads and what
   each one does — use it as the reference when adding something new.
5. Never paste a real secret into a chat, a commit, or a support ticket.

## 5. Restore the database from a backup

Do this only when data is actually lost or corrupted — it is a destructive
action if done wrong, so slow down and double check the target.

1. Railway → the MySQL database service → **Backups** (or **Data** →
   **Backups**, depending on the current Railway UI).
2. Pick the backup dated just before the problem occurred.
3. Restore to a **new** database service first if Railway offers that option,
   not directly over the live one — that way you can check it before
   switching the app over to it.
4. Point `DATABASE_URL` (Variables tab) at the restored database, then
   restart the app (§2) and confirm `/api/health` is OK and a few real
   clients/appointments show up correctly.
5. **Do one practice restore before you ever need this for real**, and write
   down here exactly what you clicked — Railway's backup UI changes over
   time and these steps may drift.

## 6. Common situations

**A client says they never got a confirmation text or email.**
- Dashboard → **Clients** → open the client → check their phone/email are
  correct and their status isn't **Blocked**.
- Check the client's message thread / notification history for a "failed"
  delivery status.
- Check logs (§3) for `[Twilio]` or `[Resend]` errors around that time.

**Two people got booked into the same slot.**
- This should not happen — the booking system locks the slot inside a
  database transaction before confirming. If it ever does, screenshot both
  appointments and the times, then contact the developer; this is a bug to
  fix at the code level, not something to work around.

**The AI sent something wrong or embarrassing.**
1. Pause the agent immediately (§1A or §1B).
2. Dashboard → **Analytics** → look for the audit log entry for that message
   (shows exactly what the client sent, what the AI decided, and why).
3. Message the client to correct it if needed.
4. Consider raising the **Agent Mode** to "Review everything" for a while
   before going back to full **Auto**.

**A client wants their SMS/email stopped.**
- They can text **STOP** to opt out automatically, or you can turn off
  **Appointment texts** from their side, or you (Yessenia) can set their
  status to **Blocked** from the Clients page. All three suppress every
  future send to that client.

## 7. Who to call

- Hosting / deployment issues → Railway support (railway.app) or the
  developer.
- Payment issues (charges, refunds, disputes) → Stripe dashboard first
  (stripe.com/dashboard), then the developer if something looks wrong in
  the app itself.
- Texting/SMS delivery issues → Twilio console (twilio.com/console), then
  the developer.
- Anything else → the developer.
