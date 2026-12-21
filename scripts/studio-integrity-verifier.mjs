// Packaging only. The Railway verifier runs outside the app and cannot assume
// the application node_modules or a native Bun SQL driver is available.
import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { buildSync } from "esbuild";
import { moduleSource } from "./studio-schema-report.mjs";

export function verifierSource(ledger) {
  if (!ledger) throw Error("Private ledger fingerprint required");
  const probe = moduleSource(ledger);
  const end = "await run(inspect);";
  if (!probe.endsWith(end)) throw Error("Unexpected report entry point");
  const { outputFiles, metafile } = buildSync({
    entryPoints: ["mysql2/promise"],
    bundle: true,
    // Standard production output for vendor code only. The target checks,
    // queries and output allowlist above the driver stay in plain source.
    charset: "utf8",
    minifyWhitespace: true,
    minifyIdentifiers: true,
    platform: "node",
    format: "cjs",
    write: false,
    metafile: true,
  });
  const outputs = Object.values(metafile.outputs);
  if (outputs.length !== 1 || outputs[0].imports.some(i => !isBuiltin(i.path)))
    throw Error("Expected a standalone driver");
  return [
    'import { isBuiltin } from "node:module";',
    probe.slice(0, -end.length),
    "function loadMysql2() {",
    'const load = createRequire("file:///studio-integrity.cjs");',
    'const require = name => { if (!isBuiltin(name)) throw Error("Bundled dependencies only"); return load(name); };',
    "const module = {exports:{}};",
    "const exports = module.exports;",
    outputFiles[0].text,
    "return module.exports;",
    "}",
    "await run(inspect,loadMysql2);",
  ].join("\n");
}

if (process.argv[1]?.endsWith("/studio-integrity-verifier.mjs")) {
  if (process.argv.length !== 2)
    throw Error("Expected a fingerprint on standard input only");
  console.log(verifierSource(readFileSync(0, "utf8").trim()));
}
