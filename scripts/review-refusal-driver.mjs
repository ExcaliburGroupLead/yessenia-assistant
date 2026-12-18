// Runs only inside the disposable local test image, never on a deployed service.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
function refused(env, stage) {
  const result = spawnSync(process.execPath, ["dist/review.js"], {
    env,
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 1);
  const event = JSON.parse(result.stderr);
  assert.equal(event.event, "review.startup.refused");
  assert.equal(event.message, "Private review startup refused");
  if (stage) assert.equal(event.stage, stage);
  assert(!result.stderr.includes("PRIVATE_CANARY"));
  assert(!result.stderr.includes("mysql://"));
}
for (const key of [
  "REVIEW_EXISTING_TEST_SITE",
  "RAILWAY_PROJECT_ID",
  "RAILWAY_ENVIRONMENT_ID",
  "RAILWAY_SERVICE_ID",
  "REVIEW_PUBLIC_URL",
]) {
  for (const value of [undefined, "wrong"]) {
    const env = { ...process.env, [key]: value };
    if (value === undefined) delete env[key];
    refused(env);
  }
}
for (const [reference, stage] of [
  ["mysql://PRIVATE_CANARY@:", "database-reference"],
  ["mysql://PRIVATE_CANARY@127.0.0.1:3339/unrelated", "database-schema"],
  [
    "mysql://127.0.0.1:3339/yessenia_review_fixture?user=PRIVATE_CANARY",
    "database-address",
  ],
])
  refused({ ...process.env, REVIEW_DATABASE_URL: reference }, stage);
refused(
  { ...process.env, REVIEW_JWT_SECRET: "PRIVATE_CANARY" },
  "review-signing"
);
writeFileSync(
  "/app/dist/review-build.json",
  JSON.stringify({ profile: "wrong" })
);
refused({ ...process.env }, "image");
const staging = { ...process.env, RAILWAY_ENVIRONMENT_NAME: "staging" };
delete staging.REVIEW_EXISTING_TEST_SITE;
refused(staging);
console.log("PASS: target, input and marker refusals with sanitized reasons.");
