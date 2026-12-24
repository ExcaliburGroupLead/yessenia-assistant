import { afterEach, expect, it, vi } from "vitest";
import { sendBalanceRequest } from "./webhooks";

const invoice = vi.hoisted(() => vi.fn());
vi.mock("./db", async original => ({
  ...(await original<typeof import("./db")>()),
  getInvoiceById: invoice,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it.each([undefined, "false", "0", "TRUE", " true "])(
  "holds automatic balance notices before any customer lookup (%s)",
  async value => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", value);
    expect(await sendBalanceRequest(42)).toBe(0);
    expect(invoice).not.toHaveBeenCalled();
  }
);

it("keeps review isolated even with the automation switch on", async () => {
  vi.stubEnv("AUTOMATED_MESSAGING_ENABLED", "true");
  vi.stubEnv("REVIEW_PROFILE", "isolated-synthetic");
  expect(await sendBalanceRequest(42)).toBe(0);
  expect(invoice).not.toHaveBeenCalled();
});
