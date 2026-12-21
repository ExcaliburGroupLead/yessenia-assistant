import { dashboardOnly } from "@/dashboardMode";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import { Camera, DollarSign, MessageSquare, Plus, Receipt, Send, Trash2, Upload } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

const CATEGORIES = [
  { value: "supplies", label: "Supplies" }, { value: "equipment", label: "Equipment" },
  { value: "rent", label: "Rent" }, { value: "insurance", label: "Insurance" },
  { value: "marketing", label: "Marketing" }, { value: "software", label: "Software" },
  { value: "education", label: "Education" }, { value: "travel", label: "Travel" },
  { value: "utilities", label: "Utilities" }, { value: "other", label: "Other" },
];

const CATEGORY_COLORS: Record<string, string> = {
  supplies: "bg-blue-50 text-blue-700", equipment: "bg-purple-50 text-purple-700",
  rent: "bg-amber-50 text-amber-700", insurance: "bg-emerald-50 text-emerald-700",
  marketing: "bg-pink-50 text-pink-700", software: "bg-cyan-50 text-cyan-700",
  education: "bg-indigo-50 text-indigo-700", travel: "bg-orange-50 text-orange-700",
  utilities: "bg-slate-50 text-slate-700", other: "bg-gray-50 text-gray-700",
};

function localToday() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}

export default function Expenses() {
  const { data: list, isLoading } = trpc.expenses.list.useQuery({});
  const { data: stats } = trpc.expenses.stats.useQuery({});
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ date: localToday(), category: "supplies" as string, description: "", amount: "", vendor: "", notes: "" });
  const [aiInput, setAiInput] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const createMutation = trpc.expenses.create.useMutation({
    onSuccess: () => { utils.expenses.list.invalidate(); utils.expenses.stats.invalidate(); setOpen(false); toast.success("Expense added"); setForm({ date: localToday(), category: "supplies", description: "", amount: "", vendor: "", notes: "" }); },
  });

  const deleteMutation = trpc.expenses.delete.useMutation({
    onSuccess: () => { utils.expenses.list.invalidate(); utils.expenses.stats.invalidate(); toast.success("Deleted"); },
  });

  const scanMutation = trpc.expenses.scanReceipt.useMutation({
    onSuccess: (result) => {
      if (result.success && result.data) {
        setForm({
          date: result.data.date ?? localToday(),
          category: result.data.category ?? "other",
          description: result.data.description ?? "",
          amount: result.data.amount != null ? String(result.data.amount) : "",
          vendor: result.data.vendor ?? "",
          notes: result.data.items?.length ? `Items: ${result.data.items.join(", ")}` : "",
        });
        setOpen(true);
        toast.success("Receipt scanned! Review the details below.");
      } else {
        toast.error("Could not read receipt. Try a clearer photo.");
      }
    },
    onError: () => toast.error("Receipt scan failed"),
  });

  const aiLogMutation = trpc.expenses.logFromText.useMutation({
    onSuccess: (result) => {
      if (result.success) {
        utils.expenses.list.invalidate();
        utils.expenses.stats.invalidate();
        setAiInput("");
        toast.success(`Logged: ${result.expense?.description ?? "expense"} — $${result.expense?.amount ?? 0}`);
      } else {
        toast.error("Couldn't understand that. Try: 'Spent $45 on massage oil at Amazon'");
      }
    },
  });

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(",")[1];
      scanMutation.mutate({ imageBase64: base64, mimeType: file.type });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }, [scanMutation]);

  return (
    <DashboardLayout>
      <div className="flex flex-col h-full">
        <div className="border-b px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight" style={{ fontFamily: "'Cormorant Garamond', serif" }}>Expenses</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {stats ? `$${Math.round(stats.total).toLocaleString()} this year` : "Track business expenses"}
            </p>
          </div>
          <div className="flex gap-2">
            {/* Receipt scan button */}
            <input aria-label="Receipt image" type="file" ref={fileRef} accept="image/*" capture="environment" className="hidden" onChange={handleFileUpload} />
            <Button variant="outline" size="sm" className="gap-1.5" disabled={dashboardOnly || scanMutation.isPending}
              onClick={() => fileRef.current?.click()}>
              <Camera className="h-3.5 w-3.5" />
              {scanMutation.isPending ? "Scanning..." : "Scan Receipt"}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> Add Expense</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Add Expense</DialogTitle></DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label htmlFor="expenses-date" className="text-sm">Date</Label><Input id="expenses-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
                    <div><Label htmlFor="expenses-amount" className="text-sm">Amount</Label><Input id="expenses-amount" type="number" step="0.01" placeholder="0.00" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
                  </div>
                  <div><Label htmlFor="expenses-category" className="text-sm">Category</Label>
                    <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                      <SelectTrigger id="expenses-category"><SelectValue /></SelectTrigger>
                      <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div><Label htmlFor="expenses-description" className="text-sm">Description</Label><Input id="expenses-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What was this expense for?" /></div>
                  <div><Label htmlFor="expenses-vendor" className="text-sm">Vendor (optional)</Label><Input id="expenses-vendor" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="Where did you purchase?" /></div>
                  <div><Label htmlFor="expenses-notes" className="text-sm">Notes (optional)</Label><Textarea id="expenses-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} /></div>
                  <Button className="w-full" disabled={!form.description || !form.amount || createMutation.isPending}
                    onClick={() => createMutation.mutate({ ...form, date: new Date(form.date), amount: parseFloat(form.amount), vendor: form.vendor || undefined, notes: form.notes || undefined } as any)}>
                    {createMutation.isPending ? "Saving..." : "Add Expense"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* AI Quick Log */}
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <MessageSquare className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input aria-label="Expense description for AI"
                placeholder='Tell AI: "Spent $45 on massage oil at Amazon" or "Rent $1200 paid today"'
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                onKeyDown={(e) => { if (!dashboardOnly && e.key === "Enter" && aiInput.trim()) aiLogMutation.mutate({ text: aiInput }); }}
                className="pl-10 h-10"
              />
            </div>
            <Button size="sm" className="h-10 gap-1.5" disabled={dashboardOnly || !aiInput.trim() || aiLogMutation.isPending}
              onClick={() => aiLogMutation.mutate({ text: aiInput })}>
              <Send className="h-3.5 w-3.5" />
              {aiLogMutation.isPending ? "Logging..." : "Log"}
            </Button>
          </div>

          {/* Category breakdown */}
          {stats && (stats.byCategory as any[]).length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(stats.byCategory as any[]).slice(0, 5).map((cat: any) => (
                <div key={cat.category} className="bg-muted/50 rounded-lg p-3">
                  <p className="text-xs text-muted-foreground capitalize">{cat.category}</p>
                  <p className="font-semibold text-sm">${Math.round(Number(cat.sum)).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}

          {/* Expense list */}
          {isLoading ? (
            <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : !list?.length ? (
            <Card className="border-dashed"><CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Receipt className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium mb-1">No expenses recorded</p>
              <p className="text-xs text-muted-foreground">Scan a receipt, tell the AI, or add one manually.</p>
            </CardContent></Card>
          ) : (
            <div className="space-y-2">
              {list.map((exp) => (
                <Card key={exp.id}>
                  <CardContent className="p-3 flex items-center gap-3">
                    <div className="h-9 w-9 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                      <DollarSign className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">{exp.description}</p>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded capitalize ${CATEGORY_COLORS[exp.category] ?? ""}`}>{exp.category}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {format(new Date(exp.date), "MMM d, yyyy")}
                        {exp.vendor && ` · ${exp.vendor}`}
                      </p>
                    </div>
                    <p className="font-semibold text-sm text-danger shrink-0">-${Number(exp.amount).toFixed(2)}</p>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-danger" onClick={() => deleteMutation.mutate({ id: exp.id })}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
