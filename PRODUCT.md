# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary public users are massage and bodywork clients in Houston, TX — mostly repeat clients and referrals — booking sessions, texting the business line, filling intake forms, and checking their account (next session, homework, packages) from their phones. The admin user is Yessenia Rosales, a solo massage/bodywork therapist (deep tissue, assisted stretching, structural integration) who is hands-on with clients most of the day and manages everything from the dashboard, often on mobile, in America/Chicago time.

## Product Purpose

A single platform that replaces Gloss Genius for one practitioner at cost (~$8–10/month vs $50): public booking site, AI-answered SMS text line, and a business console (calendar, inbox, clients, intake forms, marketing, expenses, invoices, referrals, insights, blog, shop). Success means clients book and pay without Yessenia touching her phone, no inquiry goes unanswered, and she runs the whole business from one place.

## Positioning

The text line is the product: clients text a number, an AI assistant answers every routine inquiry immediately with real calendar availability and can complete a booking by text — something a solo hands-on practitioner can never do herself. Low-confidence or sensitive messages are flagged for her review instead of auto-answered. Everything the AI learns lands in an integrated client record (notes, history, forms, homework).

## Operating Context

Solo practice alongside employment at Life Time fitness; clients are used to texting her personal number. US TCPA rules bind all outbound SMS: a client must text first (or otherwise consent) before automated messages; business-initiated messages only during waking hours (8am–9pm Central). Google Calendar is the external calendar of record. Services and prices are owner-editable; sessions run 30–120 minutes. The shop resells bodywork products (e.g. hemp line); session packages (structural integration / Rolfing series) sell at a visible discount vs per-session pricing.

## Capabilities and Constraints

- Payments are currently **Zelle only** (pay at visit; QR + phone shown after booking and on /pay): her Stripe account and LLC are pending. The Stripe checkout path exists behind a settings toggle (`paymentMode`) and returns when she completes Stripe. Klarna/BNPL and FSA/HSA wait on the LLC.
- Server is authoritative for pricing and slot availability; double-booking is prevented transactionally; appointments auto-block from existing calendar events and owner time blocks (DST-stable weekly recurrence).
- Admin access is allowlist-based (`OWNER_EMAIL`); all other signed-in users are clients and see only their own data.
- AI replies to every inbound message unless globally paused or the client is marked human-only; waitlist auto-texts when a slot opens.
- Deployed on Railway from `main`; MySQL via Drizzle; React + Tailwind v4 + shadcn/ui + tRPC v11.
- Domain yessiasbodywork.com is planned but not yet purchased (inferred current state).

## Brand Commitments

Business name: **Yessie's Bodywork | Performance & Recovery**. Dark-only "high-end recovery" presentation (owner-approved: she liked the green-and-black direction). Display type Cormorant Garamond, body Inter/Helvetica stack. The texting number is the lead call-to-action on every public page. No "call us" support copy — direct people to the contact page or the text line.

## Evidence on Hand

- Real services, prices, and business hours live in the owner's settings (seeded from her menu).
- She has 5+ real client reviews on an external platform, not yet copied into the site (pending from owner) — do not fabricate testimonials.
- Public imagery is AI-generated placeholder art; her real photos (headshot, action shots) are pending. The site's zelle QR asset is real.
- Real Twilio number backs the text line; conversations and client records accumulate in production.

## Product Principles

1. The phone is the primary device — every public flow and admin surface must work one-handed at 390px.
2. Never let a lead go cold: anything a client asks gets an immediate, accurate answer (AI or flagged for review).
3. The server is the source of truth for money and time; the UI never computes prices or availability.
4. Regulatory caution over convenience (TCPA consent, quiet hours) — even when it costs features.
5. Keep her costs near zero and her control total: everything editable in Settings, nothing hardcoded that she may want to change.

## Accessibility & Inclusion

Dark-only theme must hold WCAG AA contrast on its moss/spruce surfaces. Touch targets sized for use mid-schedule (fixed action bars on long mobile flows). No established screen-reader requirement from the owner (not evaluated with real users yet).
