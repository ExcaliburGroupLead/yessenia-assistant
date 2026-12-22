import { ownerTrial, dashboardOnly, setupOnly } from "@/dashboardMode";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type Draft = {
  id?: number;
  name: string;
  category: string | null;
  tagline: string | null;
  priceCents: number;
  sessionsTotal: number;
  savingsCents: number;
  bullets: string[];
  kind: "package" | "membership";
  expiresMonths: number;
  isActive: boolean;
  sortOrder: number;
};
const empty: Draft = {
  name: "",
  category: "",
  tagline: "",
  priceCents: 10000,
  sessionsTotal: 4,
  savingsCents: 0,
  bullets: [],
  kind: "package",
  expiresMonths: 6,
  isActive: true,
  sortOrder: 0,
};
export default function PackageManagement() {
  const utils = trpc.useUtils();
  const list = trpc.packages.adminList.useQuery();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saved = () => {
    setDraft(null);
    setError(null);
    void list.refetch();
    void utils.packages.list.invalidate();
    toast.success("Package saved");
  };
  const create = trpc.packages.create.useMutation({
    onSuccess: saved,
    onError: e => setError(e.message),
  });
  const update = trpc.packages.update.useMutation({
    onSuccess: saved,
    onError: e => setError(e.message),
  });
  const busy = create.isPending || update.isPending;
  return (
    <section id="package-management" className="space-y-5">
      <div>
        <h2 className="text-xl font-medium">Package catalog</h2>
        <p className="text-sm text-white/60 mt-2">
          {dashboardOnly ? "Manage studio offers here. Public checkout is off." : "Manage the offers shown under Services."} Hiding an offer removes it
          from new purchases. Existing purchase records and credits are
          retained. Choose the number of sessions when creating an offer.
          {setupOnly ? "Saving an offer does not record a sale or use a session." : "Booking with that purchase uses one session automatically."}
        </p>
      </div>
      <Button
        disabled={busy}
        onClick={() => {
          setDraft({ ...empty });
          setError(null);
        }}
      >
        Add package
      </Button>
      {list.isLoading && <p>Loading packages…</p>}
      {list.isError && (
        <p role="alert">
          Packages could not be loaded.{" "}
          <Button variant="outline" onClick={() => list.refetch()}>
            Retry
          </Button>
        </p>
      )}
      {draft && (
        <form
          key={draft.id ?? "new"}
          className="space-y-4 rounded-xl border border-border p-5"
          onSubmit={e => {
            e.preventDefault();
            setError(null);
            const { id, ...values } = draft;
            if (id) update.mutate({ id, ...values });
            else create.mutate(values);
          }}
        >
          <h3>{draft.id ? "Edit package" : "New package"}</h3>
          <label className="block">
            Name
            <Input
              required
              maxLength={255}
              value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label className="block">
            Category
            <Input
              value={draft.category ?? ""}
              onChange={e => setDraft({ ...draft, category: e.target.value })}
            />
          </label>
          <label className="block">
            Description
            <Input
              value={draft.tagline ?? ""}
              onChange={e => setDraft({ ...draft, tagline: e.target.value })}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["priceCents", "savingsCents"] as const).map(key => (
              <label key={key}>
                {key === "priceCents" ? "Price (USD)" : "Savings shown (USD)"}
                <Input
                  type="number"
                  required
                  step="0.01"
                  min={key === "priceCents" ? "0.01" : "0"}
                  defaultValue={(draft[key] / 100).toFixed(2)}
                  onChange={e =>
                    setDraft({
                      ...draft,
                      [key]: Math.round(Number(e.target.value) * 100),
                    })
                  }
                />
              </label>
            ))}
            {(
              [
                ["sessionsTotal", "Number of sessions", 1],
                ["expiresMonths", "Expires after (months)", 1],
                ["sortOrder", "Display order", 0],
              ] as const
            ).map(([key, label, min]) => (
              <label key={key}>
                {label}
                <Input
                  required
                  type="number"
                  min={min}
                  step="1"
                  value={draft[key]}
                  onChange={e =>
                    setDraft({ ...draft, [key]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
          <label className="block">
            Type
            <select
              disabled={draft.id != null}
              className="block bg-background border rounded p-2"
              value={draft.kind}
              onChange={e =>
                setDraft({ ...draft, kind: e.target.value as Draft["kind"] })
              }
            >
              <option value="package">Package</option>
              <option value="membership">Membership</option>
            </select>
            {draft.id != null && (
              <span className="block text-xs text-white/60">
                Type is fixed for existing offers to preserve purchase grouping.
              </span>
            )}
          </label>
          <label className="block">
            Features (one per line)
            <textarea
              className="block w-full bg-background border rounded p-2"
              value={draft.bullets.join("\n")}
              onChange={e =>
                setDraft({ ...draft, bullets: e.target.value.split("\n") })
              }
            />
          </label>
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={draft.isActive}
              onChange={e => setDraft({ ...draft, isActive: e.target.checked })}
            />
            Available for new purchases
          </label>
          <p className="text-sm text-white/60">
            Catalog edits do not grant credits or change recorded purchases.
            Changes to the name, price, credits or expiry create a new offer and
            hide the previous one. Customers who already opened checkout keep
            their original terms.
          </p>
          {error && (
            <p role="alert" className="text-red-300">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save package"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {!list.isLoading && !list.isError && !list.data?.length && (
        <p>No packages yet. {setupOnly || ownerTrial ? "Add an offer to the studio catalog." : "Add an offer to publish it under Services."}</p>
      )}
      <div className="space-y-3">
        {list.data?.map(pkg => (
          <div
            key={pkg.id}
            className="rounded-xl border border-border p-4 flex justify-between gap-4"
          >
            <div>
              <h3 className="font-medium">{pkg.name}</h3>
              <span className="text-xs text-muted-foreground">Offer #{pkg.id}</span>
              <p className="text-sm text-white/60">
                {pkg.sessionsTotal} sessions · $
                {(pkg.priceCents / 100).toFixed(2)} · {pkg.expiresMonths} months
                · {pkg.isActive ? "Visible" : "Hidden"}
              </p>
            </div>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => {
                setDraft({
                  ...pkg,
                  bullets: Array.isArray(pkg.bullets) ? pkg.bullets : [],
                });
                setError(null);
              }}
            >
              Edit
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}
