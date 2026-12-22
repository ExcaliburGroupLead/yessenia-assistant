import { count, eq } from "drizzle-orm";
import { auditLog, businessSettings } from "../../drizzle/schema";
import { getDb, parseJsonColumn } from "../db";
import type { TrialChecks } from "./connections";
import { inquiry, sampleFacts } from "./model";

const intent = "trial_ai_sample";
const limit = 3;

// Called after same-origin and owner checks. Serialize reservations on the
// single studio row. Commit before the network call, never spend on a retry
// loop, and never release an attempt after an ambiguous provider failure.
export async function reviewSample(checks: TrialChecks, generate: boolean) {
  const db = await getDb();
  if (!db || process.env.STUDIO_OWNER_TRIAL !== "1") throw Error();
  const draft = checks.model;
  if (!draft) return { status: 503, body: { problem: "setup" } };
  const reservation = await db.transaction(async tx => {
    const [studio] = await tx
      .select({
        agentMode: businessSettings.agentMode,
        services: businessSettings.services,
        businessHours: businessSettings.businessHours,
      })
      .from(businessSettings)
      .limit(1)
      .for("update");
    if (studio?.agentMode !== "handoff_all")
      return { status: 409, body: { problem: "mode" } };
    const facts = sampleFacts({
      services: parseJsonColumn(studio.services),
      businessHours: parseJsonColumn(studio.businessHours),
    });
    if (!facts) return { status: 422, body: { problem: "catalog" } };
    const [attempts] = await tx
      .select({ used: count() })
      .from(auditLog)
      .where(eq(auditLog.intent, intent));
    if (attempts.used >= limit)
      return { status: 429, body: { problem: "limit" } };
    if (generate) {
      // Only the marker is durable. No prompt, reply, contact or edits.
      await tx
        .insert(auditLog)
        .values({ intent, agentMode: "handoff_all", chosenAction: "hand_off" });
    }
    return { facts, remaining: limit - attempts.used - Number(generate) };
  });
  if (!reservation.facts) return reservation;
  const { facts, remaining } = reservation;
  if (!generate) return { status: 200, body: { inquiry, remaining } };
  try {
    return { status: 200, body: { draft: await draft(facts), remaining } };
  } catch {
    return { status: 502, body: { problem: "provider", remaining } };
  }
}
