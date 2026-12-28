# Impeccable Foundations review for the website and booking candidate

**December 28, 2026.** See the [launch decision and 21 studio requests](LAUNCH_READINESS.md).
These 45 unique checks retain the original screenshot ratings. There were
18 green, 12 flagged including the highlighted next item, and 15 unchecked.
The building queue and health check duplicated existing items. Ten flagged
items have changes on the candidate. The owner review of account deletion
and hosted previews remain open. The hosted dashboard was unavailable.
No score, public share or live approval is implied.

The public trial is pinned to `3590de1`. The local website checks ran
on that revision and again on the combined private app at `f494486`,
including the design from #63 and the scheduling guard from `f98ea6f`.
The private app passed the automated axe and horizontal overflow checks
on 12 signed-out paths at 320, 390 and 1280 px. See [the current
report](LAUNCH_READINESS.md) for the live and private results.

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
| No secrets in the repository | Unchecked | Both local Foundations scans passed the tracked-file check. No claim about Git history or provider-side secret scanning. |
| Environment files kept private | Green | Only .env.example tracked. Added ignores for .env variants and key files. Tested Git ignore rules. |
| HTTPS only | Unchecked | The trial redirects HTTP to HTTPS and serves HSTS. Check proxy header handling and the final full-app origin after cutover. |
| Certificate renewing | Unchecked | Railway reports a managed trial domain with a valid certificate. Renewal and expiry alerting were not exercised. |
| Card details never touch you | Green | Existing hosted card checkout and setup paths. No live provider or account certification. Zelle remains the default. |
| Locked dependencies | Green | Clean frozen install passed with pnpm-lock.yaml. |
| Only real packages | Unchecked | Registry resolution and frozen install succeeded. Package provenance needs separate review. |
| Readable contrast | Unchecked | Axe found no violations across the 36 public page and width checks. Review image overlays, focus and dynamic states manually. |
| Zoomable on phones | Flagged | Viewport allows zoom. The local pages fit at 320, 390 and 1280 pixels. Physical pinch zoom remains unchecked. |
| Labeled form fields | Flagged | Labels and accessible names cover durations, signatures, forms and owner controls. Automated sampling and booking browser tests passed. Check keyboard and assistive technology on a device. |
| Clickable elements use real buttons | Flagged | Separate native service and duration controls, profile and thread links. Earlier keyboard checks and current browser flows passed. |
| Page language declared | Green | English declared on application and standalone 404 HTML. |
| No generic AI patterns | Unchecked | The local Impeccable detect command returned an empty list for client/src. Owner design review remains subjective. |
| A real error page | Green | React error boundary has reload recovery. Developer stack display limited to development builds. |
| A real not-found page | Unchecked | Local candidate and live trial return HTTP 404 for a missing page. Private review also exercised recovery. |
| App icons | Unchecked | Trial served the SVG and 180 × 180 touch icon. Verify installed appearance on a device. |
| Social previews | Unchecked | Trial served the 1200 × 630 image. Open Graph and Twitter metadata are present. Verify the final PUBLIC_BASE_URL and a real unfurl after approval. |
| Legal pages | Unchecked | Privacy and Terms are reachable. Notice and refund eligibility align at 24 hours. Verify existing waivers, fee amount, retention, consent and monitored contacts. |
| A license | Green | Existing package metadata says MIT, while README describes a private project. Owner to reconcile before redistribution. No rights changed. |
| A README that runs | Green | Node, frozen install, migration, local QA and checks documented. Exercised against an isolated local MySQL instance on a different port. |
| Tests | Green | 561 unit/API tests passed across 60 files in the combined draft. SQL, browser and recovery evidence below. |
| CI runs the tests | Flagged | Read-only [workflow](../.github/workflows/ci.yml) ran install, lint, strict check, tests, build and high-severity audit. [Successful trial source run](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/52178276565). |
| Design tokens | Green | Matte black #080808, soft white #F5F5F5, dark olive #343D20, deep olive #242B18, muted olive #A3AA65 and charcoal #292929. Semantic warnings retain distinct colors. |
| Reduced motion respected | Unchecked | CSS and MotionConfig respect the preference. The 36 checks used reduced motion. Some opacity transitions remain. |

## Paying customers

| Item | Screenshot | Branch evidence or outstanding check |
|---|---|---|
| Dependency scanning | Flagged | Weekly [Dependabot configuration](../.github/dependabot.yml) for npm and Actions plus CI registry audit. Check activation on the default branch after approved integration. |
| Security headers | Unchecked | Trial edge returned HSTS, nosniff, framing, permissions, private caching and referrer controls. Recheck after deployment. |
| Content Security Policy | Flagged | Trial returned CSP. Candidate restricts scripts and denies framing. Inline styling remains. Check any telemetry destination separately. |
| Rate limiting | Flagged | Sign-in requests limited to 10 per 15 minutes per network. Public RPC mutations and sensitive lookups limited to 30 per minute per operation and network. Batch, rejection, expiry and webhook exclusion tested. Per-process only. |
| Email can’t be spoofed | Unchecked | Verify SPF, DKIM, DMARC and alignment for the actual sending domain. No DNS or sender changes. |
| A security contact | Unchecked | Private reporting instructions exist. A monitored public contact and security.txt still need confirmation. |
| A security policy | Flagged | Added [private reporting and response guidance](../SECURITY.md). |
| Error tracking | Green | Client and server Sentry hooks depend on configuration. No telemetry or receipt tested. |
| Self-serve account deletion | Flagged | **Deferred by request.** Account opens a manual privacy request. Retention and identity verification require owner review. No automatic erasure or record changes. |
| A billing provider | Green | Integration code present. No connected sandbox, charge, refund or provider availability inferred. |
| A health check | Green | Trial /api/health returned 200. Local private review exercised its separate health endpoint and access restrictions. |
| Preview deployments | Flagged | **Open.** Local authenticated review passed. Hosted previews for each pull request still need hosting, access and lifetime decisions. |
| Dark mode respected | Green | Intentional dark-only studio palette in either device theme. No separate light theme. |
| Fonts that load fast | Green | System font fallback and existing preconnect/swap. External fonts blocked during verification. No real network timing. |
| A linter | Flagged | Oxlint ran locally with 0 errors and 56 warnings. CI includes lint. |
| A formatter | Green | Prettier command present and run on new source and tests. No wholesale reformat. |
| Strict TypeScript | Green | pnpm check passed locally and in GitHub Actions. |
| Pinned runtime version | Green | Engine 22.x, CI and review image 22.24.0, package manager 10.4.1. Verify effective hosted versions. |
| Current dependencies | Unchecked | Lockfile update reduced the audit from 20 moderate and 3 low findings to 4 moderate and 2 low. Zero high or critical. Review remaining advisories and the Vite plugin peer range. |

## Scale

| Item | Screenshot | Branch evidence or outstanding check |
|---|---|---|
| Infrastructure as code | Green | [Application config](../railway.json), [review config](../review/railway.json) and [review Dockerfile](../review/Dockerfile) tracked. Effective hosting settings remain separate. |
| Structured logs | Flagged | JSON request, startup and scheduler events. HTTP tests check omitted inputs and correlation. Older integrations and external ingestion need separate review. |

## Reproduction and limits

- Node 22.24.0 and pnpm 10.4.1. Follow [setup and checks](../README.md#checks)
  using disposable local databases and synthetic contacts. The
  [launch report](LAUNCH_READINESS.md) links the activation and recovery steps.
- Sampled Home, Services, Book, Contact, Meet, Privacy, Terms, Education,
  Login, Pay, Shop and a missing page. Chromium with reduced motion and
  axe-core found no flagged violations or horizontal overflow on the local
  trial build at 320, 390 and 1280 pixels. Local injection of axe bypassed
  CSP for this scan only. The live trial check used read-only navigation at
  390 pixels with the actual policy. Neither sample covers every state.
- Synthetic browser runs included 34 practice cases and a separate owner
  intake rehearsal. All 16 customer time-zone cases passed on port 3000.
  Four [private review](PRIVATE_REVIEW.md) cases covered role separation,
  provider denial, missing pages and a persisted Zelle visit. The restart
  and database refusal checks passed. No real messages or charges.
- Ran the public [Foundations source](https://github.com/pbakaus/impeccable/tree/6e7765487e0753ba4ac7fd9cd8af6b6086e7d78a/crates/foundations-scan)
  against tracked paths from repository and client roots. Each recognized
  seven checks. The root misses some web assets and the client misses CI,
  infrastructure, README and Sentry configuration. Both flag large files
  outside the supplied list. A local scan cannot reproduce the hosted score.
