import { AuthNavButton, NavLink, PublicFooter, PublicNav } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";

/**
 * Zelle payment details — linked from confirmation/reminder texts so clients
 * can save or scan the code. Payment is collected at the visit; this page
 * never charges anything.
 */
export default function PayPage() {
  const { data: info, isLoading } = trpc.booking.info.useQuery();
  const zelle = (info as { zelle?: { name: string; phone: string; qrUrl: string } } | null | undefined)?.zelle;

  return (
    <div className="min-h-screen flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/services">Services</NavLink>
            <AuthNavButton />
            <a href="/book" className="btn-pill-light text-[13px] px-5 py-2">
              Book Session
            </a>
          </>
        }
      />

      <main className="flex-1 max-w-lg mx-auto w-full px-5 sm:px-8 pt-14 sm:pt-20 pb-24 text-center">
        <p className="eyebrow mb-4">Payment</p>
        <h1 className="text-4xl font-medium text-white leading-tight">We take Zelle.</h1>
        <p className="text-[15px] text-muted-foreground mt-4 leading-relaxed">
          Payment is due at your visit — scan the code in your bank's app, or screenshot it for
          later.
        </p>

        {isLoading ? (
          <Skeleton className="h-72 w-72 rounded-2xl mx-auto mt-10" />
        ) : zelle ? (
          <div className="mt-10 rounded-2xl border border-border bg-white p-6 inline-block">
            <img src={zelle.qrUrl} alt="Zelle QR code" className="w-64 h-64 mx-auto" />
            <p className="text-[15px] font-medium text-black mt-4">{zelle.name}</p>
            <p className="text-sm text-black/60 mt-0.5">{zelle.phone}</p>
          </div>
        ) : (
          <p className="text-muted-foreground mt-10">
            Payment details aren't available right now — ask us at your visit.
          </p>
        )}

        <p className="text-[13px] text-muted-foreground mt-8 leading-relaxed">
          In your banking app, choose Zelle → scan code (or send to the phone number above). No
          Zelle? No problem — just settle up at your appointment.
        </p>
      </main>

      <PublicFooter />
    </div>
  );
}
