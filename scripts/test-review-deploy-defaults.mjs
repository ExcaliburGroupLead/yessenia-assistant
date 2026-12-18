// Deployment-only static/default-entry checks; no DB or provider connection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const read = path => readFileSync(path, "utf8");
assert.equal(read("railway.json"), read("review/railway.json"));
assert.equal(read("Dockerfile"), read("review/Dockerfile"));
assert.equal(
  read("Dockerfile.dockerignore"),
  read("review/Dockerfile.dockerignore")
);
assert.equal(read(".dockerignore"), read("review/Dockerfile.dockerignore"));
const config = JSON.parse(read("railway.json"));
assert.equal(config.build.builder, "DOCKERFILE");
assert.equal(config.build.buildCommand, null);
assert.deepEqual(config.deploy.preDeployCommand, []);
assert.equal(config.deploy.startCommand, "/bin/sh /app/review-entrypoint.sh");
const pkg = JSON.parse(read("package.json"));
for (const name of [
  "build",
  "start",
  "start:review",
  "dev",
  "db:push",
  "db:migrate",
  "db:seed:qa",
]) {
  const result = spawnSync("/bin/sh", ["-c", pkg.scripts[name]], {
    encoding: "utf8",
    timeout: 5000,
    env: { PATH: "/usr/bin:/bin" },
  });
  assert.notEqual(result.status, 0, `${name} must refuse outside image`);
  assert.equal(result.error, undefined);
}
assert(!/^ARG\s/m.test(read("Dockerfile")));
assert.match(
  read("Dockerfile"),
  /touch \/opt\/isolated-review-build && pnpm build/
);
console.log(
  "PASS: matching root/custom configs and Docker contexts; seven package defaults refuse outside isolated image."
);
