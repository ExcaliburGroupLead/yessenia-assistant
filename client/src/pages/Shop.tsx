import { Badge } from "@/components/ui/badge";
import { AuthNavButton } from "@/components/PublicShell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { Check, Leaf, Minus, Plus, ShoppingBag, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type ShopProduct = {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  imageUrl: string | null;
  category: string | null;
  badge: string | null;
};

type CartLine = { productId?: number; packageId?: number; quantity: number };

const CART_KEY = "yessie-cart";

function loadCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (l) =>
        (typeof l?.productId === "number" || typeof l?.packageId === "number") &&
        typeof l?.quantity === "number" &&
        l.quantity > 0
    );
  } catch {
    return [];
  }
}

function money(cents: number) {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

export default function Shop() {
  const [banner, setBanner] = useState<"success" | "cancelled" | null>(null);
  const [checkoutUnavailable, setCheckoutUnavailable] = useState(false);
  const [cart, setCart] = useState<CartLine[]>(loadCart);
  const [cartOpen, setCartOpen] = useState(
    () => new URLSearchParams(window.location.search).get("cart") === "1"
  );
  const [filter, setFilter] = useState<string>("All");

  const { data: info } = trpc.booking.info.useQuery();
  const { data: products, isLoading } = trpc.shop.products.useQuery();
  const { data: allPackages } = trpc.packages.list.useQuery();

  const [zelleTotalCents, setZelleTotalCents] = useState<number | null>(null);

  const checkoutMutation = trpc.shop.checkoutCart.useMutation({
    onSuccess: (res) => {
      if (res.success && res.url) {
        window.location.href = res.url;
        return;
      }
      if (res.reason === "zelle") {
        // No online charge — show the Zelle instructions with the DB-priced total.
        setZelleTotalCents((res as { totalCents?: number }).totalCents ?? null);
        setCartOpen(false);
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
    if (p === "success") {
      localStorage.removeItem(CART_KEY);
      setCart([]);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  // Drop cart lines whose product no longer exists / is inactive
  useEffect(() => {
    if (!products) return;
    const ids = new Set(products.map((p: ShopProduct) => p.id));
    setCart((prev) => prev.filter((l) => (typeof l.productId === "number" ? ids.has(l.productId) : true)));
  }, [products]);

  const businessName = info?.businessName ?? "Yessie's Bodywork";

  const categories = useMemo(() => {
    if (!products) return [];
    const seen: string[] = [];
    for (const p of products as ShopProduct[]) {
      if (p.category && !seen.includes(p.category)) seen.push(p.category);
    }
    return seen;
  }, [products]);

  const visible = useMemo(() => {
    const list = (products ?? []) as ShopProduct[];
    if (filter === "All") return list;
    return list.filter((p) => p.category === filter);
  }, [products, filter]);

  const cartDetails = useMemo(() => {
    const list = (products ?? []) as ShopProduct[];
    return cart
      .map((line) => {
        const product = list.find((p) => p.id === line.productId);
        return product ? { ...line, product } : null;
      })
      .filter(Boolean) as Array<CartLine & { product: ShopProduct }>;
  }, [cart, products]);

  const cartPackages = useMemo(() => {
    const list = (allPackages ?? []) as Array<{ id: number; name: string; priceCents: number; sessionsTotal: number }>;
    return cart
      .map((line) => {
        const pkg = list.find((pk) => pk.id === line.packageId);
        return pkg ? { line, pkg } : null;
      })
      .filter(Boolean) as Array<{ line: CartLine; pkg: { id: number; name: string; priceCents: number; sessionsTotal: number } }>;
  }, [cart, allPackages]);

  const removePackage = (packageId: number) =>
    setCart((prev) => prev.filter((l) => l.packageId !== packageId));

  const cartCount = cart.reduce((n, l) => n + l.quantity, 0);
  const subtotalCents =
    cartDetails.reduce((sum, l) => sum + l.product.priceCents * l.quantity, 0) +
    cartPackages.reduce((sum, { pkg }) => sum + pkg.priceCents, 0);

  const addToCart = (productId: number) => {
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === productId);
      if (existing) {
        return prev.map((l) =>
          l.productId === productId ? { ...l, quantity: Math.min(l.quantity + 1, 10) } : l
        );
      }
      return [...prev, { productId, quantity: 1 }];
    });
    setCartOpen(true);
  };

  const setQuantity = (productId: number, quantity: number) => {
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((l) => l.productId !== productId)
        : prev.map((l) =>
            l.productId === productId ? { ...l, quantity: Math.min(quantity, 10) } : l
          )
    );
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Announcement bar */}
      <div className="bg-black/40 border-b border-white/[0.06]">
        <p className="text-center text-xs tracking-[0.08em] text-white/75 py-2 px-4">
          Free local pickup at the studio — Houston, TX
        </p>
      </div>

      {/* Nav */}
      <header className="frost border-b border-white/[0.08] sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <a href="/" className="text-[17px] font-medium tracking-[0.01em] text-white">
            {businessName}
          </a>
          <div className="flex items-center gap-2 sm:gap-6">
            <a
              href="/packages"
              className="text-sm text-white/85 hover:text-white transition-colors hidden sm:block"
            >
              Packages
            </a>
            <a
              href="/book"
              className="text-sm text-white/85 hover:text-white transition-colors hidden sm:block"
            >
              Book a Session
            </a>
            <AuthNavButton />
            <Button variant="outline" size="sm" onClick={() => setCartOpen(true)}>
              Cart{cartCount > 0 ? ` · ${cartCount}` : ""}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-20">
          {/* Purchase result banners */}
          {banner === "success" && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-xl p-4">
              <Check className="h-4 w-4 text-chart-2 mt-0.5 shrink-0" />
              <div className="text-sm">
                <p className="font-medium text-white">Thank you — your order is confirmed!</p>
                <p className="text-white/55 mt-0.5">
                  A receipt has been emailed to you. We'll be in touch about delivery or studio
                  pickup.
                </p>
              </div>
            </div>
          )}
          {banner === "cancelled" && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-4">
              <X className="h-4 w-4 text-white/45 mt-0.5 shrink-0" />
              <p className="text-sm text-white/55">
                Checkout cancelled — your card was not charged. Your cart is right where you left
                it.
              </p>
            </div>
          )}

          {/* Hero */}
          <div className="mb-10 sm:mb-12">
            <p className="eyebrow mb-4">The Studio Shop</p>
            <h1 className="text-4xl sm:text-[40px] font-medium text-white leading-tight">
              Recovery, to go.
            </h1>
            <p className="text-[15px] text-white/55 mt-4 max-w-md leading-relaxed">
              The same topicals and tools used on the table — everything you need to stay loose
              between sessions.
            </p>
          </div>

          {/* Session packages cross-link */}
          <a
            href="/packages"
            className="mb-10 flex items-center justify-between rounded-2xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.07] transition-colors p-5 group"
          >
            <div>
              <p className="microlabel mb-1.5">Session Packages</p>
              <p className="text-[15px] text-white font-medium">
                Bundle sessions and save — 3, 5, and 10-packs
              </p>
              <p className="text-sm text-white/50 mt-1">
                Prepaid session blocks at a better rate, redeemable on any eligible service.
              </p>
            </div>
            <span className="text-white/40 group-hover:text-white transition-colors text-xl">→</span>
          </a>

          {/* Category filter pills */}
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-2.5 mb-10">
              {["All", ...categories].map((cat) => {
                const active = filter === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setFilter(cat)}
                    className={
                      active
                        ? "h-9 px-[18px] rounded-full text-[13px] bg-white text-black border border-white transition-colors"
                        : "h-9 px-[18px] rounded-full text-[13px] bg-[rgb(21_38_29/0.66)] text-white/80 border border-white/[0.18] hover:border-white/35 hover:text-white transition-colors"
                    }
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          {checkoutUnavailable && (
            <div className="mb-8 rounded-2xl border border-dashed border-white/20 p-4 text-center text-sm text-white/55">
              Online checkout isn't available just yet.
              {" Reach us through the contact page and we'll set it aside for you."}
            </div>
          )}

          {/* Product grid */}
          {isLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-[480px] rounded-2xl bg-white/[0.06]" />
              <Skeleton className="h-[480px] rounded-2xl bg-white/[0.06]" />
              <Skeleton className="h-[480px] rounded-2xl bg-white/[0.06]" />
            </div>
          ) : !products || products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-16 text-center">
              <ShoppingBag className="h-8 w-8 text-white/25 mx-auto mb-4" />
              <p className="text-sm text-white/55">
                Nothing on the shelf right now — check back soon.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((product) => (
                <div
                  key={product.id}
                  className="rounded-2xl border border-white/12 bg-[rgb(21_38_29/0.66)] backdrop-blur-xl overflow-hidden flex flex-col group"
                >
                  {/* Image area */}
                  <div className="relative aspect-square bg-[rgb(24_22_20)]">
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_35%_35%,rgb(150_94_54/0.18),transparent_62%)]">
                        <Leaf className="h-10 w-10 text-white/15" />
                      </div>
                    )}
                    {product.badge && (
                      <Badge variant="outline" className="absolute top-3 left-3 backdrop-blur-md">
                        {product.badge}
                      </Badge>
                    )}
                  </div>

                  {/* Body */}
                  <div className="p-5 flex flex-col flex-1 border-t border-white/[0.08]">
                    {product.category && <p className="microlabel mb-2">{product.category}</p>}
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[15.5px] font-medium text-white leading-snug">
                        {product.name}
                      </h3>
                      <span className="text-[15.5px] font-medium text-white whitespace-nowrap">
                        {money(product.priceCents)}
                      </span>
                    </div>
                    {product.description && (
                      <p className="text-[13px] text-white/55 mt-2 leading-relaxed flex-1">
                        {product.description}
                      </p>
                    )}
                    <Button className="mt-5 w-full" onClick={() => addToCart(product.id)}>
                      Add to Cart
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row gap-2 items-center justify-between text-xs text-white/40">
          <p>© {new Date().getFullYear()} {businessName}</p>
          <div className="flex items-center gap-6">
            <span>Free local pickup — Houston, TX</span>
            <span>Secure checkout</span>
            <a href="/contact" className="hover:text-white transition-colors">Questions? Send us a message</a>
          </div>
        </div>
      </footer>

      {/* Cart drawer */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md border-white/12 p-0 flex flex-col">
          <SheetHeader className="px-6 pt-6 pb-0">
            <SheetTitle className="text-white text-lg font-medium">Your Cart</SheetTitle>
          </SheetHeader>

          {cartDetails.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6">
              <ShoppingBag className="h-8 w-8 text-white/20" />
              <p className="text-sm text-white/55">Your cart is empty.</p>
              <Button variant="outline" onClick={() => setCartOpen(false)}>
                Keep Browsing
              </Button>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {cartPackages.map(({ pkg }) => (
                  <div
                    key={`pkg-${pkg.id}`}
                    className="flex gap-4 rounded-2xl border border-primary/30 bg-primary/10 p-4"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-white leading-snug">
                          {pkg.name}
                          <span className="ml-2 text-[11px] uppercase tracking-[0.14em] text-primary">Package</span>
                        </p>
                        <p className="text-sm font-medium text-white shrink-0">{money(pkg.priceCents)}</p>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xs text-white/50">{pkg.sessionsTotal} prepaid sessions</span>
                        <button
                          onClick={() => removePackage(pkg.id)}
                          className="text-xs text-white/50 underline underline-offset-2 hover:text-white transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {cartDetails.map(({ product, quantity }) => (
                  <div
                    key={product.id}
                    className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4"
                  >
                    <div className="h-16 w-16 rounded-xl bg-[rgb(24_22_20)] border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
                      {product.imageUrl ? (
                        <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Leaf className="h-5 w-5 text-white/20" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-white leading-snug">{product.name}</p>
                        <p className="text-sm font-medium text-white shrink-0">
                          {money(product.priceCents * quantity)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center gap-3">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => setQuantity(product.id, quantity - 1)}
                              className="h-7 w-7 rounded-full border border-white/20 flex items-center justify-center text-white/70 hover:text-white hover:border-white/40"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-7 text-center text-sm text-white">{quantity}</span>
                            <button
                              onClick={() => setQuantity(product.id, quantity + 1)}
                              className="h-7 w-7 rounded-full border border-white/20 flex items-center justify-center text-white/70 hover:text-white hover:border-white/40"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="text-xs text-white/45">{money(product.priceCents)} each</span>
                        </div>
                        <button
                          onClick={() => setQuantity(product.id, 0)}
                          className="text-xs text-white/50 underline underline-offset-2 hover:text-white transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-white/10 px-6 py-5 space-y-4">
                {checkoutUnavailable && (
                  <p className="text-xs text-white/55 text-center">
                    Online checkout isn't available just yet.
                    {" Reach us through the contact page to purchase."}
                  </p>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-white/55">Subtotal</span>
                  <span className="text-[15.5px] font-medium text-white">{money(subtotalCents)}</span>
                </div>
                <p className="text-xs text-white/50">
                  Free local pickup in Houston — or grab your order at your next session.
                </p>
                <Button
                  className="w-full"
                  disabled={checkoutMutation.isPending}
                  onClick={() =>
                    checkoutMutation.mutate({
                      items: cart
                        .filter((l) => typeof l.productId === "number")
                        .map((l) => ({ productId: l.productId as number, quantity: l.quantity })),
                      packageIds: cart
                        .filter((l) => typeof l.packageId === "number")
                        .map((l) => l.packageId as number),
                    })
                  }
                >
                  {checkoutMutation.isPending ? "Opening checkout…" : "Checkout"}
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => setCartOpen(false)}>
                  Keep Browsing
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Zelle checkout — no online charge; order arranged by text. */}
      <Dialog open={zelleTotalCents != null} onOpenChange={(o) => !o && setZelleTotalCents(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pay by Zelle</DialogTitle>
          </DialogHeader>
          {(() => {
            const zelle = (info as unknown as { zelle?: { name: string; phone: string; qrUrl: string } } | undefined)?.zelle;
            const textLine = (info as unknown as { smsTextLine?: string | null } | undefined)?.smsTextLine;
            return (
              <div className="space-y-4 pt-2">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Your total is{" "}
                  <span className="font-semibold text-foreground">
                    ${((zelleTotalCents ?? 0) / 100).toFixed(2)}
                  </span>
                  . Send it by Zelle, then text us your name and what you ordered so we can set it
                  aside for you.
                </p>
                {zelle && (
                  <div className="flex items-center gap-5 flex-wrap">
                    <div className="rounded-xl bg-white border p-3 shrink-0">
                      <img src={zelle.qrUrl} alt="Zelle QR code" className="w-32 h-32" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{zelle.name}</p>
                      <p className="text-sm text-muted-foreground mt-0.5">{zelle.phone}</p>
                      {textLine && (
                        <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                          Text your order to{" "}
                          <a className="underline underline-offset-2" href={`sms:${textLine}`}>
                            {textLine}
                          </a>
                        </p>
                      )}
                    </div>
                  </div>
                )}
                <Button className="w-full" onClick={() => setZelleTotalCents(null)}>
                  Done
                </Button>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
