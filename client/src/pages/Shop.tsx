import { AuthNavButton, PublicNav, PublicFooter } from "@/components/PublicShell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { ArrowUpRight, Check, Minus, Plus, ShoppingBag, X } from "lucide-react";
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
        l.quantity > 0,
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
    () => new URLSearchParams(window.location.search).get("cart") === "1",
  );
  const [filter, setFilter] = useState<string>("All");

  const { data: info } = trpc.booking.info.useQuery();
  const { data: products, isLoading, isError, refetch } = trpc.shop.products.useQuery();
  const {
    data: allPackages,
    isLoading: loadingPackages,
    isError: packagesFailed,
    refetch: reloadPackages,
  } = trpc.packages.list.useQuery();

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
    setCart((prev) =>
      prev.filter((l) => (typeof l.productId === "number" ? ids.has(l.productId) : true)),
    );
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
    const list = (allPackages ?? []) as Array<{
      id: number;
      name: string;
      priceCents: number;
      sessionsTotal: number;
    }>;
    return cart
      .map((line) => {
        const pkg = list.find((pk) => pk.id === line.packageId);
        return pkg ? { line, pkg } : null;
      })
      .filter(Boolean) as Array<{
      line: CartLine;
      pkg: { id: number; name: string; priceCents: number; sessionsTotal: number };
    }>;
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
          l.productId === productId ? { ...l, quantity: Math.min(l.quantity + 1, 10) } : l,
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
            l.productId === productId ? { ...l, quantity: Math.min(quantity, 10) } : l,
          ),
    );
  };

  const hasProducts = cart.some((line) => line.productId != null);
  const hasPackages = cart.some((line) => line.packageId != null);
  const cartLoading = (hasProducts && isLoading) || (hasPackages && loadingPackages);
  const cartFailed = (hasProducts && isError) || (hasPackages && packagesFailed);

  return (
    <div className="yb-site studio-page">
      <PublicNav
        right={
          <>
            <AuthNavButton />
            <button
              className="sp-cta sp-cart"
              onClick={() => setCartOpen(true)}
              aria-haspopup="dialog"
            >
              <ShoppingBag aria-hidden />
              Cart ({cartCount})
            </button>
          </>
        }
      />
      <main className="sp-main">
        {banner === "success" && (
          <div className="sp-notice" role="status">
            <Check aria-hidden />
            <div>
              <p>Your order is confirmed. Check your email for a receipt.</p>
              <p>We’ll be in touch about delivery or studio pickup.</p>
            </div>
          </div>
        )}
        {banner === "cancelled" && (
          <div className="sp-notice" role="status">
            <X aria-hidden />
            <p>Checkout cancelled. Your card was not charged. We kept your items in the cart.</p>
          </div>
        )}

        <section className="sp-shop-title">
          <h1 className="sp-title">Studio shop</h1>
          <div>
            <p>Free pickup in Houston, TX</p>
            <a className="sp-link" href="/packages">
              Session packages <ArrowUpRight />
            </a>
          </div>
        </section>

        {categories.length > 0 && products && products.length > 1 && (
          <div className="sp-filter" role="group" aria-label="Product categories">
            {["All", ...categories].map((cat) => (
              <button key={cat} onClick={() => setFilter(cat)} aria-pressed={cat === filter}>
                {cat}
              </button>
            ))}
          </div>
        )}
        {checkoutUnavailable && (
          <p className="sp-notice" role="alert">
            Checkout is unavailable. <a href="/contact">Contact the studio</a> to arrange your
            order.
          </p>
        )}
        {isLoading ? (
          <Skeleton className="h-96 rounded-none" role="status" aria-label="Loading products" />
        ) : isError ? (
          <div className="sp-message" role="alert">
            <p>We couldn’t load the shop.</p>
            <button className="sp-link" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        ) : !visible.length ? (
          <div className="sp-message">
            <p>Nothing on the shelf right now.</p>
            <a href="/contact" className="sp-link">
              Check availability <ArrowUpRight />
            </a>
          </div>
        ) : (
          <div className={products?.length === 1 ? "sp-products sp-single" : "sp-products"}>
            {visible.map((product) => (
              <section key={product.id} className="sp-product">
                {product.imageUrl && (
                  <figure>
                    <img src={product.imageUrl} alt={product.name} />
                  </figure>
                )}
                <div>
                  {(product.category || product.badge) && (
                    <p className="sp-label">
                      {product.category}
                      {product.badge && <span>{product.badge}</span>}
                    </p>
                  )}
                  <h2>{product.name}</h2>
                  {product.description && <p className="sp-copy">{product.description}</p>}
                  <div className="sp-buy">
                    <span>{money(product.priceCents)}</span>
                    <button className="sp-cta" onClick={() => addToCart(product.id)}>
                      Add to Cart <Plus />
                    </button>
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}
        <div className="sp-message">
          <p>Pick up your order at {businessName} or at your next session.</p>
          <a href="/contact" className="sp-link">
            Ask about a product <ArrowUpRight />
          </a>
        </div>
      </main>
      <PublicFooter />
      {/* Cart drawer */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent
          side="right"
          className="studio-modal sp-drawer w-full sm:max-w-md p-0 flex flex-col"
        >
          <SheetHeader className="px-6 pt-6 pb-0">
            <SheetTitle>Your cart</SheetTitle>
            <SheetDescription className="sr-only">
              Review your items and subtotal before checkout.
            </SheetDescription>
          </SheetHeader>

          {cartLoading ? (
            <p className="p-6" role="status">
              Loading your cart…
            </p>
          ) : cartFailed ? (
            <div className="p-6" role="alert">
              <p>We couldn’t load your cart.</p>
              <button
                className="sp-link"
                onClick={() => {
                  if (isError) void refetch();
                  if (packagesFailed) void reloadPackages();
                }}
              >
                Try again
              </button>
            </div>
          ) : cartDetails.length === 0 && cartPackages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6">
              <ShoppingBag className="h-8 w-8 text-white/60" />
              <p className="text-sm text-white/75">Your cart is empty.</p>
              <Button variant="outline" onClick={() => setCartOpen(false)}>
                Keep Browsing
              </Button>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {cartPackages.map(({ pkg }) => (
                  <div key={`pkg-${pkg.id}`} className="flex gap-4 sp-line">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-white leading-snug">
                          {pkg.name}
                          <span className="ml-2 text-xs uppercase tracking-[0.14em] text-[var(--signal)]">
                            Package
                          </span>
                        </p>
                        <p className="text-sm font-medium text-white shrink-0">
                          {money(pkg.priceCents)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xs text-white/75">
                          {pkg.sessionsTotal} prepaid sessions
                        </span>
                        <button
                          onClick={() => removePackage(pkg.id)}
                          className="text-xs text-white/75 underline underline-offset-2 hover:text-white transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {cartDetails.map(({ product, quantity }) => (
                  <div key={product.id} className="flex gap-4 sp-line">
                    <div className="sp-thumbnail">
                      {product.imageUrl ? (
                        <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <ShoppingBag className="h-5 w-5" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-white leading-snug">
                          {product.name}
                        </p>
                        <p className="text-sm font-medium text-white shrink-0">
                          {money(product.priceCents * quantity)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between mt-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => setQuantity(product.id, quantity - 1)}
                              className="h-11 w-11 rounded-full border border-white/20 flex items-center justify-center text-white/70 hover:text-white hover:border-white/40"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-7 text-center text-sm text-white">{quantity}</span>
                            <button
                              onClick={() => setQuantity(product.id, quantity + 1)}
                              className="h-11 w-11 rounded-full border border-white/20 flex items-center justify-center text-white/70 hover:text-white hover:border-white/40"
                              aria-label="Increase quantity"
                              disabled={quantity >= 10}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="text-xs text-white/75">
                            {money(product.priceCents)} each
                          </span>
                        </div>
                        <button
                          onClick={() => setQuantity(product.id, 0)}
                          className="text-xs text-white/75 underline underline-offset-2 hover:text-white transition-colors"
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
                  <p className="text-xs text-white/75 text-center">
                    Checkout is unavailable.{" "}
                    <a href="/contact" className="underline">
                      Contact the studio
                    </a>{" "}
                    to arrange your order.
                  </p>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-white/75">Subtotal</span>
                  <span className="text-[15.5px] font-medium text-white">
                    {money(subtotalCents)}
                  </span>
                </div>
                <p className="text-xs text-white/75">
                  Free local pickup in Houston — or grab your order at your next session.
                </p>
                <Button
                  className="sp-cta w-full"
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
        <DialogContent className="studio-modal">
          <DialogHeader>
            <DialogTitle>Pay by Zelle</DialogTitle>
            <DialogDescription className="sr-only">
              Use these details to send payment, then text the studio.
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const zelle = (
              info as unknown as
                | { zelle?: { name: string; phone: string; qrUrl: string } }
                | undefined
            )?.zelle;
            const textLine = (info as unknown as { smsTextLine?: string | null } | undefined)
              ?.smsTextLine;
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
                <Button className="sp-cta w-full" onClick={() => setZelleTotalCents(null)}>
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
