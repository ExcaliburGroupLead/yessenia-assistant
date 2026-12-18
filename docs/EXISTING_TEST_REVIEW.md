# Existing test URL: exact-target private review

Owner explicitly authorized replacing the existing **test** app at its current
URL for one week. Coordinator alone operates Railway; this code checkpoint creates
no resources or deployment and reads no existing secrets or records. Existing DB,
service data and credentials must remain intact. Start with the
[private review recipe](PRIVATE_REVIEW.md); the following overrides apply only to
this authorized test site.

## Release operator checklist

- Select only `codex/yessenia-private-review-3ca4ab71` in this private repo.
  Check the full SHA from the handoff against
  `git ls-remote origin refs/heads/codex/yessenia-private-review-3ca4ab71`.
  Pin that verified commit. Source PR #52 is at
  `3ca4ab71a569e1c372717a031d0dd35a3c986543`. The previous pending
  patch `de5268ba-6bc2-4d99-a0b3-29ec67e5cd12` points to ef7572c.
  Do not apply it or reuse its approval for this revision.
- Confirm the existing app is still the sole intended change. The last
  observed deployment was dc42574, tracking main. Preserve the original
  service, domain, variables and database. Inventory source, config path,
  pre-deploy, build, start, restart, overlap, health and routing settings
  privately before changes. Keep automatic deployments on hold.
- For the replacement, review the complete app-only diff before approval.
  Explicitly verify effective builder Dockerfile, path `review/Dockerfile`,
  config file `/review/railway.json`, repository root context, no build
  command, no pre-deploy commands, no old volume, one replica, zero overlap
  and drain. Start with `/bin/sh /app/review-entrypoint.sh`. Check
  `PORT=8080` matches the existing domain target, probe GET
  `/__review_health` with 120 seconds and restart on failure up to three
  retries. Refuse a Railpack build, a database-push command or additional
  staged resources. Check the effective builder even if the dashboard
  already lists the Dockerfile path.
- Use the eight review variables below. Verify that `REVIEW_DATABASE_URL`
  resolves exclusively to the private `yessenia-review-db` MySQL service
  (service `20aea23b-5c8d-45c5-b125-bd2bc75688c9`) with a dedicated
  user, port 3306 and a fresh review schema. Reference its
  `MYSQL_USER`, `MYSQL_PASSWORD`, `RAILWAY_PRIVATE_DOMAIN` and `MYSQL_DATABASE`
  through secure configuration. No root credential or old database reference.
  No credential values or remote database contents were inspected here.
- Obtain approval on the exact candidate and diff. After activation,
  confirm Railway reports that SHA and the prior deployment has stopped.
  On the canonical HTTPS URL verify empty health 200, signed-out page,
  asset and API 401, owner/customer isolation, and disabled external writes.
  Rehearse the synthetic customer booking once, reload Account, then check
  that visit in Calendar. Compare the Services menu, package count and
  backdated invoice. A 421 response on the intended URL means check the
  forwarded protocol and Host before giving out access. Use separate private
  browser sessions and secure reviewer credential delivery. Record start
  and stop dates and revoke access at one week. Do not reactivate the old
  bootstrap or schedule real messages at expiry.

### Owner review boundary

Use the [owner walkthrough](../RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate)
with synthetic entries only. Verify the menu and prices, intake roles,
package balance after a booking, and invoice/payment dates. The review
blocks recipient details even for the owner. The owner can demonstrate
a manual receipt with fictional amounts. No transfer takes place.
Payment credentials, public business line and forwarding costs, provider
connections, cancellation wording at 24 hours versus the automatic card
refund cutoff at 48 hours, and any course credit claims stay separate from
the review approval. Do not direct customers to this site.

## Exact opt-in

Check all eight app inputs privately. Seeing their names on the old staged
change does not verify their values or the database target.

| Input | Expected source or value |
| --- | --- |
| `REVIEW_PROFILE` | `isolated-synthetic` |
| `REVIEW_EXISTING_TEST_SITE` | `hfc-test-one-week` |
| `REVIEW_DATABASE_ACK` | `isolated-synthetic-only` |
| `REVIEW_DATABASE_URL` | Private MySQL reference to the dedicated review service above |
| `REVIEW_PUBLIC_URL` | Exact HTTPS origin below, no trailing slash |
| `REVIEW_OWNER_PASSWORD` | Independent random secret of at least 32 characters |
| `REVIEW_CUSTOMER_PASSWORD` | Different random secret of at least 32 characters |
| `REVIEW_JWT_SECRET` | Third random secret of at least 48 characters, stable across review restarts |

Keep the actual environment label. The launcher requires these identities:

| Railway variable | Required identity |
| --- | --- |
| `RAILWAY_PROJECT_ID` | `4298b741-8b04-4e97-8b05-3a68b034d90c` |
| `RAILWAY_ENVIRONMENT_ID` | `b8a68353-02e6-4cc8-a671-f33b6bead1e3` |
| `RAILWAY_SERVICE_ID` | `40cfcf09-3f3a-4357-978d-b384ff709f4c` |
| `REVIEW_PUBLIC_URL` | `https://yessenia-assistant-production.up.railway.app` exactly |

Do not set/spoof the three platform IDs or `RAILWAY_ENVIRONMENT_NAME`. Railway
[documents these IDs in builds and deployments](https://docs.railway.com/variables/reference).
Missing/wrong opt-in, project, environment, service or URL is rejected before DB
connection. Without the opt-in, the existing production-label refusal remains.
This is explicit identity authorization, not attestation against an operator who
can forge environment variables. The one-week expiry is an operational stop/access
revocation deadline, not an automatically scheduled resource deletion.

`REVIEW_DATABASE_URL` must reference a **fresh isolated private synthetic MySQL**
database named `yessenia_review_<suffix>`, with no permission over the existing DB.
Never replace or expand the existing `DATABASE_URL` reference. The launcher derives
its own process-local DATABASE_URL/JWT/owner from review variables, strips all other
app/provider variables, ignores dotenv and blocks outbound HTTP. Stored service
variables remain unchanged; no existing value must be fetched, exported or copied.
Independent reviewer passwords/JWT secret must not reuse any existing credential.

## Enforced clean build and exact config path

Use [review/Dockerfile](../review/Dockerfile) with repository root as build context.
It has no ARG declarations and never imports service variables into install/build.
Its explicit COPY list and [Dockerfile-specific ignore file](../review/Dockerfile.dockerignore)
exclude `.env*`, old dist/node_modules, Git metadata, root exports and private
reference assets. Public application assets are rebuilt from the selected commit.
The final image contains only dependencies, freshly built dist, package metadata
and committed migrations. Runtime retains the installed dependencies because the
current server imports Vite even in production mode; do not prune them independently.
No host volume or old application/export directory may
be mounted into `/app`. Review runtime is nonroot. Its fixed shell entrypoint allowlists variables before
Node starts, excluding inherited NODE_OPTIONS/preloads as well as provider keys. This branch duplicates the
Dockerfile, ignore rules and Railway config at root. Package build requires
the Docker build marker. Normal start routes through the same isolated
launcher. Development and standalone database scripts fail closed.

Build includes Node22.24.0, npm-installed pnpm10.4.1, `pnpm install --frozen-lockfile
--prod=false`, then `pnpm build`. No custom build args or secret mounts are needed
on Railway. The image emits `dist/review-build.json`; exact-target startup refuses
an absent/incorrect isolated-build marker before DB access. The marker prevents
an accidental ordinary Railpack artifact from being served; it is not a signed
supply-chain attestation.

For this grandfathered service, stage custom config path **`/review/railway.json`**
(absolute repository path), not `/railway.json`. It selects DOCKERFILE builder,
`review/Dockerfile`, no custom build command, **empty pre-deploy commands**,
**`/bin/sh /app/review-entrypoint.sh`**, `/__review_health`, timeout 120 and bounded restart retries.
The launcher itself performs only guarded synthetic-DB migrations. Do not run the
old dashboard `pnpm db:push && pnpm start`, legacy force-push/reconcile command or
an independent migration before it. Stage all source/config/review references before
applying; prevent automatic main updates from deploying mixed settings.

Verify the **effective deployment config and its source**. [Legacy files override dashboard settings](https://docs.railway.com/config-as-code)
and are supported only for grandfathered services until January 1, 2027. Custom
paths are documented there; [builder/path/pre-deploy settings](https://docs.railway.com/config-as-code/reference)
are explicit. If this service is not eligible or config is ignored, stop and use
supported service/IaC settings with the same effective values; never fall back to
root legacy startup. This task has not verified the live config-file selection.

Keep the URL unchanged, one replica and zero old-deployment overlap. Verify the
previous app process is no longer serving/running before asserting outbound is
held: the new launcher cannot control an old deployment still executing jobs.
Perform the private recipe's HTTPS tests, including signed-out pages/assets/API 401,
empty health 200, role isolation, synthetic Zelle booking→Account reload→owner
Calendar, denied integrations and no external SMS/email. Do not access the actual
host during local rehearsals; browser traffic stays on localhost TLS with all
non-local requests blocked. The fixture projects the expected HTTPS scheme, Host and Origin to the
pinned deployment origin; it does not verify real Railway DNS/TLS.

## Stage-only rollback, preserving the old DB

Before applying replacement, record the existing source revision, branch, root
and config-file path, build/start/pre-deploy/health/restart/replica/domain/volume
settings and variable **names/reference mappings** securely, without retrieving
credential values. Preserve the original DB, service data/volumes and credentials;
review must use no old data volume. Previous source is `main`, verified historical
commit `dc42574b2c5ff76698333f4db26924c1bcb4dd9f`; the coordinator must preserve the
actual current settings snapshot rather than infer it from repository files.

If rollback is needed: stop preview access/service execution; keep its synthetic DB
separate. With automatic deployments held, **stage only** the recorded old source
and settings, remove only newly added review variable references when appropriate,
and restore the recorded config-file path. Retain the existing database reference
and credentials. Do not apply/redeploy/restart this staged rollback, run db:push,
reconcile or any migration against the old database. Verify the staged diff lists
only the intended service configuration and no DB/resource mutation.

A runtime rollback is a separate activation check: old code starts bootstrap and
scheduled sends on boot, and its legacy config can override a no-migration dashboard
command. Merely deploying the old SHA cannot guarantee zero DB writes/outbound.
Therefore restoring the original configuration **as staged settings** is reversible;
activating it needs a separately verified no-migration/provider-isolated procedure.
At the one-week boundary stop/revoke preview access; do not silently reactivate old
jobs or delete either database. The coordinator owns that operational deadline.

## Local exact-target rehearsal

Use `node scripts/test-review-deploy-defaults.mjs` to verify the two
config paths and the seven off-image package refusals. Test migrations
with `pnpm test:migrations` against a disposable MySQL on loopback only.
The source deployment defaults and the old deployment branch are separate.
The launcher refuses every other deployment identity, even a staging label.
Signed-out application traffic must use the exact host and HTTPS before
a credentials challenge. Only the empty [Railway probe](https://docs.railway.com/deployments/healthchecks)
is exempt, including requests from the internal health hostname.

Build `docker build -f review/Dockerfile -t yessenia-private-review:3ca4ab71 .`.
Run `node scripts/check-review-image.mjs` to inspect only that local image. With
the disposable local MySQL on 127.0.0.1:3307, run
`node scripts/test-existing-review.mjs`; it generates independent temporary secrets,
checks ten wrong/missing identity cases and an invalid artifact marker against a
local connection counter, then boots the real image on a fresh synthetic DB.
It also passes a deliberately invalid NODE_OPTIONS preload and fake provider keys;
success proves the fixed entrypoint excluded them before Node initialization.

The harness opens a self-signed local HTTPS proxy on 127.0.0.1:3443. Run
`pnpm exec playwright test -c e2e/existing-review.config.ts`. Chromium opens
localhost, verifies the server address and blocks every non-local request. The local TLS
proxy projects Origin to the configured canonical origin while all
API responses/database writes remain real. This is local browser coverage of the
exact-target profile, not Railway TLS, routing, live variables or the deployed site. Stop the harness with SIGTERM (it stops only its named
local review container), remove its generated `/tmp/yessenia-exact-review.*`,
`/tmp/yessenia-review-test-access.json` and bad-marker fixture, then stop the local
DB. Never copy these fixture secrets into a real service.
