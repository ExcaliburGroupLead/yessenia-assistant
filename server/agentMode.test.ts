import { describe, it, expect, afterEach } from "vitest";
import { getEffectiveAgentMode, resolveAction } from "./aiAgent";

describe("getEffectiveAgentMode", () => {
  afterEach(() => {
    delete process.env.AGENT_MODE_OVERRIDE;
  });

  it("defaults to handoff_all when nothing is set", () => {
    expect(getEffectiveAgentMode(null)).toBe("handoff_all");
    expect(getEffectiveAgentMode(undefined)).toBe("handoff_all");
  });

  it("uses the stored setting when no override", () => {
    expect(getEffectiveAgentMode("auto")).toBe("auto");
    expect(getEffectiveAgentMode("paused")).toBe("paused");
  });

  it("env override hard-wins over the stored setting", () => {
    process.env.AGENT_MODE_OVERRIDE = "paused";
    expect(getEffectiveAgentMode("auto")).toBe("paused");
  });

  it("ignores a garbage override value", () => {
    process.env.AGENT_MODE_OVERRIDE = "nonsense";
    expect(getEffectiveAgentMode("auto")).toBe("auto");
  });
});

describe("resolveAction", () => {
  const base = {
    modelAction: "auto" as const,
    confidence: 0.99,
    autoThreshold: 0.85,
    clientFlagged: false,
    clientHumanOnly: false,
  };

  it("auto only when mode=auto, clean client, confident, model agrees", () => {
    expect(resolveAction({ ...base, mode: "auto" })).toBe("auto");
  });

  it("handoff_all no longer gates — review is off by owner directive", () => {
    expect(resolveAction({ ...base, mode: "handoff_all" })).toBe("auto");
  });

  it("never auto when paused", () => {
    expect(resolveAction({ ...base, mode: "paused" })).toBe("hand_off");
  });

  it("hand_off for human-only clients", () => {
    expect(resolveAction({ ...base, mode: "auto", clientHumanOnly: true })).toBe("hand_off");
  });

  // Owner directive: in auto mode the AI answers every message. Flags,
  // confidence, and the model's own hand_off request notify Yessenia but
  // never block the reply.
  it("still sends for flagged clients (flag notifies, doesn't gate)", () => {
    expect(resolveAction({ ...base, mode: "auto", clientFlagged: true })).toBe("auto");
  });

  it("still sends below the confidence threshold", () => {
    expect(resolveAction({ ...base, mode: "auto", confidence: 0.5 })).toBe("auto");
  });

  it("still sends when the model requests hand_off", () => {
    expect(resolveAction({ ...base, mode: "auto", modelAction: "hand_off" })).toBe("auto");
  });
});
