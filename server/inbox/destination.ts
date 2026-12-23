import { createHash } from "node:crypto";

// Keep the public Text to Book destination and a future restricted receiver
// pinned to the same existing business line. Never fall back to owner phones.
export function studioDestination(origin: string | undefined, line: string) {
  return (
    origin === "https://yessenia-assistant-production.up.railway.app" &&
    createHash("sha256").update(line).digest("hex") ===
      "dadd8e305c2c487d02d456c1b1e3f52b17eeac148e374b8ad7958325f230f3cd"
  );
}
