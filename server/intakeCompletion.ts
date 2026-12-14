type Template = { id: number; recurrence?: string; role?: string; isActive?: boolean };
type Submission = { templateId: number; appointmentId?: number | null; responses?: Record<string, unknown> | string };
/** Only an explicit check-in answer requests a fresh full intake; no clinical inference. */
export function requiresFullIntakeForAppointment(templates: Template[], submissions: Submission[], appointmentId?: number | null): boolean {
  if (appointmentId == null) return false;
  const checkins = new Set(templates.filter(t => t.role === "visit_checkin").map(t => t.id));
  return submissions.some(s => {
    if (s.appointmentId !== appointmentId || !checkins.has(s.templateId)) return false;
    const responses = typeof s.responses === "string" ? JSON.parse(s.responses) : s.responses;
    return responses?.newIssues === "yes";
  });
}
export function intakeTemplateCompleted(template: Template, submissions: Submission[], appointmentId?: number | null, fullRequired = false): boolean {
  const scoped = template.recurrence === "per_appointment" || template.role === "visit_checkin" || (template.role === "full_intake" && fullRequired);
  return submissions.some(s => s.templateId === template.id && (!scoped || (appointmentId != null && s.appointmentId === appointmentId)));
}
export function validateCheckinFields(template: { role?: string; recurrence?: string; fields: unknown }) {
  if (template.role !== "visit_checkin") return;
  const fields = typeof template.fields === "string" ? JSON.parse(template.fields) : template.fields;
  const field = Array.isArray(fields) ? fields.find(f => f.id === "newIssues") : null;
  if (template.recurrence !== "per_appointment" || !field || !field.required || !["radio", "select"].includes(field.type) || !Array.isArray(field.options) || field.options.length !== 2 || !field.options.includes("yes") || !field.options.includes("no"))
    throw new Error("Visit check-ins must repeat per appointment and include a required radio/select field newIssues with options yes and no.");
}

export function completionForAppointment(template: Template, templates: Template[], submissions: Submission[], appointmentId?: number | null): boolean {
  const fullRequired = requiresFullIntakeForAppointment(templates, submissions, appointmentId);
  if (fullRequired && template.role === "visit_checkin" && !templates.some(t => t.role === "full_intake" && t.isActive !== false)) return false;
  return intakeTemplateCompleted(template, submissions, appointmentId, fullRequired);
}

/** An explicit trigger cannot disappear just because its required form was retired. */
export function intakeNeedsOwnerReview(templates: Template[], submissions: Submission[], appointmentId?: number | null): boolean {
  return requiresFullIntakeForAppointment(templates, submissions, appointmentId)
    && !templates.some(t => t.role === "full_intake" && t.isActive !== false);
}
