import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertMockOutboxDatabase,
  createMockOutboxWorker,
} from "./outboxWorker";
const database = (config: unknown) =>
  ({ $client: { pool: { config: { connectionConfig: config } } } }) as any;
afterEach(() => vi.unstubAllEnvs());
describe("mock outbox boundary", () => {
  it.each(["127.0.0.1", "localhost", "::1", "[::1]"])(
    "accepts actual local mysql2 pool config %s",
    host => {
      vi.stubEnv("NODE_ENV", "test");
      expect(() => assertMockOutboxDatabase(database({ host }))).not.toThrow();
    }
  );
  it("uses the connected client's config rather than a local-looking environment URL", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABASE_URL", "mysql://root@127.0.0.1/local");
    expect(() =>
      assertMockOutboxDatabase(database({ host: "remote.invalid" }))
    ).toThrow("LOCAL_DATABASE_REQUIRED");
  });
  it.each([
    {},
    { host: "127.0.0.1", socketPath: "/tmp/mysql.sock" },
    { host: "127.0.0.1.evil.invalid" },
    { host: "localhost", stream: () => null },
  ])("fails closed on unverified config", config => {
    expect(() => assertMockOutboxDatabase(database(config))).toThrow(
      "LOCAL_DATABASE_REQUIRED"
    );
  });
  it("rejects production even with a local db and messaging mock flag", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MESSAGING_MOCK", "on");
    expect(() =>
      assertMockOutboxDatabase(database({ host: "127.0.0.1" }))
    ).toThrow("PRODUCTION_FORBIDDEN");
  });
  it("rejects adapters whose mode is not mock before any DB query", () => {
    vi.stubEnv("NODE_ENV", "test");
    expect(() =>
      createMockOutboxWorker(database({ host: "localhost" }), {
        adapters: {
          booking_notice: {
            mode: "live",
            replaySafety: "idempotent",
            deliver: vi.fn(),
          } as any,
        },
      })
    ).toThrow("ADAPTER_REQUIRED");
  });
});
