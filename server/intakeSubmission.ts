import { completionForAppointment, intakeNeedsOwnerReview } from "./intakeCompletion";
import { recordAppointmentEffects } from "./appointmentEffects";
import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import {
  appointments, businessSettings, clients, intakeFormTemplates, intakeSubmissions,
  intakeSubmissionReceipts, intakeTokens, type IntakeFormTemplate,
} from "../drizzle/schema";
import { getDb, insertIdOf } from "./db";
import { validateIntakeResponses } from "./intakeValidation";
import { isBookingConfirmable } from "./_core/bookingRules";
import { isStripeConfigured } from "./integrations/stripe";

// Object key order is not part of a request's identity. isSigned is deliberately
// excluded: signatures are derived from the stored form and validated answers.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}
export function intakeRequestHash(responses: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(canonical(responses))).digest("hex");
}

function invalid(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}

/** All writes, completion and confirmation commit together. A receipt permits an
 * identical retry after a lost response, even after the token was consumed. No
 * historical submissions are changed or retrospectively reclassified here. */
export async function submitIntakeAtomically(input: {
  token: string; templateId: number; responses: Record<string, unknown>;
}): Promise<{ success: true; allCompleted: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const requestHash = intakeRequestHash(input.responses);
  const attempt = () => db.transaction(async (tx) => {
    const [token] = await tx.select().from(intakeTokens)
      .where(eq(intakeTokens.token, input.token)).for("update");
    if (!token) invalid("Invalid form link. Please request a new link.");
    if (token.expiresAt <= new Date()) invalid("This form link has expired. Please request a new link.");
    // Different links for one client must observe each other's committed forms.
    const [client] = await tx.select({ id: clients.id }).from(clients)
      .where(eq(clients.id, token.clientId)).for("update");
    if (!client) invalid("This form link is no longer available.");
    if (token.expiresAt <= new Date()) invalid("This form link has expired. Please request a new link.");
    const [receipt] = await tx.select().from(intakeSubmissionReceipts).where(and(
      eq(intakeSubmissionReceipts.tokenId, token.id),
      eq(intakeSubmissionReceipts.templateId, input.templateId),
    ));
    if (receipt && receipt.requestHash !== requestHash) {
      invalid(token.usedAt ? "This link has already been used. Your saved answers were not changed."
        : "This form was already submitted with different answers. Your saved answers were not changed; request a new link to make corrections.");
    }
    if (!receipt && token.usedAt) invalid("This link has already been used.");

    const allTemplates = await tx.select().from(intakeFormTemplates)
      .orderBy(intakeFormTemplates.id).for("share");
    const templates = allTemplates.filter(t => t.isActive);
    if (token.appointmentId) {
      const [linked] = await tx.select().from(appointments).where(eq(appointments.id, token.appointmentId));
      if (!linked || linked.clientId !== token.clientId) invalid("This form link does not match its appointment.");
    }
    const requiredTemplates = templates.filter(t => token.appointmentId || t.recurrence !== "per_appointment");
    if (!receipt) {
      const template = requiredTemplates.find(t => t.id === input.templateId);
      if (!template) invalid("This form is no longer available.");
      if (template.role === "visit_checkin" && !["yes", "no"].includes(String(input.responses.newIssues))) invalid("Please answer whether you have new issues: yes or no.");
      if (template.role === "visit_checkin" && input.responses.newIssues === "yes" && !templates.some(t => t.role === "full_intake")) invalid("Please contact the practice: the full intake form for new issues has not been configured. Your check-in is not complete.");
      const fields: IntakeFormTemplate["fields"] = typeof template.fields === "string"
        ? JSON.parse(template.fields) : template.fields;
      let validated: ReturnType<typeof validateIntakeResponses>;
      try { validated = validateIntakeResponses(fields, input.responses); }
      catch (error) { invalid(error instanceof Error ? error.message : "Please check the form answers."); }
      const result = await tx.insert(intakeSubmissions).values({
        clientId: token.clientId, templateId: input.templateId, appointmentId: token.appointmentId,
        responses: validated.responses, signedAt: validated.signed ? new Date() : null,
      });
      await tx.insert(intakeSubmissionReceipts).values({
        tokenId: token.id, templateId: input.templateId,
        submissionId: insertIdOf(result), requestHash,
      });
    }
    // Deliberately preserve the prior treatment of historical submissions. New
    // rows reach this query only after validation and in this same transaction.
    const completed = await tx.select({ templateId: intakeSubmissions.templateId, appointmentId: intakeSubmissions.appointmentId, responses: intakeSubmissions.responses })
      .from(intakeSubmissions).where(eq(intakeSubmissions.clientId, token.clientId));
    const allCompleted = !intakeNeedsOwnerReview(allTemplates, completed, token.appointmentId) && requiredTemplates.every(t => completionForAppointment(t, allTemplates, completed, token.appointmentId));
    if (allCompleted) {
      await tx.update(intakeTokens).set({ usedAt: token.usedAt ?? new Date() })
        .where(eq(intakeTokens.id, token.id));
    }
    // Visit check-in/new-issues readiness does not add a booking confirmation gate.
    const confirmationComplete = templates.filter(t => t.role !== "visit_checkin").every(t => completed.some(s => s.templateId === t.id));
    if (token.appointmentId && confirmationComplete) {
        const [appointment] = await tx.select().from(appointments)
          .where(eq(appointments.id, token.appointmentId)).for("update");
        if (appointment && appointment.clientId !== token.clientId) {
          invalid("This form link does not match its appointment. Please request a new link.");
        }
        const [settings] = await tx.select().from(businessSettings).limit(1);
        if (appointment?.status === "scheduled" && isBookingConfirmable({
          paymentMode: settings?.paymentMode ?? "zelle",
          coveredByPackage: appointment.clientPackageId != null,
          requireDeposit: settings?.requireDeposit ?? true,
          stripeConfigured: isStripeConfigured(), depositStatus: appointment.depositStatus,
          requireIntakeSigned: settings?.requireIntakeSigned ?? true, intakeComplete: true,
        })) {
          await tx.update(appointments).set({ status: "confirmed" }).where(eq(appointments.id, appointment.id));
          await recordAppointmentEffects(tx, appointment, { ...appointment, status: "confirmed" }, "confirmed");
        }
    }
    return { success: true as const, allCompleted };
  }, { isolationLevel: "read committed" });
  try { return await attempt(); }
  catch (error) {
    const code = (error as any)?.code ?? (error as any)?.cause?.code;
    // Safe to retry because every write is transactional and there are no sends.
    if (code === "ER_LOCK_DEADLOCK" || code === "ER_LOCK_WAIT_TIMEOUT") return attempt();
    throw error;
  }
}
