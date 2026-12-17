import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";

/** Open only on request. Unmount the private image and clear it on close. */
export default function VisitPayment() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Show Zelle at visit
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent
          opaqueOverlay
          className="max-w-sm max-h-[95dvh] overflow-y-auto text-center"
          aria-describedby={undefined}
        >
          <DialogTitle>Pay at your visit</DialogTitle>
          <PrivateDetails />
          <Button onClick={() => setOpen(false)}>Hide payment details</Button>
        </DialogContent>
      )}
    </Dialog>
  );
}

function PrivateDetails() {
  const details = trpc.settings.visitPayment.useQuery(undefined, {
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (details.isPending) return <p role="status">Loading payment details…</p>;
  if (details.isError || !details.data)
    return (
      <p role="alert">
        Payment details unavailable. Check your sign-in and payment settings.
      </p>
    );
  const { name, phone, qr } = details.data;
  if (!qr && !phone)
    return (
      <p>
        Use your banking app to show your Zelle code. Studio payment details
        haven’t been configured here.
      </p>
    );
  return (
    <>
      {qr && (
        <img
          className="w-64 mx-auto bg-white p-3 rounded-xl"
          src={qr}
          alt="Zelle QR code"
        />
      )}
      {name && <p className="text-lg font-medium">{name}</p>}
      {phone && <p>{phone}</p>}
      <p className="text-sm text-muted-foreground">
        Verify the recipient in your banking app before sending. This page does
        not collect or confirm payment.
      </p>
    </>
  );
}
