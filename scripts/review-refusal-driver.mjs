// Runs only inside the disposable local test image, never on a deployed service.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
function refused(env) {
  const result = spawnSync(process.execPath, ["dist/review.js"], {
    env,
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Private review startup refused/);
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
writeFileSync(
  "/app/dist/review-build.json",
  JSON.stringify({ profile: "wrong" })
);
refused({ ...process.env });
const staging = { ...process.env, RAILWAY_ENVIRONMENT_NAME: "staging" };
delete staging.REVIEW_EXISTING_TEST_SITE;
refused(staging);
console.log("PASS: ten target refusals and invalid build marker for exact target and staging.");
