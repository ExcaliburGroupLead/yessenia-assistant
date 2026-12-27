import { beforeEach, afterEach, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  ensureUserClientLink: vi.fn(async () => 7),
  cancelAppointmentWithPackageReturn: vi.fn(),
  updateAppointment: vi.fn(),
  getClientById: vi.fn(async () => ({ id: 7, name: "Synthetic client" })),
  createNotification: vi.fn(),
}));
vi.mock("./_core/notification", () => ({
  notifyOwner: vi.fn(async () => true),
}));
vi.mock("./webhooks", async original => ({
  ...(await original<typeof import("./webhooks")>()),
  alertOwnerSms: vi.fn(async () => undefined),
}));
vi.mock("./waitlist", () => ({
  notifyWaitlistForFreedSlot: vi.fn(async () => undefined),
}));
vi.mock("./integrations/stripe", async original => ({
  ...(await original<typeof import("./integrations/stripe")>()),
  refundDeposit: vi.fn(),
}));
import {
  cancelAppointmentWithPackageReturn,
  updateAppointment,
  createNotification,
} from "./db";
import { refundDeposit } from "./integrations/stripe";
import { notifyOwner } from "./_core/notification";
import { alertOwnerSms } from "./webhooks";
import { appRouter } from "./routers";
const caller = () =>
  appRouter.createCaller({
    user: { id: 7, role: "user" },
    req: {},
    res: {},
  } as TrpcContext);
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-01T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());
const cases = [
  {
    name: "unpaid pay at visit inside cutoff",
    hours: 23,
    status: "none",
    amount: null,
    packageId: null,
    reference: null,
    refund: false,
    review: false,
    note: "no separate paid deposit recorded",
    attempt: false,
  },
  {
    name: "unpaid package inside cutoff",
    hours: 23,
    status: "none",
    amount: null,
    packageId: 8,
    reference: null,
    refund: false,
    review: false,
    note: "no separate paid deposit recorded",
    attempt: false,
  },
  {
    name: "package paid marker without money",
    hours: 23,
    status: "paid",
    amount: 0,
    packageId: 8,
    reference: null,
    refund: false,
    review: false,
    note: "no separate paid deposit recorded",
    attempt: false,
  },
  {
    name: "paid under 24h",
    hours: 23,
    status: "paid",
    amount: 5000,
    packageId: null,
    reference: "pi_synthetic",
    refund: false,
    review: false,
    note: "inside 24h",
    attempt: false,
  },
  ...[24, 30].map(hours => ({
    name: "paid at " + hours + "h",
    hours,
    status: "paid",
    amount: 5000,
    packageId: null,
    reference: "pi_synthetic",
    refund: true,
    review: false,
    note: "refund request accepted",
    attempt: true,
  })),
  {
    name: "paid at60h refund accepted",
    hours: 60,
    status: "paid",
    amount: 5000,
    packageId: null,
    reference: "pi_synthetic",
    refund: true,
    review: false,
    note: "refund request accepted",
    attempt: true,
  },
  {
    name: "paid at60h refund failed",
    hours: 60,
    status: "paid",
    amount: 5000,
    packageId: null,
    reference: "pi_synthetic",
    refund: false,
    review: true,
    note: "automatic refund not confirmed",
    attempt: true,
  },
  {
    name: "paid at60h missing reference",
    hours: 60,
    status: "paid",
    amount: 5000,
    packageId: null,
    reference: null,
    refund: false,
    review: true,
    note: "review payment reference",
    attempt: false,
  },
];
it.each(cases)("$name: truthful result and unchanged actions", async c => {
  const appointment = {
    id: 19,
    clientId: 7,
    startTime: new Date(Date.now() + c.hours * 3600000),
    serviceType: "Synthetic visit",
    depositStatus: c.status,
    depositAmountCents: c.amount,
    clientPackageId: c.packageId,
    stripePaymentIntentId: c.reference,
    googleEventId: null,
  };
  vi.mocked(cancelAppointmentWithPackageReturn).mockResolvedValue({
    appointment,
    cancelled: true,
    // Exercise the fallback for a result without a recorded cutoff.
  } as any);
  vi.mocked(refundDeposit).mockResolvedValue(
    c.refund
      ? { success: true }
      : { success: false, error: "Synthetic provider failure" }
  );
  const response = await caller().account.cancelAppointment({
    appointmentId: 19,
  });
  expect(response).toMatchObject({
    success: true,
    refunded: c.refund,
    refundNeedsReview: c.review,
    withinFreeWindow: c.hours >= 24,
  });
  expect(cancelAppointmentWithPackageReturn).toHaveBeenCalledTimes(1);
  expect(cancelAppointmentWithPackageReturn).toHaveBeenCalledWith(19, 7);
  expect(refundDeposit).toHaveBeenCalledTimes(c.attempt ? 1 : 0);
  if (c.attempt) expect(refundDeposit).toHaveBeenCalledWith("pi_synthetic");
  expect(updateAppointment).toHaveBeenCalledTimes(c.refund ? 1 : 0);
  if (c.refund)
    expect(updateAppointment).toHaveBeenCalledWith(19, {
      depositStatus: "refunded",
    });
  expect(notifyOwner).toHaveBeenCalledWith(
    expect.objectContaining({ content: expect.stringContaining(c.note) })
  );
  expect(createNotification).toHaveBeenCalledWith(
    expect.objectContaining({ body: expect.stringContaining(c.note) })
  );
  expect(alertOwnerSms).toHaveBeenCalledWith(expect.stringContaining(c.note), {
    clientId: 7,
  });
  expect(JSON.stringify(vi.mocked(notifyOwner).mock.calls)).not.toMatch(
    /deposit retained|no deposit to refund/
  );
});
it("retry of a cancelled paid appointment reports review without repeating actions", async () => {
  vi.mocked(cancelAppointmentWithPackageReturn).mockResolvedValue({
    cancelled: false,
    withinFreeWindow: true,
    appointment: {
      id: 19,
      startTime: new Date(Date.now() + 60 * 3600000),
      depositStatus: "paid",
      depositAmountCents: 5000,
      clientPackageId: null,
    },
  } as any);
  expect(
    await caller().account.cancelAppointment({ appointmentId: 19 })
  ).toMatchObject({ refunded: false, refundNeedsReview: true });
  expect(refundDeposit).not.toHaveBeenCalled();
  expect(notifyOwner).not.toHaveBeenCalled();
  expect(updateAppointment).not.toHaveBeenCalled();
});
