# Public website and owner dashboard

**Opt-in studio profile only.** The operator confirmed the original website
MySQL including imports is entirely test data. The retired review service
has a different volume and is excluded. The web application is unchanged
from draft #52 at `342f270`. The release profile pins the dashboard Docker build
and a separate [pre-deploy step](https://docs.railway.com/deployments/pre-deploy-command).
Routine web startup has no migration, seed or job path.

## What the owner can check

1. Signed out, open Home → Services. Check the photos, Maintenance and
   Targeted menus, prices and studio text line. Booking opens text
   instructions. Stop before sending. The published menu stays fixed while
   setup is in progress.
2. Choose Sign In → Sign in with Google with an existing approved owner.
   Expect Settings → Business. Save a deliberate change on a disposable
   fixture only. Refresh and confirm the value. Check Hours, Services and
   Packages. Add a two-session offer on the fixture and reopen it.
3. Open the sidebar pages, including Clients, Forms & Waivers, Calendar
   and Invoices. The limited release permits local setup and record edits,
   including draft invoice creation. The calendar displays the app schedule.
   Booking changes, payments, package sales, communications, Google sync,
   automated campaigns, AI and reset tools are unavailable. Integrations
   cannot be activated here.
4. Sign out. An ordinary Google customer must reach Account even from a
   Settings link. Compare two linked synthetic accounts. Each sees only its
   own visits, valid session balances and invoices. A matching email alone
   never creates a link. Verify an unlinked account sees no records.
   Signed-out access to private APIs must fail.

## Rehearse

Use a clean checkout, Node 22.24, pinned pnpm, cached MySQL 9 on a local
Docker socket, OpenSSL and Chromium. Leave database, Railway and provider
environment variables unset. The [test harness](../scripts/test-dashboard.mjs)
uses a loopback TLS proxy and mocked Google responses. Real sign-in,
provider permissions and hosted data are outside this rehearsal.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm build:dashboard
pnpm test:dashboard
node scripts/test-calendar-isolation.mjs
```

The initial build supplies the separate migration tool for disposable setup.
The image adds the gated pre-deploy check to the dashboard server,
browser assets, dependencies and committed journal/SQL. It excludes normal,
review and unrestricted migration entry points. The test preloads stubs only into test children.
The separate package accounting exercise runs after the restricted server
has stopped. Never expose its sale or redemption procedures in this release.

## Before switching traffic

- Confirm the exact service, attached database and existing operational
  approval. Record the known public rollback deployment privately. Stop
  if the active source, variable references or pending changes differ from
  the reviewed ones. Never copy credentials out of Railway.
- Pin the tested release SHA and [dashboard Dockerfile](../dashboard/Dockerfile).
  Check [dashboard Railway config](../dashboard/railway.json) and the effective service
  settings agree. Require config path `/dashboard/railway.json`, builder
  Dockerfile, path `dashboard/Dockerfile`, no build override, one
  replica, port 8080, `/api/health` with 120 seconds, and the existing
  [dashboard launcher](../dashboard/start.sh) at `/bin/sh /app/dashboard.sh`.
  The only pre-deploy command is `/bin/sh /app/dashboard/prepare.sh`.
- Set app-only `DASHBOARD_MODE=studio-test-data`, clear the obsolete
  `REVIEW_PROFILE` flag and set `DASHBOARD_ORIGINAL_DATABASE` to the
  original MySQL service's MYSQLDATABASE reference. Do not replace
  DATABASE_URL. The pre-deploy process verifies the service, host, line,
  private MySQL endpoint and database name before connecting. No provider
  credentials pass to that process. The web process retains Google sign-in
  only and rechecks the journal before listening.
- The [pre-deploy check](../dashboard/schema-check.mjs) takes an advisory
  lock and compares the ordered journal timestamps and hashes and every
  table definition to synthetic MySQL 9 fingerprints. It ignores only
  auto-increment counters. Reject unrecognized schema, triggers, missing
  settings and guard rows. On an exact 17–27 entry prefix run only the
  missing additive suffix of the pinned 28 migrations. Recheck schema,
  journal, guard rows and all previous table counts before allowing traffic.
  An exact 28-entry match skips migration. On mismatch or partial DDL
  stop and inspect the aggregate `studio.cutover` result. Do not force
  synchronization, rewrite history or replay on an unknown state.
- To reproduce the [synthetic check](../scripts/test-studio-release.mjs),
  start an isolated container named `yess-gate-342f` with cached mysql:9,
  a tmpfs at /var/lib/mysql, event scheduler off, loopback-only dynamic
  port 3306 and an empty local root password. Run
  `node scripts/test-studio-release.mjs` without any DB or Railway
  configuration. Do not regenerate hashes from a hosted database.
- Verify only this app is changing. Recheck public HTTPS and authorization
  at the actual URL. A health response cannot confirm role routing. Recheck
  the provider holds before opening the console.

## Rollback

The verified public source is `83fee0d` with root Dockerfile, no pre-deploy
command, `/bin/sh /app/studio.sh`, port 8080 and empty health response.
Restore the pinned public app settings and source together. Preserve the
same authoritative data and verify schema compatibility. Never revert to a
stale copy or a private review app. Freeze new edits and reconcile writes
before any database recovery. A code rollback cannot undo data changes.
