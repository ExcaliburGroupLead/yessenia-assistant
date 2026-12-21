# Public website and owner dashboard

**Release gate.** Keep the current public app running until the operator
confirms that the original MySQL volume attached to this website contains
only test data, including earlier imports. The retired review service has
a separate volume and marker. Neither an environment label nor a quiet
schedule establishes provenance. Preserve the original volume and data.
Do not provision a second site or change the plan.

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
The dashboard image contains only the dashboard server, browser assets,
dependencies and committed journal/SQL. It cannot run the normal, review or
migration entry points. The test preloads stubs only into test children.
The separate package accounting exercise runs after the restricted server
has stopped. Never expose its sale or redemption procedures in this release.

## Before switching traffic

- Confirm the exact service, attached database and existing operational
  approval. Record the known public rollback deployment privately. Stop
  if the active source, variable references or pending changes differ from
  the reviewed ones. Never copy credentials out of Railway.
- Compare the current journal and schema to the committed files. Follow
  [the schema checks](PRIVATE_RECOVERY.md) for missing history, legacy package
  shapes or partial migrations. Stop on drift. If migrations are needed,
  run `node dist/migrate.js` separately from a verified build on the
  authorized target only. Verify every final journal entry, schema and
  preserved business settings. Check balances, links and counts privately.
  No forced synchronization, automatic migration, initialization or reset.
- Pin the tested commit. Use [dashboard/Dockerfile](../dashboard/Dockerfile)
  and [dashboard/railway.json](../dashboard/railway.json). Check the
  effective service configuration before accepting any staged change.
  Require Dockerfile builder, no build override, no pre-deploy command,
  one replica, `/bin/sh /app/dashboard.sh`, port 8080 and `/api/health`
  with 120 seconds. The root draft config is unsafe here.
- Set `DASHBOARD_MODE=studio-test-data` only for the verified target.
  No review profile. The [shell](../dashboard/start.sh) keeps only the
  original private MySQL reference, public URL, pinned studio line, owner
  allowlist, Google login credentials, session secret, port and Railway
  identity. The app validates the service and domain, checks journal hashes,
  settings and schedule guard read-only, and refuses a marked review DB.
  No Google Calendar credential, message or payment key reaches the app.
  The local synthetic mode cannot run through the deployed entry point.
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
