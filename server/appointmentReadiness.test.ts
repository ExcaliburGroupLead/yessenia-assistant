import { describe, expect, it, vi } from "vitest";
import { appointmentReadiness } from "./appointmentReadiness";
const base = { id: 1, clientPackageId: null, depositStatus: "none" as const };
const options = { paymentMode: "zelle" as const, requireIntakeSigned: true, activeTemplateIds: [1, 2], submittedTemplateIds: [1] };
describe("owner booking requirements", () => {
  it("shows Zelle at visit without falsely recording payment", () => {
    expect(appointmentReadiness(base, options)).toMatchObject({ paymentLabel: "Zelle at visit", formsOnFile: 1, activeForms: 2, intakeComplete: false });
  });
  it("counts template presence, deduplicates submissions and ignores inactive forms", () => {
    expect(appointmentReadiness(base, { ...options, submittedTemplateIds: [1, 1, 2, 99] })).toMatchObject({ formsOnFile: 2, intakeComplete: true });
  });
  it("keeps optional forms visible without presenting them as a booking gate", () => {
    expect(appointmentReadiness(base, { ...options, requireIntakeSigned: false })).toMatchObject({ intakeRequired: false, formsOnFile: 1 });
  });
  it("does not require nonexistent active forms", () => {
    expect(appointmentReadiness(base, { ...options, activeTemplateIds: [] })).toMatchObject({ activeForms: 0, intakeComplete: true });
  });
  it("package coverage takes precedence over online payment configuration", () => {
    expect(appointmentReadiness({ ...base, clientPackageId: 3 }, { ...options, paymentMode: "stripe" }).paymentLabel).toBe("Covered by package");
  });
  it.each([["paid", "Payment recorded"], ["pending", "Online payment pending"], ["failed", "Online payment failed"], ["refunded", "Payment refunded"]] as const)("shows persisted %s payment even if current settings change", (depositStatus, paymentLabel) => {
    expect(appointmentReadiness({ ...base, depositStatus }, options).paymentLabel).toBe(paymentLabel);
  });
});
