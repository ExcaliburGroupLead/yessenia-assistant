# Yessenia AI Executive Assistant

A full-stack practice management platform built for **Yessie's Bodywork | Performance & Recovery** — a massage therapy and bodywork practice in Houston, TX.

Built to replace GlossGenius with a fully custom, AI-powered solution that handles client communications, appointment scheduling, and business operations from a single dashboard.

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

| Service | Duration | Price |
|---------|----------|-------|
| Pre/Post Event Assisted Stretching | 30 min | $50 |
| Pre/Post Event Assisted Stretching | 60 min | $95 |
| Pre/Post Event Assisted Stretching | 90 min | $140 |
| Deep Tissue Massage | 60 min | $115 |
| Deep Tissue Massage | 90 min | $170 |
| Deep Tissue Massage | 120 min | $230 |
| Sports Massage | 90 min | $190 |
| Sports Massage | 120 min | $250 |
| Scraping/Cupping Therapy | 60 min | $125 |
| Add-on: Hemp Infusion | 5 min | $25 |
| Add-on: Hot Stones | 10 min | $25 |
| Add-on: Magnesium Scrub | 15 min | $35 |

## Getting Started

### Prerequisites
- Node.js 20+
- pnpm
- MySQL 8+

### Local Development

```bash
# Clone
git clone https://github.com/ExcaliburGroupLead/yessenia-assistant.git
cd yessenia-assistant

# Remove wouter patch (not needed locally)
npx json -I -f package.json -e 'delete this.pnpm'

# Install dependencies
pnpm install

# Configure environment
cat > .env << 'EOF'
DATABASE_URL=mysql://root@localhost:3306/yessenia
JWT_SECRET=your-secret-here
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
EOF

# Set up database
mysql -u root -e "CREATE DATABASE IF NOT EXISTS yessenia;"
pnpm db:push

# Seed with real business data
DATABASE_URL=mysql://root@localhost:3306/yessenia npx tsx -e "import { seedDatabase } from './server/seed.ts'; seedDatabase().then(() => { console.log('Seeded!'); process.exit(0); });"

# Start dev server
pnpm dev
```

Visit `http://localhost:3000` — the landing page loads with real services and pricing.

### Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project → Enable **Google+ API**
3. Go to **APIs & Services → Credentials → Create OAuth Client ID**
4. Application type: Web application
5. Authorized redirect URI: `http://localhost:3000/api/auth/google/callback`
6. Copy Client ID and Client Secret into `.env`

For local testing without Google OAuth, visit `http://localhost:3000/api/dev-login` to bypass authentication.

### Production Deployment (Railway)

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
