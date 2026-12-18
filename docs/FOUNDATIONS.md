# Foundations review for draft #52

Reviewed the 45 unique items in the supplied screenshots against the draft,
starting at f6487bc5. The screenshots showed 18 green, 12 flagged (including
the highlighted next item), and 15 unchecked. The building queue and health
check repeat existing items. The hosted dashboard was unavailable. Its score
and public share were left alone.

Ten of the twelve flagged items have changes on this branch. Two still need
decisions or hosting. The evidence below distinguishes local checks from
external verification. No release approval is implied.

## Five-minute owner review

1. Open Home at phone width. Open Menu → Services. Check the six-color dark
   theme, the suggested Y icon and the two offer groups against the latest menu.
   Check the [social card](../client/public/social-card.png) separately.
2. In Settings → Services, an existing catalog can stage individual missing
   options. Review before saving. Fresh installs start with the twelve listed
   durations. Existing names, prices, other services and enhancements are
   preserved. Decide whether Scraping/Cupping stays under Other services.
3. From Services, choose a targeted service. The correct service should
   already be selected at Book. Change to 90 minutes and check the three-area
   limit and price. Verify a maintenance service has no targeted-area label.
   No payment, delivery or policy setting changes are required for this check.
4. Open Account → Your details → Privacy and deletion requests. Confirm the
   practice address is monitored before launch. The link prepares a draft.
   The customer still controls sending. Decide retention, identity verification,
   balances, upcoming visits and account re-linking before enabling erasure.
5. Continue the [existing owner walkthrough](../RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
   with synthetic records. Check the final review URL only after authorization.

## Launch

| Item | Screenshot | Branch evidence or outstanding check |
|---|---|---|
| No secrets in the repository | Unchecked | Public scanner file check passed. Git history and provider-side secret scanning remain unverified. |
| Environment files kept private | Green | Only .env.example tracked. Added ignores for .env variants and key files. Tested Git ignore rules. |
| HTTPS only | Unchecked | HTTPS responses get HSTS in the production build. Verify the actual host redirects HTTP and supplies sanitized proxy headers. |
| Certificate renewing | Unchecked | Needs certificate and renewal monitoring on the selected host. |
| Card details never touch you | Green | Existing hosted card checkout and setup paths. No live provider or account certification. Zelle remains the default. |
| Locked dependencies | Green | Clean frozen install passed with pnpm-lock.yaml. |
| Only real packages | Unchecked | Registry resolution and frozen install succeeded. Package provenance needs separate review. |
| Readable contrast | Unchecked | Sampled desktop pages passed targeted axe contrast checks after fixes. Review image overlays and dynamic states manually. |
| Zoomable on phones | Flagged | Removed maximum-scale restriction. Chromium checks at 375 and 1280 pixels. Physical pinch zoom remains unchecked. |
| Labeled form fields | Flagged | Linked inputs to visible labels and named controls including booking lengths, signatures, forms and owner settings. Targeted automated checks passed on sampled states. |
| Clickable elements use real buttons | Flagged | Native selection button separate from the length selector. Links for profiles and conversations. Keyboard selection tested. |
| Page language declared | Green | English declared on application and standalone 404 HTML. |
| No generic AI patterns | Unchecked | Public Impeccable detect no longer flags the review side border. Subjective owner review still applies. |
| A real error page | Green | React error boundary has reload recovery. Developer stack display limited to development builds. |
| A real not-found page | Unchecked | Unknown built URLs return HTTP 404 with navigation, checked via browser. Client router retains its fallback. |
| App icons | Unchecked | Added SVG favicon and 180px touch icon. Loaded behind review gate. Check installed appearance on a device. |
| Social previews | Unchecked | Added Open Graph and Twitter metadata and 1200 × 630 card. Set trusted HTTPS PUBLIC_BASE_URL and check a real unfurl only after publication approval. |
| Legal pages | Unchecked | Privacy and Terms routes present. Owner review of contact details, data handling, and 24-hour cancellation language versus 48-hour card refund behavior is open. |
| A license | Green | Existing package metadata says MIT, while README describes a private project. Owner to reconcile before redistribution. No rights changed. |
| A README that runs | Green | Node, frozen install, migration, local QA and checks documented. Exercised against an isolated local MySQL instance on a different port. |
| Tests | Green | 435 unit/API tests passed. Browser coverage below. |
| CI runs the tests | Flagged | Read-only [workflow](../.github/workflows/ci.yml) includes lint, strict check, tests, build and high-severity audit. [Successful GitHub run](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/50177359137) after correcting TS2802. |
| Design tokens | Green | Matte black #080808, soft white #F5F5F5, dark olive #343D20, deep olive #242B18, muted olive #A3AA65 and charcoal #292929. Semantic warnings retain distinct colors. |
| Reduced motion respected | Unchecked | CSS motion reduction, MotionConfig and scroll preference. Exercised booking with reduced motion. Some opacity transitions remain. |

## Paying customers

| Item | Screenshot | Branch evidence or outstanding check |
|---|---|---|
| Dependency scanning | Flagged | Weekly [Dependabot configuration](../.github/dependabot.yml) for npm and Actions plus CI registry audit. Check activation on the default branch after approved integration. |
| Security headers | Unchecked | Express disables the identifying header, sets nosniff, referrer, framing and permissions policies. Verify the external edge. |
| Content Security Policy | Flagged | Built app limits scripts to self, strips development instrumentation and denies framing. Inline styling remains. Verify any custom telemetry destination separately. |
| Rate limiting | Flagged | Sign-in requests limited to 10 per 15 minutes per network. Public RPC mutations and sensitive lookups limited to 30 per minute per operation and network. Batch, rejection, expiry and webhook exclusion tested. Per-process only. |
| Email can’t be spoofed | Unchecked | Verify SPF, DKIM, DMARC and alignment for the actual sending domain. No DNS or sender changes. |
| A security contact | Unchecked | Private reporting instructions exist. A monitored public contact and security.txt still need confirmation. |
| A security policy | Flagged | Added [private reporting and response guidance](../SECURITY.md). |
| Error tracking | Green | Client and server Sentry hooks depend on configuration. No telemetry or receipt tested. |
| Self-serve account deletion | Flagged | **Open.** Account now links to the existing manual privacy request process. No automatic deletion, record rewrites or sending. |
| A billing provider | Green | Integration code present. No connected sandbox, charge, refund or provider availability inferred. |
| A health check | Green | Local /api/health returned 200. Private /__review_health returned empty 200 while ordinary health required access. |
| Preview deployments | Flagged | **Open.** The isolated launcher passed locally. Hosted per-PR automation, access and lifecycle need separate approval. |
| Dark mode respected | Green | Intentional dark-only studio palette in either device theme. No separate light theme. |
| Fonts that load fast | Green | System font fallback and existing preconnect/swap. External fonts blocked during verification. No real network timing. |
| A linter | Flagged | Pinned Oxlint and pnpm lint in CI. 0 errors and 61 warnings, primarily unused symbols. |
| A formatter | Green | Prettier command present and run on new source and tests. No wholesale reformat. |
| Strict TypeScript | Green | pnpm check passed after fixing limiter iteration. |
| Pinned runtime version | Green | Engine 22.x, CI and review image 22.24.0, package manager 10.4.1. Verify effective hosted versions. |
| Current dependencies | Unchecked | Registry audit of updated lockfile reports 0 critical, 0 high, 19 moderate and 3 low. Review remaining advisories and the JSX location plugin's Vite peer range. No claim that all packages or global tools are current. |

## Scale

| Item | Screenshot | Branch evidence or outstanding check |
|---|---|---|
| Infrastructure as code | Green | [Application config](../railway.json), [review config](../review/railway.json) and [review Dockerfile](../review/Dockerfile) tracked. Effective hosting settings remain separate. |
| Structured logs | Flagged | JSON request, startup and scheduler events. HTTP tests check excluded input and response correlation. Built local review emitted 139 completed HTTP events including 200, 401, 403 and 404. Older integration logs and monitoring ingestion still need separate review. |

## Reproduction and limits

- Local Node 22.24.0 and pnpm 10.4.1. Follow [setup and checks](../README.md#checks).
  Use only new local databases and no provider credentials. Registry audit at
  the start of the update reported eight critical and 90 high findings. Counts
  reflect the audit database at the time of testing.
- Targeted browser suite with the updated dependencies passed 53 cases across
  17, 23, 32, both 33 specs, 37, 38 and 39. Use the practice fixture and generate
  TRIGGER_FIXTURE_PATH via test:intake:triggers. Spec 34 passed separately on
  its own yessenia_owner_rehearsal_* database. The first combined attempt had
  a checkout-specific import and missing dedicated fixtures. Both were corrected.
- On the final application build, [private review](PRIVATE_REVIEW.md) spec 35
  passed four cases including signed-out denial, separate roles, provider
  isolation, Account → Privacy, HTTP 404 recovery and persisted Zelle booking.
  All customer data was synthetic. No additional live checks were performed.
- The public [Foundations source](https://github.com/pbakaus/impeccable/tree/c4e8ace6101d33025a047676096752e8d470cc74/crates/foundations-scan)
  was run locally at repository and client roots. Each sees only part of this
  Vite/Express project. The standalone client scan misses the configured
  Sentry hooks. The public scanner also flags large files outside this screenshot
  set. Hosted results require a rescan of the intended revision.
