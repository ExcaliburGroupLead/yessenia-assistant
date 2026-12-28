# Yessenia v1 release contract

Read the [current launch checklist](docs/LAUNCH_READINESS.md) first.
The public trial is contact-only. Follow [the cutover order](docs/LAUNCH_CUTOVER.md)
for the separate full app and the later messaging and Calendar checks.

## Outcome and boundary

Deliver a usable practice-management product for Yessie's existing in-person
services: discover services, book a real available time, complete required forms,
understand payment at the visit, manage one's own appointment, and let the owner
manage the day and record received payments. **Zelle at the visit remains the default.**

This is the finite v1 acceptance contract, not a deletion of existing features.
The feature branch is a release candidate until the activation gates below are
signed off. No production access, grants, real sends/payments/refunds, merge or
cutover is authorized by this document. Synthetic tests are not live-provider proof.

## Client-requested intake and education amendment

The current target is ASAP. Returning clients use a short appointment-specific
check-in; an explicit report of new issues requires a full intake for that visit.
An initial full intake is still required and the liability waiver remains once per
client. Historical/custom forms keep their current roles until explicitly configured
by the owner. Visit readiness is separate from booking confirmation and payment.
Education includes two free mini-courses with practice feedback, a research
reading list and the existing Contact route. Enrollment, course payments,
certificates and CE-credit claims remain deferred.
Start the owner review at [the short sequence](RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate).

## Must-have acceptance matrix

| ID | Must-have | Verifiable acceptance / evidence | Candidate state |
|---|---|---|---|
| V1-01 | Service discovery and booking | Menu determines duration/price; Central-time open slots; unavailable slots rejected; concurrent bookings have one winner; complete-request receipts survive retry/reload | Implemented; pricing/availability tests, public/package SQL suites, browser03/06/08/10 |
| V1-02 | Truthful booking and payment handoff | A saved request is not falsely labelled confirmed; package-covered sessions do not request payment; Zelle-at-visit instructions are explicit; redirect query strings never prove paid | Customer acknowledgement tests and browser07/08/10/12; final results in TODO |
| V1-03 | Required intake | Required answers/signatures validate; invalid submissions do not count; concurrent retry creates one result; status confirmation follows existing gates; forms saved is not a claim payment is complete | Intake unit/API/SQL and browser07; historical treatment unchanged |
| V1-04 | Private customer management | Authenticated customer sees own sessions/forms/packages/invoices; reschedule/cancel preserve ownership and balances; failed queries display an error, not an empty or zero balance | Auth/ownership regressions; reschedule/package SQL; browser04/12/14 |
| V1-05 | Owner daily operations | Owner sees session status, active forms-on-file count and payment mode/state; links to client/forms/invoices; create/move/confirm/complete/cancel/no-show; explicit overrides and visible errors | Admin gate/readiness tests, admin SQL, owner browser11 |
| V1-06 | Manual visit-payment record | Owner may record an invoice Paid only after independently receiving money; invoice total/paidAt persist; customers cannot alter invoices or see another client's balance | Existing Invoices workflow, real synthetic browser14; no money transfer performed |
| V1-07 | Operational recovery | Appointment/inbox state persists before success; owner can inspect records and follow manual recovery SOP; uncertain sends are never blindly repeated; held recovery observations never execute | Outbox19 and Gmail9 SQL groups; RUNBOOK; live automated recovery remains disabled |
| V1-08 | Roles and contact integrity | Only effective admins access CRM/settings/owner mutations; public contact form cannot overwrite an existing client profile or acknowledge before persistence; new submissions stay reviewable | Admin/auth tests and contactSubmission tests; no privilege changes |
| V1-09 | Reproducible data and release | Fresh/repeat/additive migrations pass; partial/legacy schema fails closed; actual SQL dump restores into an empty isolated database with identical rows/journal and usable entitlement/intake links | Migration5 groups and restore3 groups; production restore rehearsal is still required |
| V1-10 | Clear operating instructions | Owner can follow booking/intake/visit/invoice and exception runbooks; deployment checklist identifies one email/auth channel, policy and live data gates | This contract, README, RUNBOOK and TODO; owner acceptance walkthrough remains |

All executable evidence uses synthetic fixtures or mocked providers. Browser11
intercepts owner mutations to test UI states; the admin SQL suite verifies actual
transactions. Browser14 uses real local invoice records and changes no bank/provider.
Historical intake completion, legacy packages and existing customer data are not
silently reinterpreted. A manual Confirm override is visibly an owner action.

## Conditional and deferred matrix

| Capability | v1 treatment | Requirement before representing it as live-ready |
|---|---|---|
| Transactional email / customer sign-in | At least one existing authorized email/auth path is an activation requirement, not optional if the portal is offered | Verify delivery, return URLs, owner identity and customer login in approved provider sandbox/live setup |
| SMS, Google Calendar, optional Stripe | Existing capabilities retained; Zelle local candidate does not require activating them | Validate each enabled adapter, permissions, failure recovery and policies. Interrupted Stripe checkout remains a reconciliation case, never automatic duplicate checkout |
| Booking assistant and evening brief | Separate activation after web booking. Required for unattended message booking and the evening brief. | Verify a designated inbox and new-mail baseline, signed Twilio route, schedule conflicts, customer receipt, opt-outs and one private 7 PM Central brief. Gmail push is a separate optional transport. |
| Automatic postcommit recovery | Mock worker and held observations only | Deliberate migration away from inline calls, prepared per-channel payloads, consent, provider idempotency/fencing/reconciliation; never promote historical held records |
| Shop and new package sales | Catalog/cart retained; Zelle selection explicitly requires contacting the practice before payment and does not create an order/reservation/entitlement | Owner approves fulfillment/payment reconciliation. Stripe-enabled sales require separate provider acceptance. Existing purchased-package redemption remains in v1 regression scope |
| Owner-requested workflow additions | Review dated invoices linked to visits and purchases, service packages, selective portal notes, messages, calendar target, marketing drafts, Journal and free courses in the [owner walkthrough](RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate) | Confirm access, content, price and reconciliation procedures. Review SMS consent, AI and forwarding with the intended providers before activation. |
| Reviews, referrals, analytics and expenses | Existing screens retained | Separate owner acceptance before relying on outputs |

## Recommended defaults and only material owner decisions

1. **Payments and sales:** keep Zelle at the visit for sessions; treat shop/new-package
   selections as manual inquiries until fulfillment is approved. Consequence: no
   untracked Zelle purchase or promised entitlement. Use Record package sale for
   an external package payment already received. It creates the paid invoice.
   For visit payments mark the corresponding invoice paid only after receipt.
2. **Cancellation and historic records:** use 24 elapsed hours for cancellation
   notice and automatic card refund eligibility, including the exact deadline.
   Preserve package return rules. Leave card payments off. Process account deletion
   requests manually pending owner review of records and retention.
   Historical intake/legacy entitlement
   corrections require explicit mapping/decision; do not mass-rewrite records.
3. **Booking communications.** Verify transactional email and sign-in. Use
   new booking mail only and signed inbound texts. Routine appointments
   need no owner approval. Verify the evening brief, delivery failures and
   all other jobs governed by the shared automation switch before enabling it.
   Keep campaigns, forwarding and historical import off pending approval.

The finished-product goal is settled. No generic test-ready-versus-live question is
outstanding. Decisions above affect money, historical records or real communications;
all other reversible candidate implementation can proceed without waiting.

## Exact activation gates

- [ ] Owner walks through synthetic booking → forms → account → daily schedule →
  visit completion → manual invoice Paid and approves business/contact/Zelle details.
- [ ] Required cancellation/payment/intake policy text and historical-data treatment
  are approved; no unresolved conflicting customer-facing policy is published.
- [ ] Production configuration inventory confirms the effective owner allowlist,
  JWT secret, trusted public URL, one working customer auth/email path, and exactly
  which optional providers/automation are enabled. Verify every enabled provider;
  no credentials/grants/settings are changed by these code tests.
- [ ] Verify single-writer availability with the prior scheduler paused,
  a freshly reconciled schedule, correct buffers and adjacent free slots.
  Verify the chosen live address, account roles and sign-in.
- [ ] Before separately enabling incoming booking messages, verify a single
  appointment per request, customer delivery, selected calendar and one
  private evening brief. Keep inactive integrations off at web launch.
- [ ] Actual live revision, schema and migration journal are identified; backup and
  restore rehearsal on an isolated authorized copy proves preservation of real
  entitlements and history. The local synthetic dump rehearsal does not replace this.
- [ ] Manual recovery responsibility is accepted, or required live provider recovery
  is completed and verified. No claim of exactly-once external effects is made.
- [ ] Explicit merge/deployment/cutover approval and rollback owner are recorded.
- [ ] After approved cutover, if a previously issued exact-service GlossGenius link
  exists, sample it while signed out and record where it lands and whether the
  intended service remains reachable. Do not assume old links redirect correctly;
  no real links or provider settings were accessed during synthetic verification.

Until those gates are satisfied, this is a reviewable release candidate, not a claim
that the current production service is ready or has been changed.
