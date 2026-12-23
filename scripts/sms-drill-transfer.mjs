// Public test vectors only. All inputs are disposable, even the key material.
// A public run + a fresh nonce lets the two jobs reproduce the fixture keys
// without writing credentials to outputs. This provides NO secret custody.
import assert from "node:assert/strict";
import { createHash, hkdfSync, randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";

export const canary = "Last synthetic retained canary";
const pack = bytes => gzipSync(bytes).toString("base64url");
const unpack = value => {
  assert(typeof value === "string" && /^[\w-]{1,90000}$/.test(value));
  return gunzipSync(Buffer.from(value, "base64url"), {
    maxOutputLength: 256 * 1024,
  });
};

function fixture(nonce) {
  const run = process.env.GITHUB_RUN_ID;
  const attempt = process.env.GITHUB_RUN_ATTEMPT;
  assert(/^\d+$/.test(run) && /^\d+$/.test(attempt));
  assert(/^[a-f0-9]{64}$/.test(nonce));
  const derive = name =>
    Buffer.from(
      hkdfSync(
        "sha256",
        Buffer.from(nonce, "hex"),
        run + "/" + attempt,
        "fictional-sms/" + name,
        32
      )
    );
  return {
    nonce,
    boot: createHash("sha256")
      .update(nonce)
      .update(readFileSync("/proc/sys/kernel/random/boot_id"))
      .digest("hex"),
    master: derive("content").toString("hex"),
    archiveKey: derive("archive"),
    witnessKey: derive("witness"),
  };
}

export const newFixture = () => fixture(randomBytes(32).toString("hex"));

// Only called after the disposable MySQL source has been removed. Pass the
// sealed frame file separately from the authenticated sequence and controls.
export function publishFixture(files, source, removed) {
  const frames = pack(readFileSync(files.archive));
  const witness = pack(readFileSync(files.witness));
  const guard = pack(
    Buffer.from(
      JSON.stringify({
        nonce: source.nonce,
        boot: source.boot,
        removed,
        witness,
      })
    )
  );
  assert(frames.length < 90000 && guard.length < 16000);
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    "frames=" + frames + "\nguard=" + guard + "\n"
  );
}

export function importFixture(archive, witness) {
  const info = JSON.parse(unpack(process.env.DRILL_GUARD));
  const target = fixture(info.nonce);
  assert(
    /^[0-9a-f]{64}$/.test(info.boot) && info.boot !== target.boot,
    "Expected an independent VM"
  );
  assert(/^[0-9a-f]{64}$/.test(info.removed));
  const save = (path, value) =>
    writeFileSync(path, unpack(value), { flag: "wx", mode: 0o600 });
  save(archive, process.env.DRILL_FRAMES);
  save(witness, info.witness);
  return { ...target, removed: info.removed };
}
