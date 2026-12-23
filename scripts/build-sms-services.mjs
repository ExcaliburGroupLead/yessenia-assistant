// Build only role-specific synthetic entry points. No web assets, migrations,
// provider settings, test certificates or source archives in either context.
import { build } from "esbuild";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

for (const role of ["worker", "receiver"]) {
  const dir = "dist/inbox-services/" + role;
  const { outputFiles, metafile } = await build({
    entryPoints: ["scripts/sms-" + role + "-service.mjs"],
    platform: "node",
    format: "cjs",
    target: "node22",
    bundle: true,
    write: false,
    metafile: true,
    legalComments: "inline",
  });
  const inputs = Object.keys(metafile.inputs).join("\n");
  assert(
    !/sms-bridge-fixture|server\/dashboard|server\/_core|scripts\/test-/.test(
      inputs
    )
  );
  if (role === "worker")
    assert(!/node_modules\/twilio|inboundSms|inbox\/store\.ts/.test(inputs));
  else assert(!/sms-private-worker|sms-recovery|sms-frames/.test(inputs));
  assert.equal(outputFiles.length, 1);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  copyFileSync("inbox/Dockerfile", dir + "/Dockerfile");
  const bytes = outputFiles[0].contents;
  writeFileSync(dir + "/service.cjs", bytes);
  chmodSync(dir + "/service.cjs", 0o444);
  console.log(role, createHash("sha256").update(bytes).digest("hex"));
}
