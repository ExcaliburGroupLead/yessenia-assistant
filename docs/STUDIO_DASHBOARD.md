# Public website and owner dashboard

## Owner settings on the original layout

For the active release `13550f2`, use the [owner walkthrough](../RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate).
The four editable tabs store private setup. Hours, Services and Cancellation
Policy do not publish to the public menu, booking instructions or Terms.
Keep sales, session deductions and backdated receipt demos in the disposable
full application. The later migration-based checklist below is separate.

Use the separate [setup image](../setup/Dockerfile) for this release. Leave
the migration-based profile below on hold. Pin the tested Git revision,
`/setup/railway.json`, Dockerfile `setup/Dockerfile`, **empty pre-deploy list**,
start `/bin/sh /app/setup.sh`, and health `/api/health` with 120 seconds.
Inspect the staged patch before approval. Only the website service should
change. Preserve the approved original DB binding, studio mode, Google
allowlist, session secret, HTTPS origin and business line. No settings
from the former preview should enter the process. The runtime contains
neither migration files nor a preparation script.

[Startup](../server/setup/preflight.ts) compares the entire layout against
the pinned 0017 MySQL definitions in a read-only transaction. Only counter
values and the order of complete definitions in appointments and business
settings may vary. A different column, index, extra table, database
automation or missing/ambiguous business record stops startup. There is
no journal repair or dependency on inferred historical data changes.

| Entry | Database access |
| --- | --- |
| Verified Google login, logout, public menu and studio line | Session only, no user upsert or automatic client linking |
| Customer Account | Read the linked identity and client, own visits, active balances and issued invoices |
| Owner Studio schedule | Read upcoming visits and client names, as on the earlier public site |
| Settings → Business, Hours and Services | Read seven setup fields, update only by explicit save under a lock on the existing business record |
| Settings → Packages | List, create and edit catalog offers. Changed terms preserve the old offer and existing purchases |

**Check the release.** Open Home and Services signed out. Confirm the photos,
both menus, all prices and the text link without sending. Opening Settings
must show Google sign-in. An approved owner lands on Business, can open
the other three tabs and can return from Studio schedule. A customer
reaches Account and cannot read or save settings or open the owner schedule.
The public pricing and text line stay fixed. No appointment edits, credit
redemption, live checkout, AI, marketing, scheduled jobs or Calendar sync.

Run `pnpm build:setup` and `pnpm test:setup` with local Docker, cached
`mysql:9`, Chromium and no database environment variables. Perform the
edit and restart checks only on that disposable copy. The two reordered
tables and unknown history entry are synthetic. This exercise neither
verifies a particular person's Google account nor authorizes migration.
For rollback, restore the [earlier public release](#rollback) and retain
all owner edits. Never use the failed migration settings as rollback.

## Separate migration-based dashboard

**Opt-in studio profile only.** The operator confirmed the original website
MySQL including imports is entirely test data. The retired review service
has a different volume and is excluded. The web application is unchanged
from draft #52 at `342f270`. The release profile pins the dashboard Docker build
and a separate [pre-deploy step](https://docs.railway.com/deployments/pre-deploy-command).
Routine web startup has no migration, seed or job path.

## What the owner can check

This section requires the migrated disposable dashboard. For the current
website, follow the [setup walkthrough](../RUNBOOK.md#short-owner-review-sequence--client-requested-release-candidate).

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

## Historical database hold

The later operator report from `e6c37f0` supersedes the early 17-entry
comparison. The original database matches the **definitions through 0017**
(18 files). Only appointments and business settings have different ordering.
Campaigns matches the later shape, including the image column. Blog posts,
media uploads and time blocks account for all three extra tables compared
with 0016. Both hash and timestamp comparisons gave 0000, one unknown row,
then 0001–0014. All 16 timestamps precede 0018. **The dashboard remains
blocked.** Neither the release check nor web startup accepts this history.

### What the missing entries would have done

| Pinned SQL | Effect on an existing populated 0014 control |
| --- | --- |
| [0015](../drizzle/0015_packages.sql) | Creates empty packages and purchases, plus two indexes. Existing visits get a null package link. No credit deduction or transfer. |
| [0016](../drizzle/0016_burly_carlie_cooper.sql) | Adds nullable add-ons and creates empty login token, session, service package and legacy purchase tables. No user linking or balance conversion. |
| [0017](../drizzle/0017_complete_application_schema.sql) | Adds blog, media, time blocks and a time index. Homework and campaign image start null. Existing settings acquire the Zelle default when the payment column is first added. |

All 17 statements in those files are additive DDL. None explicitly backfills
rows. Never reset an existing payment choice to reproduce the default.
Legacy deployments also had a separate package table rename and startup
logic. The presence of both tables cannot prove how or whether balances
were moved. The unknown entry has no match by timestamp in the 26 local
journal revisions reviewed. No inference about its contents is warranted.

### Disposable proof only

Run [the local harness](../scripts/test-studio-release.mjs) as described
below. The [fixture](../scripts/studio-history-fixture.mjs) copies table
definitions from a clean disposable control and initializes a new synthetic
history once. The unknown pair and the two column positions are examples.
Different unknown hashes produce identical match indices and distinct
ledger fingerprints. The experiment refuses that substitution, a changed
default, partial DDL and an incomplete second journal.

In the disposable reconstruction, the experiment applies the ten pinned files 0018–0027
using a separate journal for those files. It compares the resulting schema
with a clean 28-file control, checks all original values and counts in 29
tables including the original journal, and repeats without changes. Only
the schedule and outbox mutexes and inactive Gmail state get initial rows
outside the journals. No provider work is enqueued. Stored authorizations,
payment preferences, scheduled campaigns, package links and two distinct
credit models stay intact. [Account reads](../scripts/test-studio-identities.mjs)
use actual app code with outbound access blocked before and after. A linked
customer sees only their visits, invoices and current credits. Stored admin
status cannot override the allowlist. The normal admission checks still fail.
The browser exercise above uses a different, canonical test DB.

### Evidence required before activation

1. Retain the **exact** private `ledger` digest from the existing
   `studio.cutover` historical report. The index vectors alone cannot pin
   the second row. Keep the digest out of Git. No customer export or new
   deployment is needed to use the retained diagnostic.
2. Review the unidentified step against any available historical source.
   If it cannot be identified, explicitly review the observed state as a
   baseline with unknown provenance. An authorized read-only comparison
   inside the database boundary should check one settings row, current
   payment choice, identity links, visit ownership, both credit models
   and counts. Investigate exceptions, never auto-repair them. Compare
   the same invariants before and after any approved forward work.
3. A future proposal must validate that exact baseline and complete
   independent suffix in **both** pre-deploy and startup, under the
   existing target and provider restrictions. Review partial-DDL recovery,
   concurrent changes and approval before activation. The test helper
   is excluded from the dashboard image. Do not run the ordinary migrator,
   rename tables, edit the historical journal, retry a stopped deployment
   or treat this experiment as a live release procedure.

### One read-only integrity comparison, pending authorization

The failed pre-deploy at `e6c37f0` contains a single digest of the ordered
16 pairs in the historical `studio.cutover` entry. It provides neither a
separate fingerprint of entry two nor integrity counts. Neither failed
check reached the application count queries. The authorized Railway script
failed at driver initialization before opening a connection. The packaged
alternative exceeds the verifier's 64,000-character source limit. Railway
rejected it before creation. No database evidence resulted. Do not repeat
either verifier, approve an old card, install packages remotely or deploy.

**Access needed** is a separately authorized, existing operator session in
the public app container, scoped to one read-only comparison on the original
MySQL service. Check the project, environment, successful deployment,
original DB binding and private endpoint again. Stop on a changed target.
The public image at `83fee0d` copies Node and its installed dependencies
into `/app`. Confirm the driver resolves there before the comparison with
`node -p 'typeof require("mysql2/promise").createConnection'`. Expect
`function`. Do not create a new key or access a different service.

On the trusted checkout with dependencies installed, run the
[generator](../scripts/studio-schema-report.mjs) with
`node scripts/studio-schema-report.mjs --integrity`. Feed the single
private ledger digest from the existing failed check on standard input.
Generation is offline. The module binds to a digest of that input. With
specific authorization, pass that module once on standard input to
`node --input-type=module` from `/app` in the verified service shell,
using its existing `DATABASE_URL` in place. No other application variables
are needed. Do not copy out the connection string. Keep the generated
source and output private and out of Git. The metadata-only instructions
below cannot substitute for this integrity check.

The module uses one connection, starts a read-only transaction and rolls
back. A changed ledger, index mapping, table set or definition fails before
application queries. The only additional query returns aggregate counts.
The result is limited to a digest of entry two's timestamp/hash pair,
counts and a review flag. Counts include payment selection, customers,
logins, appointments, invoices, intake submissions, current and legacy
purchases and exceptions for links or credit bounds. No raw migration
values, identities, balances or contact details are emitted. Missing
output, a nonzero exit or a flagged result requires investigation. Even a
clean result cannot identify unknown SQL or authorize migration.

## Read-only history report

The comparison above is already available. The following describes the
source of equivalent metadata if a new check is separately authorized.

Run from the pinned checkout with dependencies installed and a previously
authorized [Railway SSH](https://docs.railway.com/cli/ssh) session for
the existing website service. First verify the exact project, environment,
service, current successful revision and private original DB reference.
Use the original web service only. The separate review DB is out of scope.
The [generator](../scripts/studio-schema-report.mjs) runs locally without
credentials. Its output is a standalone Node module. Run that module on
the existing app server in /app, where mysql2 is already installed. The
following uses a shell accepting stdin and operator-verified IDs.

```sh
node scripts/studio-schema-report.mjs | railway ssh \
  --project "$PROJECT_ID" --environment "$ENVIRONMENT_ID" \
  --service "$APP_SERVICE_ID" -- node --input-type=module
```

If that session cannot forward stdin, use its authorized shell to run
the generated module with Node in /app. Never bring the connection URL
into the local terminal. No deploy, dependency installation on the server,
credential change, application queries or provider access is required.
Only the journal and schema metadata are inspected inside a read-only
transaction with rollback. Retain only the non-content comparison.
`sqlMatches` and `timeMatches` are indices into the committed migration
sequence, with -1 for an unknown value. Empty changed-field lists with
zero extras indicate differences in ordering only for the compared fields.
A matching schema alone does not validate the migration sequence.

## Before switching traffic on a canonical history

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
