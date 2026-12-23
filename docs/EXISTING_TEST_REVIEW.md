# Existing test URL: exact-target private review

Owner explicitly authorized replacing the existing **test** app at its current
URL for one week. Coordinator alone operates Railway; this code checkpoint creates
no resources or deployment and reads no existing secrets or records. Existing DB,
service data and credentials must remain intact. Start with the
[private review recipe](PRIVATE_REVIEW.md); the following overrides apply only to
this authorized reuse, not arbitrary production services.

## Exact opt-in

Add `REVIEW_EXISTING_TEST_SITE=hfc-test-one-week` alongside the seven `REVIEW_*`
variables in the private review recipe. Keep the actual environment label. The
launcher requires Railway-provided identities to match all of:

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
Node starts, excluding inherited NODE_OPTIONS/preloads as well as provider keys. Normal `pnpm build/start` and
root `railway.json` remain unchanged.

Build includes Node22.24.0, npm-installed pnpm10.4.1, `pnpm install --frozen-lockfile
--prod=false`, then `pnpm build`. No custom build args or secret mounts are needed
on Railway. The image emits `dist/review-build.json`; exact-target startup refuses
an absent/incorrect isolated-build marker before DB access. The marker prevents
an accidental ordinary Railpack artifact from being served; it is not a signed
supply-chain attestation.

For this grandfathered service, stage custom config path **`/review/railway.json`**
(absolute repository path), not `/railway.json`. It selects DOCKERFILE builder,
`review/Dockerfile`, no custom build command, **empty pre-deploy commands**,
**`/bin/sh /app/review-entrypoint.sh`**, `/__review_health`, timeout120 and bounded restart retries.
The launcher itself performs only guarded synthetic-DB migrations. Do not run the
old dashboard `pnpm db:push && pnpm start`, legacy force-push/reconcile command or
an independent migration before it. Stage all source/config/review references before
applying; prevent automatic main updates from deploying mixed settings.

Verify the **effective deployment config and its source**, not only dashboard
values. [Legacy files override dashboard settings](https://docs.railway.com/config-as-code)
and are supported only for grandfathered services until January1,2027. Custom
paths are documented there; [builder/path/pre-deploy settings](https://docs.railway.com/config-as-code/reference)
are explicit. If this service is not eligible or config is ignored, stop and use
supported service/IaC settings with the same effective values; never fall back to
root legacy startup. This task has not verified the live config-file selection.

Keep the URL unchanged, one replica and zero old-deployment overlap. Verify the
previous app process is no longer serving/running before asserting outbound is
held: the new launcher cannot control an old deployment still executing jobs.
Perform the private recipe's HTTPS tests, including signed-out pages/assets/API401,
empty health200, role isolation, synthetic Zelle booking→Account reload→owner
Calendar, denied integrations and no external SMS/email. Do not access the actual
host during local rehearsals; browser traffic stays on localhost TLS with all
non-local requests blocked. The fixture projects only the Origin header to the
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

Build `docker build -f review/Dockerfile -t yessenia-private-review:exact .`.
Run `node scripts/check-review-image.mjs` to inspect only that local image. With
the disposable local MySQL on127.0.0.1:3307, run
`node scripts/test-existing-review.mjs`; it generates independent temporary secrets,
checks ten wrong/missing identity cases and an invalid artifact marker against a
local connection counter, then boots the real image on a fresh synthetic DB.
It also passes a deliberately invalid NODE_OPTIONS preload and fake provider keys;
success proves the fixed entrypoint excluded them before Node initialization.

The harness opens a self-signed local HTTPS proxy on127.0.0.1:3443. Run
`pnpm exec playwright test -c e2e/existing-review.config.ts`. Chromium opens
localhost, verifies the server address and blocks every non-local request. The local TLS
proxy projects Origin to the configured canonical origin while all
API responses/database writes remain real. This is local browser coverage of the
exact-target profile, not Railway TLS, routing, live variables or the deployed site. Stop the harness with SIGTERM (it stops only its named
local review container), remove its generated `/tmp/yessenia-exact-review.*`,
`/tmp/yessenia-review-test-access.json` and bad-marker fixture, then stop the local
DB. Never copy these fixture secrets into a real service.
