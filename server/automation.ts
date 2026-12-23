import { isMessagingMocked } from "./integrations/mock";

/** Automatic outreach requires a deliberate opt-in. User-requested sign-in
 * links and deliberate one-to-one owner replies are separate actions. */
export function automaticMessagesEnabled(): boolean {
  if (process.env.REVIEW_PROFILE) return false;
  const setting = process.env.AUTOMATED_MESSAGING_ENABLED;
  if (setting !== undefined) return setting === "true";
  // Local synthetic suites can still exercise the complete delivery pipeline.
  return process.env.NODE_ENV === "test" || isMessagingMocked();
}
