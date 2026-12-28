# Yessenia AI Executive Assistant

A full-stack practice management platform built for **Yessie's Bodywork | Performance & Recovery** — a massage therapy and bodywork practice in Houston, TX.

Built to replace GlossGenius with a fully custom, AI-powered solution that handles client communications, appointment scheduling, and business operations from a single dashboard.

Start with the [website and booking launch checklist](docs/LAUNCH_READINESS.md)
for the live trial, assistant behavior, 21 studio requests and activation steps.

Current delivery status, tested behavior, open defects and restart instructions
are tracked in [TODO.md](TODO.md). The finite finished-product v1 scope and
activation gates are in [RELEASE.md](RELEASE.md). The feature list below describes implemented
capabilities; it is not a production acceptance checklist.

## Features

### Public-Facing
- **Online Booking** — Clients select a service, pick a time slot, and confirm in seconds
- **Real-time Availability** — Calendar checks existing appointments and business hours automatically
- **Review Submission** — Post-appointment review collection with Google Reviews CTA
- **Intake Forms** — Digital intake forms sent via unique token links

### Dashboard (Owner)
- **Inbox** — Unified SMS and email threads with every client
- **Client Management** — Full client profiles, notes, appointment history, and flags
- **Calendar** — Day/week view of all scheduled appointments
- **Reviews** — Monitor, respond to, and publish client reviews
- **Referrals** — Create referral codes and track conversions
- **Expenses** — Manual entry, receipt scanning (AI OCR), and natural language logging
- **Invoices** — Line items, auto-incrementing numbers, status workflow
- **Marketing** — Campaign builder with audience targeting
- **Analytics** — Revenue, booking, and client metrics
- **Settings** — Business hours, services, pricing, cancellation policy

### AI Agent
- **Trigger → Orchestrator → Tool** architecture
- Two action states: `auto` (agent handles end-to-end) and `hand_off` (owner reviews)
- Handles appointment scheduling, client lookups, and automated replies

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React, TypeScript, Tailwind CSS, shadcn/ui, Recharts |
| Backend | Node.js, Express, tRPC, Drizzle ORM |
| Database | MySQL |
| Auth | Google OAuth 2.0, JWT sessions |
| Integrations | Twilio (SMS), Gmail API, Google Calendar API, Google Business Profile API |
| Deployment | Railway |

## Services & Pricing

These are the new-install defaults. Saved studio settings govern bookings.
Assisted Stretching and Deep Tissue are Maintenance Bodywork. Therapeutic
and Sports Massage are Targeted Bodywork, covering up to two, three or four
areas at 60, 90 or 120 minutes respectively. For an existing menu, review
individual missing lengths in Settings → Services before saving.

| Service | Duration | Price |
|---------|----------|-------|
| Assisted Stretching | 30 min | $50 |
| Assisted Stretching | 60 min | $95 |
| Assisted Stretching | 90 min | $140 |
| Deep Tissue Massage | 60 min | $115 |
| Deep Tissue Massage | 90 min | $170 |
| Deep Tissue Massage | 120 min | $230 |
| Therapeutic Massage | 60 min | $125 |
| Therapeutic Massage | 90 min | $190 |
| Therapeutic Massage | 120 min | $250 |
| Sports Massage | 60 min | $125 |
| Sports Massage | 90 min | $190 |
| Sports Massage | 120 min | $250 |
| Scraping/Cupping Therapy | 60 min | $125 |
| Add-on: Hemp Infusion | 5 min | $25 |
| Add-on: Hot Stones | 10 min | $25 |
| Add-on: Magnesium Scrub | 15 min | $35 |

## Getting Started

### Prerequisites
- Node.js 22.x
- pnpm 10.4.1 (see packageManager in package.json)
- MySQL 8+

### Local Development

```bash
# Clone
git clone https://github.com/ExcaliburGroupLead/yessenia-assistant.git
cd yessenia-assistant

# Install dependencies
pnpm install --frozen-lockfile

# Configure environment
cat > .env << 'EOF'
DATABASE_URL=mysql://root@localhost:3306/yessenia
JWT_SECRET=your-secret-here
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
EOF

# Set up database
mysql -u root -e "CREATE DATABASE IF NOT EXISTS yessenia;"
pnpm db:migrate

# Seed with real business data
DATABASE_URL=mysql://root@localhost:3306/yessenia npx tsx -e "import { seedDatabase } from './server/seed.ts'; seedDatabase().then(() => { console.log('Seeded!'); process.exit(0); });"

# Start dev server
pnpm dev
```

Visit `http://localhost:3000` — the landing page loads with real services and pricing.

### Local QA (seeded accounts + mocked messaging)

For a QA pass you need logins and fixtures the production seed deliberately
never creates. After `pnpm db:migrate`, run:

```bash
pnpm db:seed:qa
```

This is idempotent and local-only (it refuses non-local databases and
`NODE_ENV=production`). It creates, on top of the business data:

- **Owner login** — visit `http://localhost:3000/api/dev-login` (dev-only route)
- **Client login** — `qa.client@example.com`; the seed prints a ready sign-in
  URL, and the login page works too: the magic-link email is mock-logged to
  the server console instead of being sent
- **Appointments** — one completed, two upcoming inside business hours, so the
  dashboard has history and the booked slots vanish from public availability
- Zelle is the default payment mode; Stripe is optional. QA also switches
  `requireDeposit` off for local testing

In development, all outbound messaging (Twilio SMS, Resend/Gmail email) is
**mocked by default**: sends are printed to the console with a `[MOCK …]`
banner and recorded as sent, and nothing can reach a real phone or inbox.
Set `MESSAGING_MOCK=off` to test real providers locally. Mocking is never
active in production. Unit tests scrub all provider credentials from the
environment (`server/testEnv.ts`), so `pnpm test` never makes network calls.

### Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project → Enable **Google+ API**
3. Go to **APIs & Services → Credentials → Create OAuth Client ID**
4. Application type: Web application
5. Authorized redirect URI: `http://localhost:3000/api/auth/google/callback`
6. Copy Client ID and Client Secret into `.env`

For local testing without Google OAuth, visit `http://localhost:3000/api/dev-login` to bypass authentication.

### Production Deployment (Railway)

Read the migration/cutover gate in [RUNBOOK.md](RUNBOOK.md) and the current
[delivery checklist](TODO.md) first. These build commands do not establish launch
readiness or authorize changes to an existing live database.

```bash
# Build
pnpm build

# Start
pnpm start
```

Required environment variables:
- `DATABASE_URL` — MySQL connection string
- `JWT_SECRET` — Random secret for JWT signing
- `GOOGLE_CLIENT_ID` — Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` — Google OAuth client secret
- `NODE_ENV` — Set to `production`

Add your Railway domain to Google OAuth redirect URIs:
```
https://your-domain.up.railway.app/api/auth/google/callback
```

## Checks

Use the pinned runtime and package manager. Run `pnpm lint`, `pnpm check`,
`pnpm test --maxWorkers=2`, `pnpm build` and `pnpm audit --audit-level high`.
Keep provider credentials and customer data out of test environments.
See [security reporting](SECURITY.md) and [the runbook](RUNBOOK.md).

## Project Structure

```
├── client/src/
│   ├── pages/           # All page components (20 pages)
│   ├── components/      # Shared UI components + shadcn/ui
│   ├── _core/hooks/     # useAuth hook
│   └── lib/             # tRPC client, utilities
├── server/
│   ├── _core/           # Express setup, OAuth, session, tRPC config
│   ├── integrations/    # Twilio, Gmail, Google Calendar, Google Business
│   ├── routers.ts       # All tRPC routers (17 routers)
│   ├── db.ts            # Database functions (60+ functions)
│   ├── seed.ts          # Real business data seeder
│   └── webhooks.ts      # SMS/email webhooks, reminder scheduler
├── drizzle/
│   └── schema.ts        # Database schema (15 tables)
└── shared/              # Shared types and constants
```

## Database Schema

15 tables: `users`, `clients`, `appointments`, `messages`, `client_notes`, `business_settings`, `intake_form_templates`, `intake_submissions`, `intake_tokens`, `notification_log`, `reviews`, `referrals`, `expenses`, `invoices`, `campaigns`

## License

Private — built for Yessie's Bodywork | Performance & Recovery.

---

Built by [Parth Bhateja](https://github.com/ExcaliburGroupLead)
