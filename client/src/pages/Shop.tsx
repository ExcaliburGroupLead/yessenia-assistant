import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { Check, Leaf, Phone, ShoppingBag, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";

type ShopProduct = {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  imageUrl: string | null;
};

export default function Shop() {
  const [banner, setBanner] = useState<"success" | "cancelled" | null>(null);
  const [checkoutUnavailable, setCheckoutUnavailable] = useState(false);

  const { data: info } = trpc.booking.info.useQuery();
  const { data: products, isLoading } = trpc.shop.products.useQuery();

  const checkoutMutation = trpc.shop.checkout.useMutation({
    onSuccess: (res) => {
      if (res.success && res.url) {
        window.location.href = res.url;
        return;
      }
      if (res.reason === "not_configured") setCheckoutUnavailable(true);
    },
    onError: () => setCheckoutUnavailable(true),
  });

  // Returning from Stripe Checkout
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("purchase");
    if (p === "success" || p === "cancelled") setBanner(p);
  }, []);

  const businessName = info?.businessName ?? "Yessenia's Massage Therapy";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center transition-colors group-hover:bg-primary/20">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span
              className="font-semibold text-sm"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1rem" }}
            >
              {businessName}
            </span>
          </a>
          <a href="/book" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            Book a session →
          </a>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          {/* Purchase result banners */}
          {banner === "success" && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <div className="text-sm">
                <p className="font-medium">Thank you — your order is confirmed!</p>
                <p className="text-muted-foreground mt-0.5">
                  A receipt has been emailed to you. We'll be in touch about delivery or studio pickup.
                </p>
              </div>
            </div>
          )}
          {banner === "cancelled" && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border bg-muted/30 p-4">
              <X className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-sm text-muted-foreground">
                Checkout cancelled — your card was not charged.
              </p>
            </div>
          )}

          <div className="text-center mb-8">
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              Recovery Shop
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              Take the recovery home with you.
            </p>
          </div>

          {checkoutUnavailable && (
            <div className="mb-6 rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
              Online checkout isn't available just yet.
              {info?.phone ? ` Call or text ${info.phone} to purchase.` : " Ask about it at your next visit."}
            </div>
          )}

          {isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-72 rounded-xl" />
              <Skeleton className="h-72 rounded-xl" />
            </div>
          ) : !products || products.length === 0 ? (
            <div className="rounded-xl border border-dashed p-12 text-center">
              <ShoppingBag className="h-8 w-8 text-muted-foreground/40 mx-auto mb-4" />
              <p className="text-sm text-muted-foreground">
                Nothing on the shelf right now — check back soon.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {products.map((product: ShopProduct) => (
                <div key={product.id} className="rounded-xl border bg-card overflow-hidden flex flex-col">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-44 w-full object-cover"
                    />
                  ) : (
                    <div className="h-44 w-full bg-gradient-to-br from-primary/10 via-accent/10 to-primary/5 flex items-center justify-center">
                      <Leaf className="h-10 w-10 text-primary/30" />
                    </div>
                  )}
                  <div className="p-4 flex flex-col flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-medium text-sm leading-tight">{product.name}</h3>
                      <span className="font-semibold text-primary text-sm whitespace-nowrap">
                        ${(product.priceCents / 100).toFixed(2)}
                      </span>
                    </div>
                    {product.description && (
                      <p className="text-xs text-muted-foreground mt-2 leading-relaxed flex-1">
                        {product.description}
                      </p>
                    )}
                    <Button
                      size="sm"
                      className="mt-4 w-full gap-1.5"
                      disabled={checkoutMutation.isPending}
                      onClick={() => checkoutMutation.mutate({ productId: product.id })}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      {checkoutMutation.isPending ? "Opening checkout…" : "Buy now"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {info?.phone && (
            <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5 mt-8">
              <Phone className="h-3 w-3" />
              Questions about a product? Call or text {info.phone}.
            </p>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t mt-auto">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} {businessName}</p>
          <p className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Powered by Yessenia AI
          </p>
        </div>
      </footer>
    </div>
  );
}
