import { randomUUID } from "node:crypto";

// Only keyed references cross the local rehearsal channel. The archive
// process independently verifies the resulting rows using read-only SQL.
export type Change =
  | { kind: "remove"; ref: string }
  | { kind: "stop" | "text"; ref: string; proof: string; sender: string };

export interface RecoveryGate {
  write<T extends boolean | "accepted" | "conflict">(
    change: Change,
    commit: () => Promise<T>
  ): Promise<T>;
  read<T>(select: () => Promise<T>): Promise<T>;
}

// The hosted launcher has no recovery transport. This is a single-writer
// protocol for the local child and its independent fixture supervisor only.
export function localRecoveryGate(): RecoveryGate {
  if (!process.send || !process.connected) throw Error("Recovery unavailable");
  function request(operation: string, change?: Change, result?: unknown) {
    const id = randomUUID();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => finish(false), 5000);
      const reply = (value: { id?: string; ok?: boolean }) => {
        if (value?.id === id) finish(value.ok === true);
      };
      const disconnect = () => finish(false);
      function finish(ok: boolean) {
        clearTimeout(timer);
        process.off("message", reply);
        process.off("disconnect", disconnect);
        if (ok) resolve();
        else reject(Error("Recovery unavailable"));
      }
      process.on("message", reply);
      process.once("disconnect", disconnect);
      if (!process.connected) return disconnect();
      process.send!(
        { id, operation, change, result },
        (error: Error | null) => {
          if (error) disconnect();
        }
      );
    });
  }

  return serialRecoveryGate(request);
}

export function serialRecoveryGate(
  request: (
    operation: string,
    change?: Change,
    result?: unknown
  ) => Promise<void>
): RecoveryGate {
  let queue = Promise.resolve();
  function serial<T>(job: () => Promise<T>) {
    const result = queue.then(job);
    queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  return {
    read: select =>
      serial(async () => {
        await request("check");
        const value = await select();
        // Refuse a stale result if the source changed during the query.
        await request("check");
        return value;
      }),
    write: (change, commit) =>
      serial(async () => {
        // The durable intent survives a lost SQL response or process exit.
        // Only the matching idempotent operation may resolve that uncertainty.
        await request("begin", change);
        const result = await commit();
        await request("finish", change, result);
        return result;
      }),
  };
}
