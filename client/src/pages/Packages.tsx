import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { PublicFooter, PublicNav } from "@/components/PublicShell";
import { trpc } from "@/lib/trpc";
import { ArrowUpRight, Check, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

function money(cents: number) {
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString()}` : `$${(cents / 100).toFixed(2)}`;
}

export default function Packages() {
  const [banner, setBanner] = useState<"success" | "cancelled" | null>(null);
  const [added, setAdded] = useState<number[]>([]);

  const { data: packages, isLoading, isError, refetch } = trpc.packages.list.useQuery();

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
      setAdded((ids) => [...ids, packageId]);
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
    <div className="yb-site studio-page">
      <PublicNav />
      <main className="sp-main">
        {banner === "success" && (
          <div className="sp-notice" role="status">
            <Check aria-hidden />
            <p>
              Your package is active. <a href="/login">Sign in</a> with the email you used at
              checkout to track your sessions.
            </p>
          </div>
        )}
        {banner === "cancelled" && (
          <div className="sp-notice" role="status">
            <X aria-hidden />
            <p>Checkout cancelled. Your card was not charged.</p>
          </div>
        )}

        <section className="sp-feature">
          <div>
            <p className="sp-label">Prepaid bodywork</p>
            <h1 className="sp-title">
              Session <br />
              packages
            </h1>
          </div>
          <figure>
            <img src="/motion/reach.webp" alt="" />
          </figure>
        </section>
        <div className="sp-message">
          <p>Book one session at a time. Your account keeps track of the rest.</p>
          <a href="/shop?cart=1" className="sp-link">
            View cart <ArrowUpRight />
          </a>
        </div>

        {isLoading ? (
          <div className="space-y-4" role="status" aria-label="Loading packages">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-48 rounded-none" />
            ))}
          </div>
        ) : isError ? (
          <div className="sp-message" role="alert">
            <p>We couldn’t load the packages.</p>
            <button className="sp-link" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        ) : !packages?.length ? (
          <div className="sp-message">
            <p>There are no packages available right now.</p>
            <a href="/book" className="sp-link">
              Book a single session <ArrowUpRight />
            </a>
          </div>
        ) : (
          <>
            {packages.map((pkg) => {
              const perSession = money(Math.round(pkg.priceCents / pkg.sessionsTotal));
              return (
                <section key={pkg.id} className="sp-package">
                  <div>
                    <p className="sp-label">{pkg.category}</p>
                    <h2>{pkg.name}</h2>
                    {pkg.tagline && <p className="sp-copy">{pkg.tagline}</p>}
                  </div>
                  <ul>
                    {pkg.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  <div className="sp-rate">
                    <p>{money(pkg.priceCents)}</p>
                    <p className="sp-copy">{perSession} per session</p>
                    {pkg.savingsCents > 0 && (
                      <p className="sp-saving">Save {money(pkg.savingsCents)}</p>
                    )}
                    {added.includes(pkg.id) ? (
                      <a href="/shop?cart=1" className="sp-cta">
                        <Check /> View cart
                      </a>
                    ) : (
                      <button className="sp-cta" onClick={() => addToCart(pkg.id)}>
                        Add to Cart <Plus />
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
            <p className="sp-copy max-w-prose mt-8">
              Packages expire six months after purchase and are non-transferable. You can add
              enhancements to any package session.
            </p>
          </>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
