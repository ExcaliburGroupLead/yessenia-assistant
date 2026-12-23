import { ownerTrial, dashboardOnly } from "@/dashboardMode";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import { businessWallInput, businessDate } from "@shared/businessTime";
import { CheckCircle2, Clock, FileText, Plus, Send, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const STATUS_CONFIG: Record<string, { label: string; icon: typeof Clock; className: string }> = {
  draft: { label: "Draft", icon: FileText, className: "bg-slate-50 text-slate-600" },
  sent: { label: "Sent", icon: Send, className: "bg-blue-50 text-blue-600" },
  paid: { label: "Paid", icon: CheckCircle2, className: "bg-emerald-50 text-emerald-600" },
  overdue: { label: "Overdue", icon: Clock, className: "bg-red-50 text-red-600" },
  cancelled: { label: "Cancelled", icon: XCircle, className: "bg-gray-50 text-gray-500" },
};

export default function Invoices() {
  const { data: list, isLoading, isError, refetch } = trpc.invoices.list.useQuery({});
  const { data: clients } = trpc.clients.list.useQuery();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const blank = () => ({ clientId: 0, description: "", amount: "", notes: "", invoiceDate: businessWallInput(new Date()).date, appointmentId: 0, clientPackageId: 0 });
  const [form, setForm] = useState(blank);
  const receiptTarget = useRef(/^#receipt-\d+$/.test(location.hash) ? location.hash.slice(1) : "");
  const [group, setGroup] = useState<"Open" | "Closed">(receiptTarget.current ? "Closed" : "Open");
  useEffect(() => {
    if (!list || !receiptTarget.current) return;
    const receipt = document.getElementById(receiptTarget.current);
    if (receipt) {
      receipt.focus();
      receipt.scrollIntoView({ block: "center" });
    }
    receiptTarget.current = "";
  }, [list]);
  const [payment, setPayment] = useState<{id: number; date: string} | null>(null);
  const paymentInvoice = list?.find(inv => inv.id === payment?.id);
  const today = businessWallInput(new Date()).date;
  const [year, setYear] = useState("");
  const receipts = list?.filter(inv => inv.status === "paid" && inv.paidAt) ?? [];
  const years = Array.from(new Set(receipts.map(inv => businessWallInput(inv.paidAt!).date.slice(0,4)))).sort().reverse();
  const received = receipts.filter(inv => businessWallInput(inv.paidAt!).date.startsWith(year));
  const receivedCents = received.reduce((sum, inv) => sum + Math.round(inv.total * 100), 0);
  const groups = {
    Open: list?.filter(i => i.status !== "paid" && i.status !== "cancelled") ?? [],
    Closed: year ? received : list?.filter(i => i.status === "paid" || i.status === "cancelled") ?? [],
  };
  const links = trpc.invoices.links.useQuery({clientId:form.clientId}, {enabled:open && form.clientId > 0});

  const createMutation = trpc.invoices.create.useMutation({
    onError: e => toast.error(e.message),
    onSuccess: (res) => { utils.invoices.list.invalidate(); setOpen(false); setGroup("Open"); toast.success(`Invoice ${res.invoiceNumber} created`); },
  });

  const updateMutation = trpc.invoices.update.useMutation({
    onError: e => toast.error(e.message),
    onSuccess: (_, change) => {
      utils.invoices.list.invalidate();
      utils.appointments.readiness.invalidate();
      if (change.status === "paid") {
        setPayment(null);
        setYear("");
        setGroup("Closed");
      }
      toast.success(change.status === "paid" || change.status === "cancelled" ? "Moved to closed invoices" : "Updated open invoices"); },
  });

  const stats = list ? {
    total: list.filter(i => i.status !== "cancelled" && i.status !== "draft").reduce((s, i) => s + i.total, 0),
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
              {stats ? `${stats.count} invoices · $${stats.outstanding.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})} outstanding` : "Billing & payments"}
            </p>
          </div>
          <Dialog open={open} onOpenChange={v => { if (v) setForm(blank()); setOpen(v); }}>
            <DialogTrigger asChild><Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> New Invoice</Button></DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader><DialogTitle>Create Invoice</DialogTitle></DialogHeader>
              <div className="space-y-4 pt-2">
                <div><Label htmlFor="invoices-client" className="text-sm">Client</Label>
                  <Select onValueChange={(v) => setForm({ ...form, clientId: parseInt(v), appointmentId: 0, clientPackageId: 0 })}>
                    <SelectTrigger id="invoices-client"><SelectValue placeholder="Select client" /></SelectTrigger>
                    <SelectContent>{clients?.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="invoice-date">Invoice date</Label><Input id="invoice-date" type="date" required value={form.invoiceDate} onChange={e=>setForm({...form,invoiceDate:e.target.value})}/></div>
                {form.clientId > 0 && <div className="rounded-lg border p-3 space-y-3">
                  {links.isError ? <p role="alert">Couldn’t load this client’s records. <button onClick={()=>void links.refetch()} className="underline">Retry</button></p> :
                   links.isLoading ? <p role="status">Loading visits and purchases…</p> : <>
                    <label className="block text-sm">Appointment (optional)
                      <select className="block w-full mt-1 rounded-lg border p-2 bg-background" value={form.appointmentId} onChange={e=>setForm({...form,appointmentId:Number(e.target.value),clientPackageId:0})}>
                        <option value={0}>No appointment</option>
                        {links.data?.visits.map(a=><option key={a.id} value={a.id}>#{a.id} · {format(businessDate(a.start),"MMM d, yyyy h:mm a")} CT · {a.service} · {a.status}{a.packageId ? " · package #" + a.packageId : a.payment === "paid" ? " · payment recorded" : ""}</option>)}
                      </select>
                    </label>
                    <label className="block text-sm">Purchased package (optional)
                      <select className="block w-full mt-1 rounded-lg border p-2 bg-background" value={form.clientPackageId} onChange={e=>setForm({...form,clientPackageId:Number(e.target.value)})}>
                        <option value={0}>No package</option>
                        {links.data?.purchases.map(p=><option key={p.id} value={p.id}>#{p.id} · {p.name} · {format(businessDate(p.purchasedAt),"MMM d, yyyy")}</option>)}
                      </select>
                    </label>
                    <p className="text-xs text-muted-foreground">Check prior payments and credits before billing. Linking a record does not use sessions or charge the client.</p>
                  </>}
                </div>}
                <div><Label htmlFor="invoices-description" className="text-sm">Service / Description</Label><Input id="invoices-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g., Deep Tissue Massage - 60 min" /></div>
                <div><Label htmlFor="invoices-amount" className="text-sm">Amount</Label><Input id="invoices-amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" /></div>
                <div><Label htmlFor="invoices-notes" className="text-sm">Notes (optional)</Label><Input id="invoices-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
                <Button className="w-full" disabled={!form.clientId || !form.description.trim() || !(Number(form.amount)>0) || !form.invoiceDate || createMutation.isPending}
                  onClick={() => {
                    const amount = parseFloat(form.amount);
                    createMutation.mutate({
                      clientId: form.clientId, invoiceDate:form.invoiceDate,
                      appointmentId:form.appointmentId || undefined,
                      clientPackageId:form.clientPackageId || undefined,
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
        <Dialog open={!!payment} onOpenChange={open => {
          if (!open && !updateMutation.isPending) setPayment(null);
        }}>
          <DialogContent aria-describedby="receipt-help">
            <DialogHeader><DialogTitle>Record payment received</DialogTitle></DialogHeader>
            {payment && paymentInvoice && <>
              <p>{paymentInvoice.invoiceNumber} · {paymentInvoice.clientName} · ${paymentInvoice.total.toFixed(2)}</p>
              <Label htmlFor="received-day">Payment received on (Central time)</Label>
              <Input id="received-day" type="date" required min="1970-01-01" max={today}
                value={payment.date} disabled={updateMutation.isPending}
                onChange={e => setPayment({...payment,date:e.target.value})}/>
              <p id="receipt-help" className="text-sm text-muted-foreground">
                Use the date you actually received payment. This closes the invoice without charging the client or changing package credits.
              </p>
              {updateMutation.isError && <p role="alert">{updateMutation.error.message}</p>}
              <Button disabled={updateMutation.isPending || payment.date < "1970-01-01" || payment.date > today || paymentInvoice.status === "cancelled" || paymentInvoice.status === "paid"}
                onClick={()=>updateMutation.mutate({id:payment.id,status:"paid",paymentDate:payment.date})}>
                {updateMutation.isPending ? "Recording…" : "Confirm received payment"}
              </Button>
            </>}
          </DialogContent>
        </Dialog>
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {stats && stats.count > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-muted/50 rounded-lg p-3"><p className="text-xs text-muted-foreground">Total billed · all time</p><p className="font-semibold">${stats.total.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</p></div>
              <div className="bg-muted/50 rounded-lg p-3"><p className="text-xs text-muted-foreground">Collected · all time</p><p className="font-semibold text-emerald-600">${stats.paid.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</p></div>
              <div className="bg-muted/50 rounded-lg p-3"><p className="text-xs text-muted-foreground">Outstanding</p><p className="font-semibold text-amber-600">${stats.outstanding.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</p></div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 items-center" role="group" aria-label="Invoice status">
            {(["Open","Closed"] as const).map(g => <Button key={g} size="sm" aria-pressed={g===group} variant={g===group?"default":"outline"} onClick={()=>setGroup(g)}>{g} ({groups[g].length})</Button>)}
            <span className="text-xs text-muted-foreground">{group==="Open"?"Draft, sent and overdue":year ? "Paid in " + year : "Paid and cancelled"}</span>
          </div>
          {group === "Closed" && list && !isError && <div className="flex flex-wrap gap-3 items-center text-sm">
            <label>Payment year (Central)
              <select className="ml-2 rounded-md bg-background border p-2" value={year} onChange={e=>setYear(e.target.value)}>
                <option value="">All closed invoices</option>
                {years.map(y=><option key={y}>{y}</option>)}
              </select>
            </label>
            <p role="status">{year || "All years"} · {received.length} dated {received.length === 1 ? "payment" : "payments"} · ${(receivedCents/100).toFixed(2)} received</p>
          </div>}
          <p className="text-xs text-muted-foreground">Status changes are for bookkeeping. Only mark payments you’ve received as paid.</p>
          {isError ? <p role="alert">Invoices unavailable. <button className="underline" onClick={()=>void refetch()}>Retry</button></p> : isLoading ? (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : !groups[group].length ? (
            <Card className="border-dashed"><CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium mb-1">No {group.toLowerCase()} invoices</p>
              <p className="text-xs text-muted-foreground">Create invoices to track payments from clients.</p>
            </CardContent></Card>
          ) : (
            <div className="space-y-2">
              {groups[group].map((inv) => {
                const cfg = STATUS_CONFIG[inv.status] ?? STATUS_CONFIG.draft;
                const Icon = cfg.icon;
                return (
                  <Card key={inv.id} id={`receipt-${inv.id}`} tabIndex={-1} className="target:ring-2 target:ring-primary">
                    <CardContent className="p-4 flex flex-wrap items-center gap-3">
                      <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${cfg.className}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-40">
                        <div className="flex items-center gap-2">
                          <code className="text-xs font-mono text-muted-foreground">{inv.invoiceNumber}</code>
                          <span className="font-medium text-sm">{inv.clientName ?? "Client"}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {inv.invoiceDate ?? businessWallInput(inv.createdAt).date}
                          {inv.lineItems[0] && ` · ${inv.lineItems[0].description}`}
                        </p>
                        {inv.status === "paid" && <p className="text-xs mt-1">{inv.paidAt ? "Paid " + businessWallInput(inv.paidAt).date + " CT" : "Payment date unavailable"}</p>}
                        <div className="flex flex-wrap gap-3 text-xs text-primary mt-1">
                          {inv.appointmentId && <a className="underline" href={`/clients/${inv.clientId}#visit-${inv.appointmentId}`}>Appointment #{inv.appointmentId}</a>}
                          {inv.clientPackageId && <a className="underline" href={`/clients/${inv.clientId}#purchase-${inv.clientPackageId}`}>Package #{inv.clientPackageId}</a>}
                        </div>
                      </div>
                      <p className="font-semibold text-sm shrink-0">${inv.total.toFixed(2)}</p>
                      <Select disabled={(dashboardOnly && !ownerTrial) || updateMutation.isPending} value={inv.status} onValueChange={v => {
                        if (v === "paid") {
                          updateMutation.reset();
                          setPayment({id:inv.id,date:today});
                        } else {
                          updateMutation.mutate({id:inv.id, status:v as typeof inv.status, ...(v==="sent"?{sentAt:new Date()}:{})});
                        }
                      }}>
                        <SelectTrigger aria-label={`Status of ${inv.invoiceNumber}`} className="h-7 text-xs w-[100px]"><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(STATUS_CONFIG).map(([k, v]) => <SelectItem disabled={k === "paid" && inv.status === "cancelled"} key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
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
