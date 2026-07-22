/**
 * Dev/QA messaging mock — guarantees a local run can never text or email a
 * real person, while still exercising the full send pipeline (notification
 * log rows, magic-link login, reminder scheduler).
 *
 * Active by default when NODE_ENV=development; NEVER active in production
 * (a prod deploy that silently swallowed sends would be far worse than a
 * missing credential error). Override with MESSAGING_MOCK=off to hit real
 * providers locally, or MESSAGING_MOCK=1 to force it elsewhere (e.g. tests).
 */
export function isMessagingMocked(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const flag = (process.env.MESSAGING_MOCK ?? "").toLowerCase();
  if (flag === "0" || flag === "off" || flag === "false") return false;
  if (flag === "1" || flag === "on" || flag === "true") return true;
  return process.env.NODE_ENV === "development";
}

let seq = 0;

/** Log the would-be send and return a fake provider id. */
export function mockSend(
  channel: "sms" | "email",
  to: string,
  content: string,
): string {
  const id = `mock_${channel}_${Date.now()}_${++seq}`;
  const label = channel === "sms" ? "MOCK SMS" : "MOCK EMAIL";
  console.log(`\n┌─[${label}] to=${to} id=${id}\n${content.replace(/^/gm, "│ ")}\n└─[/${label}]\n`);
  return id;
}
