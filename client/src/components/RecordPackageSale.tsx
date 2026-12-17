import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

export default function RecordPackageSale({
  clientId,
  clientName,
}: {
  clientId: number;
  clientName: string;
}) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<{
    offer: {
      id: number;
      name: string;
      priceCents: number;
      sessionsTotal: number;
      expiresMonths: number;
    };
    saleId: string;
  }>();
  const [paid, setPaid] = useState(false);
  const utils = trpc.useUtils();
  const offers = trpc.packages.list.useQuery(undefined, { enabled: open });
  const selected = selection?.offer;
  const record = trpc.packages.recordSale.useMutation({
    onSuccess: () => {
      void utils.clients.get.invalidate({ id: clientId });
      void utils.packages.forAppointment.invalidate({clientId});
      void utils.invoices.list.invalidate();
      void utils.invoices.links.invalidate({ clientId });
      setSelection(undefined);
      setPaid(false);
      setOpen(false);
      toast.success("Package credits and paid invoice recorded.");
    },
  });
  if (!open)
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Record package sale
      </Button>
    );
  return (
    <div className="grid gap-3 max-w-lg">
      <p className="text-sm">
        Use this for a payment already collected outside online checkout. Check
        the client’s purchase history first. Saving adds credits and a paid
        invoice without taking payment.
      </p>
      <label>
        Offer purchased
        <select
          className="block w-full border rounded-md p-2 mt-1 bg-background"
          disabled={record.isPending}
          value={selected?.id ?? ""}
          onChange={e => {
            const offer = offers.data?.find(
              o => o.id === Number(e.target.value)
            );
            setSelection(
              offer ? { offer, saleId: crypto.randomUUID() } : undefined
            );
            setPaid(false);
            record.reset();
          }}
        >
          <option value="">Select a package</option>
          {offers.data?.map(o => (
            <option key={o.id} value={o.id}>
              {o.name} · {o.sessionsTotal} sessions · $
              {(o.priceCents / 100).toFixed(2)}
            </option>
          ))}
        </select>
      </label>
      {offers.isError && (
        <p role="alert">
          Offers unavailable.{" "}
          <button className="underline" onClick={() => void offers.refetch()}>
            Retry
          </button>
        </p>
      )}
      {selected && (
        <label className="flex gap-2 items-start text-sm">
          <input
            type="checkbox"
            checked={paid}
            disabled={record.isPending}
            onChange={e => setPaid(e.target.checked)}
          />
          I received ${(selected.priceCents / 100).toFixed(2)} from {clientName}{" "}
          for {selected.sessionsTotal} sessions valid for{" "}
          {selected.expiresMonths} months from today.
        </label>
      )}
      {record.isError && (
        <p role="alert">
          Couldn’t confirm the sale. Check purchases before opening a new sale.
          Retrying this selection uses the same receipt.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          disabled={
            !paid ||
            !selected ||
            !selection ||
            record.isPending ||
            offers.isError
          }
          onClick={() => {
            if (selected && selection && paid)
              record.mutate({
                clientId,
                packageId: selected.id,
                name: selected.name,
                saleId: selection.saleId,
                sessionsTotal: selected.sessionsTotal,
                priceCents: selected.priceCents,
                expiresMonths: selected.expiresMonths,
                paid: true,
              });
          }}
        >
          Save paid purchase
        </Button>
        <Button
          variant="outline"
          disabled={record.isPending}
          onClick={() => {
            setOpen(false);
            setPaid(false);
            setSelection(undefined);
            record.reset();
          }}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
