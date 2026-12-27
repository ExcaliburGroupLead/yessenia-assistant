import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { NavLink, PublicFooter, PublicNav , AuthNavButton } from "@/components/PublicShell";
import { trpc } from "@/lib/trpc";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

function money(cents: number) {
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString()}` : `$${(cents / 100).toFixed(2)}`;
}

export default function Packages() { return <PackageCatalog />; }

export function PackageCatalog({ embedded = false }: { embedded?: boolean }) {
  const Content = embedded ? "section" : "main";
  const [banner, setBanner] = useState<"success" | "cancelled" | null>(null);
  const [purchaseMessage, setPurchaseMessage] = useState<string | null>(null);
  const purchase = trpc.packages.purchase.useMutation({
    onSuccess(result) {
      if (result.success && result.url) { window.location.assign(result.url); return; }
      setPurchaseMessage(result.reason === "zelle"
        ? "Contact the practice to arrange your package purchase by Zelle. No payment was taken and no credits have been added."
        : result.reason === "not_found" ? "This package is no longer available. Refresh to see the current options."
        : "Online checkout is unavailable. Please try again or contact the practice to arrange your purchase.");
    },
    onError() { setPurchaseMessage("Checkout could not be opened. Check your account or payment receipt before trying again, or contact the practice."); },
  });

  const { data: packages, isLoading, isError, refetch } = trpc.packages.list.useQuery();

  const feedbackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (purchaseMessage) feedbackRef.current?.scrollIntoView({ block: "nearest" });
  }, [purchaseMessage]);
  const purchaseFeedback = purchaseMessage && (
    <div ref={feedbackRef} className="my-3 scroll-m-6 rounded-xl border border-primary p-4 text-sm text-white/80">
      <p role="status">{purchaseMessage}</p>
      <a href="/contact" className="inline-flex items-center min-h-11 text-white underline">Contact the practice</a>
    </div>
  );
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
    <div id="packages" className={embedded ? "scroll-mt-24" : "min-h-screen flex flex-col"}>
      {!embedded && <PublicNav
        right={
          <>
            <NavLink href="/services">Services</NavLink>
            <Button size="sm" asChild>
              <a href="/book">Book a Session</a>
            </Button>
            <AuthNavButton />
          </>
        }
      />}

      <Content className="flex-1">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-16 w-full">
          {banner === "success" && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-border bg-white/[0.06] backdrop-blur-xl p-4">
              <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <div className="text-sm">
                <p className="font-medium text-white">Check your package status</p>
                <p className="text-muted-foreground mt-0.5">
                  A checkout return does not confirm payment or activate a package. Sign in with
                  your checkout email and verify the package appears before booking against it.
                </p>
              </div>
            </div>
          )}
          {banner === "cancelled" && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
              <X className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-sm text-muted-foreground">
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
            <p className="text-[15px] text-muted-foreground mt-4 max-w-lg leading-relaxed">
              Compare sessions, price and expiry. Your account tracks each purchase and its remaining credits.
            </p>
          </div>

          {!packages?.some(pkg => pkg.id === purchase.variables?.packageId) && purchaseFeedback}

          {/* Package cards */}
          {isError ? <div role="alert">Packages could not be loaded. <Button variant="outline" onClick={() => refetch()}>Try again</Button></div> : isLoading ? (
            <div className="grid gap-5 md:grid-cols-2">
              <Skeleton className="h-80 rounded-2xl bg-white/[0.06]" />
              <Skeleton className="h-80 rounded-2xl bg-white/[0.06]" />
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {!packages?.length && <p className="text-white/60">No packages are currently available. <a href="/contact" className="underline">Contact us</a> for options.</p>}
              {(packages ?? []).map((pkg) => {
                const perSession = Math.round(pkg.priceCents / pkg.sessionsTotal / 100);
                return (
                  <div
                    key={pkg.id}
                    className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 sm:p-7 flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <p className="microlabel">{pkg.category}</p>
                      {pkg.savingsCents > 0 && (
                        <Badge variant="olive" className="text-[11px]">
                          Save {money(pkg.savingsCents)}
                        </Badge>
                      )}
                    </div>
                    <h2 className="text-xl font-medium text-white">{pkg.name}</h2>
                    {pkg.tagline && (
                      <p className="text-[13.5px] text-muted-foreground mt-1.5 leading-relaxed">{pkg.tagline}</p>
                    )}
                    <p className="mt-5 mb-1">
                      <span className="text-3xl font-medium text-white">{money(pkg.priceCents)}</span>
                      <span className="text-[13px] text-muted-foreground ml-2.5">
                        ${perSession} per session
                      </span>
                    </p>
                    <div className="border-t border-border mt-3 pt-4 space-y-2.5 flex-1">
                      {pkg.bullets.map((b, i) => (
                        <p key={i} className="text-[13.5px] text-white/70 leading-relaxed flex gap-2.5">
                          <span className="text-muted-foreground mt-[1px]">•</span>
                          {b}
                        </p>
                      ))}
                    </div>
                    <p className="mt-4 text-sm text-white/60">{pkg.sessionsTotal} sessions · {pkg.expiresMonths} months from purchase</p>
                    <Button className="w-full mt-4" disabled={purchase.isPending} onClick={() => { setPurchaseMessage(null); purchase.mutate({ packageId: pkg.id }); }}>
                      {purchase.isPending && purchase.variables?.packageId === pkg.id ? "Opening purchase…" : "Buy package"}
                    </Button>
                    {purchase.variables?.packageId === pkg.id && purchaseFeedback}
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
          <div className="mt-10 rounded-2xl border border-border bg-secondary px-6 py-4 flex flex-col md:flex-row gap-3 md:gap-10 md:items-center md:justify-center">
            {[
              "Buy your package once",
              "Book sessions whenever you like; they draw down automatically",
              "Track progress and expiry in your dashboard",
            ].map((step, i) => (
              <p key={step} className="text-[13px] text-white/60 flex items-center gap-2.5">
                <span className="text-muted-foreground">{i + 1}</span>
                {step}
              </p>
            ))}
          </div>

          <p className="text-xs text-muted-foreground mt-5">
            Package credits become available after payment is confirmed. Sign in with your purchase email to see remaining sessions and expiry in Account.
            <a className="underline ml-1" href="/account">View my credits</a>
          </p>
        </div>
      </Content>

      {!embedded && <PublicFooter />}
    </div>
  );
}
