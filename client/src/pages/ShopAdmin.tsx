import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { Leaf, Package, Pencil, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type ProductForm = {
  id: number | null;
  name: string;
  description: string;
  priceDollars: string;
  imageUrl: string;
  category: string;
  badge: string;
  isActive: boolean;
};

const EMPTY_FORM: ProductForm = {
  id: null,
  name: "",
  description: "",
  priceDollars: "",
  imageUrl: "",
  category: "",
  badge: "",
  isActive: true,
};

const ORDER_STATUSES = ["paid", "fulfilled", "refunded", "cancelled"] as const;

const ORDER_STATUS_STYLES: Record<string, string> = {
  paid: "bg-primary/10 text-primary",
  fulfilled: "bg-emerald-500/15 text-emerald-300",
  refunded: "bg-amber-500/15 text-amber-300",
  cancelled: "bg-muted text-muted-foreground",
};

export default function ShopAdmin() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);

  const utils = trpc.useUtils();
  const { data: products, isLoading: productsLoading } = trpc.shop.adminProducts.useQuery();
  const { data: orders, isLoading: ordersLoading } = trpc.shop.orders.useQuery();

  const invalidate = () => {
    utils.shop.adminProducts.invalidate();
    utils.shop.products.invalidate();
  };

  const createMutation = trpc.shop.createProduct.useMutation({
    onSuccess: () => { invalidate(); setDialogOpen(false); toast.success("Product added"); },
    onError: (e) => toast.error(e.message || "Failed to add product"),
  });
  const updateMutation = trpc.shop.updateProduct.useMutation({
    onSuccess: () => { invalidate(); setDialogOpen(false); toast.success("Product updated"); },
    onError: (e) => toast.error(e.message || "Failed to update product"),
  });
  const deleteMutation = trpc.shop.deleteProduct.useMutation({
    onSuccess: () => { invalidate(); toast.success("Product removed"); },
    onError: () => toast.error("Failed to remove product"),
  });
  const orderStatusMutation = trpc.shop.updateOrderStatus.useMutation({
    onSuccess: () => { utils.shop.orders.invalidate(); toast.success("Order updated"); },
    onError: () => toast.error("Failed to update order"),
  });

  const openAdd = () => { setForm(EMPTY_FORM); setDialogOpen(true); };
  const openEdit = (p: NonNullable<typeof products>[number]) => {
    setForm({
      id: p.id,
      name: p.name,
      description: p.description ?? "",
      priceDollars: (p.priceCents / 100).toFixed(2),
      imageUrl: p.imageUrl ?? "",
      category: p.category ?? "",
      badge: p.badge ?? "",
      isActive: p.isActive,
    });
    setDialogOpen(true);
  };

  const submit = () => {
    const priceCents = Math.round(parseFloat(form.priceDollars) * 100);
    if (!form.name.trim() || !Number.isFinite(priceCents) || priceCents <= 0) {
      toast.error("A name and a positive price are required");
      return;
    }
    const common = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      priceCents,
      imageUrl: form.imageUrl.trim() || undefined,
      isActive: form.isActive,
    };
    if (form.id == null) {
      createMutation.mutate({
        ...common,
        category: form.category.trim() || undefined,
        badge: form.badge.trim() || undefined,
      });
    } else {
      updateMutation.mutate({
        id: form.id,
        ...common,
        description: form.description.trim() || null,
        imageUrl: form.imageUrl.trim() || null,
        category: form.category.trim() || null,
        badge: form.badge.trim() || null,
      });
    }
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b bg-background shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <h1
                className="text-2xl font-semibold"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Shop
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Products for sale and incoming orders
              </p>
            </div>
            <Button size="sm" className="gap-2" onClick={openAdd}>
              <Plus className="h-4 w-4" />
              Add Product
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-10">
          {/* Products */}
          <section>
            <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
              <ShoppingBag className="h-3.5 w-3.5" />
              Products
            </h2>
            {productsLoading ? (
              <Skeleton className="h-24 rounded-xl" />
            ) : !products || products.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                No products yet. Add the CBD recovery topical to open the shop.
              </div>
            ) : (
              <div className="space-y-3">
                {products.map((p) => (
                  <div key={p.id} className="rounded-xl border bg-card p-4 flex items-center gap-4">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt={p.name} className="h-14 w-14 rounded-lg object-cover shrink-0" />
                    ) : (
                      <div className="h-14 w-14 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Leaf className="h-5 w-5 text-primary/40" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">{p.name}</p>
                        {!p.isActive && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                            Hidden
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {p.description || "No description"}
                      </p>
                    </div>
                    <span className="font-semibold text-sm text-primary whitespace-nowrap">
                      ${(p.priceCents / 100).toFixed(2)}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(p)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => {
                          if (confirm(`Remove "${p.name}" from the shop? Past orders keep their records.`)) {
                            deleteMutation.mutate({ id: p.id });
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Orders */}
          <section>
            <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5" />
              Orders
            </h2>
            {ordersLoading ? (
              <Skeleton className="h-24 rounded-xl" />
            ) : !orders || orders.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                No orders yet — they'll appear here the moment someone checks out.
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((o) => (
                  <div key={o.id} className="rounded-xl border bg-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-sm">
                          {o.productName ?? "(removed product)"} ×{o.quantity}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {o.customerName || "Unknown buyer"}
                          {o.customerEmail ? ` · ${o.customerEmail}` : ""}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {new Date(o.createdAt).toLocaleString("en-US", {
                            month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                          })}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <span className="font-semibold text-sm">
                          ${(o.amountCents / 100).toFixed(2)}
                        </span>
                        <Select
                          value={o.status}
                          onValueChange={(v) =>
                            orderStatusMutation.mutate({ id: o.id, status: v as (typeof ORDER_STATUSES)[number] })
                          }
                        >
                          <SelectTrigger
                            className={`h-7 w-[120px] text-xs capitalize ${ORDER_STATUS_STYLES[o.status] ?? ""}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ORDER_STATUSES.map((s) => (
                              <SelectItem key={s} value={s} className="text-xs capitalize">
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">
                  Status here is bookkeeping only — issue actual refunds from the Stripe dashboard.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Add / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id == null ? "Add Product" : "Edit Product"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div>
              <Label htmlFor="p-name">Name</Label>
              <Input
                id="p-name"
                className="mt-1.5"
                placeholder="CBD Recovery Topical — Hemp Muscle Balm"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="p-desc">Description</Label>
              <Textarea
                id="p-desc"
                className="mt-1.5"
                rows={3}
                placeholder="What it is, what it helps with, how to use it…"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-price">Price (USD)</Label>
                <Input
                  id="p-price"
                  className="mt-1.5"
                  type="number"
                  min="0.5"
                  step="0.01"
                  placeholder="25.00"
                  value={form.priceDollars}
                  onChange={(e) => setForm({ ...form, priceDollars: e.target.value })}
                />
              </div>
              <div className="flex items-end pb-2 gap-2">
                <Switch
                  id="p-active"
                  checked={form.isActive}
                  onCheckedChange={(v) => setForm({ ...form, isActive: v })}
                />
                <Label htmlFor="p-active" className="text-sm">
                  Visible in shop
                </Label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-category">Category (optional)</Label>
                <Input
                  id="p-category"
                  className="mt-1.5"
                  placeholder="Topicals, Tools, Bundles…"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Shown as filter pills on the shop page.
                </p>
              </div>
              <div>
                <Label htmlFor="p-badge">Badge (optional)</Label>
                <Input
                  id="p-badge"
                  className="mt-1.5"
                  placeholder="Studio favorite, Save $16…"
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Small label on the product photo.
                </p>
              </div>
            </div>
            <div>
              <Label htmlFor="p-image">Image URL (optional)</Label>
              <Input
                id="p-image"
                className="mt-1.5"
                placeholder="https://…"
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={submit}
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {form.id == null ? "Add Product" : "Save Changes"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
