# Integration and education readiness proposals

Research checked 2026-12-14 against primary sources; repository baseline `2eefd61`, draft PR #52. Planning only: no account access, credentials inspected/created, provider calls, publication, spend, messages, or application changes. Owner approvals of the seven recommendations establish planning scope; the live actions below remain separate gates. The current target is ASAP, without a fixed calendar deadline. The historical “three weeks” target has no confirmed start date.

## 1. Optional Stripe — sandbox evidence before activation

**Verified by source inspection, not a live test:** `server/integrations/stripe.ts` uses `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and optional `STRIPE_DEPOSIT_AMOUNT_CENTS`; it supports deposit, saved-card setup, commerce/package and invoice checkouts. `server/_core/index.ts` mounts raw-body handling at `/api/webhooks/stripe`. `server/webhooks.ts` handles completed, expired and asynchronous-failure Checkout events. An environment-variable presence check does not prove valid credentials or account readiness. Zelle-at-visit stays the default; adding Stripe keys does not select a different business payment mode.

**Proposed access:** owner identifies the correct Stripe business/account and the developer’s actual email. Invite that identity to a specific private sandbox with only the needed role; Stripe supports sandbox-only users without live-account permissions. A live Developer role is unnecessary for initial integration verification. Do not share passwords or paste keys into chat/GitHub. Owner controls account invitations and approved secret storage. [Stripe sandbox access](https://docs.stripe.com/sandboxes/dashboard/manage-access)

**Next bounded test package, after sandbox access and test authorization:**

1. Confirm sandbox/account identity, allowed scope, approved local test database and mock messaging; securely configure sandbox credentials and the correct listener/endpoint signing secret.
2. Match the existing handler’s snapshot event format and supported event types; verify raw-body signatures, endpoint reachability, duplicate/reordered delivery and retry behavior. Use a local Stripe CLI listener if approved; public registration requires HTTPS. Do not assume a browser success redirect proves payment. [Stripe webhook setup](https://docs.stripe.com/webhooks)
3. Exercise successful/declined/abandoned Checkout, invoice settlement, package/commerce fulfillment, and saved-card setup using synthetic users and sandbox instruments; verify each persisted status and lack of duplicate effects. Test refund behavior only within an explicitly approved sandbox case, with business-policy decisions unchanged.
4. Record redacted test outcomes, event IDs/environment, code revision and remaining mismatches. Owner separately verifies live account payment/payout readiness in Dashboard, business details, payment methods, production secret placement, endpoint/API compatibility and domain configuration. Require explicit activation approval before live checkout, charges, refunds, provider configuration or deployment.

**Gate now:** no connected Stripe capability or authorized account session in this task. No account readiness claim is possible. Owner must supply the account/environment decision and arrange approved access; development can continue with mocks meanwhile.

### Business classification, HSA/FSA and privacy review

The selected Health and wellness category is not evidence of HSA/FSA acceptance.
Stripe describes eligible merchant-code and other qualification routes; card issuers
can still decline. Ask Stripe to confirm the classification and acceptance route for
the actual services before advertising acceptance. Do not choose Other medical
services simply to unlock payment eligibility. No classification was changed here.
[Stripe HSA/FSA guidance](https://support.stripe.com/questions/can-i-process-hsa-fsa-cards-using-stripe)

Separately determine whether the practice is a HIPAA covered entity and whether
its vendors are business associates, based on actual operations and transactions.
A payment category or a database restructuring does not establish that status or
complete compliance. If applicable, review data flows, safeguards, vendor agreements
and operational procedures before activation. This task has not determined the
practice’s status or certified compliance. [HHS covered entities](https://www.hhs.gov/hipaa/for-professionals/covered-entities/index.html),
[HHS cloud guidance](https://www.hhs.gov/hipaa/for-professionals/special-topics/health-information-technology/cloud-computing/index.html)

Keep the current working public booking URL during onboarding until a separately
approved site cutover. Draft factual business description for owner verification:
“Massage, assisted stretching and bodywork appointments focused on mobility and
recovery.” Confirm services/licensure and the actual public URL before use; no
medical-treatment, HSA/FSA or CE-credit promise is included. No account fields or
existing GlossGenius links were accessed or changed.

## 2. ChatGPT advertising — prepare a draft, verify eligibility, then approve spend

Current official documentation lists **United States self-service Ads Manager availability**. Actual account access still needs verification; signup is not evidence of campaign approval or delivery. [Country availability](https://help.openai.com/en/articles/20001245-ads-manager-availability-by-country)

Campaigns support views, clicks and conversion objectives, and supported city/postal targeting where available. The published USD minimum daily budget is $25; daily spend can reach twice the selected amount, subject to the documented weekly limit. A campaign-total budget gives stricter total-spend control. Confirm Houston/service-area choices in the actual account before proposing a local pilot. These are current documentation capabilities, not verified settings for this practice. [Campaign setup and budgets](https://help.openai.com/en/articles/20001210-creating-campaigns-for-chatgpt-ads)

Local services are supported categories, while healthcare requires limited pre-approval. The sources do not explicitly settle the classification of this massage practice. Present its actual licensed services honestly; do not relabel clinical claims to evade review, imply disease cures, or assume licensure guarantees ad eligibility. Evaluate copy, imagery and landing page together. [Ad policies](https://openai.com/policies/ad-policies/), [industry and account review](https://help.openai.com/en/articles/20001534-troubleshooting-onboarding-and-policy-issues-in-ads-manager)

**Proposed deliverable before spending:** two owner-reviewed creative variants using verified services/prices, a working booking landing page, service-area settings, campaign-total budget and dates, and a measurement plan distinguishing clicks, inquiries, booked visits and completed visits. Do not send intake answers, health details or private message contents to advertising systems. Owner approves any tracking/data-sharing design separately.

**Gates:** authorized Ads Manager access; verified advertiser/domain and applicable industry eligibility; approved service area, offer, assets, budget, measurement and launch date; functioning customer journey. Keep campaigns unpublished until launch approval: onboarding ads may start after review. No account, billing setup or campaign was created here.

Paid placements do not buy organic answer ranking or an OpenAI endorsement. No lead volume, return on spend, precise placement or private-conversation targeting is promised. [Ads and privacy](https://help.openai.com/en/articles/20001047-ads-and-privacy-controls-in-chatgpt)

Sponsored Agents are an optional later experiment only if this ad account has access (Business agent appears in its sidebar); they are not a guaranteed capability of the website assistant or a substitute for the initial booking funnel. [Sponsored Agents availability](https://help.openai.com/en/articles/20001524-sponsored-agents-in-chatgpt-ads)

## 3. Future education — separate learning content from recognized CE credit

Texas massage therapists need 12 hours of approved/recognized CE for renewal. TDLR explicitly excludes **online or correspondence instruction in massage techniques or soft-tissue manipulation** from acceptable renewal CE. An online technique video may be educational content, but must not be marketed as Texas renewal credit on that basis. Provider recognition does not override this format restriction. Eligible non-technique subjects may be offered online if the other requirements are met. TDLR does not pre-approve individual programs. [TDLR CE requirements](https://www.tdlr.texas.gov/mas/masce.htm)

The direct TDLR provider application requires a $200 fee, evidence of instructional/course-development capability and a business plan including operating policies. NCBTMB-approved providers can use the recognized-provider route subject to Texas curriculum rules. Technique instruction requires a licensed massage instructor; advanced techniques require relevant credentials/education. Providers retain attendance records for five years and issue certificates with provider identity/approval number, participant, title, hours, subjects, date/place and signature. [TDLR provider requirements](https://www.tdlr.texas.gov/mas/masceproviders.htm)

**Proposed next package:** owner chooses audience and jurisdiction, topic, non-credit versus recognized CE, delivery format, proposed hours and instructor. Inventory provider/instructor credentials before designing certificates or promising credits. Draft syllabus, objectives, attendance/completion checks, refunds/cancellation policy, accessible materials and records plan. For an online technique proposal, choose clearly labeled non-credit education or redesign the CE delivery format; obtain regulator clarification for any uncertain hybrid format before sale. Do not assume live video is exempt from the online restriction.

**Gates:** confirmed provider route/status and instructor qualifications; documented eligible curriculum/format; owner-approved price, completion/certificate rules and records handling; rights to teaching assets; explicit publication/payment approval. No application, regulator contact or credit claim was made. Existing website development need not wait for a CE program.

## Execution order and handoff

- Ready now: draft the sandbox verification checklist, ad creative/landing-page brief and course outline from confirmed owner inputs. These are proposals, not live integrations.
- Owner decisions: Stripe sandbox identity/developer email; ad-account owner, service area and spend limit; course audience/topic/format and credentials; actual target date for the historical three-week request.
- After those decisions: independently schedule sandbox verification, advertising eligibility review and CE-format review. Keep each acceptance record separate; none substitutes for the website release gates in RELEASE.md/RUNBOOK.md.
- Documentation validation only: source URLs reviewed and repository integration entry points inspected. No runtime tests or provider verification were run for this research. Root owns the coordinated notes/commit/push and PR update.

## Draft creative for owner review (not submitted)

- **Variant A — Bodywork in Houston.** Explore massage and assisted stretching with Yessie's Bodywork. View services and request a session. **CTA:** View services.
- **Variant B — Plan your next bodywork session.** Browse Yessie's Bodywork services and available appointment times in Houston. **CTA:** Request a session.

Use only after the owner confirms the advertised service names, actual location,
landing URL and provider eligibility. No prices, medical outcomes, CE credits,
guaranteed availability or guaranteed results are claimed. No campaign, tracking
pixel, audience upload or spending has been configured.
