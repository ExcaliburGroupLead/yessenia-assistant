type RequestStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function operationKey(id: number, previous: string | Date, next: string) {
  return `reschedule:${id}:${new Date(previous).toISOString()}:${new Date(next).toISOString()}`;
}

/** One instance per Account mount. Memory wins once an operation has an ID.
 * Session storage adds reload replay when available, never a prerequisite to send.
 * Without persistence, reload recovery must use refreshed appointment truth.
 */
export function createRescheduleRequests(
  storage: () => RequestStorage = () => sessionStorage,
  newId: () => string = () => crypto.randomUUID(),
) {
  const pending = new Map<string, string>();
  return {
    requestId(id: number, previous: string | Date, next: string) {
      const key = operationKey(id, previous, next);
      let value = pending.get(key);
      if (!value) {
        try { value = storage().getItem(key) ?? undefined; } catch { /* Storage may be denied. */ }
        if (!value) value = newId();
        pending.set(key, value);
      }
      // Also persist the same identity if access has recovered since first send.
      try { storage().setItem(key, value); } catch { /* Keep mount-local identity. */ }
      return value;
    },
    complete(id: number, previous: string | Date, next: string) {
      const key = operationKey(id, previous, next);
      pending.delete(key);
      try { storage().removeItem(key); } catch { /* Never hide an accepted move. */ }
    },
  };
}
