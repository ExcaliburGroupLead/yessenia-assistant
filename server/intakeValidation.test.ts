import { describe, expect, it } from "vitest";
import { validateIntakeResponses } from "./intakeValidation";
import type { IntakeFormTemplate } from "../drizzle/schema";

type Field = IntakeFormTemplate["fields"][number];
const field = (type: Field["type"], required = true): Field => ({
  id: "answer", type, required, label: "Answer", options: ["Yes", "No"],
});

describe("stored intake template validation", () => {
  it.each(["text", "textarea", "signature", "date", "select", "radio"] as const)(
    "rejects missing, blank and structured %s answers", (type) => {
      for (const value of [undefined, null, "", "  ", {}, [], true]) {
        expect(() => validateIntakeResponses([field(type)], { answer: value })).toThrow();
      }
    },
  );
  it("requires affirmative consent for required checkboxes", () => {
    for (const answer of [false, "true", 1, undefined]) {
      expect(() => validateIntakeResponses([field("checkbox")], { answer })).toThrow();
    }
    expect(validateIntakeResponses([field("checkbox")], { answer: true }).responses).toEqual({ answer: true });
    expect(validateIntakeResponses([field("checkbox", false)], { answer: false }).responses).toEqual({ answer: false });
  });
  it.each(["select", "radio"] as const)("accepts only defined %s choices", (type) => {
    expect(() => validateIntakeResponses([field(type)], { answer: "Other" })).toThrow();
    expect(validateIntakeResponses([field(type)], { answer: "No" }).responses).toEqual({ answer: "No" });
  });
  it("rejects impossible calendar dates without inventing age or future-date limits", () => {
    for (const answer of ["2026-02-30", "2026-13-01", "11/03/2026", "not a date"]) {
      expect(() => validateIntakeResponses([field("date")], { answer })).toThrow();
    }
    expect(validateIntakeResponses([field("date")], { answer: "2028-02-29" }).responses).toEqual({ answer: "2028-02-29" });
  });
  it("records signatures only from populated signature fields", () => {
    expect(validateIntakeResponses([field("text")], { answer: "QA", isSigned: true }).signed).toBe(false);
    expect(validateIntakeResponses([field("signature")], { answer: " QA Client " })).toEqual({ responses: { answer: "QA Client" }, signed: true });
  });
  it("ignores display content and unknown keys, and permits blank optional fields", () => {
    expect(validateIntakeResponses([
      field("paragraph"), { ...field("heading"), id: "heading" },
      { ...field("text", false), id: "optional" },
    ], { answer: "forged paragraph", unrelated: "ignored", optional: " " })).toEqual({ responses: {}, signed: false });
  });
});
