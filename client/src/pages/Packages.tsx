import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { NavLink, PublicFooter, PublicNav , AuthNavButton } from "@/components/PublicShell";
import { trpc } from "@/lib/trpc";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";

function money(cents: number) {
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString()}` : `$${(cents / 100).toFixed(2)}`;
}

export default function Packages() {
  const [banner, setBanner] = useState<"success" | "cancelled" | null>(null);
  const [checkoutUnavailable, setCheckoutUnavailable] = useState(false);

  const { data: info } = trpc.booking.info.useQuery();
  const { data: packages, isLoading } = trpc.packages.list.useQuery();

  const addToCart = (packageId: number) => {
    try {
      const raw = localStorage.getItem("yessie-cart");
      const cart: Array<{ productId?: number; packageId?: number; quantity: number }> = raw
        ? JSON.parse(raw)
        : [];
      if (!cart.some((l) => l.packageId === packageId)) {
        cart.push({ packageId, quantity: 1 });
        localStorage.setItem("yessie-cart", JSON.stringify(cart));
      }
      toast.success("Package added to your cart", {
        action: { label: "View cart", onClick: () => (window.location.href = "/shop?cart=1") },
      });
    } catch {
      window.location.href = "/shop?cart=1";
    }
  };

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("purchase");
    if (p === "success" || p === "cancelled") setBanner(p);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/shop">Shop</NavLink>
            <Button size="sm" asChild>
              <a href="/book">Book a Session</a>
            </Button>
            <AuthNavButton />
          </>
        }
      />

      <main className="flex-1">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-16 w-full">
          {banner === "success" && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-xl p-4">
              <Check className="h-4 w-4 text-[#c6cf9d] mt-0.5 shrink-0" />
              <div className="text-sm">
                <p className="font-medium text-white">Check your package status</p>
                <p className="text-white/55 mt-0.5">
                  A checkout return does not confirm payment or activate a package. Sign in with
                  your checkout email and verify the package appears before booking against it.
                </p>
              </div>
            </div>
          )}
          {banner === "cancelled" && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-4">
              <X className="h-4 w-4 text-white/45 mt-0.5 shrink-0" />
              <p className="text-sm text-white/55">
                Checkout was interrupted. Check your account or payment receipt before trying again.
              </p>
            </div>
          )}

          {/* Hero */}
          <div className="mb-10">
            <p className="eyebrow mb-4">Packages</p>
            <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">
              Commit to the block.
            </h1>
            <p className="text-[15px] text-white/55 mt-4 max-w-lg leading-relaxed">
              Multi-session packages built around a goal and priced below single sessions —
              tracked automatically in your account.
            </p>
          </div>

          {checkoutUnavailable && (
            <div className="mb-8 rounded-2xl border border-dashed border-white/20 p-4 text-center text-sm text-white/55">
              Online purchase isn't available just yet.
              {" Reach us through the contact page to buy a package."}
            </div>
          )}

          {/* Package cards */}
          {isLoading ? (
            <div className="grid gap-5 md:grid-cols-2">
              <Skeleton className="h-80 rounded-2xl bg-white/[0.06]" />
              <Skeleton className="h-80 rounded-2xl bg-white/[0.06]" />
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {(packages ?? []).map((pkg) => {
                const perSession = Math.round(pkg.priceCents / pkg.sessionsTotal / 100);
                return (
                  <div
                    key={pkg.id}
                    className="rounded-2xl border border-white/12 bg-[rgb(21_38_29/0.66)] backdrop-blur-xl p-6 sm:p-7 flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <p className="microlabel">{pkg.category}</p>
                      {pkg.savingsCents > 0 && (
                        <Badge variant="olive">Save {money(pkg.savingsCents)}</Badge>
                      )}
                    </div>
                    <h2 className="text-xl font-medium text-white">{pkg.name}</h2>
                    {pkg.tagline && (
                      <p className="text-[13.5px] text-white/55 mt-1.5 leading-relaxed">{pkg.tagline}</p>
                    )}
                    <p className="mt-5 mb-1">
                      <span className="text-[32px] font-medium text-white">{money(pkg.priceCents)}</span>
                      <span className="text-[13px] text-white/45 ml-2.5">
                        ${perSession} per session
                      </span>
                    </p>
                    <div className="border-t border-white/[0.08] mt-3 pt-4 space-y-2.5 flex-1">
                      {pkg.bullets.map((b, i) => (
                        <p key={i} className="text-[13.5px] text-white/70 leading-relaxed flex gap-2.5">
                          <span className="text-white/30 mt-[1px]">•</span>
                          {b}
                        </p>
                      ))}
                    </div>
                    <Button
                      variant="outline"
                      className="w-full mt-6 hover:bg-white hover:text-black hover:border-white"
                      onClick={() => addToCart(pkg.id)}
                    >
                      Add to Cart
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {/* How it works strip */}
          <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-4 flex flex-col md:flex-row gap-3 md:gap-10 md:items-center md:justify-center">
            {[
              "Buy your package once",
              "Book sessions whenever — they draw down automatically",
              "Track progress and expiry in your dashboard",
            ].map((step, i) => (
              <p key={step} className="text-[13px] text-white/60 flex items-center gap-2.5">
                <span className="text-white/35">{i + 1}</span>
                {step}
              </p>
            ))}
          </div>

          <p className="text-xs text-white/40 mt-5">
            Packages expire 6 months from purchase and are non-transferable. Enhancements can be
            added to any package session.
          </p>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
