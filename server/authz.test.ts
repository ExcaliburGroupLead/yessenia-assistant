import { afterEach, describe, expect, it } from "vitest";
import { ENV } from "./_core/env";
import { effectiveRole, isOwnerIdentity, ownerAllowlistConfigured, withEffectiveRole } from "./_core/authz";

const origEmail = ENV.ownerEmail;
const origOpenId = ENV.ownerOpenId;
afterEach(() => {
  (ENV as { ownerEmail: string }).ownerEmail = origEmail;
  (ENV as { ownerOpenId: string }).ownerOpenId = origOpenId;
});

const set = (email: string, openId = "") => {
  (ENV as { ownerEmail: string }).ownerEmail = email;
  (ENV as { ownerOpenId: string }).ownerOpenId = openId;
};

const yessie = { openId: "google_111", email: "yessie@example.com", role: "user" as const };
const parth = { openId: "google_222", email: "parth.k.bhateja@gmail.com", role: "admin" as const };

describe("owner allowlist", () => {
  it("is unconfigured when both variables are empty", () => {
    set("");
    expect(ownerAllowlistConfigured()).toBe(false);
  });

  it("keeps stored roles when unconfigured (local dev)", () => {
    set("");
    expect(effectiveRole(parth)).toBe("admin");
    expect(effectiveRole(yessie)).toBe("user");
  });

  it("grants admin to the allowlisted email, case-insensitively", () => {
    set("YESSIE@Example.com");
    expect(effectiveRole(yessie)).toBe("admin");
  });

  it("revokes a stored admin whose email left the allowlist", () => {
    set("yessie@example.com");
    expect(effectiveRole(parth)).toBe("user");
    expect(withEffectiveRole(parth).role).toBe("user");
  });

  it("supports a comma-separated transition list", () => {
    set(" yessie@example.com , parth.k.bhateja@gmail.com ");
    expect(effectiveRole(yessie)).toBe("admin");
    expect(effectiveRole(parth)).toBe("admin");
  });

  it("matches by pinned open id too", () => {
    set("", "google_111");
    expect(ownerAllowlistConfigured()).toBe(true);
    expect(effectiveRole(yessie)).toBe("admin");
    expect(effectiveRole(parth)).toBe("user");
  });

  it("treats a null email as non-owner when configured", () => {
    set("yessie@example.com");
    expect(isOwnerIdentity({ openId: "x", email: null })).toBe(false);
  });

  it("returns the same object when the role already matches", () => {
    set("yessie@example.com");
    const promoted = { ...yessie, role: "admin" as const };
    expect(withEffectiveRole(promoted)).toBe(promoted);
  });
});
