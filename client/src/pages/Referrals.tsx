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
import { Copy, Gift, Plus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-amber-500/15 text-amber-300 border-amber-500/25" },
  booked: { label: "Booked", className: "bg-blue-500/15 text-blue-300 border-blue-500/25" },
  completed: { label: "Completed", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25" },
  rewarded: { label: "Rewarded", className: "bg-purple-500/15 text-purple-300 border-purple-500/25" },
};

export default function Referrals() {
  const { data: list, isLoading } = trpc.referrals.list.useQuery();
  const { data: clients } = trpc.clients.list.useQuery();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ referrerId: 0, referredName: "", referredPhone: "", referredEmail: "", rewardDescription: "$15 off next visit" });

  const createMutation = trpc.referrals.create.useMutation({
    onSuccess: (res) => {
      utils.referrals.list.invalidate();
      setOpen(false);
      navigator.clipboard.writeText(res.code);
      toast.success(`Referral created! Code ${res.code} copied.`);
    },
  });

  const updateMutation = trpc.referrals.update.useMutation({
    onSuccess: () => { utils.referrals.list.invalidate(); toast.success("Updated"); },
  });

  const stats = list ? {
    total: list.length,
    completed: list.filter((r) => r.status === "completed" || r.status === "rewarded").length,
    pending: list.filter((r) => r.status === "pending").length,
  } : null;

  return (
    <DashboardLayout>
      <div className="flex flex-col h-full">
        <div className="border-b px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight" style={{ fontFamily: "'Cormorant Garamond', serif" }}>Referrals</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {stats ? `${stats.total} referrals · ${stats.completed} converted` : "Track client referrals & rewards"}
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> New Referral</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create Referral</DialogTitle></DialogHeader>
              <div className="space-y-4 pt-2">
                <div>
                  <Label className="text-sm">Referring Client</Label>
                  <Select onValueChange={(v) => setForm({ ...form, referrerId: parseInt(v) })}>
                    <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                    <SelectContent>
                      {clients?.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label className="text-sm">Referred Person's Name</Label><Input value={form.referredName} onChange={(e) => setForm({ ...form, referredName: e.target.value })} placeholder="Name of the person being referred" /></div>
                <div><Label className="text-sm">Phone (optional)</Label><Input value={form.referredPhone} onChange={(e) => setForm({ ...form, referredPhone: e.target.value })} placeholder="(555) 123-4567" /></div>
                <div><Label className="text-sm">Email (optional)</Label><Input value={form.referredEmail} onChange={(e) => setForm({ ...form, referredEmail: e.target.value })} placeholder="email@example.com" /></div>
                <div><Label className="text-sm">Reward</Label><Input value={form.rewardDescription} onChange={(e) => setForm({ ...form, rewardDescription: e.target.value })} /></div>
                <Button className="w-full" disabled={!form.referrerId || !form.referredName || createMutation.isPending} onClick={() => createMutation.mutate(form)}>
                  {createMutation.isPending ? "Creating..." : "Create & Copy Code"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          ) : !list?.length ? (
            <Card className="border-dashed"><CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Gift className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium mb-1">No referrals yet</p>
              <p className="text-xs text-muted-foreground">Create referral codes for clients to share with friends.</p>
            </CardContent></Card>
          ) : (
            <div className="space-y-3">
              {list.map((ref) => (
                <Card key={ref.id}>
                  <CardContent className="p-4 flex items-center gap-4">
                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary shrink-0">
                      {(ref as any).referrerName?.[0] ?? "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{(ref as any).referrerName} → {ref.referredName}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <code className="text-xs bg-muted px-1.5 py-0.5 rounded font-mono">{ref.code}</code>
                        <button onClick={() => { navigator.clipboard.writeText(ref.code); toast.success("Code copied"); }} className="text-muted-foreground hover:text-foreground"><Copy className="h-3 w-3" /></button>
                        <span className="text-xs text-muted-foreground">{format(new Date(ref.createdAt), "MMM d, yyyy")}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {ref.rewardDescription && <span className="text-xs text-muted-foreground">{ref.rewardDescription}</span>}
                      <Select value={ref.status} onValueChange={(v) => updateMutation.mutate({ id: ref.id, status: v as any })}>
                        <SelectTrigger className="h-7 text-xs w-[110px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(STATUS_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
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
