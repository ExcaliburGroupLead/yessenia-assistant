# Private MySQL recovery and cutover

**Hold live writes.** Keep the public website on [83fee0d](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/83fee0d9e5c4d15e11031c06489bac583d6095d7).
This is a decision record and rehearsal for draft #52. It grants no access,
upgrade, copy, migration, deployment or provider activation. The current public
service has no migration step. Its empty HTTP 200 health response proves only
that the process is up.

## Evidence on December 18, 2026

- HFC-Recovery has one environment, labelled production. The original
  MySQL service must match
  `ccdda003-cf1d-4b76-bfae-9b455ba53cde` before any authorized work.
  Never use the synthetic review service for actual data or backup storage.
- Railway billing returned Hobby. The [previous operations record](https://github.com/ExcaliburGroupLead/yessenia-assistant/blob/b8765c8d6cdaaea39cbd3e58e927c577b0a22122/TODO.md#pre-change-recovery-record)
  records refusal of a manual backup for the plan. The connected Railway
  action `create_service_backup` specifies Pro for manual backups. The
  original verbatim response was unavailable. No write was retried.
- The sole manual entry was created November 14 and expired December 14.
  Schedules are empty. PITR is off. No current recovery point is verified.
  At 18:54 UTC volume usage was 200,957,952 of 503,316,480 bytes (39.9%).
  Recheck it against the [manual backup limits](https://docs.railway.com/volumes/backups)
  at execution. Being below 50% does not guarantee acceptance.
- The original MySQL service has one TCP proxy. This work did not use or
  change it. Use only private DNS within the same project and environment.
  If the requirement is zero existing public listeners, stop for a separate
  dependency review and proxy removal decision. No new listener is needed.
- The public process previously reported that a migration is needed. Its
  column check did not establish the full journal or the precise starting
  schema. Main has SQL through 0016. Draft #52 adds 0017–0027. Legacy schema
  sync can create objects missing from the journal. No original records,
  credentials or raw database contents were read for this rehearsal.

## Choose a recovery point

**Recommended for minimal operations.** Authorize a workspace upgrade to
Pro and a private original-MySQL backup and restore into a new service,
including incremental storage and temporary compute under a spending limit.
[Railway plans](https://docs.railway.com/pricing/plans) list $20/month
instead of $5/month, with usage included up to those amounts. Existing
databases do not acquire schedules just by upgrading. Confirm backup
encryption coverage and retention with the provider before capture. Require
a completed backup ID, timestamp, size and retention past rollback. Treat
a volume snapshot as a physical recovery point. Verify database recovery and
consistency on a separate restore. If an independently encrypted transaction
snapshot is required, use the logical path below.

For a [restore into a new service](https://docs.railway.com/volumes/backups),
review the staged copy in the same environment, with its own volume,
no domain or TCP proxy and no unrelated changes. It inherits database
variables. Explicitly verify the destination hostname, event scheduler off
before first boot, no app connections, no provider access and no replication
back to the original. Never select in-place restore.

**Alternative without changing plans.** Authorize a one-time private
logical read, independent encrypted storage, temporary private restore
capacity, a key custodian, retention period and cost ceiling. This is
technically feasible under the conditions below. No ready backup volume,
approved recovery key or verified read-only grant was established. A
private copy still contains client data. This route needs implementation
and a synthetic rehearsal of that exact worker. It avoids a plan upgrade
but adds key management, restore testing and resource usage.

1. Check the approved service and volume quota. Run a pinned, single-use
   worker with no public endpoint inside the [Railway private network](https://docs.railway.com/networking/private-networking).
   Use private DNS, encrypted transport and an existing scoped database
   credential injected at runtime through a protected temporary option
   file in memory. Never print a URL, key or row. No shell tracing, raw
   stderr, log drains, telemetry, public proxy, external storage, CI or
   developer workstation copies. Block outbound traffic except the approved
   private endpoints. If isolation or grants cannot be established, stop.
2. Inventory tables, engines, collations, views, triggers, routines, events,
   definers and grants privately. Require a complete InnoDB schema and an
   authorized backup identity. No new grants or user changes implied.
   Freeze writers and DDL, including outside integrations and scheduled
   events. Keep the freeze through switch or repeat from a fresh point.
   Stop if any source may diverge. A read-only website alone is insufficient.
3. Use a matching MySQL client. The [consistent dump](https://dev.mysql.com/doc/refman/9.7/en/mysqldump.html)
   must cover the single application schema including journal, media and
   dependent objects. Require these options in the approved worker.

   ```text
   --single-transaction --quick --hex-blob --no-tablespaces
   --routines --events --triggers --set-gtid-purged=OFF
   --skip-add-drop-table --skip-add-locks --skip-lock-tables
   ```

   No explicit source table locks, log flushing, schema edits or replication changes.
   Fail on incomplete object access or unsupported engines. Record schema
   defaults separately. Do not include system accounts or assume a logical
   archive recovers users, grants, binlogs or server configuration.
4. Pipe the dump directly into a vetted authenticated streaming encryptor
   using only the approved recipient public key. No plaintext file. Write
   ciphertext to a separate restricted volume, never either database volume
   or ephemeral container storage. Require every process to succeed before
   publishing the archive. Preserve a protected digest, byte count, engine
   version, UTC snapshot time and key ID separately. Keep the recovery key
   under separate authorized custody inside the approved boundary. Verify
   the immutable archive through EOF with the recovery key before import.
   Reject wrong key, truncation or tampering. Disable SQL event execution
   and review object definitions before loading a fresh isolated target.

## Migration and release gates

1. Require explicit authorization for any private data rehearsal. Confirm
   source and destination IDs differ, target is isolated and production
   writes remain frozen. For logical restore create an empty target with
   matching charset, collation, SQL mode and timezone. Verify all rows,
   relationships, indexes, defaults, auto-increments and object definitions
   against the frozen source inside the boundary. Report only aggregate
   pass/fail. Protect originals and retain the verified recovery point.
2. Compare every ordered `__drizzle_migrations` timestamp and SHA-256 of
   the exact SQL bytes against [the journal](../drizzle/meta/_journal.json)
   and match actual schema to that prefix. The migrator uses the latest
   timestamp. It cannot prove that earlier entries match. Stop on missing
   journal, mismatched hashes, partial DDL, extra objects or a legacy
   `client_packages.packageName` layout. Resolve drift on a fresh copy
   with a reviewed mapping. Never mark migrations complete manually,
   force schema sync, rename tables or infer prior package credit.
3. On an authorized disposable **copy only**, build the exact reviewed SHA
   with Node 22 and pinned pnpm. Run `node dist/migrate.js` once with
   the target-only secret reference and no app process. Keep errors
   private. Verify the final schema, all original fields, balances, invoice
   status, intake links and receipt ownership. Repeat migration and require
   the same journal and data. Do not seed or run the legacy reconciler.
4. Confirm preserved templates still have the intended roles. Legacy forms
   default to general and once. The migration does not assign past waivers,
   infer new issues or deduce consent. Have the owner verify the short
   check-in, full intake on reported change, once-only waiver, service menu,
   calendar availability and package balances. Keep payment and cancellation
   policies unchanged. Run synthetic writes only on disposable fixtures.
5. Before any traffic switch require the pinned write-enabled app to pass a
   provider-isolated rehearsal with its actual start command. The
   [local Settings exercise](#isolated-settings-rehearsal) covers one
   workflow and cannot clear that release gate. Draft #52
   starts bootstrap and scheduled jobs on normal startup. Use a verified
   no-job configuration or guarded launcher, with provider access denied,
   `AUTOMATED_MESSAGING_ENABLED=false` and no review state. Check stored
   integration tokens too. Do not assume that flag disables calendar sync,
   direct sends or payments. No fallback to the historical main launcher.
6. Obtain a separate cutover approval naming app revision, final private
   target, restore point, write freeze, rollback owner and window. Use a
   clean restored copy as the new single writer. Never promote a fixture or
   a copy containing rehearsal writes. Verify the exact diff, provider holds,
   sign-in and ownership, private endpoint denial and correct Google roles
   before opening writes. Confirm one booking per request, intake replay
   once, one package debit, correct Account balance and no unrequested
   notices. Watch failed writes and reconcile from receipts.

## Rollback

- **Migration error or mismatch.** Stop. Keep the original serving read-only.
  Quarantine the copy, preserve restricted diagnostics, resolve the cause
  and begin again on another fresh restore. [MySQL DDL can commit before
  a later failure](https://dev.mysql.com/doc/refman/9.7/en/implicit-commit.html).
- **Before any new writes.** With approval, revert the app and original
  database reference together to Railway app snapshot
  `0e4038cb-de2e-42ff-8ccc-20ff8a8acf0d` and commit `83fee0d`.
  Verify root Dockerfile, `/railway.json`, no pre-deploy, start
  `/bin/sh /app/studio.sh`, port 8080 and empty 200 on `/api/health`.
  Verify the public menu, Google redirect, private API denial and linked
  reads. The app snapshot alone cannot recover a database.
- **After any new writes, even sign-ins.** Close writes and hold jobs.
  Preserve both databases. Keep the new one authoritative. Never repoint
  at stale data. The current public reader restricts its database hostname,
  so verify a compatible read-only route before switching or use maintenance
  mode. Reconcile all post-switch identities, bookings, submissions, invoices,
  credits, receipts and outbound effects before reopening. No blind replay.

## Isolated Settings rehearsal

Use a clean, secret-free checkout with Node 22, pinned pnpm, local Docker
over a Unix socket, a cached `mysql:9` image and Chromium. Set
`PLAYWRIGHT_CHROMIUM_PATH` if Chromium is outside `/usr/bin/chromium`.
Leave `DATABASE_URL`, `RESTORED_DATABASE_URL`, `DOCKER_HOST` and Railway
variables unset. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm build:restored-admin
pnpm test:restored-admin
```

The [test](../scripts/test-restored-admin.mjs) creates an in-memory MySQL
data directory on an ephemeral loopback port with the event scheduler off.
It runs `node dist/migrate.js` separately before adding fixture records.
The harness supplies its own secrets and signed, short-lived sessions.
Never use its SQL statement logging or sign fixture sessions on real data.

1. The normal launcher on a separate control must populate all three empty
   catalogs, run scheduled jobs and look up the linked event through the
   [Calendar stub](../scripts/restored-admin-stubs.mjs). Automatic messages
   are off even in this control.
2. Start the isolated launcher twice. In Chromium, the owner visits
   `/login`, reaches Settings → Business, changes only the business name and
   saves once. After restart the name must persist. Each linked customer
   reaches Account from Login and from a direct Settings visit, sees only
   their own appointment and cannot read or write Settings. No account
   link may be created for the unlinked fixture.
3. Expect only one SQL update across both starts. Compare every table,
   including the journal and blank packages, products and intake templates.
   Require no other change except the settings timestamp, no hourly timer,
   scheduler events, Calendar calls or outbound connections. A marked review
   database, empty database or mismatched journal must refuse startup.

### Package acceptance before an owner walkthrough

The local rehearsal proves a Business name edit and restart, not every Settings
tab. Its allowlisted router does not mount Packages or Integrations. A failed
package list here does not mean the catalog is empty.

In a separate synthetic rehearsal matching the intended hosted scope, create
a two-session package from Settings, reopen it and confirm the count. Record
a synthetic purchase, apply the first eligible visit, retry that same
redemption, then apply the second eligible visit. Expect 2 → 1 → 1 → 0
remaining. Check that a different client cannot see or redeem the purchase.
Use real app routes with disposable records and no external provider calls.
If an approved first release intentionally limits Settings to Business,
label the scope and do not offer controls that cannot work in that release.

### Which command does what

- **Local exercise only.** `pnpm start:restored-admin` runs
  [`node dist/restored-admin.js`](../server/restored/start.ts). It requires
  `RESTORED_ADMIN_MODE=isolated`, a distinct loopback `RESTORED_DATABASE_URL`,
  a fresh `RESTORED_JWT_SECRET` of at least 32 characters, loopback
  `PUBLIC_BASE_URL`, `PORT` (default 3000) and `OWNER_EMAIL` or
  `OWNER_OPEN_ID`. Keep the built client and committed `drizzle` directory
  with it. The launcher checks the ordered journal, existing settings and
  schedule lock row read-only. This check cannot establish full schema or
  backup integrity. It binds to 127.0.0.1 and rejects Railway project mode.
  The [limited router](../server/restored/server.ts) uses the existing
  session verifier and role checks. Only Settings saves and logout are
  available as mutations. No provider sign-in, integration, booking or
  operational dashboard test is implied.
- **Draft defaults remain unsafe for this exercise.** [Draft config](../railway.json)
  specifies `node dist/migrate.js && pnpm start`. Normal start runs
  `NODE_ENV=production node dist/index.js` with bootstrap and jobs.
  `node dist/review.js` migrates and prepares synthetic identities.
  Historical `dc42574` includes reconciliation and forced schema sync.
  Keep all three away from restored records.
- **Public rollback source.** At `83fee0d`, Docker and Railway both select
  `/bin/sh /app/studio.sh` which executes `/usr/local/bin/node dist/studio.js`,
  with no migration or pre-deploy. Follow [rollback](#rollback) and check
  the actual service overrides before any switch. Repository inspection
  cannot verify the running command or choose a target after new writes.

## Repeat the synthetic rehearsal

Use an isolated local Docker host, a free loopback port 3307 and a clean
checkout without provider secrets. Build on the write-enabled draft only.

```sh
pnpm install --frozen-lockfile
pnpm build
docker run -d --rm --name yessenia-recovery-mysql \
  --tmpfs /var/lib/mysql:rw,size=900m -e MYSQL_ALLOW_EMPTY_PASSWORD=yes \
  -p 127.0.0.1:3307:3306 mysql:9 --event-scheduler=OFF
```

Wait for a successful TCP ping from inside that disposable container.
Run the following from the same checkout. Stop only the named temporary
fixture after reviewing results. Its memory-backed test data expires at stop.

```sh
docker exec yessenia-recovery-mysql mysqladmin -h127.0.0.1 -uroot ping
env -i PATH="$PATH" HOME="$HOME" TZ=UTC node --import tsx scripts/test-recovery-cutover.mjs
pnpm test:migrations
RESTORE_TEST_CONTAINER=yessenia-recovery-mysql pnpm test:restore
pnpm test:public-booking:transactions
pnpm test:packages:transactions
pnpm test:intake:transactions
pnpm test:intake:recurrence
pnpm test:intake:triggers
docker stop --timeout 12 yessenia-recovery-mysql
```

MySQL 9.7.4 on December 18 passed 39 existing SQL groups and four
[new recovery checks](../scripts/test-recovery-cutover.mjs). A bounded
in-memory synthetic AES-GCM archive rejected corrupted bytes, a wrong key
and truncation. A conflicting last statement in 0027 left the invoice
column present with only 27 journal entries. A second clean restore applied
0017–0027, preserving the original 26 tables' fields and reaching 38 tables
and 28 matching hashes. Repeat migration changed nothing. Concurrent
intake, guest booking and package booking calls each committed once. Two
used credits became three of six. The original fixture stayed unchanged.
The separate existing restore suite writes only synthetic SQL under /tmp.
No live key custody, private worker, live data, actual restore or production
cutover was tested. The local key and archive cannot recover any real data.
