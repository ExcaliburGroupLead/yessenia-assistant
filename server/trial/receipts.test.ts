import { expect, test, vi } from "vitest";
import { receiver, seal, unseal } from "./receipts";

test("a trial endpoint secret stays bound to its origin and server key", () => {
  const origin = "https://example.test";
  const data = { id: "we_fixture", secret: "whsec_fixture" };
  const saved = seal(data, "fixture-a", origin);
  expect(saved.includes(data.secret)).toBe(false);
  expect(unseal(saved, "fixture-a", origin)).toEqual(data);
  expect(() => unseal(saved, "fixture-b", origin)).toThrow();
  expect(() => unseal(saved, "fixture-a", "https://other.test")).toThrow();
});
test("wrong target or absent sandbox endpoint cannot accept a receipt", async () => {
  const request = vi.fn();
  expect(() =>
    receiver(
      new URL("mysql://localhost/original"),
      "https://example.test",
      "fixture",
      undefined,
      request
    )
  ).toThrow();
  const r = receiver(
    new URL("mysql://localhost/yessie_owner_trial_v1"),
    "https://example.test",
    "fixture",
    undefined,
    request
  );
  expect(await r.handle(Buffer.from("{}"), "ignored")).toBe(503);
  expect(request).not.toHaveBeenCalled();
});
