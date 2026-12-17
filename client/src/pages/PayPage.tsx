import {
  AuthNavButton,
  NavLink,
  PublicFooter,
  PublicNav,
} from "@/components/PublicShell";
import { trpc } from "@/lib/trpc";

// Keep previously issued links useful without publishing payment credentials.
export default function PayPage() {
  const { data: info } = trpc.booking.info.useQuery();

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
        <h1 className="text-4xl font-medium text-white leading-tight">
          Payment details
        </h1>
        <p className="text-[15px] text-muted-foreground mt-4 leading-relaxed">
          {info?.paymentMode === "zelle"
            ? "For visits payable by Zelle, the studio will show you the code in person. No payment is due through this page."
            : "Check your appointment instructions or contact the studio about payment."}
        </p>
        <a className="inline-block mt-6 underline text-primary" href="/contact">
          Contact the studio
        </a>
      </main>

      <PublicFooter />
    </div>
  );
}
