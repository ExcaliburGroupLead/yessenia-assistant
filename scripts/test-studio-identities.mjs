// Spawned by test-studio-release with the outbound guard preloaded.
import assert from "node:assert/strict";
import { readVisits } from "../server/dashboard/visits.ts";
import { preflight } from "../server/restored/preflight.ts";
import { effectiveRole } from "../server/_core/authz.ts";

const url = process.env.DATABASE_URL;
assert.match(url, /^mysql:\/\/root@127\.0\.0\.1:\d+\/synthetic_[a-f0-9]{16}$/);
assert.equal(new URL(url).port, process.env.TEST_MYSQL_PORT);
assert.equal(process.env.RESTORED_FIXTURE, "local-only");
assert.equal(process.env.AUTOMATED_MESSAGING_ENABLED, "false");
assert(process.execArgv.includes("./scripts/restored-admin-stubs.mjs"));
await assert.rejects(preflight(url), /Unprepared database/);
const first = {
  openId: "google_first",
  email: "first@example.test",
  role: "admin",
};
const second = {
  openId: "google_second",
  email: "second@example.test",
  role: "user",
};
const owner = {
  openId: "google_owner",
  email: "owner@example.test",
  role: "user",
};
assert.equal(effectiveRole(first), "user");
assert.equal(effectiveRole(owner), "admin");
assert.equal(effectiveRole({ ...owner, openId: "link_owner" }), "user");
for (const identity of [
  owner,
  { ...first, email: second.email },
  { ...first, openId: "google_unlinked" },
])
  assert.deepEqual(await readVisits(identity), { owner: false, linked: false });
for (const [identity, upcoming, past, balance, invoice] of [
  [
    first,
    [
      ["One", "scheduled"],
      ["Two", "confirmed"],
    ],
    ["Three"],
    4,
    "A",
  ],
  [second, [["Five", "confirmed"]], [], 1, "B"],
]) {
  const account = await readVisits(identity);
  assert.equal(account.linked, true);
  assert.deepEqual(
    account.visits.map(a => [a.serviceType, a.status]),
    upcoming
  );
  assert.deepEqual(
    account.past.map(a => a.serviceType),
    past
  );
  assert.deepEqual(
    account.packages.map(p => p.sessionsTotal - p.sessionsUsed),
    [balance]
  );
  assert.deepEqual(
    account.invoices.map(i => i.invoiceNumber),
    [invoice]
  );
}
console.log("PASS closed startup, isolated Account reads, roles and credits");
