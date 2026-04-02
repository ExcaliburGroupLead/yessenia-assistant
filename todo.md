# Yessenia AI Executive Assistant — TODO

## Backend / Database
- [x] DB schema: clients table
- [x] DB schema: messages table
- [x] DB schema: appointments table
- [x] DB schema: client_notes table
- [x] DB schema: business_settings table
- [x] DB schema: notification_log table
- [x] Run migrations and apply SQL
- [x] DB helpers in server/db.ts
- [x] tRPC router: clients (list, get, create, update, upsert)
- [x] tRPC router: messages (list, get, create, updateStatus, thread, inbox, ingest, sendReply)
- [x] tRPC router: appointments (list, get, create, update)
- [x] tRPC router: settings (get, update)
- [x] tRPC router: analytics (metrics with totals, intent breakdown, daily volume, appt status)
- [x] tRPC router: notifications (list)
- [x] tRPC router: seed (run)
- [x] AI agent logic with LLM integration (structured JSON output, system prompt)
- [x] Confidence-based routing (>=0.85 auto-send, below hand_off)
- [x] Force hand_off for flagged clients regardless of confidence
- [x] buildSystemInfo helper injects business context into AI prompts
- [x] Notification system (owner push alerts for hand_off messages and new bookings)
- [x] Seed demo data (5 clients, 10+ messages, appointments, notes, notifications)
- [x] Seed auto-invocation removed to prevent process.exit crash on import

## Frontend Pages
- [x] Design system: Cormorant Garamond serif, warm neutral palette, CSS variables
- [x] DashboardLayout with resizable sidebar, pending badge, user profile dropdown
- [x] Home page: redirects authenticated users to /inbox, login for unauthenticated
- [x] Inbox page: message list with status filters, search, confidence bars
- [x] Conversation view: full thread with timestamps, AI draft review panel
- [x] Manual reply interface: approve/edit AI draft, send custom reply, AI process button
- [x] Client profiles page: list with search, status badges, VIP/flagged indicators
- [x] Client detail page: profile, notes, appointment history, conversation history tabs
- [x] Calendar page: monthly calendar view, day appointments panel, add appointment dialog
- [x] Settings page: business info, AI thresholds, business hours, services, cancellation policy
- [x] Analytics dashboard: KPI cards, intent breakdown, daily volume, appt status charts
- [x] Loading skeletons throughout all pages
- [x] Empty states throughout all pages

## Testing
- [x] Unit tests for AI agent logic (shape validation, flagged client hand_off, fallback)
- [x] Unit tests for buildSystemInfo helper
- [x] Unit tests for tRPC routers (auth, settings, analytics)
- [x] Unit tests for confidence routing logic
- [x] Vitest run: 12 tests passing, 0 failures
- [x] TypeScript: 0 errors

## Delivery
- [x] Final checkpoint saved
- [x] Delivered to user

## Gmail & SMS Integrations

### Twilio SMS
- [ ] Install twilio npm package
- [ ] Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER secrets
- [ ] server/integrations/twilio.ts: sendSms(to, body) helper
- [ ] POST /api/webhooks/twilio/inbound — receive inbound SMS, upsert client, ingest message → AI
- [ ] Twilio webhook signature validation middleware
- [ ] Wire sendSms into messages.sendReply procedure (channel=sms)
- [ ] Wire sendSms into appointment confirmation/reminder notifications

### Gmail API
- [ ] Install googleapis npm package
- [ ] Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET secrets
- [ ] server/integrations/gmail.ts: OAuth2 client, sendEmail(to, subject, body) helper
- [ ] GET /api/oauth/google/start — redirect to Google consent screen
- [ ] GET /api/oauth/google/callback — exchange code, store refresh token in business_settings
- [ ] POST /api/webhooks/gmail/push — receive Gmail push notifications (new email inbound)
- [ ] Gmail watch() setup: subscribe inbox to Cloud Pub/Sub push topic
- [ ] Parse inbound email: extract sender, subject, body, thread ID
- [ ] Wire sendEmail into messages.sendReply procedure (channel=email)
- [ ] Wire sendEmail into appointment confirmation/reminder notifications

### Integration Settings UI
- [ ] Settings > Integrations tab: Twilio status card (connected/disconnected, phone number)
- [ ] Settings > Integrations tab: Gmail status card (connected/disconnected, Connect button)
- [ ] Settings > Integrations tab: Gmail OAuth connect flow from UI
- [ ] Webhook URL display for Twilio configuration
- [ ] Test send button for SMS and email

### Wiring & Notifications
- [ ] Auto-send SMS/email on appointment confirmation (trigger from appointments.create)
- [ ] Auto-send SMS/email reminder 24h before appointment (scheduled check on server startup)
- [ ] Inbound message from unknown number → auto-create client record
- [ ] Thread matching: match inbound email by sender address to existing client
