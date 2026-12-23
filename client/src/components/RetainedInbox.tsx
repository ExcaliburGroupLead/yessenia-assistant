import { useEffect, useState, type ReactNode } from "react";
import { BUSINESS_TIMEZONE } from "@shared/const";
import { Button } from "@/components/ui/button";
import { ChevronDown, RefreshCw } from "lucide-react";

const activeMs = 30 * 86400000;
const endpoint = "/api/studio/inbox/sms";
const when = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIMEZONE,
  dateStyle: "medium",
  timeStyle: "short",
});
type Page = {
  items: {
    ref: string;
    from: string;
    body: string;
    receivedAt: number;
    stopped: boolean;
  }[];
  next: string | null;
};

export default function RetainedInbox({ fallback }: { fallback: ReactNode }) {
  // Keep owner content out of shared query caches, history, persistent
  // storage, client profiles and draft tools. Recheck access on restore.
  const [page, setPage] = useState<Page | "off" | "error" | null>(null);
  const [request, setRequest] = useState({ before: "" });
  const [confirm, setConfirm] = useState("");
  const [removing, setRemoving] = useState(false);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    function hide() {
      controller.abort();
      setPage(null);
      setConfirm("");
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) setRequest({ before: "" });
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    async function read() {
      try {
        const r = await fetch(
          endpoint +
            (request.before
              ? "?before=" + encodeURIComponent(request.before)
              : ""),
          {
            signal: controller.signal,
            cache: "no-store",
            redirect: "error",
            credentials: "same-origin",
          }
        );
        if (!r.ok) throw Error();
        const data = r.status === 204 ? "off" : await r.json();
        if (!controller.signal.aborted) setPage(data);
      } catch {
        if (!controller.signal.aborted) setPage("error");
      }
    }
    void read();
    return () => {
      controller.abort();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [request]);
  function load(before = "") {
    setPage(null);
    setConfirm("");
    setRequest({ before });
  }
  // Clear open cards at expiry even on a page left open overnight.
  // The database clock independently gates every read.
  useEffect(() => {
    if (!page || typeof page === "string" || !page.items.length) return;
    const next =
      Math.min(...page.items.map(item => item.receivedAt)) + activeMs;
    const prune = () => {
      const now = Date.now();
      if (next <= now) {
        setConfirm("");
        setPage(current =>
          current === page
            ? {
                ...page,
                items: page.items.filter(
                  item => item.receivedAt > now - activeMs
                ),
              }
            : current
        );
      } else {
        timeout = window.setTimeout(prune, Math.min(86400000, next - now));
      }
    };
    let timeout: number;
    prune();
    return () => window.clearTimeout(timeout);
  }, [page]);
  async function remove() {
    if (!confirm || removing) return;
    setRemoving(true);
    setWarning("");
    try {
      const r = await fetch(endpoint, {
        method: "DELETE",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: confirm }),
      });
      if (r.status !== 204) throw Error();
    } catch {
      setWarning(
        "Removal couldn’t be confirmed. Check the refreshed inbox before trying again."
      );
    } finally {
      setRemoving(false);
      load();
    }
  }
  if (page === "off") return fallback;
  return (
    <main className="px-5 sm:px-8 py-8 max-w-3xl">
      <p className="eyebrow mb-3">Inbox</p>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-medium">Unassigned texts</h1>
        <Button
          variant="outline"
          disabled={removing || page === null}
          onClick={() => load()}
        >
          <RefreshCw aria-hidden className="size-4" />
          Refresh
        </Button>
      </div>
      <p className="mt-3 text-muted-foreground">
        Review each inquiry here. People may share a number, so texts stay
        separate from client profiles. Replies, forwarding and AI are off.
      </p>
      {warning && (
        <p role="alert" className="mt-4">
          {warning}
        </p>
      )}
      {page === null ? (
        <p role="status" className="mt-6">
          Loading texts…
        </p>
      ) : page === "error" ? (
        <p role="alert" className="mt-6">
          Texts couldn’t be loaded. Refresh to check again.
        </p>
      ) : (
        <div className="mt-6 space-y-3">
          {page.items.length === 0 && <p>No texts on this page.</p>}
          {page.items.map(item => (
            <details
              key={item.ref}
              className="group rounded-xl border border-border bg-card"
            >
              <summary className="flex items-center gap-3 cursor-pointer p-4 rounded-xl focus-visible:ring-2">
                <span className="flex-auto">
                  <span className="block font-medium">
                    Text from •••• {item.from.slice(-4)}
                  </span>
                  <time
                    className="text-sm text-muted-foreground"
                    dateTime={new Date(item.receivedAt).toISOString()}
                  >
                    {when.format(item.receivedAt)} CT
                  </time>
                  {item.stopped && (
                    <span className="mt-1 block text-sm font-semibold">
                      SMS opted out
                    </span>
                  )}
                </span>
                <ChevronDown
                  aria-hidden
                  className="size-5 group-open:rotate-180"
                />
              </summary>
              <div className="border-t border-border p-4 space-y-3">
                <p className="font-medium">{item.from}</p>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {item.body}
                </p>
                {confirm === item.ref ? (
                  <div className="space-y-2">
                    <p>
                      Remove this text and its sender number from the active
                      inbox? The receipt and any opt-out stay on file. Backups
                      may still contain this text.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={removing}
                        variant="outline"
                        onClick={() => setConfirm("")}
                      >
                        Keep text
                      </Button>
                      <Button
                        disabled={removing}
                        variant="destructive"
                        onClick={remove}
                      >
                        {removing ? "Removing…" : "Confirm removal"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    disabled={removing}
                    onClick={() => setConfirm(item.ref)}
                  >
                    Remove text
                  </Button>
                )}
              </div>
            </details>
          ))}
          <div className="flex gap-2">
            {request.before && (
              <Button
                disabled={removing}
                variant="outline"
                onClick={() => load()}
              >
                Newest texts
              </Button>
            )}
            {page.next && (
              <Button
                disabled={removing}
                variant="outline"
                onClick={() => load(page.next!)}
              >
                Older texts
              </Button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
