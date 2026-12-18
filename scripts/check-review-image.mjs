// Inspect only the freshly built local image; never the deployed app/variables.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const result = spawnSync(
  "docker",
  [
    "run",
    "--rm",
    "--entrypoint",
    "node",
    "yessenia-private-review:3ca4ab71",
    "-e",
    `
const fs=require('node:fs'),assert=require('node:assert/strict');
assert.deepEqual(fs.readdirSync('/app').sort(),['dist','drizzle','node_modules','package.json','review-entrypoint.sh']);
for(const path of ['/app/.env.production','/app/dist/private-export.json','/app/old-review-export.json']) assert(!fs.existsSync(path));
function walk(dir) { for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {const path=dir+'/'+entry.name;if(entry.isDirectory()) walk(path);else assert(!fs.readFileSync(path).includes(Buffer.from('SYNTHETIC_REVIEW_BUILD_CANARY_834725')),'Build canary leaked');} }
for(const path of ['dist/index.js','dist/reconcile.js']) {
 const result=require('node:child_process').spawnSync(process.execPath,[path],{encoding:'utf8'});
 assert.equal(result.status,1);assert(result.stderr.includes('Use isolated review launcher'));
}
assert(!fs.existsSync('/opt/isolated-review-build'));
walk('/app/dist');assert.equal(JSON.parse(fs.readFileSync('/app/dist/review-build.json')).profile,'isolated-docker-review-v1');
console.log('PASS: image artifact marker, allowed runtime contents and no inherited-variable/dotenv/old-export canary.');
`,
  ],
  { encoding: "utf8" }
);
assert.equal(result.status, 0, result.stderr);
process.stdout.write(result.stdout);
