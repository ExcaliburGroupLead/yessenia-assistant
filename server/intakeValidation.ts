import type { IntakeFormTemplate } from "../drizzle/schema";

/** Validate against the stored template, never the browser's isSigned flag. */
export function validateIntakeResponses(
  fields: IntakeFormTemplate["fields"],
  responses: Record<string, unknown>,
): { responses: Record<string, unknown>; signed: boolean } {
  const validated: Record<string, unknown> = {};
  let signed = false;

  for (const field of fields) {
    if (field.type === "heading" || field.type === "paragraph") continue;
    const value = responses[field.id];
    const missing = value === undefined || value === null ||
      (typeof value === "string" && value.trim() === "");
    if (missing) {
      if (field.required) throw new Error(`${field.label} is required.`);
      continue;
    }

    if (field.type === "checkbox") {
      if (typeof value !== "boolean") throw new Error(`${field.label} must be a checkbox response.`);
      if (field.required && !value) throw new Error(`${field.label} must be checked.`);
      validated[field.id] = value;
      continue;
    }

    if (typeof value !== "string") throw new Error(`${field.label} must be text.`);
    const text = value.trim();
    if ((field.type === "select" || field.type === "radio") &&
        !field.options?.includes(text)) {
      throw new Error(`Choose a valid option for ${field.label}.`);
    }
    if (field.type === "date") {
      const date = new Date(`${text}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== text) {
        throw new Error(`${field.label} must be a valid date.`);
      }
    }
    if (field.type === "signature") signed = true;
    validated[field.id] = text;
  }

  return { responses: validated, signed };
}
