import { describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
vi.mock("./appointmentReadiness", () => ({ getAppointmentReadiness: vi.fn(async () => []) }));
import { getAppointmentReadiness } from "./appointmentReadiness";
import { appRouter } from "./routers";
const caller = (role?: "admin" | "user") => appRouter.createCaller({ user: role ? { id: 1, role } : null, req: {}, res: {} } as TrpcContext);
describe("owner requirements access", () => {
  it.each([undefined, "user"] as const)("rejects non-admin access (%s)", async role => {
    await expect(caller(role).appointments.readiness({ appointmentIds: [1] })).rejects.toThrow();
    expect(getAppointmentReadiness).not.toHaveBeenCalled();
  });
  it("allows owner read and bounds its size", async () => {
    await expect(caller("admin").appointments.readiness({ appointmentIds: [1, 2] })).resolves.toEqual([]);
    expect(getAppointmentReadiness).toHaveBeenCalledWith([1, 2]);
    await expect(caller("admin").appointments.readiness({ appointmentIds: Array.from({ length: 101 }, (_, i) => i + 1) })).rejects.toThrow();
  });
});
