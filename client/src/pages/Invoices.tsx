import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import { CheckCircle2, Clock, DollarSign, FileText, Plus, Send, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_CONFIG: Record<string, { label: string; icon: typeof Clock; className: string }> = {
  draft: { label: "Draft", icon: FileText, className: "bg-white/10 text-white/60" },
  sent: { label: "Sent", icon: Send, className: "bg-blue-500/15 text-blue-300" },
  paid: { label: "Paid", icon: CheckCircle2, className: "bg-emerald-500/15 text-emerald-300" },
  overdue: { label: "Overdue", icon: Clock, className: "bg-red-500/15 text-red-300" },
  cancelled: { label: "Cancelled", icon: XCircle, className: "bg-white/10 text-white/45" },
};

export default function Invoices() {
  const { data: list, isLoading } = trpc.invoices.list.useQuery({});
  const { data: clients } = trpc.clients.list.useQuery();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ clientId: 0, description: "", amount: "", notes: "" });

  const createMutation = trpc.invoices.create.useMutation({
    onSuccess: (res) => { utils.invoices.list.invalidate(); setOpen(false); toast.success(`Invoice ${res.invoiceNumber} created`); },
  });

  const updateMutation = trpc.invoices.update.useMutation({
    onSuccess: () => { utils.invoices.list.invalidate(); toast.success("Updated"); },
  });

  const stats = list ? {
    total: list.reduce((s, i) => s + i.total, 0),
    paid: list.filter((i) => i.status === "paid").reduce((s, i) => s + i.total, 0),
    outstanding: list.filter((i) => i.status === "sent" || i.status === "overdue").reduce((s, i) => s + i.total, 0),
    count: list.length,
  } : null;

  return (
    <DashboardLayout>
      <div className="flex flex-col h-full">
        <div className="border-b px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight" style={{ fontFamily: "'Cormorant Garamond', serif" }}>Invoices</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {stats ? `${stats.count} invoices · $${Math.round(stats.outstanding).toLocaleString()} outstanding` : "Billing & payments"}
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> New Invoice</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create Invoice</DialogTitle></DialogHeader>
              <div className="space-y-4 pt-2">
                <div><Label className="text-sm">Client</Label>
                  <Select onValueChange={(v) => setForm({ ...form, clientId: parseInt(v) })}>
                    <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                    <SelectContent>{clients?.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label className="text-sm">Service / Description</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g., Deep Tissue Massage - 60 min" /></div>
                <div><Label className="text-sm">Amount</Label><Input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" /></div>
                <div><Label className="text-sm">Notes (optional)</Label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
                <Button className="w-full" disabled={!form.clientId || !form.description || !form.amount || createMutation.isPending}
                  onClick={() => {
                    const amount = parseFloat(form.amount);
                    createMutation.mutate({
                      clientId: form.clientId,
                      lineItems: [{ description: form.description, quantity: 1, unitPrice: amount, total: amount }],
                      subtotal: amount, tax: 0, discount: 0, total: amount,
                      notes: form.notes || undefined,
                    });
                  }}>
                  {createMutation.isPending ? "Creating..." : "Create Invoice"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {stats && stats.count > 0 && (
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-muted/50 rounded-lg p-3"><p className="text-xs text-muted-foreground">Total Billed</p><p className="font-semibold">${Math.round(stats.total).toLocaleString()}</p></div>
              <div className="bg-muted/50 rounded-lg p-3"><p className="text-xs text-muted-foreground">Collected</p><p className="font-semibold text-emerald-300">${Math.round(stats.paid).toLocaleString()}</p></div>
              <div className="bg-muted/50 rounded-lg p-3"><p className="text-xs text-muted-foreground">Outstanding</p><p className="font-semibold text-amber-300">${Math.round(stats.outstanding).toLocaleString()}</p></div>
            </div>
          )}

          {isLoading ? (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : !list?.length ? (
            <Card className="border-dashed"><CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium mb-1">No invoices yet</p>
              <p className="text-xs text-muted-foreground">Create invoices to track payments from clients.</p>
            </CardContent></Card>
          ) : (
            <div className="space-y-2">
              {list.map((inv) => {
                const cfg = STATUS_CONFIG[inv.status] ?? STATUS_CONFIG.draft;
                const Icon = cfg.icon;
                return (
                  <Card key={inv.id}>
                    <CardContent className="p-4 flex items-center gap-4">
                      <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${cfg.className}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <code className="text-xs font-mono text-muted-foreground">{inv.invoiceNumber}</code>
                          <span className="font-medium text-sm">{(inv as any).clientName ?? "Client"}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {format(new Date(inv.createdAt), "MMM d, yyyy")}
                          {inv.lineItems[0] && ` · ${inv.lineItems[0].description}`}
                        </p>
                      </div>
                      <p className="font-semibold text-sm shrink-0">${inv.total.toFixed(2)}</p>
                      <Select value={inv.status} onValueChange={(v) => updateMutation.mutate({ id: inv.id, status: v as any, ...(v === "paid" ? { paidAt: new Date() } : {}), ...(v === "sent" ? { sentAt: new Date() } : {}) })}>
                        <SelectTrigger className="h-7 text-xs w-[100px]"><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(STATUS_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
