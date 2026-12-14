import { completionForAppointment } from "./intakeCompletion";
import { eq, inArray } from "drizzle-orm";
import { appointments, intakeFormTemplates, intakeSubmissions, type Appointment } from "../drizzle/schema";
import { getDb, getBusinessSettings } from "./db";

/** Read-only owner labels. Visit readiness can require a new check-in/full intake;
 * it is separate from booking confirmation and never rewrites historical forms. */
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
    db.select({ id: intakeFormTemplates.id, recurrence: intakeFormTemplates.recurrence, role: intakeFormTemplates.role }).from(intakeFormTemplates).where(eq(intakeFormTemplates.isActive, true)),
    db.select({ clientId: intakeSubmissions.clientId, templateId: intakeSubmissions.templateId, appointmentId: intakeSubmissions.appointmentId, responses: intakeSubmissions.responses }).from(intakeSubmissions)
      .where(inArray(intakeSubmissions.clientId, Array.from(new Set(rows.map(row => row.clientId))))),
    getBusinessSettings(),
  ]);
  return rows.map(row => ({ ...appointmentReadiness(row, { paymentMode: settings?.paymentMode ?? "zelle",
    requireIntakeSigned: settings?.requireIntakeSigned ?? true, activeTemplateIds: templates.map(template => template.id),
    submittedTemplateIds: templates.filter(t => completionForAppointment(t, templates, submissions.filter(s => s.clientId === row.clientId), row.id)).map(t => t.id),
  }), perAppointmentForms: templates.filter(t => t.recurrence === "per_appointment" || t.role === "visit_checkin" || t.role === "full_intake").length }));
}
