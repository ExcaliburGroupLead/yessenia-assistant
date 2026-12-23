# RUNBOOK — Yessie's Bodywork Assistant

For the independent, opt-in disposable Stripe payment rehearsal, see
[local sandbox testing](docs/STRIPE_LOCAL_SANDBOX_TEST.md). Synthetic evidence does
not establish a real Stripe connection.

For the active owner trial, start with the
[website preflight](#public-website-maintenance-and-rollback) and
[owner retest](#owner-transaction-retest).
For the prior setup release `13550f2`, start with the
[owner walkthrough](#short-owner-review-sequence--client-requested-release-candidate).
The [setup guide](docs/STUDIO_DASHBOARD.md#owner-settings-on-the-original-layout)
covers the editable settings and read-only schedule. The backup
upgrade is paused. For schema rehearsal and recovery options, see
[private MySQL recovery](docs/PRIVATE_RECOVERY.md).
For a disposable start, save and restart check, use the
[isolated Settings rehearsal](docs/PRIVATE_RECOVERY.md#isolated-settings-rehearsal).
Use the full application only for the disposable demo and later release checks.

## Owner transaction retest

Use the regular site. From Home choose **Sign In → Sign in with Google**.
With the approved business account, expect **Settings → Business** and the
**Studio testing** notice. Stop if the notice is missing. Another Google
account belongs in **My visits** and must never see studio controls or the
sample client's details. Use made-up records only.

**Check all six Settings tabs** before running transactions. Open
Business, AI Agent, Hours, Services, Packages and Integrations. On the
owner trial each should open from the same Settings page.

- In AI Agent select **Draft for review** and save the test mode if
  needed. Click **Preview draft**. Expect the saved studio name and
  available starting prices. Edit the sample and discard it. Nothing is
  queued or transmitted. This reuses the agent’s offline fallback template.
- Save **Paused**, reload and reopen AI Agent. The preview must be absent.
  Restore Draft for review and save. The server rejects enabling Auto.
  Live delivery and model calls are outside this test. The ordinary
  agent resolver can return Auto even for handoff mode. Review that
  separate policy before any activation.
- On disposable records, verify Business, Hours and Services edits survive
  reload and public prices remain fixed. In Integrations check the
  prerequisites and samples below. A second user must have no studio access.

**Other restrictions remain separate.** This profile keeps customer
self-booking, Google event writes, campaign dispatch, direct reply sends,
waitlist outreach, invoice payment links, order fulfillment updates,
receipt scanning and AI expense entry outside the owner test. Use manual
transactions below. Do not turn on other providers to try the sample.

1. **Settings → Packages → Add package**. Save Test pair at $100 with 2
   sessions. This creates an offer. No client has credits yet.
2. **Clients → Add Client**. Enter Test Client and test@example.test. Open
   their profile, choose **Record package sale → Test pair**, acknowledge
   the simulated receipt and click **Save paid purchase** once. Reload.
   Expect **2 of 2** and just one paid $100 invoice.
3. **More → Calendar → New Appointment**. Choose Test Client, Deep Tissue
   Massage 60 Min, a future time and **Use a package session → Test pair**.
   Verify $0 and schedule. Reload the client profile for **1 remaining**.
   Repeat at a different time for **0**. There should be no third credit.
   Scheduling spends the credit. Completing that visit must not spend another.
4. **More → Invoices → New Invoice**. For Test Client enter Earlier visit,
   $94.25 and Dec 23, 2024. Find it in Open. Change to **Paid**, set
   **Payment received on** to Jan 1, 2025 and confirm. Reload **Closed**
   with **Payment year 2025**. Verify one $94.25 receipt in 2025 Central
   and the original December invoice date. This records a payment manually.
5. **Settings → Integrations → Check connections**. Check the seven-day
   free/busy result, text line, email sender and Stripe test access. Open
   both confirmation and reminder previews for the future visit, SMS
   and email. No one receives those previews. Only a verified sandbox can
   open the separate $1 Stripe test. Use test details only. Verify the
   return in Integrations, then click **Check connections** again. Once
   Stripe delivers the signed event, the $1 sandbox receipt count should
   increase by one. Two notifications for one payment still count once.
   The $100 and $94.25 practice invoices must stay unchanged.

If a step fails, record the step and visible error without sending private
details. Do not repeat a purchase as a new sale to fix a slow reload.

### Proposed owner model draft test

This step requires the draft-enabled revision. The deployed template
button **Preview draft** is always independent of OpenAI.

1. On disposable studio data confirm one saved 30-minute Assisted
   Stretching price in **Services** and enabled Monday times in **Hours**.
   If either is missing, check for a setup message. Do not change a real
   schedule to make this example work.
2. As the Google owner open **Settings → AI Agent → Draft for review**.
   Save if needed. Check the available attempts. No model calls on page
   load, **Preview draft**, or **Paused**. Changing modes cannot recall a
   request already submitted.
3. **Generate AI draft** uses the studio API account once. Check the reply
   names the service, duration, price and Monday opening and closing times
   in Central time. Review, edit and discard. No Send or Forward control.
   Only a fixed example and validated price and times go to OpenAI. Edits
   stay in the current tab. No client threads, names or notes are used.
4. The proposed limit is three requests total across the studio trial,
   including failures. Each reserves a content-free audit marker before
   contacting the provider. No automatic retries. Check the remaining
   count after reloading. If generation fails, use the separate template.
   Do not delete markers or change credentials to repeat the test.

For the next authorized release use the
[trial preflight and rollback](#public-website-maintenance-and-rollback).
Verify signed-out POST denial at both `/api/studio/trial/model-status` and
`/api/studio/trial/model`. Preserve existing markers and receipts.

### Original trial setup history

The initial release used the following steps. Use the current preflight
for the next release. A fresh schema is unexpected on the running site.

Rebuild the pinned revision with `pnpm build:trial`. Run `pnpm test:trial`
with local disposable MySQL, Chromium and mocked roles. Pin only the app
to the verified commit using the current preflight.
Predeploy runs `/bin/sh /app/trial.sh --prepare-owner-receipts` against the
original service. It creates a fresh, separate schema with no previous
settings, users or appointments. First preparation checks provider access
read-only and records only status codes. A repeat validates the guard and
migration history. The receipt preparation adds two trial-only tables.
With a verified test account it registers one sandbox webhook at
`/api/webhooks/stripe` for checkout completion and payment intent success.
It refuses to replace existing destinations. Stripe can send other sandbox
events of these two types. The receiver ignores unrelated events and stores
only the verified test payment identifier and time. Its signing key is sealed
under the existing service secret. No production webhook secret is used.
The ordinary start never installs the endpoint. Stop on an unexpected database or partial initialization.
Start with `/bin/sh /app/trial.sh --owner-trial`, check `/api/health` within
120 seconds and test Home, Services, Sign In and signed-out denial. Sign-in
and the fixed public menu stay in place. The test has no customer online
checkout, background jobs, automatic sends or Google event writes.

Do not revert to the earlier setup or receipt-only releases, change the
sandbox endpoint, rotate keys or restore a database as a website rollback.

## Inbound SMS rehearsal and release decision

**Preparation only.** Text to Book opens a phone composer. The last verified
provider destination is the website's inbound POST. The hosted trial still
rejects it. Do not rely on Inbox for real bookings or tell anyone to text
a test yet. No provider setting, credential, route, payment or live data
changes are part of this branch.

### Check the retained inbox locally

Use Node 22.24.0, OpenSSL 3, the pinned pnpm with frozen dependencies,
Docker with `mysql:9` already present and Chromium. Leave hosted, database and provider
variables unset. The harness provides new synthetic credentials.

```sh
pnpm exec vitest run server/trial/inboundSms.test.ts server/inbox/recovery.test.ts
pnpm build:trial
pnpm test:trial
```

This runs a temporary MySQL instance on loopback with its data directory in
memory. The fixture creates the schemas explicitly. The app starts without
DDL. Chromium opens **Home → Sign In → Sign in with Google** with synthetic
identities. The harness posts signed forms to an HTTPS proxy and exercises
these steps without contacting Twilio or anyone's phone.

1. As the owner, open **Inbox → Unassigned texts**. Expand the masked number
   to see its sender, Central timestamp and text. Two clients share this
   number but have distinct emails. No message is assigned to either one.
   The same rule applies even if only one profile currently matches. Guest
   and customer page, API and removal attempts must fail.
2. Inject a failed write, retry concurrently, restart and replay the same
   SID. Expect one message, one receipt and no generated or sent reply.
   A signed STOP must suppress the sender on that business line once.
   Leave global profile status, consent fields, email eligibility, visits
   and all trial tables intact. Test another number as a negative control.
3. Drop and recreate **only the temporary trial schema** in the harness.
   Reopen Inbox at phone width. The message and SMS suppression must remain.
   Cancel **Remove text**, then confirm it. Faults must roll back. Removal
   deletes the active sender and body for that message. A replay must not
   recreate them. The receipt, removal marker and opt-out survive.
4. Block an archive insert after the SQL commit. The original and duplicate
   must both return 503. Recover the same request once. Interrupt a STOP
   between commits, then lose the success response after archival. Restart
   and check that an identical retry succeeds without another record.
5. Stop and remove the source container before starting the second MySQL 9
   instance. Reject wrong keys, stale or incomplete archives and an invalid
   sequence. Restore into empty tables. Inject a failed import, check zero
   partial rows and retry with a longer test duration. Expect 31 receipts,
   one suppression, one owner removal, 26 persistent synthetic expiries and
   one decryptable canary. The test chooses a boundary between fixture rows.
   Missing duration is an error and no production lifetime is set.

### How the source-loss drill works

The [local gate](server/inbox/durability.ts) serializes reads and writes.
The local browser harness relays each request from the trial child over
IPC and then [mutual TLS](scripts/sms-bridge.mjs). Before SQL the
[separate supervisor](scripts/test-sms-recovery.mjs) records
a keyed pending operation. It reads all five tables with SELECT only in a
consistent transaction, validates the exact change against the previous
state and writes an [encrypted snapshot and ordered changes](scripts/sms-recovery.mjs).
A separate key authenticates the sequence, pending operation and last
record digest. The archive and sequence files commit together using
[SQLite attached databases](https://www.sqlite.org/lang_attach.html)
with rollback journals. A different identity imports with only SELECT
and INSERT on those five empty tables. Only the disposable bootstrap
creates tables and users.

**Failure rule.** An unsettled write blocks reads, unrelated operations,
snapshot replacement and restore. Only the identical request can settle it
against an intact source. If the source also disappears while a write is
pending, quarantine the archive and keep intake, owner reads and sends
closed. Never clear the marker or assume a missing STOP or deletion.
There is no promise of provider redelivery.

**Limits.** The local harness keeps two files on one host and keys in
memory. It models independent sequence custody. Rolling back both files
together or losing the keys is outside its protection. The harness uses
Node's experimental SQLite module, one app writer, full-table verification
and manually triggered snapshots. Before hosting, isolate the sequence
from archive rollback, protect keys independently, fence overlapping
writers, test power loss and latency, and prove expiry of every retained
copy under the approved policy. The [private worker rehearsal](#private-worker-rehearsal)
adds a separate authority and process. Neither launcher enables real traffic.

### Cross-VM synthetic inbox check

The [two-job recovery workflow](.github/workflows/synthetic-inbox.yml)
runs on changes to its listed paths on the retained-inbox branch. Keep
the public-repository guard and standard GitHub-hosted Ubuntu runners.
The source and restore jobs have 12- and 8-minute deadlines. Use **Re-run
all jobs** for a fresh attempt. The handoff is attempt-specific, so
rerunning only the restore must fail closed.

1. **Source** builds the trial, opens the studio from Home with stubbed
   sign-in, checks a managed fictional owner and denies unverified users,
   an unmanaged owner, a guest and a customer. It exercises the signed
   webhook and Inbox checks above and removes its loopback MySQL container
   and tmpfs before publishing two bounded job outputs.
2. **Restore** depends on the completed source job. It requires a different
   Linux boot and an empty MySQL 9 instance. Only encrypted journal frames
   and the sequence witness with test controls cross the job boundary.
   Require the missing-sequence, damaged-frame and import rollback checks,
   the counts above and cleanup of the target.
3. Inspect both jobs and require no uploaded artifacts. No storage service,
   paid runner, cache, send, hosted application or provider access is needed.

GitHub prints the encoded synthetic outputs in the restore step's
environment log. Treat that log and all inputs as public. The [fixture keys](scripts/sms-drill-transfer.mjs)
are reproducible from the run, attempt and a fresh nonce. They protect no
private data. Never supply a real archive, identity or credential. This
checks replay on a different VM after the source job ends. It does not
establish independent custody of keys or sequence, physical host placement,
off-machine durability before each acknowledgment or retention enforcement.
The [release checklist](#retained-inbox-release-checklist) still applies.

**Verified run** [51458345146](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51458345146)
used `946b850` in both jobs. On December 23, 2026 the
[source log](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51458345146/job/159017102787)
ended at 22:58:40 UTC. The [restore log](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51458345146/job/159018020168)
started at 22:58:44 UTC. All source and recovery checks passed, including
the separate boot, empty database, 31 receipts, one suppression, 27 removal
markers and one readable canary. GitHub listed zero uploaded artifacts.

### What the receiver does

The [signature check](https://www.twilio.com/docs/usage/webhooks/webhooks-security)
pins the exact configured HTTPS URL and every form field. It accepts plain
SMS only. A unique keyed [MessageSid](https://www.twilio.com/docs/messaging/guides/webhook-request)
receipt and the inquiry or suppression commit together. The synthetic
route returns empty TwiML only after the archive confirms durability.
An identical retry must pass the same check. Conflicting content returns
409 when healthy. An uncertain commit returns 503. Check the keyed receipt privately and
do not promise automatic redelivery. Twilio's [default retry policy](https://www.twilio.com/docs/usage/webhooks/webhooks-connection-overrides)
covers connection timeouts. Use counts, status and request IDs for monitoring.
Never log headers, phone numbers, provider IDs, bodies or raw database errors.

The app records only the suppression and receipt for STOP, including a
signed STOP indicator or the standard English opt-out keywords. CANCEL
never changes an appointment. START and HELP go to review without granting
permission. [Twilio may handle confirmations](https://www.twilio.com/docs/messaging/tutorials/advanced-opt-out)
independently. This branch has no sending path for retained messages.
Existing senders in the ordinary app do **not** consult the new store.
Before any outbound activation require every sender, including campaigns,
manual replies, reminders and unlinked numbers, to check both the retained
line/sender suppression and existing consent gates. Missing or unavailable
suppression data must prevent sending. No historical messages or previous
provider suppressions were imported.

### Retained inbox release checklist

**Intake stays closed.** The one-time synthetic bucket budget is finished.
The owner approved the retention policy. Neither recurring infrastructure
nor live receiving was authorized. Use this checklist for production.
The later pilot and cost notes are historical.

| Component | Assumed average usage per month | Incremental estimate |
| --- | --- | ---: |
| Private worker and its journal | 0.125 GB RAM, 0.01 vCPU, 0.5 GB disk | $1.53 |
| Independent MySQL sequence instance | 0.50 GB RAM, 0.02 vCPU, 0.5 GB disk | $5.48 |
| Combined before rounding the components | 0.625 GB RAM, 0.03 vCPU, 1 GB disk | **$7.00** |

These are planning assumptions at [Railway list rates](https://docs.railway.com/pricing/plans)
of $10/GB RAM, $20/vCPU and $0.15/GB disk per month. Add $0.05/GB
billed egress. Price separately any additional source storage, external
custody, secure transport, monitoring, provider charges and restore space.
The $7 estimate covers only recovery. Running a separate always-on receiver
at the same illustrative RAM and CPU usage as the worker adds $1.45/month
before network and other costs. Confirm the actual architecture and price
before provisioning. There is no hard cap. The prior $3 trial does not renew.

#### Approval and release gates

1. **Choose the failure boundary and approve recurring usage.**
   Run one recovery worker with a private volume, one independent sequence
   database and a retained schema separate from the disposable trial.
   A second MySQL instance protects against losing the message instance or
   rolling back both worker files. Losing or rolling back the entire
   project including the authority remains outside this guarantee.
   [Railway private networking](https://docs.railway.com/networking/private-networking)
   is environment-scoped. [Volume restores](https://docs.railway.com/volumes/backups)
   stay in the same project and environment. For project-loss protection
   require separately administered immutable checkpoints, encrypted copies,
   private transport and an independent recovery drill before claiming it.
   Never expose SQL publicly or use a public CI artifact as an archive.

2. **Provision with a separate operator.** Apply [schema.sql](server/inbox/schema.sql)
   to an empty private `yessie_sms_v1` with the line/key binding from
   [the disposable fixture](scripts/retained-sms-fixture.mjs). Never reset
   this schema with the trial. Use [scoped application grants](server/inbox/access.ts)
   and authenticated private connections. The trial identity has no inbox
   grants. The receiver can insert inquiries, receipts and suppressions,
   read guard/receipts and never read message bodies. The owner role reads
   the guard, inquiries, suppressions and removals, deletes inquiries and
   inserts removals. No profile joins, global grants or application DDL.

   - On the retained instance the worker reader has SELECT on the five
     tables only. Install [expiry.sql](server/inbox/expiry.sql) with a
     locked, dedicated definer with SELECT/DELETE on inquiries, INSERT on
     removals and EXECUTE on that procedure. Never use a root definer.
     The worker maintenance user has only EXECUTE on that procedure.
   - On a **different server UUID**, create `inbox_authority` with
     [sequence.sql](server/inbox/sequence.sql). Grant only SELECT/INSERT
     there on `sms_sequence` to the worker. Verify InnoDB, durable commit
     flushing, autocommit and the [session lock](https://dev.mysql.com/doc/refman/8.4/en/locking-functions.html).
     No pool, automatic reconnect, update, delete or web credentials.
     A second worker must fail startup.

3. **Isolate keys and transport.** Protect the line-bound content key
   separately from the worker. The worker reads three distinct 32-byte
   files for frame encryption, local checkpoint authentication and external
   sequence authentication. Use read-only mounts, a dedicated UID, mode
   0600 or stricter and independent recovery escrow. Never put these files,
   client data, connection strings or real identifiers in logs or source.
   Test recovery and coordinated rotation before accepting data. Replacing
   the content key in isolation loses receipt matching and STOP identity.

   [The private bridge](scripts/sms-bridge.mjs) requires TLS 1.3, a trusted
   issuer, pinned leaf certificates, a matching worker DNS name and a new
   connection per request. [Node TLS](https://nodejs.org/docs/latest-v22.x/api/tls.html)
   binds the packet and acknowledgment to the completed handshake. Clients
   have a four-second deadline. A lost reply is an uncertain commit. Retry
   only the exact operation. The receiver can begin and finish text and STOP
   writes. The owner adapter can check reads and begin and finish removals.
   Neither can initialize, sweep or restore. The prior [IPC worker](scripts/sms-worker-process.mjs)
   is a local failure fixture. No public launcher mounts the new transport.

4. **Prove durability, privacy and retention.** Run the
   [private worker drill](#private-worker-rehearsal) on synthetic inputs
   with the intended storage, network and role boundaries. Require a
   durable pending checkpoint before SQL and a verified final checkpoint
   before acknowledgment. Alert on rejected confirmations, stuck pending
   writes, lost locks, clock drift, storage or sweep failures and latency.
   Review counts and status only. An unresolved operation blocks reads,
   unrelated writes and restore. Match the exact retry against the source.
   If the source vanished while pending, quarantine the archive. Never clear
   a marker, rewrite the sequence, or assume a missing opt-out or removal.

   - Bind retained reads/removals to the approved Google **subject** plus
     verified admin access. Deny other admins, guests and customers.
     Confirm public menus and unrelated Settings remain available.
   - At 30 elapsed days, exclude active content from reads. The worker
     sweeps on startup and each minute. Physical deletion can lag the
     visibility cutoff. Owner deletion removes the inquiry immediately.
     Each removal compacts the worker archive, retaining its keyed marker,
     receipt and any suppression. Verify monitoring and remediation if
     pending work or downtime prevents a sweep.
   - Prove every other encrypted copy is purged within **seven days of
     removal or expiry**, including earlier owner deletion. Review storage
     snapshots, MySQL logs, operator copies and provider retention. Verify
     privacy disclosures and incident handling. No longer-lived snapshot
     is approved. Keep the line/sender suppression until verified re-consent.
     START, general profile edits and account resets do not release it.
     No re-consent or outbound route is implemented in this receiver.
     See the [copy and key gates](#copy-and-key-gates) below.

5. **Rehearse isolated recovery.** Stop writers. Recover mounted keys
   independently. Check the latest authenticated commitment against the
   surviving sequence instance before import. Use a separate, empty private
   target with SELECT/INSERT on the five tables only, the expected binding
   and a trusted UTC clock. Commit new expiry markers before import.
   Verify counts, one synthetic canary, removal and STOP persistence,
   rollback of a failed import and refusal of stale archives. No automatic
   repointing or in-place restore. Revoke the importer afterward. Test
   service restart, storage failure and peak webhook latency before promotion.

6. **Authorize a single handset separately.** Check the
   [website preflight and rollback](#public-website-maintenance-and-rollback).
   Require a reviewed activation patch, verified sender readiness, the
   existing signed HTTPS destination and a designated test handset only.
   Check one neutral inbound text, owner-only unassigned display, no reply,
   STOP once, removal and recovery. No AI, forwarding, campaigns, normal
   scheduler or outbound messages. Keep general intake closed until
   separately approved. On failure return non-success, disable intake and
   revert only the app if needed. Preserve keys, authority, suppression,
   tombstones and receipts. Continue approved expiry maintenance.

#### Private worker rehearsal

Use the [browser prerequisites](#check-the-retained-inbox-locally) and
the pinned Node image. Build in a clean checkout with a local frozen
dependency install. A symlink to another checkout's node_modules changes
the paths embedded by esbuild. Verify all three bundle hashes against the
[reviewed build](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51467760438/job/159048897449)
before any authorized rehearsal.

```sh
node scripts/test-sms-bridge.mjs
node scripts/build-sms-services.mjs
docker pull "$(awk '/^FROM / {print $2}' inbox/Dockerfile)"
bash scripts/test-sms-images.sh
node --import tsx scripts/test-private-sms.mjs
pnpm build:trial
pnpm test:trial
```

The image smoke test runs offline, rejects missing inputs and prepares
an empty in-memory volume once. The MySQL drill launches the actual Node
bundles as separate processes on loopback. It uses disposable SQL, a local
CA and a signed synthetic POST over HTTPS. It exercises unique receipt
and final append failure, restarts, retry and a direct owner read over the
bridge. Subsequent crash, deletion, expiry and restore tests use the same
stores with the IPC worker. The separate Chromium drill uses stubbed
Google sessions and its own fixture supervisor. None of these tests uses
hosted service configuration, a real handset or the public site.

#### Isolated hosted verification after approval

1. Record the reviewed revision, bundle hashes, exact temporary resources,
   spend limit, cleanup operator and deadline first. Require a new **empty**
   `isolated-inbox-fixture` environment with no shared credentials, cloned
   data, domains, TCP proxies, schedules, auto-deploy or unrelated staged
   changes. Only private DNS is allowed. Do not run this on the website.
   Use fresh synthetic MySQL services named `inbox-fixture-source` and
   `inbox-fixture-authority` with the restricted grants above. Verify
   different server UUIDs and authenticated SQL before any request.
2. Use only the [prepared](scripts/build-sms-services.mjs) Docker contexts
   `dist/inbox-services/worker`, `receiver` and `probe` respectively.
   Name each service `inbox-fixture-<role>`. One replica, no predeploy,
   no public health URL, no inherited commands. Disable automatic restarts
   during the drill. Use the image command and user `node` except during
   the single empty-volume operation below.
3. Mount a dedicated worker volume at `/journal`. [Railway mounts volumes
   as root at runtime](https://docs.railway.com/volumes). Before adding
   any config, run only `node /app/prepare-volume.cjs` as UID 0 once.
   This [helper](inbox/prepare-volume.cjs) creates a new private 0700
   directory for UID/GID 1000. It refuses reuse. Remove the command and
   UID override. Check the worker sees the separate mount and tmpfs at
   `/dev/shm`. Never run the worker itself as root.
4. Give each role only its own [sealed](https://docs.railway.com/variables)
   `INBOX_FIXTURE` JSON with `profile` set to `synthetic-only-v1`,
   its exact `role` and the fields below. Use new, independent fictional
   material only. No CLI arguments, build inputs, saved JSON or log dumps.
   [Configuration](scripts/sms-service-config.mjs) rejects public or
   inherited application settings. Omit all local-only options.

   | Role | Additional fields and operation |
   | --- | --- |
   | [worker](scripts/sms-worker-service.mjs) | `tls` contains `identity`, `receiverPin` and `ownerPin`. Supply `keys` with distinct `archiveKey`, `witnessKey`, `anchorKey`, the line/key `binding`, SQL `reader` (sms_audit), `expiry` (sms_expirer), `anchor` (custody). Set `initialize` true once on empty stores, then restart with false before any probe. Private port 9443. |
   | [receiver](scripts/sms-receiver-service.mjs) | `tls` for inbound HTTPS, `driverPin`, separate `bridge` identity, `workerPin`, `workerPort` 9443, SQL `writer` (studio_sms_rx), `master` and synthetic `token`. Private port 8443. No owner grants. |
   | [probe](scripts/sms-probe-service.mjs) | One shot with client `tls`, `receiverPin`, `receiverPort` 8443, same synthetic `token`, fresh 32-hex `sid` suffix and `kind` text or stop. No SQL. Two identical attempts at most in 12 seconds with a fixed fictional sender, destination and body. |

   Each identity has PEM `ca`, `cert` and `key`. Use independent
   server/client leaves with correct usage and private DNS SANs. Pins
   are lowercase SHA-256 leaf fingerprints without separators. Each
   symmetric key, token and binding is 64 lowercase hex characters. Compute the
   binding as in the [fixture](scripts/retained-sms-fixture.mjs) using
   only the fictional line. For SQL supply `host` (full private DNS),
   `port` 3306, `user`, `password` (unique, at least 24 characters),
   `database` and PEM `ca`. Use server-name verification. No root URLs.
5. Run the probe with a wrong pin first. Require nonzero exit and zero
   writes. Then test text, STOP with a distinct SID and both retries
   after a cold restart. The signed Host stays `localhost:8443` inside
   the private TLS link. Require two unique receipts, one unassigned
   inquiry, one suppression, no messages sent and no sensitive logs.
   A successful probe proves acknowledgments only. Check counts with
   the separate operator. Reproduce the [failed final append](scripts/test-sms-services.mjs)
   on disposable SQL only. Require non-success through restart until
   repaired and exactly one effect on retry. Stop the worker and confirm
   failure without a new receipt. Repeat the release checklist's offline
   restore and owner checks separately. No hosted owner adapter ships here.
6. Stop probes and writers, remove only the approved temporary resources
   and fixture secrets, verify cleanup, outstanding deletion windows and
   actual spend. Leave the public website and provider routes unchanged.

#### Copy and key gates

**The seven-day limit is unproven on hosted storage.** Start the 168-hour
clock at the earlier of owner removal and the 30-day active cutoff. A
restore or delayed sweep never restarts it. Exercise an early deletion
and a timed expiry on fictional records. Check active rows, worker
compaction and stale restore denial immediately. Inventory every prior
copy and prove its removal by the original deadline.

- [Scheduled backups](https://docs.railway.com/volumes/backups) keep daily
  copies six days, weekly 27 and monthly 89. Only daily could fit and only
  with verified purge timing and no stale content in later snapshots.
  Include manual copies, restored and unmounted volumes. [Volume deletion](https://docs.railway.com/volumes/reference)
  can itself take 48 hours. Initiate any such cleanup with that margin.
- [MySQL PITR](https://docs.railway.com/volumes/point-in-time-recovery)
  keeps the last necessary base backup and can retain local binary logs
  during upload failure. A seven-day restore horizon gives no erasure
  deadline. Check logs, snapshots and encryption separately. Avoid
  retaining content on a shared SQL instance if its existing backup or
  log rules cannot meet this bound. Never change them for this test.
- [Twilio redaction](https://www.twilio.com/docs/messaging/guides/privacy-message-redaction)
  describes separate compliance storage for inbound data. Verify provider
  scope and disclosures independently. Redaction alone cannot demonstrate
  erasure. No provider configuration was inspected or altered for this drill.
- The sealed single-role input is for synthetic deployment only. Require
  separate protected custody and independently tested recovery of the
  content/receipt key and all three worker keys outside the service, plus
  operator access controls, certificate renewal, pin rotation, revocation
  and a restore drill with old credentials denied. Keep issuer signing
  keys off services. Loss of both archive and authority or rollback of the
  entire project remains outside this proof. Keep real receiving closed.

#### Historical worker evidence

At `e249793` the new drill rejected unauthorized operations, a competing
writer, key reuse, unsafe permissions and a rollback of both local files.
It withheld acknowledgment for a blocked final checkpoint and its duplicate.
A worker killed after SQL and a lost confirmation recovered via identical
retries. One STOP persisted. The last microsecond before 30 days was
visible. At the cutoff it was hidden, then swept after correcting a missing
definer privilege. The test destroyed the original MySQL instance. After an
import failure and an earlier clock on retry, the clean target held five
receipts, three tombstones, one suppression and only one readable canary.

[The worker](scripts/sms-private-worker.mjs) stores an authenticated local
commitment in the same [atomic SQLite transaction](https://www.sqlite.org/lang_attach.html)
as the encrypted journal. The independent append-only table records revision,
predecessor and keyed commitment. Only an exact next commitment can settle
an interrupted append. [Secure deletion](https://sqlite.org/pragma.html#pragma_secure_delete)
and immediate compaction cover logical files only. No host media erasure,
external snapshot purge, off-project key escrow or live provider test is
implied. Monitor stalled writes and full-table verification cost at scale.

#### Temporary private bucket rehearsal

These are the reproduction steps. A repeat needs separate authorization.
Check workspace
billing and the empty environment diff immediately before staging.
Stop at $2 incremental or unclear costs within the $3 authorization.
Leave workspace limits alone. The [bucket rate](https://docs.railway.com/storage-buckets/billing)
is $0.015 per rounded GB-month across the workspace. At
[service rates](https://docs.railway.com/pricing/plans), two minutes
at the full Hobby allowance of 48 vCPU and 48 GB RAM plus 1 MB egress
and one rounded GB-month cost under $0.09. This is a conservative
estimate. Usage reporting can lag.

1. Run `node scripts/test-inbox-bucket.mjs` on Node 22.24.0.
   Bundle with `pnpm exec esbuild scripts/inbox-bucket-once.mjs --bundle --platform=node --format=esm --external:bun:sqlite --outfile=dist/inbox-bucket-once.mjs`.
2. Review only a new private bucket named `inbox-drill-<eight hex digits>`
   and a single Function with the same name plus `-once`. Use the bundle
   unchanged. No domain, server, cron, volume, app variables or restart.
   Set only PILOT_NAME to that bucket label and PILOT_BUCKET, PILOT_REGION,
   PILOT_ENDPOINT, PILOT_ACCESS and PILOT_SECRET as references to the new
   bucket's BUCKET, REGION, ENDPOINT, ACCESS_KEY_ID and SECRET_ACCESS_KEY.
   Verify the staged resource IDs, references, replica and resource limits.
3. The 45-second script caps uploads at 32 KiB, seven single-attempt PUTs,
   32 reads and seven deletes. Require the final pass marker and an empty
   bucket listing. Remove only these two temporary resources immediately,
   including after failure. Verify the original inventory, deployments,
   pending changes and bill again.
4. This isolates two in-memory SQLite databases in a single process.
   The authenticated sequence and random keys are held off-bucket in the
   supervisor. The negative checks cover a pending write, tampered head
   and missing object. An intact old witness replayed with old objects
   remains unsafe. No immutable storage, crash-proof external witness,
   real 30-day scheduler or seven-day purge guarantee follows from this.
   Keep customer intake closed.

#### Private bucket run receipt

On December 23, 2026 the isolated Railway Function ran the `631a8ab`
bundle on Bun 1.4.4. The bundle SHA-256 was
`a559f92be48c1315bed1f9e6e06a0640450d3a7d4b728172dd51415c0ea48ca1`.
Only the private temporary bucket and one Function were staged.
Railway could not apply a custom CPU or memory limit before the service
instance existed. We checked the full plan estimate above, one replica,
restart disabled and the script timeout before applying. No public domain,
TCP proxy, scheduled job, attached volume or existing service reference.

- The hosted pass marker reported **7 PUTs, 17 GETs, 7 DELETEs and 1,531
  ciphertext bytes**. This included a snapshot and six ordered changes.
  After closing the synthetic source, a fresh SQLite target recovered four
  receipts, one suppression, one surviving inquiry and two tombstones.
  A duplicate STOP added no frame. The fixed clock expired a record at
  exactly 30 days and preserved one a millisecond younger.
- A simulated pending STOP blocked recovery until read-back. An altered
  witness failed. Deleting a real intermediate fixture object made the
  next restore fail with a missing object. Local fault injection also
  rejected a lost PUT response, corrupt read and inconclusive gap probe.
- The bucket browser confirmed zero files and folders. Both temporary
  resources were removed within a minute. The three original deployments
  and both volumes remained unchanged, with no staged changes. The
  service transfer counter reported 25,004 bytes. The displayed workspace
  usage delta was $0.00 at cleanup. The final incremental bill is unknown.
- The [separate two-VM test](https://github.com/ExcaliburGroupLead/yessenia-assistant/actions/runs/51460938258)
  verified MySQL source loss and restore using the shared frame codec.
  Neither run proved durable custody after losing both the source and
  supervisor. Keep intake closed until a separately protected sequence
  survives that loss, a rollback of both head and frames is detected,
  key recovery works and every copy is purged within the approved window.

#### Budget preflight

**Original persistent-worker plan blocked before provisioning.** No resources created,
staged or charged. The workspace has no compute spending limit. The separate
agent limit does not cover this pilot. [Railway's compute limit](https://docs.railway.com/pricing/cost-control)
resets with the billing cycle and stops all workspace workloads. The
[documented CLI minimum](https://docs.railway.com/cli/usage) for a positive
workspace ceiling is $10. Leave it unchanged. A month starting December 23
would cross the January 8 billing reset.

- Replica limits bound CPU and RAM. They do not retire a [billable volume](https://docs.railway.com/volumes/reference)
  or enforce a combined dollar maximum. No independent pilot billing
  ceiling or guaranteed teardown for all these resources was verified.
  [Cron](https://docs.railway.com/cron-jobs) relies on the process exiting.
  [Sandbox idle deletion](https://docs.railway.com/sandboxes#idle-timeout)
  can be deferred by active commands.
- At [published rates](https://docs.railway.com/pricing/plans), 0.125 GB
  average RAM, 0.01 vCPU and 1 GB storage cost $1.25 + $0.20 + $0.15 =
  **$1.60 per 30 days** before included usage. That leaves $1.40 for
  everything else. As a sensitivity check, two temporary 1 GB RAM,
  1 vCPU, 1 GB disk instances running 18 hours each at full utilization
  would add about $1.51. The resulting $3.11 already exceeds approval.
  This example is hypothetical.
- Resume only with a verified pilot-specific ceiling or a conservative
  maximum for all replicas, transfer, storage and restore time plus
  independent expiry of every billable resource. Prove cleanup also works
  if the worker fails or the operator disconnects. Do not rely on shared
  credits, a reminder or manual cleanup. Use the [local drill](#check-the-retained-inbox-locally) and the
  [synthetic VM check](#cross-vm-synthetic-inbox-check) until this passes.

#### Existing infrastructure reference only

**December 23, 2026 read-only check.** The existing Railway workspace is on
Hobby. Standalone MySQL 9 uses about 210 of 500 MB. Its one listed backup
expired December 14. There is no schedule or point-in-time recovery.
The environment has no bucket. Neither database volume is a backup target.
One TCP proxy exists. Never use it for this work.
Review its dependencies and restrict inbox identities to verified private
access before provisioning.

| Railway option | Cost and limits |
| --- | --- |
| [Volume backups](https://docs.railway.com/volumes/backups) | Railway marks creation and scheduling as Pro features. [Pro](https://docs.railway.com/pricing/plans) is $20/month with $20 of usage included. Upgrading leaves existing schedules unchanged. Daily, weekly and monthly copies last 6, 27 and 89 days respectively. Manual copies have a 50% capacity limit (250 MB here) and share 10 slots with locked copies. Both kinds bill exclusive incremental storage at $0.15/GB-month, about $0.032 for 0.21 GB held a month. Actual changes determine usage. |
| Restore limits | Whole volume within the source project and environment. Wiping a volume loses its snapshots. Only use a private **Restore into new service** with reviewed inherited variables and separate compute/storage billing. The connected volume restore action stages an in-place swap and cannot perform that drill. |
| [MySQL point-in-time recovery](https://docs.railway.com/volumes/point-in-time-recovery) | Requires a database redeploy and bucket, covers the whole instance for seven days and can lag about a minute. A recent STOP or removal can fall in that gap. |

### Access and recovery gates

Use the [single retained inbox checklist](#retained-inbox-release-checklist)
above for all future decisions.

## Public website maintenance and rollback

**Before any deployment**, match the December 23 read-only baseline or
stop and revalidate. The live `yessenia-assistant` deployment `e149c8f2`
reported SUCCESS on [owner trial 7cd3672](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/7cd36729c7578598aedf7b4b2b056156880db88a).
No change was staged. The earlier setup build `13550f2` and the private
review launcher are historical. Neither is a fallback for this trial.

- [ ] Match project, environment, website, public domain and full deployed
  commit. Record the full deployment ID privately. Verify no pending changes.
  Compare **both** the stored service fields and effective candidate against
  [trial/railway.json](trial/railway.json) and [trial/Dockerfile](trial/Dockerfile).

  | Field | Preserve |
  | --- | --- |
  | Stored legacy path | `/trial/railway.json` until reviewed cutover |
  | Build | `DOCKERFILE`, `trial/Dockerfile`, no build command override |
  | Predeploy | `/bin/sh /app/trial.sh --prepare-owner-receipts` |
  | Start | `/bin/sh /app/trial.sh --owner-trial` |
  | Health | `/api/health`, 120 seconds |
  | Region | One replica in `us-west2` |
  | Restart | Confirm `ON_FAILURE` from the trial file and three retries |

- [ ] Preserve the test profile, existing DB binding, provider gates and
  receipt state. Check for an existing initialized trial and sandbox receipt
  binding before predeploy. [Preparation](server/dashboard/start.ts) can
  initialize a fresh schema and [register a sandbox endpoint](server/trial/receipts.ts).
  Stop on an unexpected fresh target. Never run these as inspection commands.
- [ ] Railway [stops reading legacy files on January 1, 2027](https://docs.railway.com/config-as-code).
  The running site continues. For the next authorized release ensure all
  fields above stand on their own. Before cutoff keep the custom path
  unless separately reviewed. The [root file](railway.json) would select
  Nixpacks and run `node dist/migrate.js && pnpm start`. Block any fallback.
  After cutoff verify effective settings even if the path is still displayed.
- [ ] If adopting [Railway IaC](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code),
  review only a named `yessenia-assistant` partial. Preview with
  `railway config migrate --service yessenia-assistant`. A stored path
  blocks planning. Clearing it is a separate approved change and can
  expose root auto-detection before cutoff. Preserve the prior path and
  verify the partial declares only this service before cutover. Then
  inspect `railway config plan`. Reject any unrelated change including
  source, variable, database, volume or other service changes. No
  whole-project apply.
- [ ] Both rollback and redeploy were available for `e149c8f2` at review.
  Recheck the exact ID and [rollback eligibility](https://docs.railway.com/deployments/deployment-actions#rollback)
  immediately before and after switching. Rollback can restore old custom
  variables with the image. Review their bindings privately. If unavailable
  or unsafe, stop for an approved rebuild of the pinned trial with the
  verified settings. Never select a deployment by position. An app rollback
  cannot recover MySQL, erase a provider change or undo a receipt.
- [ ] After release or rollback verify health, Home, Services, Text to Book
  without sending, signed-out denial and **Home → Sign In** routing to
  owner Settings or customer My visits. Verify existing receipts and draft
  limits survive. Keep provider actions unchanged and inbound SMS closed
  unless specifically approved for a controlled pilot.

## Short owner review sequence — client-requested release candidate

### Historical walkthrough · setup release 13550f2

1. Open [Sign in](https://yessenia-assistant-production.up.railway.app/login),
   choose **Sign in with Google** and select your approved business Google
   account. Expect **Settings → Business** with editable fields. If you see
   **My visits**, sign out and check the selected Google account. If that
   continues, stop and have the owner access checked.
2. Open **Settings → Packages → Add package**. Look for **Number of
   sessions** below the price, next to the expiry field. Choose **Cancel** to
   explore without saving. **Save package** stores a catalog offer. It
   creates no sale, invoice or client credits.
3. Use **Business**, **Hours** and **Services** for private studio setup.
   Save only intended changes. Saving **Cancellation Policy**, opening hours
   or service descriptions and prices does **not** publish them to visitors,
   change the booking page or Terms, or send reminders. The current
   cancellation hint and Add Service prompt still suggest otherwise.
4. Open **Studio schedule** to view upcoming visits, then **Back to Settings**.
   The schedule is read-only. Signed out, check [Services](https://yessenia-assistant-production.up.railway.app/services)
   and [Terms](https://yessenia-assistant-production.up.railway.app/terms).
   Expect the published menu and existing policy. **Book** gives instructions
   to text the studio. Stop before sending.

### Sales, credits and receipts · disposable demo only

Run these checks in the full local review build with a fresh QA database,
synthetic accounts and mocked messaging. Do not enter demo sales, visits,
payment dates or client details on the public site. The setup site and the
restricted private preview do not offer these transactions. Keep the
restricted preview’s settings, provider and checkout actions blocked.

| Try in the disposable build | Pass condition |
| --- | --- |
| **Settings → Packages → Add package**. Create a two-session offer. On a synthetic client's profile choose **Record package sale**, select the offer, confirm the simulated payment and choose **Save paid purchase** once. | One purchase, one paid invoice and **2 of 2** available. Replaying the same sale request in the test returns that purchase. A second new sale would create a separate purchase. |
| **Calendar → New Appointment**. Select that client, a service and the purchase under **Use a package session**. Schedule one visit. | The visit price is $0. The profile and Account show **1 remaining**. The test retries the same request and still finds one visit and one credit left. |
| Sign in as the same synthetic client. In **Account → Use a Session** book a different available time, then reload Account. | Two distinct visits used exactly two credits (**2 → 1 → 0**). No third redemption link remains for this purchase. |
| **Invoices → New Invoice**. Issue a separate $94.25 invoice on December 23, 2024. Choose **Paid**, set **Payment received on** to January 1, 2025 Central and choose **Confirm received payment**. | Reload **Closed → Payment year → 2025**. The issue date remains December 23, 2024. The payment appears once on January 1, 2025 CT. This records a receipt without charging a card or granting sessions. |

<details>
<summary>Repeat the three browser checks locally</summary>

Use the [local QA setup](README.md#local-qa-seeded-accounts--mocked-messaging)
with a freshly migrated and seeded loopback `yessenia_practice_*` database,
no provider credentials and port 3000 free. The phone below is the test
fixture. Run from the project root with Chromium installed.

```sh
NODE_ENV=development MESSAGING_MOCK=1 AUTOMATED_MESSAGING_ENABLED=false \
  OWNER_PHONE=+17135550197 E2E_BASE_URL=http://localhost:3000 \
  pnpm exec playwright test e2e/37-practice-workflows.spec.ts \
  e2e/40-studio-review.spec.ts --grep 'Services sale, one receipt|two purchased sessions|invoice issue date'
```

Expect three passes with zero skips. The [sale replay](e2e/37-practice-workflows.spec.ts)
and [visit and receipt tests](e2e/40-studio-review.spec.ts) replay requests
with the original IDs. Do not simulate a retry by starting a new transaction.

</details>

### Review the proposed setup wording locally

The [two proposed Settings labels](https://github.com/ExcaliburGroupLead/yessenia-assistant/commit/c5105da934ff5ddbf4d62204a0f2ca306363fb78)
are separate from release `13550f2`. On the proposal branch run
`pnpm build:setup && pnpm test:setup` with local Docker, Chromium and
no database credentials. Use only the disposable test fixtures.

- On **Business**, the cancellation hint should explain that saving
  does not change the public policy or send reminders. In **Services →
  Add Service**, the second prompt should ask for a studio catalog
  description. Save test changes and compare signed-out Services and
  Terms with their earlier text. Both must stay unchanged.
- In ordinary booking mode, check the original booking page and reminder
  hint and the original booking flow prompt. The wording proposal must
  leave both intact. Use the **Packages** tab after sign-in for the sale
  demo. Changing only the URL fragment on an open Settings page can
  leave Business selected.

### Additional checks in the disposable build

Use synthetic fixtures only for the remaining release-candidate checks.
See [integration readiness](docs/INTEGRATION_READINESS.md) for activation decisions.

| Owner check | Pass condition |
| --- | --- |
| Home → Services → Book | Check the three original photos, dark background, soft white pricing and olive accents. Under Maintenance check Assisted Stretching (30/60/90 min at $50/$95/$140) and Deep Tissue (60/90/120 min at $115/$170/$230). Under Targeted check Therapeutic and Sports (each 60/90/120 min at $125/$190/$250), limited to 2/3/4 areas respectively, with no full-body promise. Check price and duration again in Book. Settings → Services can stage missing lengths. Compare saved prices before saving changes to any older catalog. |
| Invoices | Create a dated invoice, choose the client’s visit and purchased series, and follow both links. Draft, sent and overdue appear under Open. Paid and cancelled appear under Closed. Older records use their Central creation date if no issue date exists. Changing status never moves money. |
| Package visibility | Check the offer under Services and in the shared cart. With Zelle, arrange payment separately. Verify that hiding an offer preserves existing credits. |
| Client portal | Sign in with the unique booking email. Check the portal link on the owner profile, the most recent 20 history entries and separate purchase balances on Account. Add a private note, edit and explicitly share it, then remove it. Reload Account each time. Only the shared version should appear. Verify Message client opens that client’s thread. |
| Intake | Use Forms → Completion frequency and the visit checks below. A prior waiver stays complete. A saved yes on new issues keeps the correct visit pending until its full intake is complete. |
| Texts | In Account grant appointment texts first, then optional marketing texts. Create an SMS-only draft with Marketing → New Campaign. AI suggestions need deliberate acceptance. Verify one eligible synthetic recipient, then zero after withdrawal. Clients → Messages → Forward to owner requires confirmation and a separately configured owner number. No automatic text forwarding. In Settings → Integrations check that Call forwarding shows Off until separately approved. |
| Calendar | Keep Google Calendar sync off pending [both Calendar launch checks](#google-calendar-launch-checks). Use mocks only. In Settings → Integrations → Google Calendar verify the destination after reload. Clearing the ID selects a fallback. Do not switch or clear a connected calendar to test this. |
| Journal and courses | In the isolated local database, use the blog editor and check the article signed out. Follow Journal → Free courses and research reading. Try both short courses, feedback and external reading links. No registration, billing, certificate or continuing education credit. |

**Backdated manual receipts in the disposable build.** In Invoices, create a draft with the issue
date from the original document or use the existing open invoice. Choose
Paid, set **Payment received on** to the actual Central day and confirm only
after verifying receipt. When recording a visit, select its matching
appointment. Return to Calendar and open the linked paid invoice. It should
focus that exact receipt in Closed. Check the balance before collecting
anything else. A linked payment can cover only part of a visit. It leaves
booking status, deposit status and package credits alone. Unlinked receipts
need manual review. Reload Closed and filter by payment year. A December
invoice paid in January belongs to January’s payment year. Dated totals sum
paid invoices by this field. Undated history remains in All closed invoices.
Today uses the server time. Earlier dates are stored at Central noon as a
day marker. This is manual bookkeeping, separate from appointment analytics
and card processing. For historical payments do not use Record package sale
to recreate old purchases. That action starts fresh credits today.

**Separate annual totals check.** Start with a fresh disposable database
so the earlier demo receipt cannot affect the totals. Use a December-issued invoice
paid January 1 ($50), a payment received December 31 Central ($94.25), an
undated paid invoice ($25), and a cancelled invoice ($30). In Closed →
Payment year, expect $94.25 for the earlier year and $50 for the later one.
All closed includes the undated paid invoice; Collected · all time is $169.25.
The cancelled invoice contributes nothing. These are receipt totals, not net
bank deposits or the session-price totals shown in Insights.

Open a disposable receipt and verify that the confirmation date defaults to
today. Change it to the original received day before confirming. Then try to
correct an intentionally wrong date on another disposable receipt: the normal
payment action rejects replacing a confirmed date. Before any real backfill,
agree on a correction path and reconcile a few original records first. Track
source reference, issue date, received day in Central time, amount, matched
invoice, optional visit/package reference, and exceptions. Leave missing dates
undated and flag potential duplicates. Do not reopen or recreate paid invoices,
record a new package sale, or move money to correct history.

**Zelle at the visit.** In Settings → Business or on a Calendar visit marked
Zelle at visit, check for an existing receipt and choose **Show Zelle at visit**.
Keep control of the tablet. Confirm the recipient in the banking app and hide
the screen afterward. No money or invoice state changes by showing it.
An owner can use their banking app if the private details are missing.
Old /pay links explain the in-person handoff. There must be no recipient or
code on that page, in public booking data, in messages or at the old PNG URL.

For an authorized setup use only private server configuration. Set
`ZELLE_QR_PNG_BASE64` to the verified PNG in raw base64 and/or set
`ZELLE_RECIPIENT_NAME` and `ZELLE_RECIPIENT_PHONE` (+1 and ten digits).
Never use a public file or a VITE variable. Check the studio phone field
separately and clear any personal contact before launch. Use a synthetic
one-pixel PNG for local e2e/40. The isolated review gate blocks real details.
Prior deployments, caches, messages and private Git history are separate.
Review cached copies and purge the old URL at an authorized cutover.

**Optional screened calls.** Keep this off until the practice approves
the line, destination, routing costs and missed-call behavior. The private
review profile cannot enable it. Do not use a personal number as the
public business phone. A real call test needs separate permission.

The isolated rehearsal uses local requests in `server/voice.test.ts` and
the real Settings tab in `e2e/40-studio-review.spec.ts`. After approval,
the server would need the matching `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
canonical HTTPS origin in `PUBLIC_BASE_URL`, public voice-capable
`TWILIO_VOICE_NUMBER`, private `TWILIO_FORWARD_TO` and explicit
`TWILIO_VOICE_ENABLED=true`. Use distinct +1 numbers. Leave the SMS webhook
alone. The [voice webhook](https://www.twilio.com/docs/usage/webhooks/webhooks-security)
uses POST to the exact origin plus `/api/webhooks/twilio/voice` without query
parameters. The screen and accept URLs are internal callbacks. The private
destination is included in the signed request’s dialing response to Twilio.
Keep request and response bodies out of logs.

Check Contact links to the public studio line. The owner should hear the
[screening prompt](https://www.twilio.com/docs/voice/twiml/number) and press
1 to accept. Check refusal, voicemail, no keypress and unanswered calls
before advertising the line. Declining or timing out should end the call.
The status badge only checks local configuration. Stop by disabling the
server flag and removing the provider's voice route with approval.

**Reconciliation.** For an uncertain manual package receipt check the client’s
purchase history and closed invoices before starting another sale. Retrying
the same selection in the open editor reuses its receipt. A fresh selection or
reload can create a new sale. Never record a purchase already granted by
online checkout. Changing offer name, price, credits or expiry creates a new
offer ID and hides the old one so open checkouts can still resolve their terms.
A paid invoice alone does not issue credits. Check the linked portal account
before sharing a note. Clinical fields remain separate. Deletion removes the
note from profile and portal while retaining a private database record.
Resolve ambiguous login email matches manually before sharing.

Use synthetic data and mocked providers. Record pass/fail and the exact revision.
A pass here is review readiness, not permission to activate production. For future
staging, use the [Railway preflight](#railway-staging-preflight--before-an-authorized-review-deploy).

1. **Forms setup:** In Forms, mark the existing full intake as Full intake / Once
   per client, the liability waiver General / Once per client, and a short form
   Short visit check-in / Every appointment. The check-in needs the required
   new-issues yes/no question. Existing records are not migrated into new roles;
   review the template selection before activation. Fresh empty databases get
   starter roles; existing practices are not silently changed on startup.
2. **First versus repeat visit:** As a new synthetic client, answer no on the
   check-in: initial full intake and waiver must still be pending. As a returning
   client with two visits, no should complete only that visit's check-in. Yes on
   the other visit must require its full intake. Previous/unassigned submissions
   must not clear that requirement; the one-time waiver stays completed. Missing
   full-intake configuration must yield an actionable error, never false readiness.
   Retire the check-in after saving a synthetic yes: the full intake must remain
   pending in Account and Calendar. Changing a used form to/from Short visit
   check-in, or deleting a used check-in, must show a preservation error. Retire
   it and create a new template for a different purpose. Removing/repurposing
   the required full intake must show practice/owner review, not readiness.
   Complete the full intake for the correct visit and verify readiness clears.
3. **Owner tablet:** At tablet width open Calendar and inspect each visit's form
   count, payment state and appointment status separately. Confirmed does not mean
   paid or ready for treatment. Review short check-in/new-issue answers before
   treatment; changing roles does not rewrite old answers or approve clinical care.
4. **One authoritative booking:** Book once, retry the same synthetic request,
   reload Account and compare appointment ID, Central time, status and payment
   record with Calendar. Expect one booking/receipt/effect set, no duplicate charge
   or mock notice. A pending approval for a specific slot is not confirmation; a
   waitlist request is not a booking or reserved slot. Keep each in its own view.
5. **Changes and payment:** Follow Account to the correct visit's move/cancel
   controls; verify refreshed time after reload. If sign-in is unavailable, follow
   Login → Contact. Record a synthetic invoice Paid only as bookkeeping for money
   independently received; it must not perform a payment. Reconcile uncertain
   provider outcomes rather than blindly repeating charges or notices.
6. **Education and optional cutover:** Open Education from the public footer on a
   tablet, follow Contact/Journal, and confirm there is no enrollment or CE-credit
   promise. Legacy Reception, pending deposit holds, prepaid/package/gift balances,
   renewals and waitlist alerts are conditional: first confirm whether the practice
   uses them, then follow the relevant detailed walkthrough below. Do not import,
   activate, resend or charge anything as part of this review.

**Remaining gates:** owner-approved form content/roles and waiver revision policy;
24-hour cancellation copy versus the 48-hour automatic card-refund cutoff; actual
Stripe/access and HSA/FSA classification if enabled; one verified transactional
auth/email path; CE provider/delivery recognition before course claims; any ad
eligibility/budget/tracking approval; approved legacy mapping and isolated restore;
manual recovery owner; explicit merge/deployment/cutover approval. Target: ASAP,
without an invented fixed date. See RELEASE.md and docs/INTEGRATION_READINESS.md.

For the opt-in authenticated synthetic staging launcher, use the
[private review recipe](docs/PRIVATE_REVIEW.md). Its `pnpm start:review` and
`/__review_health` replace the general candidate start/health values below **only
for that isolated review service**; the production start remains unchanged.

## Railway staging preflight — before an authorized review deploy

Checked 2026-12-15. This is a future staging checklist, not deployment approval.
Railway says new services cannot opt into `railway.json`/`railway.toml`; existing
users of those files stop reading them on **January 1, 2027**. Use supported service
settings or reviewed Infrastructure as Code, and inspect the effective configuration
in deployment details, including each setting’s source. Legacy file values can
still override dashboard settings before the cutoff. See [Config as Code](https://docs.railway.com/config-as-code)
and [migration guidance](https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code).

1. **Pin the target and source.** Record the authorized nonproduction project,
   environment, service, reviewer audience and exact reviewed commit before any
   deploy. Inspected candidate: `58d693037355fc0d1f0ae11a7b8515c2e942e1fa`
   (application tree tested at `660eb6c9f4601d32cb6e9c47c79ac91035a245b2`).
   A later candidate needs its own recorded SHA; do not deploy a moving branch by
   assumption. Remote `main` at `dc42574b2c5ff76698333f4db26924c1bcb4dd9f`
   still specifies `node dist/reconcile.js && pnpm drizzle-kit push --force && pnpm start`.
   **Do not use that legacy startup for this candidate.** Neither Git file proves
   which revision or settings are currently live.
2. **Verify effective build and runtime settings.** The candidate’s [legacy file](railway.json)
   still names `NIXPACKS`; this docs change does not convert it. Resolve any legacy
   override through the supported configuration mechanism before proceeding.
   Check the settings and actual build logs against this table; stop on mismatch.

   | Setting | Required staging value / evidence |
   | --- | --- |
   | Builder | Railpack; confirm actual selected builder, not just a dashboard edit |
   | Runtime | Node `22.x`; record resolved `node --version` |
   | Package manager | pnpm `10.4.1`, as pinned in `packageManager`; record `pnpm --version` and use the committed lockfile |
   | Build | Explicit `pnpm build`; verify `dist/index.js`, `dist/migrate.js` and committed `drizzle/` are available at runtime |
   | Start | Explicit `node dist/migrate.js && pnpm start`; migration failure must prevent server start |
   | Health | `/api/health`, timeout **120 seconds**, on the app’s Railway-provided `PORT` |

   Compare [package scripts](package.json), [migration entry point](server/migrate.ts)
   and [HTTP entry point](server/_core/index.ts). Railpack can recognize Vite as a
   static site: retain the explicit server start command rather than accepting
   static-only hosting. Check version overrides as well as package metadata.
   [Railpack Node guidance](https://railpack.com/languages/node/)
3. **Isolate before first start.** Verify `DATABASE_URL` targets a distinct, empty
   synthetic MySQL database and the correct staging service. Do not clone production
   secrets, configuration, OAuth grants, customer rows or provider subscriptions.
   Establish private reviewer access and synthetic owner/customer identities first;
   use production runtime mode, never public `/api/dev-login`. Keep external
   email/SMS/calendar/AI/payment credentials absent, outbound providers disabled,
   webhook and checkout routes denied, AI paused and campaigns inactive. Verify
   those controls before bootstrap/schedulers run; do not rely on mock mode alone.
   Keep Zelle-at-visit as the review default. Stop on an unknown DB or access target.
4. **Check the actual reviewer URL after authorized deployment.** Record the URL,
   deployed SHA and who can open it, including whether Yessenia is authorized.
   Test signed-out denial, customer Account access with owner API denial, and owner
   Calendar/Forms access. Exercise `/book` → Account → visit intake using synthetic
   data; verify one persisted appointment after reload and its owner Calendar row.
   Confirm disabled provider/webhook/payment paths and zero external notices or
   charges. Repeat the [owner review sequence](#short-owner-review-sequence--client-requested-release-candidate).
   Railway’s probe is deployment readiness, not a booking test; this app’s health
   handler does not query MySQL. [Healthcheck guidance](https://docs.railway.com/deployments/healthchecks)

**Separate gate:** Stripe sandbox connection is not required to share a disabled-
payment review link. Sandbox verification needs its own authorized account and
secure credentials; a developer invitation or passing mocks is not a connection.
No Railway settings, Railpack build, hosted URL, reviewer grants or Stripe connection
were verified live here. Existing staging access is still required.

## Deployment and migration gate (2026-11-03)

No deployment or production access was performed during this assessment. Historical
notes identified Railway HFC-Recovery and branch claude/plan-auth-messaging-TJcqU;
those are unverified references, not an instruction to change the live source.
See [TODO.md](TODO.md) for current acceptance gaps and next work.

The proposed startup runs `node dist/migrate.js && pnpm start`. It applies committed
SQL and stops on any error. It no longer runs `drizzle-kit push --force` or renames
legacy purchases automatically. Never interpret a duplicate-column/table error as
successful migration. MySQL DDL may already have committed earlier statements;
stopping the new server does not roll back database changes.

Before a production cutover: identify the actual live revision and migration
journal, take and restore a backup into an isolated environment, compare schema and
customer entitlement data, prepare a reviewed additive migration/baseline plan,
rehearse it with preservation checks, and obtain deployment approval. A database
created by schema push may have no compatible journal; the runner deliberately
fails rather than guess which migrations completed. Do not delete/reset the journal
or retry forced schema sync to bypass this gate.

`server/reconcile.ts` remains a historical explicit utility, not a startup step.
It only archives legacy purchases; it does not import balances into the current
portal. Do not run it on production without an approved cutover plan. A fresh local
database supports `pnpm db:migrate` followed by `pnpm db:seed:qa`.

Payment mode defaults to Zelle collected at the visit. Stripe is optional and adding
its keys does not switch the mode. Google sign-in is optional alongside magic-link;
magic-link delivery requires a working authorized email provider outside local mocks.
Gmail authorization/push hardening is covered by mocked tests; provider activation
requires the mailbox/history scope, initial sync and watch prerequisites below.

## v1 owner daily workflow and manual recovery

1. Open Calendar for the business day. Review appointment status, active forms-on-file
   and payment label; use the client record/forms link for details. A missing form
   must not be inferred complete from an email being sent. Manual Confirm is an
   explicit override and does not alter form answers or record payment.
2. At the visit, confirm the service and collect Zelle using the approved practice
   instructions. Package-covered sessions consume the existing session balance;
   do not ask for the full service payment again. Appointment Complete and Paid
   are separate facts.
3. Use Invoices to record received money: choose the correct client, enter the
   service/amount, and set Paid only after independently confirming receipt.
   This records bookkeeping; it does not transfer money, issue a refund or settle
   an external checkout. Customers see only their own invoice balance.
4. Move/cancel/no-show through Calendar or the customer's own portal as appropriate.
   Check visible errors. If a combined admin update fails, the prior time/status
   and package accounting are preserved. Do not create a second booking to resolve
   an uncertain first response; use the saved booking/account first.
5. For missing notifications/calendar updates, inspect the persisted appointment,
   message/notification history and provider evidence before acting. Held outbox rows
   are observations, not unsent jobs. Uncertain Gmail processing may already have
   caused a message/action; never clear receipts or blindly resend/refund.
6. For interrupted checkout, check recorded payment/provider evidence before asking
   the customer to pay again. For Zelle shop/package selections, confirm availability
   and fulfillment before payment; the public selection dialog itself creates no order.
7. For a customer self-service move, verify the refreshed Account shows the new
   Central date/time, then reload and check the old slot is no longer current.
   Check Account visibility separately from an event on the studio calendar,
   an optional attendee invite, a later reminder (subject to its normal
   window/channel/opt-out gates), and an immediate customer receipt. The current
   self-service route does not send immediate customer SMS/email. Whether to add
   that separate receipt is an owner decision; no notifications are enabled here.

A customer query error is not an empty schedule or zero amount owed. Invoice balance
covers invoices only; payment at the visit can still be due. A return URL is not proof
of payment. Historical intake/entitlement changes require explicit owner decisions.
See RELEASE.md for final policy/provider/cutover gates and optional-feature boundaries.

## Google Calendar launch checks

**Hold Calendar activation.** Google sign-in and the appointment book can
operate separately from Calendar sync. A configured badge or a successful
appointment save cannot establish that Google received the correct change.

### Confirm the exact destination before any event test

1. Have the owner identify the intended calendar in Google Calendar → Settings and sharing → Integrate calendar. Compare its exact Calendar ID with Settings → Integrations → Google Calendar → Selected calendar. Do not infer it from a business contact address or the account used for site login. Stop on a mismatch or an ambiguous `primary`. Do not save another ID just to test it.
2. An administrator can choose **Check Calendar access** on the saved destination. This explicitly requests the [calendar ID](https://developers.google.com/workspace/calendar/api/v3/reference/calendars/get) and the [access role](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) only. The [partial response](https://developers.google.com/workspace/calendar/api/guides/performance) excludes event content. It makes no appointment, settings or Google changes.
3. Require an exact match and edit access. If the check fails or returns read-only, verify the intended calendar sharing and the configured service identity with the owner. Do not enter credentials or private calendar links into the ID field. Reload and recheck after any configuration change. A successful check establishes the app's reported permissions at that moment. It does not establish the human owner's identity, event delivery or invitation behavior.

### 1. Private content and invites

Use synthetic names, services and multiline notes in public booking and
owner Calendar → New Appointment. Inspect the mocked insert, update and
replacement requests and captured logs with automated messages off.

- **Pilot acceptance.** Require a dedicated private studio calendar with
  reviewed sharing, a generic `Busy` title, correct start and end times in
  America/Chicago and no attendees or invitations. No client name, service,
  notes, email or other client information in event fields, provider errors
  or logs. Check calendar popups and private block titles too. Named events
  require a separate owner decision. No permission to publish notes or
  invite clients is implied.
- **Current mock result — blocked.** Both paths sent the service and name
  in the summary, plus the raw notes in the description. Creation logged
  the identifying summary. Inserts omitted attendees and requested
  `sendUpdates: none`. An Account move also copied notes into the replacement.
  Turning off automatic messages alone cannot meet the privacy check.

### 2. Destination change and failure visibility

Use independent synthetic visits for each action. Create on A, verify one
event and its busy interval, then use Settings → Integrations → Google
Calendar → Save Calendar ID to select B in the fixture. Keep an unrelated
busy block on B. Try moving and cancelling from owner Calendar and again
from customer Account. Inspect the appointment and both calendars after
each action. Repeat with a rejected insert, a missing event and a timeout.

| Operation | Observed with the mock provider |
| --- | --- |
| Unchanged destination | An owner move updated the original event. A customer cancellation then removed it. |
| Owner move after switching | The patch used A’s event ID on B. The visit moved locally, A stayed busy, and reconciliation later logged the missing event and service. |
| Owner or customer cancellation after switching | Deletion on B missed A’s event. Both routes reported success. Reconciliation skipped the cancelled appointment. |
| Customer move after switching | Deletion on B failed, then insertion on B succeeded. Both blocks remained. Reconciliation looked only at B. A failed replacement instead cleared the stored ID and left A busy. |
| Provider failure | A rejected initial insert returned local success without an event ID. A timed-out patch left stale time. A subsequent lookup timeout logged a warning and skipped comparison. |

**Pass before enabling.** Require a safe refusal to switch while links are
unresolved or a verified association between each original calendar and
event ID. Preserve a single correct block after a move, none after cancellation
and every unrelated block. Verify the actual busy intervals and reload both
views. An uncertain result must surface to the owner separately from local
appointment status. Check both destinations before retrying. Never recreate,
delete by title, or replay a booking, charge, credit or notification to fix
calendar drift. The practice appointment remains authoritative.

**Evidence boundary.** [Eleven tests](server/calendarLaunch.test.ts) call the
draft routers, Calendar adapter and reconciliation with fake persistence,
availability, Google clients and committed transaction outcomes. They
characterize current hazards. Run `pnpm exec vitest run server/calendarLaunch.test.ts`.
Browser reload, actual busy intervals on both calendars, real access and
provider delivery remain unverified. [Schema](drizzle/schema.ts) and
[route inspection](server/routers.ts) show an appointment stores the event
ID alone. [The adapter](server/integrations/googleCalendar.ts) prefers a
service account, otherwise OAuth, and uses the current saved ID, server
default or primary. [Reconciliation](server/webhooks.ts) checks scheduled
and confirmed visits in the next seven days. With automation off, push and
SMS alerts are suppressed. A log entry does not establish owner awareness.

## Owner calendar timezone walkthrough

The owner calendar uses America/Chicago for day/month grouping, appointment/block
labels, date/time form fields and query boundaries, regardless of device timezone.
Dec 4 at 18:00 Central submits Dec 5 at 00:00Z; Jul 4 at 18:00 submits Jul 4 at 23:00Z.
Stored instants remain authoritative; this change does not rewrite existing records.

New nonexistent spring-forward times and ambiguous fall-back times are rejected
with an explicit message. Choose an unambiguous time for a new or changed booking.
Submitting an existing appointment's unchanged date/time preserves its original
occurrence, seconds, and end instant, including the second repeated hour. Moving to
a different unambiguous time keeps the existing duration logic and server conflict
checks. No new cancellation, payment or availability policy is implied.

Weekly blocks retain Central start time and elapsed duration. Their existing UTC
compatibility behavior is now independent of server timezone: later occurrences in
a spring gap move forward; ambiguous fall starts use the earlier occurrence. The
saved first block always keeps its exact original instant. The block form discloses
this behavior. Overnight tails appear on every overlapping Central day, including
the final recurrence crossing its cutoff. This does not create historical rewrites.

Synthetic verification entry points: owner Calendar → New Appointment, Reschedule
and Block Time, exercised from UTC and America/Chicago browser contexts. The
`pnpm test:blocks:transactions` command tests real local MySQL selection/expansion
with new synthetic databases only; no external providers. Production/provider
calendar equivalence remains part of the separately authorized activation gate.

## Owner walkthrough: existing appointments at the switch

If the practice still uses GlossGenius, test an appointment CSV as a possible
schedule cross-check, not an automatic import. The [report overview](https://glossgenius.com/blog/small-business-reports)
describes upcoming visits; the [export instructions](https://glossgenius.elevio.help/en/articles/111-how-to-view-past-or-canceled-appointments)
document the CSV workflow for past and canceled visits. Future date selection,
coverage, and columns still need owner-side verification. Skip this route if
GlossGenius is no longer the active calendar.

1. With owner approval, have the owner use **Insights → Reports → Appointments**
   in the web dashboard, set a custom range through the farthest known booked
   day, then select **Email Report**. Keep any live CSV in approved owner-controlled
   storage. Record the range, generation time, and report timezone; never put
   customer rows, email addresses, or appointment details into Git or test logs.
2. Compare a known future appointment, a known moved or canceled occurrence,
   and the farthest booked date with the owner calendar. Compare counts by
   Central date and status using the calendar's actual booking scope. Check
   service, start time, and duration on discrepancies. Use booking ID if
   supplied. Never match ambiguous rows automatically or interpret an absent
   row as a cancellation. If the report does not preserve the original time of
   a moved appointment, use the owner's existing reschedule notice for that
   comparison, if available.
3. If the sample and horizon reconcile, refresh the same range immediately
   before the approved switch and compare new, moved, and canceled appointments
   against the owner calendar. If future dates or statuses are missing or the
   range stops early, use the owner calendar and any separately authorized
   calendar feed, with the uncovered dates and exceptions checked manually.
   Do not treat the report or feed as proof of blocked time, prepaid deposits,
   credits, or sent reminders.

Ask the owner to confirm what carries over, who checks blocked time and
exceptions, and which system sends reminders for existing visits. Keep payment
and credit reconciliation in their separate checks. No report, live calendar,
message, customer record, or settings were accessed for this preparation.

### Conditional walkthrough: rebooking texts during the switch

Rebooking invitations are separate from reminders for confirmed visits.
Keep the candidate's optional rebooking texts off during schedule overlap,
and designate one sender for reminders on already-booked visits.

- Rehearse with one synthetic, SMS-opted-in returning client whose last visit
  was 50 days ago and whose next confirmed visit exists only in GlossGenius.
  Expect no candidate rebooking text with the feature off. In the test only,
  enable the feature after the future appointment is present in the candidate;
  expect no rebooking text then either. Include a no-consent control. The
  mocked worker only sees the candidate's bookings and can target the
  legacy-only fixture if enabled; no live messages were tested.
- If the practice uses [GlossGenius rebooking texts](https://glossgenius.elevio.help/en/articles/114-the-rebooking-notification),
  confirm what happens to one previously scheduled text when legacy online
  booking or rebooking is disabled, and whether a new-site booking suppresses
  it. Do not assume either behavior or disable confirmed-visit reminders
  as a workaround. Use an approved nonproduction check or leave it open.
- Complete authorized record retrieval and calendar reconciliation before
  any subscription pause decision. [GlossGenius pause](https://glossgenius.elevio.help/en/articles/63-pause-or-freeze-my-account-temporarily)
  removes owner access, and signing back in resumes billing. It is not a
  read-only archive.

### Conditional walkthrough: old calendar copy after a move

Use only if the practice already mirrors GlossGenius appointments and plans
to enable the candidate's optional Google Calendar integration. Name the
calendar that governs availability and receives writes, and which calendar is
only a comparison view. The adapter reads and writes the same resolved
calendar ID. Do not configure it against a mirror just to compare schedules.

- In a synthetic rehearsal, move a transferred 10:00–11:00 visit to
  12:00–13:00 Central, with a separate busy block at 10:30–11:30. After the
  system that owns the visit completes the move, verify one booking at the
  new time, the old 10:00–10:30 portion clears, and the independent block
  remains. Check raw busy intervals before service duration and buffers.
- If the old time remains busy, check the governing calendar and exact event
  IDs. The adapter skips only its known event ID; a differently identified
  copy still counts as busy. Without an event ID, aggregate free/busy cannot
  distinguish the visit from the independent block. Do not suppress a block
  based on the title or overlapping times.

Mocked adapter checks establish this distinction, not what happens in the
practice's calendar or whether the practice has either integration enabled.

### Conditional walkthrough: returning-client Account access

If existing appointments are being transferred, use the chosen transfer
method with synthetic records and verify the client view as well as the
owner calendar. A first-time sign-in without a linked client ID uses the
sign-in email to find the client record (`ensureUserClientLink` in
`server/db.ts`). Without a match, Account can look empty even if the appointment
is on the owner calendar.

1. Sign in with the email recorded on a synthetic returning client's
   transferred record. Confirm the expected appointment and any eligible
   credit included in the transfer appear in Account and match the owner view.
2. Repeat with a phone-only record or a different sign-in email. Verify that
   the client can reach the practice's agreed contact and identity-check path
   without having to book again. Do not link on an unverified claim, disclose
   another account's details, or assume an empty Account means no booking
   exists. Record any missing recovery path as unresolved before directing
   these clients to self-service.

### Conditional walkthrough: an existing appointment's old confirmation

Run only if GlossGenius still manages upcoming visits. GlossGenius documents a
[Manage My Appointment link in confirmations and reminders](https://glossgenius.elevio.help/en/articles/794-how-to-hide-your-business-details-name-hours-location-etc)
and an [online cancellation setting that also controls rescheduling](https://glossgenius.elevio.help/en/articles/588-allow-clients-to-cancel-their-appointment-online).
A closed public booking page does not establish what an already-issued
appointment link will do. Verify that separately; do not assume either result.

1. Before the simulated switch, prepare two synthetic future appointments
   outside the configured change cutoff, one for a move and one for a cancel.
   Capture the link behavior from their original confirmations. Repeat from
   those same confirmations after the simulated switch, separate from testing
   public service links. Use an approved nonproduction setup only. If the
   legacy link cannot be exercised safely, leave that result unverified.
2. The owner names the system that owns edits for these visits. If legacy owns
   them, confirm the move and cancel are reflected in the calendar the practice
   works from and that the planned reminder reflects the new time or is
   suppressed. If the candidate owns them, verify the old link cannot silently
   edit a parallel record and that a client can find the agreed self-service
   route or practice contact if the old link is closed.
3. Record the old link's behavior, both appointment states, the owner view,
   the contact fallback, and the simulated reminder outcome. A stale or
   conflicting state, wrong reminder, or missing fallback is unresolved
   before cutover. Do not put actual appointment links or client details in
   Git or emit real reminders during this rehearsal.

### Conditional walkthrough: legacy prepaid session already promised

Run this synthetic case only if the owner confirms legacy prepaid packages need
to be honored. [GlossGenius describes redemption at checkout](https://glossgenius.com/blog/how-to-use-glossgenius-packages);
this candidate consumes a session when a package-linked appointment is created
(`attemptCreateAppointmentChecked` in `server/db.ts`). An appointment CSV does
not establish whether a session was promised or already debited.

| Synthetic five-session purchase | Source ledger before handoff | Expected after accounting for the covered future visit |
| --- | --- | --- |
| Three redeemed; owner has promised one session to an upcoming visit | Two credits remain, one already committed | One credit available for a new eligible booking; the covered visit is settled once. |
| The same visit has already been debited | Four redeemed, one credit remains | Still one available; transferring the visit must not cause another debit. |

For each case, identify the purchase and covered appointment, eligible service,
expiry, and whether the credit was reserved or debited. The owner names the
system responsible for the single debit and decides what happens if the visit
moves or is canceled. If the legacy system settles it, record the commitment
until settled. If the candidate settles it, first demonstrate on synthetic data
that the approved transfer method preserves the linkage without double debit.
Don't send an already-debited visit through ordinary package booking without
such evidence. Leave unclear, refunded, or disputed balances for owner review.
Do not infer any entitlement from the payment or reminder workflow. No live
balances were accessed and no credit or migration policy changed.

### Conditional walkthrough: legacy client membership renewal

If the practice still uses GlossGenius, ask whether any client memberships
are set to renew. The owner can check **Catalog → Memberships → Purchased**
and the individual Memberships view for remaining items and renewal status
([GlossGenius guide](https://glossgenius.elevio.help/en/articles/1150-how-to-access-and-manage-client-membership-subscriptions)).
If none renew, mark this rehearsal inapplicable; that does not clear the
separate check for already-paid credits. The candidate Account view can
display membership credits, but its package checkout is one-time. Neither
demonstrates that recurring billing transferred.

Use a synthetic member with two prepaid visits and the next renewal due one
day after the simulated switch. Record who honors the two paid visits and,
separately, the approved billing owner, amount and renewal date. If continuing
renewal, verify one renewal event from the designated system and none from the
other. If discontinuing, verify zero future renewal events and that the paid
visits remain available on the agreed terms. Confirm actual provider behavior
before closing any account; do not infer it from removing a booking link or
showing a credit balance. Use mocked billing in rehearsal. This check does not
authorize actual charges, subscription changes, or client contact.

## Cancellation messaging walkthrough (2026-11-24)

Use synthetic appointments and mocked providers only. This verifies wording, not
policy approval or real money movement:

- Unpaid pay-at-visit or unpaid package visit, 30h away: confirmation must not claim
  that money was retained. Owner notification says no separate paid deposit recorded.
- Paid card deposit, 30h away: the current code does not attempt an automatic refund.
  Describe the current 48h automatic card-refund cutoff without inventing a new fee.
- Paid card deposit, 60h away: confirmation describes a possible refund attempt,
  never a guaranteed refund. Only the successful server result says the card refund
  request was accepted; it does not claim the bank has posted the money.
- Failed refund or missing payment reference: cancellation can still succeed, but
  the Account result says the automatic refund is unconfirmed and links to /contact.
  Owner should reconcile provider evidence before any manual refund or repeat charge.
- Package return/counters remain handled by the existing cancellation transaction;
  these copy changes do not alter credits, cutoff calculations or payment actions.

### Calendar correction: accidental no-show (open acceptance)

Use a frozen clock, a disposable appointment and mocked providers. The current
draft can mark a future appointment as a no-show. In a predicate replay,
marking it, correcting its status, and marking it again counted the same
appointment twice. No browser, database, or live-client incident was verified.

- Before the visit starts, verify both Calendar and the update path reject
  marking the appointment as a no-show. After start, record one no-show;
  retrying the same action must not add another count.
- Correct that appointment to Completed with an auditable status change.
  Reverse only that appointment's contribution; a later valid no-show counts
  once. Test a subsequent late cancellation against the reconciled count.
  Preserve unrelated history and do not blindly clear a manual review flag.
- Repeat with a package-linked visit. Check that the correction doesn't
  deduct or return an extra session or cause a charge, refund, or notification.
  This is a correction check, not a change to cancellation policy.

### Conditional Stripe walkthrough: late or repeated completion

Run before enabling card checkout, using synthetic events, a disposable database
and mocked provider calls and notifications. Stripe documents
[repeated and out-of-order delivery](https://docs.stripe.com/webhooks#event-delivery-behaviors).
The pinned handler skips already-paid rows but not refunded rows. A controlled
handler check found that a late completion can mark a cancelled/refunded visit
paid locally and repeat the ordinary owner notice. It did not reopen the visit,
charge again, or reverse a provider refund.

1. Confirm an ordinary initial completion records payment and emits its expected
   owner effect once, including on repeat delivery.
2. Record an accepted refund, then redeliver completion for the same payment.
   Verify the visit stays cancelled/refunded and no ordinary paid notice or
   confirmation repeats.
3. For a separate cancelled visit with no prior payment or refund, deliver its
   first successful payment. Verify it remains cancelled and reaches owner
   reconciliation once, rather than being silently dropped or confirmed. Do not
   send an automatic refund as part of this rehearsal.

Compare stored appointment and deposit states, payment identity, receipts, and
notification effects. The signed-webhook/database cases are pending. This does
not change the refund cutoff, authorize provider traffic, or block review of
the non-card booking flow.

### Owner decisions: notice, account history, and refunds

General Account/seed copy refers to 24 hours. In the current implementation,
self-service cancellation at less than 48 elapsed hours both counts as late and
skips the automatic card refund. The late counter applies whether or not money
was collected. At exactly 48 elapsed hours the cancellation is not late.

For a mock walkthrough, use separate synthetic client records, each starting
with one late cancellation and one no-show. Use a frozen clock for the exact
boundary and a mock refund provider. The cases below describe expected current
behavior from source review, not a new end-to-end result:

| Who cancels and when | Cancellation history | Automatic card refund |
| --- | --- | --- |
| Client, paid card, 30 hours before | Total rises by one; late rises to two; combined three strikes set the client flag | No attempt |
| Client, unpaid, 30 hours before | Same count and flag; no assumption that money was retained | No deposit to refund |
| Owner in Calendar, paid card, 30 hours before | No change to the client's cancellation counters | No attempt from the owner's Cancel action |
| Client, paid card and valid mock payment reference, exactly 48 hours before | Total rises by one; late count remains one and no new flag is set | Attempt eligible; distinguish the response from settlement |

Check any applicable package session separately: each successful cancellation
should return it once. Do not infer the downstream behavior of the flag or
move real money from this walkthrough.

Record each answer before aligning wording or changing runtime behavior:

1. What notice is expected for a client cancellation, and when does it count
   toward the client flag, including unpaid visits?
2. When should an eligible paid card deposit get an automatic refund attempt?
   This does not have to be the same cutoff as the late strike.
3. Who reviews payment when the practice cancels or an automatic refund is
   unconfirmed, and how should the client be told the result?
4. Who verifies legacy visits that remain scheduled/confirmed, and what evidence
   is required before an owner marks them complete? No elapsed-time or imported
   history assumption is used to backfill completion in this release.

If the owner changes a rule, verify just before, at, and just after each approved
boundary in the mock customer flow, including paid/unpaid and package cases.
Verify the owner action remains distinct unless the owner changes it explicitly.
No payment, counter or policy rule is changed in this documentation checkpoint.

## Local backup/restore rehearsal

`pnpm test:restore` creates two new synthetic databases on the loopback-only MySQL
container (default yessenia-pmo-mysql on 127.0.0.1:3307). It uses that container’s
mysqldump with a single-transaction snapshot, routines/triggers/events, then restores
only into its newly created empty target. It compares every table's rows and journal,
reruns migrations without changes, and checks package balance and intake links.
No existing database is dropped or restored over. The private SQL artifact is retained
under /tmp with mode 0600 and a reported SHA-256; it contains synthetic fixtures only
and is never committed. Run with Node22 and the pinned pnpm runtime.

This verifies the mechanics on the candidate schema, not production data fidelity.
An authorized real backup/restore plus legacy mapping remains a cutover gate.

## Gmail activation and recovery boundary

The application requires effective admin access and session-bound single-use state
for OAuth. Configure a trusted PUBLIC_BASE_URL (or the existing Railway domain) before
an authorized connection; query parameters and Host headers cannot select callbacks.
Existing broad Google scopes are unchanged. Connected mailbox identity is separate
from business contact email. This work did not configure grants, credentials or accounts.

Authenticated push requires GMAIL_PUBSUB_AUDIENCE, GMAIL_PUBSUB_SERVICE_ACCOUNT and
GMAIL_PUBSUB_SUBSCRIPTION matching the authorized Google subscription. These are code
configuration prerequisites, not values populated by this task. Invalid/missing auth
fails closed even outside production; verified notifications only wake a sync from
its committed cursor. Never put notification historyId into that cursor.

New connections and expired cursors require an approved initial/history resync scope.
No automatic old-mail import or cursor reset is performed. recordGmailWatch persists a
verified response and preserves the cursor on renewal; an explicit approved baseline
fences in-flight fetches. Actual initial/full sync and watch setup/renewal wiring remain
release gates. Google requires full sync when history expires; scope must be reviewed.

Inbox rows commit with cursor advancement. Processing failures/interruption become
uncertain and are surfaced in Settings; reconcile before retrying because downstream
AI/messages may already have acted. Disconnect/reconnect fences stale database writes,
but cannot atomically cancel an external call already in flight. The future live
provider recovery migration must handle that boundary. Do not blindly reset receipts.

Local regression: pnpm test:gmail:transactions (fresh synthetic database; no providers).
Official references: [Google push authentication](https://cloud.google.com/pubsub/docs/authenticate-push-subscriptions),
[Gmail synchronization](https://developers.google.com/workspace/gmail/api/guides/sync),
[history pagination](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list).

## Recovery queue boundary

Migration 0021 records future appointment changes atomically in appointment_outbox.
Application records are executionMode=record_only and state=held. Existing inline
provider effects still run under their existing settings; no recovery worker is wired
into startup or the scheduler. Held rows do not prove delivery and must never be
promoted or replayed automatically: legacy inline calls may already have delivered.
Refund records are review-only and the new worker refuses to execute them.

`pnpm test:outbox:transactions` creates a fresh localhost-only synthetic database and
explicit mock fixtures. The worker accepts injected mock adapters, checks the actual
mysql2 host, rejects production, and has no live integration imports. It records mock
receipts in its own table; it does not mark customer notification logs sent.

Uncertain means the provider may have accepted an operation. Preserve the durable
identity and receipt; reconcile before taking further action. Do not clear the state
or reset attempts to force a resend/refund. A future live migration requires separate
per-channel preparation, idempotency and stale-revision handling, plus authorization
for provider checks. It must not reuse record-only historical rows as pending jobs.
See TODO.md for tested recovery scenarios and remaining acceptance gates.

Plain-language operations guide. Written so anyone (Yessenia or a stand-in)
can keep the system healthy without the developer. Commands are one per line —
copy and paste them exactly, in order.

The app runs on **Railway** (one web service + one MySQL database). The AI
texting agent, booking site, shop, and dashboard are all the same service.

---

## 1. Emergency: STOP the AI from texting clients

Use Paused to stop automatic conversation replies. This does not stop
appointment notifications, campaigns, manual sends or owner alerts.

**A. From the dashboard (normal way)**
1. Log in at the website → **Settings** → **AI** tab.
2. Under **Agent Mode**, pick **Paused** (the red option).
3. Click **Save AI Settings**.
4. Result: incoming conversations are logged and routed to Yessenia without
   an automatic client reply. Owner alerts are attempted through configured
   channels; phone delivery is not guaranteed.

**B. If the dashboard is unreachable (environment override)**
1. Open the Railway project → the app service → **Variables**.
2. Add a variable: name `AGENT_MODE_OVERRIDE`, value `paused`
   (exact spelling — `AGENT_MODE` alone does nothing).
3. Railway redeploys automatically; this beats whatever is saved in Settings.
   Remove the variable later to return to normal.

**C. Nuclear option: stop the whole app**
1. Railway → the app service → **Settings** → **Remove deployment**
   (or scale replicas to 0).
2. This stops the app and its new send attempts. It does not retract messages
   already accepted or queued by a provider.

For **one person**, **Clients** → **Human only** stops automatic conversation
replies; it does not stop appointment notifications or manual sends. **Blocked**
suppresses the SMS paths described in §6, but is not an all-contact switch.
Do not rely on **Review everything**: the current action resolver still allows
automatic replies in that mode. Use **Paused** for the emergency stop.

## 2. Restart the app

Check the pinned source and startup command first. The public setup release
`13550f2` returns an empty 200 on health and never runs migrations. The
following describes the full application only. Do not restart an older
launcher to attempt recovery.

1. Railway → the app service → **Deployments** tab.
2. Open the ⋮ menu on the latest deployment → **Restart**.
3. Wait about a minute, then visit `https://<your-domain>/api/health` and
   confirm it shows `{"status":"ok"}`.

Committed migrations run before the proposed Railway server start. If they fail,
stop and inspect an isolated restored copy; do not force schema changes.

## 3. Find the logs

1. Railway → the app service → **Logs** tab (live tail).
2. Useful search words: `[Twilio]` (texting), `[Stripe]` (payments),
   `[Calendar]` (Google Calendar sync), `[Reminders]` (scheduler),
   `[Auth]` (logins), or just `error`.
3. If Sentry is connected (the `SENTRY_DSN` variable is set), errors also
   appear at sentry.io under this project — that view is easier to search
   and groups repeated errors together.

## 4. Manage environment variables (secrets and settings)

1. Railway → the app service → **Variables** tab.
2. Add, edit, or remove a value, then click the check mark.
3. The app redeploys automatically after any variable change.
4. `.env.example` in the repo lists every variable the app reads and what
   each one does — use it as the reference when adding something new.
5. Never paste a real secret into a chat, a commit, or a support ticket.

## 5. Restore the database from a backup

Follow [the private recovery runbook](docs/PRIVATE_RECOVERY.md). A recovery
test must leave the source untouched. Restore to a new isolated target
only after authorization. Verify the journal, row preservation and ownership
before any cutover. A green health check cannot validate restored balances.
If the replacement has accepted writes, freeze and reconcile before rollback.

## 6. Common situations

**A client says they never got a confirmation text or email.**
- Dashboard → **Clients** → open the client → check their phone/email are
  correct and their selected contact channel includes the expected channel.
  For SMS, also check **Blocked** status and whether they opted out; for email,
  those SMS controls do not explain suppression of appointment messages.
- Check the client's message thread / notification history for a "failed"
  delivery status.
- Check logs (§3) for `[Twilio]` or `[Resend]` errors around that time.

**Two people got booked into the same slot.**
- This should not happen — the booking system locks the slot inside a
  database transaction before confirming. If it ever does, screenshot both
  appointments and the times, then contact the developer; this is a bug to
  fix at the code level, not something to work around.

**The AI sent something wrong or embarrassing.**
1. Pause the agent immediately (§1A or §1B).
2. Dashboard → **Analytics** → look for the audit log entry for that message
   (shows exactly what the client sent, what the AI decided, and why).
3. Message the client to correct it if needed.
4. Keep **Paused** until the issue is resolved. **Review everything** does not
   currently enforce review before sending (§1).

**A client wants messages stopped.**

These controls have different scopes; none is a universal email unsubscribe:

| Control | What the application enforces |
| --- | --- |
| Incoming **STOP**, **STOPALL**, **UNSUBSCRIBE** or **QUIT** | When received by the app webhook, marks the client Blocked, records SMS opt-out and clears SMS consent. |
| Customer **Account → Appointment texts** off | Records SMS opt-out and clears SMS and marketing consent. Email and client status stay unchanged. |
| Customer **Account → Marketing texts** off | Clears phone-specific promotional permission only. Changing the number, switching to email only, blocking, or opting out of SMS also clears it. START does not restore marketing permission. |
| Owner **Clients → Blocked** | Suppresses guarded SMS paths and campaign email. Does not suppress all email. |

The shared SMS guard checks Blocked status and the recorded SMS opt-out. It is
used for manual conversation SMS, automatic conversation SMS, appointment
confirmation/change/reminder SMS and linked-client waitlist SMS. Campaign and
rebooking SMS additionally require affirmative SMS consent; the other guarded
paths do not all require that separate consent flag. Selected contact channel
is also checked for appointment and campaign messages. Promotional campaign
texts require a separate affirmative marketing choice for the current phone.
Review campaign results as provider acceptance counts. A stopped or uncertain
send needs reconciliation before a new campaign. Forwarding explicitly copies
the selected incoming SMS to the configured owner phone. Confirm that recipient
and content are appropriate before forwarding any text.

**Known exceptions:** integration test-send tools bypass the client guard;
waitlist SMS without a resolved linked client has no client guard. Manual
conversation email, automatic conversation email, appointment email, waitlist
email and sign-in email do not enforce these SMS/Blocked controls. Human only
or Paused stops automatic conversation replies, including email, but does not
stop those other email paths. For an email/all-contact request, stop manual
outreach and escalate to the developer to address remaining automated paths;
do not promise complete suppression from these switches alone.

Turning Appointment texts back on clears the app's SMS opt-out, but does not
clear Blocked status or Twilio's independent opt-out state. The app's incoming
START/UNSTOP handler clears Blocked status and restores SMS consent when that
message reaches the webhook. Provider settings and delivery still need checking.

**CANCEL is not a reliable appointment-cancellation instruction.** Twilio
includes CANCEL among its default long-code opt-out keywords. The app excludes
CANCEL from its own opt-out list, but that does not override Twilio. Production
number/Messaging Service settings have not been verified. Direct customers to
**Account** to cancel a booking or to contact Yessenia for help; do not equate
an SMS opt-out with a cancelled appointment. See
[Twilio's official opt-out documentation](https://www.twilio.com/docs/messaging/tutorials/advanced-opt-out).

Implementation references: `server/db.ts` (`canSendSmsTo`),
`server/routers.ts` (manual replies, integration tests and Account preferences), `server/webhooks.ts` (incoming keywords and appointment
messages), `server/aiAgent.ts` (`resolveAction`), `server/campaigns.ts`,
`server/waitlist.ts` and `server/_core/magicLink.ts`. This is a code-path review,
not verification of live provider configuration or delivery.

## 7. Who to call

- Hosting / deployment issues → Railway support (railway.app) or the
  developer.
- Payment issues (charges, refunds, disputes) → Stripe dashboard first
  (stripe.com/dashboard), then the developer if something looks wrong in
  the app itself.
- Texting/SMS delivery issues → Twilio console (twilio.com/console), then
  the developer.
- Anything else → the developer.


## Customer Central calendar walkthrough (2026-11-27)

Use synthetic customer API fixtures with a fixed clock and blocked external requests.
`e2e/17-customer-timezone.spec.ts` covers the ordinary /book and /account entry points
in Asia/Tokyo and America/Chicago browser contexts. At 2026-12-31T16:00Z (December 31
10AM Central, January 1 in Tokyo), booking opens December and December 31 remains
queryable. The Account date minimum is December 31, and a later Central December 31
session says Today. Booking submits the offered December 31 22:00Z slot unchanged;
reschedule retains the original expected timestamp, including seconds/milliseconds.

Tomorrow refers to the next Central calendar day, whether less than 24 elapsed
hours away or more than 24 across the fall DST transition. At true Central midnight,
the current date/month advance and yesterday becomes unavailable. Annual Account
session totals use the Central year for both the present date and appointment dates.
Server-provided upcoming ordering and slot eligibility remain authoritative; these
UI corrections do not change business hours or cancellation/refund elapsed cutoffs.

The browser fixture preserves native Date subclass construction and checks TZDate
wall fields/instant identity before assertions. It mocks auth and all API responses;
this is not proof of live sign-in, database persistence, provider delivery or a
continuously open tab refreshing at midnight. Reload or navigate to observe a new
calendar day. No real customer data or provider action is involved.


## Customer annual completion summary

Account's header reads a server-side aggregate for the signed-in client's full
America/Chicago calendar year: appointment start >= January 1 midnight and < next
January 1 midnight. Only stored `completed` status counts. Calendar → Mark Complete
is the explicit owner action; completed and paid remain separate. The recent other
appointments list stays capped at20 and upcoming ordering remains unchanged.

Labels say visits marked complete and scheduled hours for those visits. Duration
comes from scheduled `durationMinutes`, not measured attendance. Upcoming confirmed
visits, cancelled/no-show visits and legacy scheduled/confirmed visits are excluded,
even when their scheduled time has passed. A future-dated record explicitly marked
complete is counted by its recorded status/year; the aggregate does not certify the
owner's entry. No records are rewritten. The previous favorite-service label was
removed because it also inferred a full-year result from the capped list.

Historical unmarked visits remain an owner evidence/policy decision in the existing
walkthrough above. Missing/failed summary data is unavailable, never inferred as zero
from a capped or empty list. The API returns three scalar summary fields, not more
appointment records. Run `pnpm test:account:summary` against a loopback-only disposable MySQL service
(default127.0.0.1:3307). It creates and retains a new synthetic database. Verify
24synthetic one-hour completed visits despite20recent
rows, excluded statuses, other-client isolation, both Central-year boundaries and
an upcoming-only account. Real attendance verification, provider activation and
production data checks remain outside this local release exercise.


## Reminder date copy rehearsal (2026-11-28)

Appointment reminders use the stored appointment's America/Chicago weekday/date
and time in SMS, email subject, plain text and HTML. They do not assume tomorrow:
the existing scheduler catches unsent appointments 1–26 hours away, including same-day.
The quiet-hours window, opt-out/channel gates, statuses, marker/retry semantics,
Zelle/payment text, cancellation policy and SMS Account/Contact links are unchanged.

`pnpm exec vitest run server/reminderDate.test.ts` exercises the real
sendPendingReminders worker with a fixed clock, fake DB and mocked providers.
November 30, 2026 at 16:00 UTC and November 29 at 21:00 UTC both describe the November 30
20:00 UTC appointment as Monday, November 30 at 2:00 PM Central. An appointment at
December 1 00:00 UTC remains Monday, November 30 at 6:00 PM. Tests inspect all four
outbound surfaces, recipients, selected channels, markers and repeat passes, plus
quiet hours, SMS suppression, provider failures and Gmail fallback. No live sender,
email-client rendering, delivery, real database or scheduler deployment is exercised.


## Reminder reschedule race rehearsal

Reminder success uses an atomic comparison against the observed appointment ID,
client, start/end instants and effects revision, excluding cancelled/no-show rows
and requiring an unset marker. A reschedule clears the marker and advances the
existing revision, so an old send cannot mark the moved slot, including A→B→A.
Before each channel the worker rechecks the observed schedule/revision. This check
allows a marker already set by SMS so ordinary same-pass email still runs.

A provider may already have accepted an old-slot message while a reschedule occurs.
The notification history records the body actually accepted; the message is not
recalled. The moved slot stays unmarked and can receive its own reminder. A move
after revalidation but before provider acceptance can still send stale content;
the atomic success write protects the new slot's marker. This is not a distributed
send claim or a guarantee against duplicate delivery by concurrent workers.

Use synthetic fixtures and deferred mock providers only. Existing timing window,
quiet hours, channel/opt-out rules, once-marked skip, failed-send retry and payment/
policy text remain unchanged. No new schema change or historical backfill is introduced.

Re-run `pnpm test:reminders:transactions` against loopback-only MySQL (default
127.0.0.1:3307); it creates and retains a new synthetic database. Worker race tests
are in `server/reminderRace.test.ts` with fake DB and deferred mock providers.


## Contact receipt uncertainty — reviewer note (2026-11-28)

Contact success confirms receipt of the inquiry only. It promises neither response
time nor appointment cancellation/change. The form links the existing /privacy
notice without a blanket no-sharing claim; that policy/provider disclosure is not
rewritten or newly verified by this copy correction.

Source review: contact.submit awaits ingestAndProcess, which inserts the inbound
message before appending the rolling thread, updating processing state and running
later processing/notifications. The insert can succeed and a later await can throw;
a transport error can also hide a successful response. There is no submission
idempotency key here, so repeating the form may create duplicate inquiries. Error
copy therefore says receipt could not be confirmed, retains the current form entries,
and points to configured direct phone/email routes rather than urging blind retries.
When direct details are absent, the page does not invent a contact address.

This task does not change inbox persistence, processing, provider behavior, consent,
policies or live delivery. Retained entries are component state, not a promise of
persistence after reload. Owner review/reconciliation remains required before
assuming an inquiry is absent or an appointment has been cancelled. Backend partial
persistence is a source-level finding; browser tests emulate uncertain outcomes with
synthetic records and mocked requests, not a production database or provider.


## Login recovery navigation (2026-11-28)

A signed-out Account visitor reaches Login. Login now offers an accessible Contact
the practice link to /contact and asks customers to use the email used when booking.
The Contact link stays available when the existing sign-in-email request returns
unavailable; it does not send an inquiry or bypass authentication.

The existing magic callback redirects missing, unknown, used or expired tokens to
/login?error=link_expired. Only that existing signal gets specific invalid/expired
link recovery copy; other auth errors retain generic wording. This is presentation
only, not a token/session/protocol change or account-existence disclosure. Existing
provider activation and privacy/cancellation policies remain outside this change.

Browser checks use Account → Login → mocked unavailable sign-in email → actual
Contact click/tap on desktop and narrow viewports. No real links, Contact forms or
provider messages are sent. Callback tests use synthetic invalid token records.
Live authentication, delivery, real mailbox links and provider availability remain
unverified; these checks establish navigation and existing-signal handling only.


## Account move visibility verification (2026-11-28)

The Account reschedule mutation returns only success, then the page invalidates
its appointments query. Read the new date/time from the refreshed authoritative
appointment list; do not treat the requested slot as committed on failure. The
existing generic success toast is not a delivery receipt. Repeated identical
request IDs use the existing persisted reschedule receipt while the appointment
still matches it, rather than creating another move or notifying again. The
refreshed/reloaded card already shows the new slot correctly; this checkpoint
adds verification and documentation, with no runtime/UI or notification changes.

Desktop/narrow browser tests use stateful intercepted APIs, a synthetic appointment
and actual Account form submission, then refetch/reload. Those mocks verify the
UI response contract and presentation, not database persistence. Independent local
MySQL tests exercise the real signed-in route and subsequent Account reads against
a newly created synthetic database, with providers unconfigured and outbound calls
blocked. No live identity, Calendar invitation, SMS/email delivery, production data
or deployed scheduler is verified. Existing owner/policy/provider gates remain open.

Evidence: four Account browser cases pass (UTC desktop1440/Tokyo touch390), moving
Dec4 6PM Central to Dec7 3PM Central, plus failure controls. Three real-router/MySQL
groups pass, including three identical retries preserving one receipt/revision
increment/local owner notification. A local notification row is not proof of
provider delivery: providers were unconfigured and fetch attempts were zero.
Run `pnpm test:account:reschedule` for the localhost-only disposable database test;
run `pnpm exec playwright test e2e/21-account-move.spec.ts` on the local QA stack.
See TODO.md for this rehearsal's isolated Vite/mock setup and remaining limits.

## Waitlist submission acceptance (2026-11-28)

For the owner Waitlist → Notify action, distinguish provider acceptance from
confirmed delivery. A row should become `notified` only when at least one eligible
SMS/email adapter returns success; two accepted channels count as one person.
With no acceptance, it stays waiting for a later opening. Existing channel guards,
date/any-date eligibility, oldest-first ordering and the 15-entry cap remain.
Previously notified rows are not replayed or repaired: historical rows may predate
these acceptance checks, and the status alone is not proof of delivery.

Historical acceptance gaps at f792b57 (closed by the follow-up below):
- The offered `/book?date=` link does not preselect the booking date: BookingPage
  initializes selectedDate empty and does not consume that query parameter.
- The helper receives only a start time and matches a Central date/any-date entry;
  it does not verify the freed slot fits the requested service duration. Actual
  booking availability/conflict checks remain authoritative; this offer does not
  reserve or guarantee a suitable appointment.

This bounded correction does not add durable delivery tracking, concurrent-send
claims, retry/backoff or reconciliation after a provider accepts but the status
write fails. No activation, policy, cancellation or provider configuration changes.
Synthetic verification cannot establish real provider acceptance or delivery.

Validation: five baseline failures reproduced with the actual helper/owner router;
14 focused cases now pass using synthetic adapters and stateful DB mocks. Two
owner browser cases pass (desktop/touch): zero acceptance retains waiting, a later
accepted attempt updates one row, correct acceptance toast and reloaded status.
Browser APIs are mocked separately; these are not real database/provider tests.
Full suite: 306 tests pass; typecheck/build pass. See TODO.md for restart commands.


## Waitlist date and duration acceptance follow-up (2026-11-28)

Cancellation alerts now use the same availability service as public booking, with
strict configured-calendar verification and each waitlist row's total duration
(the public waitlist form includes selected enhancements). Only the actual freed
start qualifies. The owner Notify-by-date action instead looks for any available
start on the selected Central date; its old synthetic UTC-noon instant is no longer
used as a target. No fit or unconfirmed availability leaves the row waiting, as
does failure to get acceptance from an eligible provider. No slot is reserved;
competition after an offer remains subject to the final transactional booking check.

The /book?date= hint selects only a valid, nonpast, enabled Central calendar day
and month after hours load. It never selects a service or slot or submits booking.
Malformed/nonexistent civil dates and out-of-format years are ignored. There is no
existing future booking horizon in the page; this patch does not invent one.
Referral and package URL context remain separate. The customer can change the day.

Verification:22 focused tests and314 total unit/API tests pass; four disposable
MySQL groups exercise actual availability/helper/owner route at a fixed clock.
Requested Jan4 fixture offers only30 at15:00, not45/60/90 (45 includes enhancement).
Exact-start versus manualdate, later occupation, disabled day and no replay pass.
Two mock email acceptances, zero fetch attempts. Configured-calendar failures use
the actual availability service with synthetic calendar adapter responses; no live
calendar credentials.28 browser cases pass (12 date-link +16 existing timezone),
including Tokyo/Chicago/UTC, ref/pkg preservation and a mocked competing booking
error with no false success. Typecheck/build pass. The browser mock contract and
real SQL tests are separate; stored enhancement totals were tested, not a new
waitlist-join enhancement UI flow. See TODO.md for reproducible commands.

Provider delivery, live calendars, production and
historical notified-row treatment remain outside this synthetic rehearsal. Existing
release/owner activation gates remain open. No retries, reservation, historical
replay, provider activation or policy changes are introduced.


## Conservative waitlist close-out (2026-11-28)

New waitlist requests may record nullable selectionKey metadata derived on the
server from the resolved menu service/variant and enhancement multiset. There are
no stable menu IDs in current storage: the versioned key includes exact resolved
names and durations, not price or a fuzzy label/duration comparison. Duplicate
selected menu names, unresolved/custom requests, delimiter-bearing menu names
that make parsing ambiguous, extra composition delimiters or
inconsistent requested duration get no key. Metadata does not change whether the
request can join or receive an offer. Equivalent enhancement ordering matches;
a different enhancement, variant, service, renamed definition or duration does not.

Public booking auto-closes only open rows for the same client, matching Central
or open date, and the same nonnull key from its server-resolved selection. Null
legacy/ambiguous rows stay open, even when their display text looks similar; there
is no backfill, historical reopen or substitution. This may leave older requests
for owner review, deliberately avoiding unsupported assumptions about intent.
Migration0024 adds one nullable column without rewriting historical records.
This is draft migration evidence only; no production schema was changed.

Evidence: baseline real public booking closed an unrelated equal-duration request.
Four disposable MySQL groups now pass through real waitlist.join, booking.create,
Account.waitlist and listWaitingForDate. Both dated/open-date positives close;
other service/variant/enhancement/client/date and legacy-null requests remain
unchanged and visible. Booking replay does not close newly joined requests.
Pre0024 data survives the additive migration with null key; repeat migration is
unchanged. Five general migration safety groups pass. Synthetic providers only,
zero fetch attempts; no live auth or browser UI verification was added because
this change is server-side. See TODO.md for commands and final project checks.

Provider/cutover gates remain in RELEASE.md, including a new
post-approved-cutover signed-out sample of a previously issued exact-service
GlossGenius link if one exists. No real link/settings access occurred here.

## Waitlist outreach-attempt ceiling (2026-11-28)

The ceiling is 15 eligible outreach attempts per helper invocation, in existing
oldest-first order. Invalid duration, incompatible/unconfirmed availability or no
eligible contact channel must not use a position. Count an attempted entry once
before its first provider call: rejection, thrown errors and two attempted channels
still consume one position; provider acceptance alone controls notified status and
the returned accepted-person count. Rejected attempts stay waiting but do not allow
unlimited attempts to later rows in the same invocation. Historical notified rows
remain excluded. Exact freed-start versus owner Central-date semantics are unchanged.

Availability is rechecked for each candidate rather than caching a positive result
across sends: another booking/calendar change may happen while a provider awaits.
No reservation guarantee is made. A simple missing-contact/configuration check can
avoid a probe, but client permissions are evaluated after availability before sends.
No new scan cutoff is introduced at position15. Large incompatible queues may
require more availability probes; correctness is favored over stale fit reuse.
Review receipt: both baseline helper and owner-date router reproduced position16
starvation with actual SQL. Eight disposable SQL groups now pass, including both
entry points reaching position16 after15 incompatible requests and both stopping
at15 attempts for16 fitting requests.34 focused waitlist cases pass (existing22
plus12 regressions), including returned failures, asynchronous rejections,
synchronous throws, both channels, invalid/no-channel/blocked/incompatible skips
and an opt-out arriving during availability. Full351 tests, typecheck/build/diff
check pass; existing bundle-size warning remains. Synthetic adapters only, zero
fetch attempts. Reproduce with `pnpm test:waitlist:availability` on local MySQL3307
and `pnpm test -- server/waitlist.test.ts`; script retains fresh synthetic databases.
No new browser UI/authentication test, live providers, customer data or operational
activation. No dependency/schema/policy changes, replay or historical backfill.

## Waitlist active display at Chicago midnight (2026-11-29)

Account and the owner's active-only view exclude open requests with a preferred
Central date before today. Same-day and undated waiting/notified requests remain
active. Terminal statuses remain excluded. This is a read-time view, not an expiry
job: no status, timestamp or history is rewritten. The owner's Show all history
retains past and terminal requests with their original statuses. A past customer
request therefore no longer carries the active "book soon" prompt after a fresh
Account read. Already rendered pages need a refresh/refetch to obtain a new read;
this change does not introduce a midnight timer or new polling.

Offer selection, eligibility, notification attempts/caps, consent, acceptance,
close-out and providers are unchanged. Three real-router/disposable-SQL groups
pass at2027-01-05T05:59Z and06:00Z: Chicago Jan4→Jan5, same-day/undated/terminal
controls, customer isolation and complete13-row owner history. Full SQL snapshots
remain identical; notifications0/fetch0. UTC/Chicago/Tokyo runtime controls pass.
Four Tokyo browser cases pass against committed synthetic real-router snapshots,
using Account and owner Show all controls. The reconstructed previous response
contract failed all four browser cases; actual old-router failure was separately
reproduced in SQL. No browser filtering is synthesized for the passing fixture.
351 unit/API tests, typecheck/build pass. See TODO.md for reproducible commands.
No production/browser-to-live-API authentication or provider delivery verified.

## Account upcoming appointment access (2026-11-30)

Account must keep the nearest visit prominent and expose every later upcoming visit
in chronological order, including repeated service names. Each visit's accessible
section identifies its service and Central date/time; its Reschedule and Cancel
Session buttons open the existing dialog for that specific appointment. Dialog
copy, payment/refund language and server eligibility remain authoritative. Dismissing
a dialog sends no mutation. This UI does not introduce new cancellation/reschedule
rules or claim a provider notification was delivered.

Baseline desktop/touch reproduced missing third visit and only1 cancellation
control. Final18 browser cases pass:8 new cases plus existing cancellation6 and
move4. Reversed API order is rendered chronologically, repeated-service sections
are uniquely named, bothdialog dismissals send nothing, and actual submissions
cancel only appointment990252 and move only990253. The first visit stays unchanged;
stateful refetch/reload and zero/one/two controls pass.351 unit/API tests, typecheck,
build and diff check pass (existing bundle-size warning). Synthetic intercepted
API responses verify the UI contract, not database persistence or live auth.
See TODO.md for commands and restart evidence.
No production/authentication/provider access, payment actions or live communication.

## Account package lookup recovery (2026-11-30)

The package lookup also supplies membership credits. Pending/failed lookup is not
proof that the customer has no entitlements. The card must show loading or an error
with a read-only retry, while independent appointment/invoice reads remain usable.
A failed refresh suppresses previously shown package/membership credits and links
until a successful read; it does not erase, spend or replace any entitlement.
Only a successful empty packages-and-membership result prompts browsing packages.
Existing package selection and the exact /book?pkg= link remain unchanged.

Baseline pending/error browser cases reproduced misleading Browse Packages.
Final10 desktop/touch cases pass: delayed→failure→Retry recovery, cached credits
suppressed on failed focus refresh, verified empty and inactive/membership-only
controls. Package42 retains /book?pkg=42,4remaining; membership restores3credits.
An existing appointment and$25invoice stay visible; all mockedAPI requests are GET,
zeroPOSTs.351 unit/API tests, typecheck/build/diff check pass. Browser tests isolate
package latency by intercepting served main.tsx with httpBatchLink maxItems1;
production batching/latency and actual database/provider behavior are not tested.
Source transport/retry defaults remain unchanged. See TODO.md for restart commands.
No live data, checkout, payments, provider traffic or operational policy changes.

## Account package redemption offer (2026-11-30)

A stored active status alone is insufficient for the Account Use a Session offer.
The shared predicate mirrors the existing locked redemption check: status must be
active, expiry must be null or strictly later than the current instant, and used
sessions must be below total sessions. Equality at expiry is ineligible. Account
chooses the first eligible row in the existing newest-first response order; it does
not remove/reclassify history or treat ineligible-only records as a truly empty
lookup. Membership rendering/policy is unchanged.

The transaction retains ownership/row locks, current-time final validation, error
ordering/messages and balance update behavior. No timer/polling, schema or policy
change is introduced. An offer can become stale after render; booking still checks.
Verification: three baseline browser failures, then 28 passing browser cases
(18 eligibility +10 query-state controls), 34 focused helper/locked-consumer tests,
15 disposable local MySQL transaction groups, 385 total unit/API tests, typecheck
and build. Exact expiry/1ms-before/null, exhausted/overused/zero-total, newest
eligible ID, pending/error/read-only Retry and unchanged membership are covered.
Browser fixtures use synthetic mocked APIs; new eligibility cases retain normal
batching, while the prior query-state cases use test-only unbatching to isolate
package latency. SQL tests use fresh local synthetic data; no production/provider
behavior is established. Existing malformed historical count comparisons remain
unchanged rather than inventing validation/backfill policy. See TODO.md for restart
commands. No live records/messages/payments, merge or deployment.

### Owner walkthrough: one-month, two-session package

Use a synthetic January 31, 2027 sale with one month of validity. The current
date calculation lands on March 3 instead of a February date, and the
redemption check uses the booking instant, not the appointment time.

Before activating package sales, confirm with the practice owner:

- **Last valid date:** Recommend an explicit America/Chicago date, clamped to
  the target month's last day when the anniversary does not exist. Under that
  proposed rule the example shows February 28 as the last valid day.
- **Book by or attend by:** Compare a booking made February 27 for a March 2
  visit. Show whether the client may use one of their two sessions, including
  what happens if they move an existing visit across the cutoff.

Once agreed, verify the same displayed expiry and instant for manual sales and
mocked card direct/cart receipts, with ordinary dates, February month-end,
leap year and both sides of Central midnight as controls. Check the owner's
receipt and customer Account. Reschedule across the cutoff and cancel in the
synthetic fixture; an accepted reservation uses only one credit, and a rejected
action changes none. Verify any return of credit follows the confirmed policy
without reactivating an expired package. Preserve recorded expiry for legacy
packages; route discrepancies to owner review. No expiry policy, payment
activation or legacy data change is approved here.

## Account forms lookup and signing-list navigation (2026-11-30)

At baseline 64d01ad, a delayed or failed account.intakeForms query hid the entire
Forms & Waivers section even while appointments and invoices loaded. A completed
waiver's View Document button minted the same general signing link as Sign Now;
clicking it in the real browser reached IntakePage with that completed item disabled,
not a signed-document viewer. Source inspection confirms getIntakeLink creates a
signing token, and IntakePage does not expose completed contents through that list.

Account now explicitly shows loading, failed lookup with read-only Retry, known
empty, or loaded named statuses. A failed refresh hides cached completion statuses
and pending actions until a successful lookup. Completed forms say Completed and
on file without a document action. Pending Open forms to sign opens the existing
general signing list; link-failure feedback remains unchanged. Retry only refetches
account.intakeForms; it does not mint a token. No token/auth/signature/storage rules
changed. A signed-document viewer requires separate product/security review.

Receipts: baseline missing-loading regression failed; two explicit baseline
reproductions passed (failed lookup hidden; completed action reaches disabled item).
After fix, all 12 desktop/narrow browser cases pass: delayed/error/Retry, stale
refresh suppression, mixed and all-completed/empty results, pending navigation and
link-failure feedback. Retry/completed controls issue zero mutations; only explicit
pending navigation requests a signing link. 385 unit/API tests, typecheck/build and
diff check pass. Restart: `pnpm exec playwright test e2e/28-account-form-states.spec.ts`.
New browser cases use synthetic intercepted
APIs and the actual Account/IntakePage components. Test-only maxItems:1 isolates
forms latency from other Account reads; production batching and database/token
persistence are not established by these tests. No real providers, records or sends.

### Conditional walkthrough: unspent or scheduled legacy gift cards

Does the practice have any unspent or already-paid scheduled gift cards?
If not, skip this check. Gift balances are separate from package sessions
and memberships; the current release does not establish legacy redemption.

- With owner approval, check **Payments → Gift Cards** in the
  [GlossGenius dashboard](https://glossgenius.elevio.help/en/articles/1153).
  Review **Active** and **Scheduled** separately. Reconcile **Balance** against
  card Activity, not the original sale amount or payout. Physical cards show
  only a suffix; it is not a unique identifier. Keep card codes and client
  details in approved owner-controlled storage, never in Git or test logs.
- In a synthetic rehearsal, a $100 card with $60 already used has $40 left.
  Applying $25 should leave $15 and reduce the visit amount due by $25 once.
  Reopen the visit and verify no duplicate redemption. Agree who records it
  and in which system before ending legacy access.
- Separately verify delivery of any already-paid scheduled gifts and whether
  an old gift purchase link can still take payment if sales are meant to stop.
  Neither is implied by disabling appointment booking. If balances or scheduled
  sends cannot be reconciled, keep account closure open. This check does not
  authorize live purchases, redemptions, or changes to checkout.

## Owner walkthrough: revised waivers and legacy records

Use only synthetic records and mocked sends. Sign waiver A, then change a
required statement in the owner editor without changing the template ID.
Check Account and the intake link on the next eligible booking. Source
inspection shows both use template IDs, so the revision can still appear
complete and, if all active IDs were previously signed, the booking can omit
the signing link. This case has not been run in the browser.

Compare a separate synthetic template ID for the revised wording. Verify the
old submission remains available to the owner separately, and check the new
template's pending status and signing route for an existing upcoming
appointment and a new booking. Have the owner decide when a correction can
retain prior acceptance and when a revision should collect a new signature.
Do not change that policy or prompt real clients to sign during rehearsal.

**First-time signer with an older tab:** Open wording A as a synthetic client.
In a separate owner tab, edit only a displayed paragraph to wording B under
the same template and field IDs. Without refreshing A, submit the fictional
signature. Check whether the server accepts it and whether the owner can
retrieve the wording actually shown. Compare with a different synthetic
client who opens B fresh. The pinned submit payload has no revision and the
submission row does not snapshot the wording. Browser and database behavior
for this sequence are still unverified.

For the separate-template comparison, make A inactive rather than deleting
it and publish synthetic B under a separate ID. Check that A's existing
submission is still retrievable, that a new stale A submit cannot record
acceptance of B, and that the client can reload to find B. This is a test
option, not a revision or retention policy.

If the practice uses GlossGenius forms, confirm a supported retrieval route
before deactivation. The appointment CSV does not verify that signed forms can
be retrieved. Its [form review guide](https://glossgenius.elevio.help/en/articles/1263-how-to-see-who-has-completed-their-forms-and-resend)
distinguishes owner-marked completion from submitted answers. In an approved
test workflow verify the exact wording or version, submitted answers, signer,
and signed time, and distinguish any owner-marked completion. Do not import
a status flag as a signature or place actual client documents in Git.

## Account same-date reschedule alternatives (2026-11-30)

At e7bbdfd the original start was removed only while rendering buttons, after the
empty check. An original-only result (including an equivalent offset timestamp)
therefore rendered no choices and no empty message. Confirmation also relied on
selected state alone during a same-date refresh. Three baseline browser regressions
failed, including the enabled confirmation while a fresh lookup was pending.

The Account dialog now uses one instant-filtered alternative list for its empty
state, buttons and selected-choice validation. Fetching/error states block both
the button and its handler. A still-eligible choice survives refresh; an absent
choice is cleared once a successful refreshed list is available. The final server
check remains authoritative; no reservation is implied. Server same-day exclusion,
ownership, expected start, conflict checks, idempotency and policies are unchanged.

Final receipts: 24 browser checks passed (12 new same-date cases plus 12 existing
move/upcoming controls), 385 unit/API tests, typecheck, build and diff check passed.
New cases cover original-only/equivalent offset/truly empty, current plus alternate,
held refresh, removed/failed refresh and still-valid refresh in desktop UTC and
narrow Tokyo. Invalid choices emit no mutation; the valid control emits exactly
one second-appointment POST with unchanged expected start and request-ID fields.
Restart: `pnpm exec playwright test e2e/29-account-reschedule-choices.spec.ts e2e/25-account-upcoming.spec.ts e2e/21-account-move.spec.ts`.
Synthetic browser fixtures exercise the real Account
route and second appointment's dialog, with normal batched transport. APIs and
persistence are mocked and external traffic blocked; no live/database/provider
verification is claimed. A test-only React handler invocation supplements normal
click/tap checks to exercise the guard even when the native button is disabled.

## Account reschedule receipt storage (2026-12-01)

Baseline 7df3d55: three synthetic browser regressions reproduced denied reads and
quota writes preventing send, and denied cleanup leaving an accepted move in its
dialog instead of refreshing/acknowledging it. The Account mount now owns a memory
map keyed by appointment ID and canonical old/new instants, containing only the
same operation identity and random receipt already used by session storage.

For a new operation, available session storage supplies a previous receipt; once
an ID is chosen, memory takes precedence even if storage later recovers with a
different value. Storage writes are best effort and recovery persists the same ID.
Success cleanup is best effort, so storage errors cannot prevent invalidation,
dialog closure or acknowledgement. Normal storage supports reload replay. Without
persisted storage, memory does NOT survive a reload: reload recovery uses refreshed
appointment truth, not a promised replay identity. No server receipt, ownership,
expected-start, provider, cancellation or policy behavior changed.

Final receipts: 395 unit/API tests (including 10 helper tests), typecheck/build and
diff check pass. Initial browser run had 27 passes and one existing narrow refresh
retry-timeout; unchanged clean rerun passed all 28 (12 new storage cases plus 16
existing alternatives/move controls). Denied reads/quota/cleanup pass in desktop UTC
and touch Tokyo. Lost-response retry with recovered conflicting storage reuses one
receipt and commits once; other appointments stay unchanged. Available-storage
reload replay and unavailable-storage reload recovery from appointment truth pass.
Invalid alternatives issue no mutation. Restart commands are in TODO.md.
Tests use actual Account components and normal batching,
synthetic APIs/receipt deduplication and blocked external traffic. They do not prove
live database/provider behavior or cross-device receipt recovery.

## Separate Calendar checks

Run `node scripts/test-calendar-isolation.mjs` locally. It uses synthetic
data only. Neither check is a web endpoint or startup job.

- **Existing studio calendar, read only.** Run [calendar-busy.mjs](scripts/calendar-busy.mjs)
  inside the authorized original web service with its already configured
  `GOOGLE_CALENDAR_ID` and `GOOGLE_SERVICE_ACCOUNT_KEY`. For an older image
  without the script, run the reviewed file as stdin to
  `node --input-type=module` in the service working directory. Never print or
  copy the environment. [Free/busy](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query)
  requests only availability on that explicit ID for seven Central calendar
  days starting now. Busy time cannot identify a booking. Treat any error as
  unknown.
- **Separate synthetic event test.** Obtain the exact ID of a designated
  empty private secondary calendar from Settings and sharing → Integrate
  calendar. Use a dedicated service identity with Make changes to events
  access only to that calendar and no access to the studio calendar. Verify
  the grants and identity privately. Use the
  [events scope](https://developers.google.com/workspace/calendar/api/auth)
  on that restricted identity. Never use the existing business key or a
  primary calendar. Supply the restricted client, test ID, independently
  confirmed ID, fresh random 32-character lowercase hex event ID and clock
  to [exercisePilot](scripts/calendar-pilot.mjs). Keep its event ID private
  for cleanup. Stop on any uncertain result and inspect only that test
  event before proceeding. No real credentials are wired to this helper.
