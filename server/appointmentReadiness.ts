import { eq, inArray } from "drizzle-orm";
import { appointments, intakeFormTemplates, intakeSubmissions, type Appointment } from "../drizzle/schema";
import { getDb, getBusinessSettings } from "./db";

/** Read-only owner labels. Historical completion keeps the same template-presence
 * semantics as booking gates; this does not revalidate or rewrite old forms. */
export function appointmentReadiness(appointment: Pick<Appointment, "id" | "clientPackageId" | "depositStatus">,
  options: { paymentMode: "zelle" | "stripe"; requireIntakeSigned: boolean; activeTemplateIds: number[]; submittedTemplateIds: number[] }) {
  const completed = new Set(options.submittedTemplateIds);
  const formsOnFile = options.activeTemplateIds.filter(id => completed.has(id)).length;
  let paymentLabel = options.paymentMode === "zelle" ? "Zelle at visit" : "Online payment not recorded";
  if (appointment.clientPackageId) paymentLabel = "Covered by package";
  else if (appointment.depositStatus === "paid") paymentLabel = "Payment recorded";
  else if (appointment.depositStatus === "refunded") paymentLabel = "Payment refunded";
  else if (appointment.depositStatus === "pending") paymentLabel = "Online payment pending";
  else if (appointment.depositStatus === "failed") paymentLabel = "Online payment failed";
  return { appointmentId: appointment.id, paymentLabel, formsOnFile, activeForms: options.activeTemplateIds.length,
    intakeComplete: formsOnFile === options.activeTemplateIds.length, intakeRequired: options.requireIntakeSigned };
}
export async function getAppointmentReadiness(ids: number[]) {
  if (!ids.length) return [];
  const db = await getDb();
  if (!db) throw new Error("Booking requirements are unavailable. Please try again.");
  const rows = await db.select().from(appointments).where(inArray(appointments.id, ids));
  if (!rows.length) return [];
  const [templates, submissions, settings] = await Promise.all([
    db.select({ id: intakeFormTemplates.id }).from(intakeFormTemplates).where(eq(intakeFormTemplates.isActive, true)),
    db.select({ clientId: intakeSubmissions.clientId, templateId: intakeSubmissions.templateId }).from(intakeSubmissions)
      .where(inArray(intakeSubmissions.clientId, Array.from(new Set(rows.map(row => row.clientId))))),
    getBusinessSettings(),
  ]);
  return rows.map(row => appointmentReadiness(row, { paymentMode: settings?.paymentMode ?? "zelle",
    requireIntakeSigned: settings?.requireIntakeSigned ?? true, activeTemplateIds: templates.map(template => template.id),
    submittedTemplateIds: submissions.filter(submission => submission.clientId === row.clientId).map(submission => submission.templateId),
  }));
}
