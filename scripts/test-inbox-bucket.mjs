import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { drill } from "./inbox-bucket-drill.mjs";

for (const fault of ["none", "lost", "corrupt", "offline"]) {
  const files = new Map();
  let writes = 0,
    missing;
  const run = drill(DatabaseSync, {
    async put(name, bytes) {
      assert(!files.has(name) && !bytes.includes("fictional"));
      files.set(name, Buffer.from(bytes));
      writes++;
      if (writes === 5 && fault === "lost") throw Error("Ambiguous PUT");
    },
    async read(name) {
      if (!files.has(name)) {
        if (fault !== "offline") missing = name;
        throw Error("Unavailable");
      }
      const bytes = Buffer.from(files.get(name));
      if (writes === 5 && fault === "corrupt") bytes[0] ^= 1;
      return bytes;
    },
    missingConfirmed: name => name === missing,
    async remove(name) {
      assert(files.delete(name));
    },
  });
  if (fault === "none") {
    const result = await run;
    assert(
      result.puts === 7 &&
        result.gets === 17 &&
        result.deletes === 7 &&
        result.uploaded < 32768
    );
  } else {
    await assert.rejects(run);
    assert.equal(writes, fault === "offline" ? 7 : 5);
  }
  assert.equal(files.size, 0);
  console.log("PASS synthetic bucket", fault);
}
