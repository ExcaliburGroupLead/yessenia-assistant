// Standalone seed runner — run with: node --loader tsx/esm server/run-seed.mjs
import { seedDatabase } from "./seed.ts";

seedDatabase()
  .then(() => {
    console.log("[Seed] Done.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("[Seed] Error:", err);
    process.exit(1);
  });
