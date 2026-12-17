import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { trpc } from "@/lib/trpc";
import { BUSINESS_TIMEZONE } from "@shared/const";
import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

// ─── Formatting helpers ──────────────────────────────────────────────────────
function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase() || "?";
}

function dayKey(d: Date) {
  return d.toLocaleDateString("en-CA", { timeZone: BUSINESS_TIMEZONE });
}

function fmtDay(d: Date) {
  if (dayKey(d) === dayKey(new Date())) return "Today";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  });
}

export default function Clients() {
  const [, setLocation] = useLocation();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [addOpen, setAddOpen] = useState(false);
  const [newClient, setNewClient] = useState({
    name: "",
    phone: "",
    email: "",
    channel: "sms" as "sms" | "email" | "both",
    preferences: "",
  });

  const utils = trpc.useUtils();
  const { data: clients, isLoading } = trpc.clients.list.useQuery();
  const { data: appointments } = trpc.appointments.list.useQuery({});
  const createMutation = trpc.clients.create.useMutation({
    onSuccess: () => {
      utils.clients.list.invalidate();
      setAddOpen(false);
      setNewClient({ name: "", phone: "", email: "", channel: "sms", preferences: "" });
      toast.success("Client added");
    },
    onError: () => toast.error("Failed to add client"),
  });

  const filtered = clients?.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone?.includes(q) ||
        c.email?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Last / next visit per client, computed from all appointments.
  const apptTimes = useMemo(() => {
    const map = new Map<number, { last?: Date; lastService?: string; next?: Date }>();
    const now = Date.now();
    for (const a of appointments ?? []) {
      if (a.status === "cancelled") continue;
      const t = new Date(a.startTime);
      const entry = map.get(a.clientId) ?? {};
      if (t.getTime() <= now) {
        if (a.status !== "no_show" && (!entry.last || t > entry.last)) {
          entry.last = t;
          entry.lastService = a.serviceType;
        }
      } else if (!entry.next || t < entry.next) {
        entry.next = t;
      }
      map.set(a.clientId, entry);
    }
    return map;
  }, [appointments]);

  const activeCount = clients?.filter((c) => c.status !== "blocked").length ?? 0;

  return (
    <DashboardLayout>
      <div className="px-5 sm:px-8 py-8 max-w-5xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-5">
          <div>
            <p className="eyebrow mb-3">Clients</p>
            <h1 className="text-3xl sm:text-[34px] font-medium text-white leading-tight">
              {isLoading ? "—" : `${activeCount} active client${activeCount === 1 ? "" : "s"}`}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Search clients…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-52 sm:w-60 rounded-full border-border bg-white/[0.06] pl-10 pr-4 text-sm text-white placeholder:text-muted-foreground focus-visible:ring-1"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-28 rounded-full border-border bg-white/[0.06] text-sm text-white/70">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="vip">VIP</SelectItem>
                <SelectItem value="blocked">Blocked</SelectItem>
              </SelectContent>
            </Select>
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  Add Client
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add New Client</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-white/70">Name *</Label>
                    <Input
                      value={newClient.name}
                      onChange={(e) => setNewClient({ ...newClient, name: e.target.value })}
                      placeholder="Full name"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-white/70">Phone</Label>
                      <Input
                        value={newClient.phone}
                        onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })}
                        placeholder="+1 (555) 000-0000"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-white/70">Email</Label>
                      <Input
                        value={newClient.email}
                        onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
                        placeholder="email@example.com"
                        type="email"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-white/70">Preferred Channel</Label>
                    <Select
                      value={newClient.channel}
                      onValueChange={(v) => setNewClient({ ...newClient, channel: v as any })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sms">SMS</SelectItem>
                        <SelectItem value="email">Email</SelectItem>
                        <SelectItem value="both">Both</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-white/70">Preferences / Notes</Label>
                    <Input
                      value={newClient.preferences}
                      onChange={(e) => setNewClient({ ...newClient, preferences: e.target.value })}
                      placeholder="e.g. Prefers deep tissue, allergic to lavender"
                    />
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => createMutation.mutate(newClient)}
                    disabled={!newClient.name || createMutation.isPending}
                  >
                    Add Client
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Client list */}
        <div className="mt-8 border-t border-border">
          {isLoading ? (
            <div>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 py-4 border-b border-border">
                  <Skeleton className="h-10 w-10 rounded-full bg-white/[0.06]" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-40 bg-white/[0.06]" />
                    <Skeleton className="h-3 w-64 bg-white/[0.06]" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered?.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-sm text-muted-foreground">No clients found</p>
            </div>
          ) : (
            filtered?.map((client) => {
              const times = apptTimes.get(client.id);
              const descriptor =
                client.summary ||
                client.preferences ||
                (times?.lastService ? `Last service: ${times.lastService}` : null) ||
                client.phone ||
                client.email ||
                "No contact info";
              return (
                <div
                  key={client.id}
                  className="flex items-center gap-3 sm:gap-4 py-4 border-b border-border cursor-pointer group"
                  onClick={() => setLocation(`/clients/${client.id}`)}
                >
                  <div className="h-10 w-10 rounded-full bg-white/10 border border-border flex items-center justify-center shrink-0">
                    <span className="text-xs text-white/85 tracking-wide">
                      {initials(client.name)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white truncate">{client.name}</p>
                    <p className="text-[13px] text-muted-foreground truncate mt-0.5">{descriptor}</p>
                  </div>
                  <div className="hidden md:block w-28 shrink-0 text-right text-[13px]">
                    <span className="text-muted-foreground">Last: </span>
                    <span className="text-white/70">{times?.last ? fmtDay(times.last) : "—"}</span>
                  </div>
                  <div className="hidden md:block w-28 shrink-0 text-right text-[13px]">
                    <span className="text-muted-foreground">Next: </span>
                    <span className="text-white/70">{times?.next ? fmtDay(times.next) : "—"}</span>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                    {client.status === "vip" && <Badge variant="amber">VIP</Badge>}
                    {client.status === "blocked" && <Badge variant="destructive">Blocked</Badge>}
                    {client.isFlagged && <Badge variant="outline">Flagged</Badge>}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLocation(`/clients/${client.id}`);
                    }}
                  >
                    Open
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
