import { describe, expect, it } from "vitest";
import { createWaitlistRequests } from "../client/src/lib/waitlistRequests";

const data = {
  name: "Synthetic",
  phone: "2025550110",
  email: "join@example.test",
  serviceName: "Massage",
  durationMinutes: 60,
  preferredDate: "2027-01-04",
  smsConsent: true,
};

function fixture() {
  const saved = new Map<string, string>();
  let denied = false;
  const create = () =>
    createWaitlistRequests(() => {
      if (denied) throw Error("Unavailable");
      return {
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => {
          saved.set(key, value);
        },
        removeItem: (key: string) => {
          saved.delete(key);
        },
      };
    });
  return {
    create,
    saved,
    deny: (value: boolean) => {
      denied = value;
    },
  };
}
describe("unacknowledged waitlist attempts", () => {
  it("retains only opaque values across remounts until acknowledgement", async () => {
    const { create, saved } = fixture();
    const first = await create()("booking", data);
    expect(saved.size).toBe(1);
    expect(JSON.stringify([...saved])).not.toMatch(
      /Synthetic|2025550110|join@example|Massage|2027-01/
    );
    const retry = await create()("booking", data);
    expect(retry.requestId).toBe(first.requestId);
    retry.complete();
    expect(saved.size).toBe(0);
    expect((await create()("booking", data)).requestId).not.toBe(
      first.requestId
    );
  });
  it("separates intended changes and keeps earlier unacknowledged requests intact", async () => {
    const attempt = fixture().create();
    const a = await attempt("booking", data);
    for (const edit of [
      { preferredDate: "2027-01-05" },
      { serviceName: "Other" },
      { notes: "Example" },
      { email: "other@example.test" },
    ]) {
      const b = await attempt("booking", { ...data, ...edit });
      expect(b.requestId).not.toBe(a.requestId);
      b.complete();
    }
    expect((await attempt("other", data)).requestId).not.toBe(a.requestId);
    expect((await attempt("booking", data)).requestId).toBe(a.requestId);
  });
  it("keeps the same mounted identity if storage fails or recovers", async () => {
    const f = fixture();
    const attempt = f.create();
    f.deny(true);
    const first = await attempt("booking", data);
    f.deny(false);
    expect((await attempt("booking", data)).requestId).toBe(first.requestId);
    expect((await f.create()("booking", data)).requestId).toBe(first.requestId);
    f.deny(true);
    expect(() => first.complete()).not.toThrow();
    expect((await attempt("booking", data)).requestId).not.toBe(
      first.requestId
    );
  });
});
