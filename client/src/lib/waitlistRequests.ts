type RequestStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Only unacknowledged attempts need reload recovery. Scope the fingerprint
// to this booking flow and keep the form and contact details out of storage.
export function createWaitlistRequests(
  storage: () => RequestStorage = () => sessionStorage
) {
  const pending = new Map<string, string | null>();
  return async (bookingId: string, form: object) => {
    const bytes = new TextEncoder().encode(JSON.stringify([bookingId, form]));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const key =
      "yessie-waitlist:" +
      Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
    let id = pending.get(key);
    if (id === undefined) {
      try {
        id = storage().getItem(key);
      } catch {
        /* Memory still covers ordinary retry. */
      }
    }
    const requestId =
      id &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        id
      )
        ? id
        : crypto.randomUUID();
    pending.set(key, requestId);
    try {
      storage().setItem(key, requestId);
    } catch {
      /* Do not change identity. */
    }
    return {
      requestId,
      complete() {
        if (pending.get(key) !== requestId) return;
        pending.set(key, null);
        try {
          if (storage().getItem(key) === requestId) storage().removeItem(key);
        } catch {
          /* Never hide a successful response. */
        }
      },
    };
  };
}
