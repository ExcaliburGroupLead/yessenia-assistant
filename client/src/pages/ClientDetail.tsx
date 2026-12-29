import { ownerTrial, dashboardOnly } from "@/dashboardMode";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { format, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Edit3,
  FileText,
  Link,
  Mail,
  MessageSquare,
  Plus,
  Save,
  Star,
  User,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { businessDate } from "@shared/businessTime";
import { packageRedemptionIssue } from "@shared/packageEligibility";
import RecordPackageSale from "@/components/RecordPackageSale";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const APPT_STATUS_CONFIG = {
  scheduled: { label: "Scheduled", icon: Clock, className: "text-blue-300" },
  confirmed: { label: "Confirmed", icon: CheckCircle2, className: "text-emerald-300" },
  completed: { label: "Completed", icon: CheckCircle2, className: "text-muted-foreground" },
  cancelled: { label: "Cancelled", icon: XCircle, className: "text-red-300" },
  no_show: { label: "No Show", icon: AlertTriangle, className: "text-amber-300" },
};

/** Design-language card shell. */
const CARD = "rounded-2xl border border-border bg-card backdrop-blur-xl";

export default function ClientDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const clientId = parseInt(id ?? "0");

  const utils = trpc.useUtils();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteMutation = trpc.clients.deleteClient.useMutation({
    onSuccess: () => {
      utils.clients.invalidate();
      toast.success("Client deleted");
      setLocation("/clients");
    },
    onError: (e: { message?: string }) => toast.error(e.message || "Couldn't delete this client"),
  });
  const { data, isLoading } = trpc.clients.get.useQuery({ id: clientId }, { enabled: !!clientId });

  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<any>({});
  const [newNote, setNewNote] = useState("");
  const [shared, setShared] = useState(false);
  const [editingNote, setEditingNote] = useState<{id:number;note:string;sharedWithClient:boolean}>();
  const refreshNotes = () => {
    void utils.clients.get.invalidate({id:clientId});
    void utils.account.me.invalidate();
    setEditingNote(undefined);
  };
  const editNote = trpc.clients.editNote.useMutation({
    onSuccess: () => {refreshNotes();toast.success("Note updated");},
    onError: e => toast.error(e.message),
  });
  const deleteNote = trpc.clients.deleteNote.useMutation({
    onSuccess: () => {refreshNotes();toast.success("Note removed");},
    onError: e => toast.error(e.message),
  });
  const forward = trpc.messages.forwardToOwner.useMutation({
    onSuccess: () => toast.success("Forward accepted by the SMS provider."),
    onError: e => toast.error(e.message),
  });
  useEffect(() => {
    if (!data) return;
    const target = document.getElementById(window.location.hash.slice(1));
    target?.scrollIntoView({block:"center"});
  },[data?.client.id]);
  useEffect(() => {
    setShared(false);setNewNote("");setEditingNote(undefined);
  },[clientId]);

  // Charge card-on-file fee
  const [chargeOpen, setChargeOpen] = useState(false);
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeReason, setChargeReason] = useState<"no_show" | "late_cancellation" | "other">("no_show");
  const [chargeNote, setChargeNote] = useState("");
  const chargeFeeMutation = trpc.clients.chargeFee.useMutation({
    onSuccess: (res) => {
      if (res.success) {
        setChargeOpen(false);
        setChargeAmount("");
        setChargeNote("");
        toast.success(`Charged — recorded as invoice ${res.invoiceNumber}`);
      } else {
        toast.error(res.error ?? "Charge failed");
      }
    },
    onError: (e) => toast.error(e.message || "Charge failed"),
  });

  const updateMutation = trpc.clients.update.useMutation({
    onSuccess: () => {
      utils.clients.get.invalidate({ id: clientId });
      setEditing(false);
      toast.success("Client updated");
    },
    onError: () => toast.error("Failed to update client"),
  });

  const humanOnlyMutation = trpc.clients.update.useMutation({
    onSuccess: (_data, vars) => {
      utils.clients.get.invalidate({ id: clientId });
      toast.success(vars.humanOnly ? "AI replies are off for this client" : "This client follows studio reply settings");
    },
    onError: () => toast.error("Failed to update client"),
  });

  const addNoteMutation = trpc.clients.addNote.useMutation({
    onSuccess: () => {
      utils.clients.get.invalidate({ id: clientId });
      setNewNote("");
      setShared(false);
      void utils.account.me.invalidate();
      toast.success("Note added");
    },
    onError: () => toast.error("Failed to add note"),
  });

  // Intake forms
  const { data: submissions, isLoading: submissionsLoading } = trpc.intake.clientSubmissions.useQuery(
    { clientId },
    { enabled: !!clientId }
  );
  const generateLinkMutation = trpc.intake.generateLink.useMutation({
    onSuccess: (result) => {
      const url = `${window.location.origin}/intake/${result.token}`;
      navigator.clipboard.writeText(url);
      toast.success("Intake link copied to clipboard!");
    },
    onError: () => toast.error("Failed to generate link"),
  });

  const client = data?.client;
  const notes = data?.notes ?? [];
  const thread = data?.thread ?? [];
  const appointments = data?.appointments ?? [];

  const startEdit = () => {
    setEditData({
      name: client?.name,
      phone: client?.phone ?? "",
      email: client?.email ?? "",
      status: client?.status,
      preferences: client?.preferences ?? "",
      summary: client?.summary ?? "",
      contraindications: (client as any)?.contraindications ?? "",
      injuries: (client as any)?.injuries ?? "",
      healthNotes: (client as any)?.healthNotes ?? "",
    });
    setEditing(true);
  };

  const completedAppts = appointments.filter((a) => a.status === "completed");
  const totalRevenue = completedAppts.reduce((sum, a) => sum + (a.price ?? 0), 0);

  // Descriptor: most-booked service + visit count ("Deep tissue regular · 14 visits")
  const serviceCounts: Record<string, number> = {};
  for (const a of completedAppts.length > 0 ? completedAppts : appointments) {
    serviceCounts[a.serviceType] = (serviceCounts[a.serviceType] ?? 0) + 1;
  }
  const favoriteService = Object.entries(serviceCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const visitCount = completedAppts.length;
  const descriptor = [
    favoriteService ? `${favoriteService} regular` : "New client",
    `${visitCount} visit${visitCount === 1 ? "" : "s"}`,
  ].join(" · ");

  // Booking cadence for the Plan card ("books every N weeks")
  let cadenceWeeks: number | null = null;
  if (appointments.length >= 2) {
    const times = appointments
      .map((a) => new Date(a.startTime).getTime())
      .sort((a, b) => a - b);
    const avgGapDays = (times[times.length - 1] - times[0]) / (times.length - 1) / 86_400_000;
    const weeks = Math.round(avgGapDays / 7);
    if (weeks >= 1) cadenceWeeks = weeks;
  }

  // Waiver status from intake submissions
  const sortedSubs = [...(submissions ?? [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const signedWaiver =
    sortedSubs.find((s) => s.templateCategory === "waiver" && s.signedAt) ??
    sortedSubs.find((s) => s.signedAt);

  // Latest session note
  const latestNote = [...notes].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )[0];

  const sortedAppointments = [...appointments].sort(
    (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
  );

  const initials =
    client?.name
      ?.split(/\s+/)
      .map((w) => w.charAt(0))
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() ?? "";
  const firstName = client?.name?.split(/\s+/)[0] ?? "Client";

  return (
    <DashboardLayout>
      <div className="px-5 sm:px-8 py-8 max-w-5xl">
        {/* Back link + destructive actions */}
        <div className="flex items-center justify-between mb-8">
          <button
            onClick={() => setLocation("/clients")}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            All Clients
          </button>
          <button
            disabled={dashboardOnly} onClick={() => setConfirmDelete(true)}
            className="text-xs text-muted-foreground hover:text-danger transition-colors underline underline-offset-4"
          >
            Delete client
          </button>
        </div>

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this client permanently?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes their messages, appointments, signed forms, packages, and waitlist
                entries. Order history and the audit log are kept but unlinked. This cannot be
                undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep client</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => clientId && deleteMutation.mutate({ id: clientId })}
              >
                {deleteMutation.isPending ? "Deleting…" : "Delete permanently"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {isLoading ? (
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <Skeleton className="h-14 w-14 rounded-full" />
              <Skeleton className="h-9 w-56" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-32 rounded-2xl" />
              ))}
            </div>
            <Skeleton className="h-28 rounded-2xl" />
          </div>
        ) : (
          <>
            {/* Header row */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-5 mb-8">
              <div className="h-14 w-14 rounded-full border border-border bg-white/[0.06] flex items-center justify-center shrink-0">
                <span className="text-lg text-white/85 tracking-wide">{initials}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-3xl sm:text-4xl font-medium text-white leading-tight">
                    {client?.name}
                  </h1>
                  {client?.status === "vip" && (
                    <Badge variant="amber">
                      <Star className="h-2.5 w-2.5" />
                      VIP
                    </Badge>
                  )}
                  {client?.isFlagged && (
                    <Badge variant="destructive">
                      <AlertTriangle className="h-2.5 w-2.5" />
                      Flagged
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mt-1.5">{descriptor}</p>
                {data && <p className="text-sm text-white/70 mt-2 break-words">
                  {data.accounts?.length ? "Portal linked · " + data.accounts.map(a=>a.email).join(", ")
                    : "Portal not linked. Ask the client to sign in with their booking email."}
                </p>}
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="text-sm text-white/70">{client?.phone ?? "No phone"}</p>
                <p className="text-sm text-muted-foreground mt-0.5">{client?.email ?? "No email"}</p>
                <div className="flex flex-wrap sm:justify-end gap-2 mt-3">
                  <Button size="sm" onClick={()=>setLocation(`/inbox/${clientId}`)}><MessageSquare className="w-4 h-4"/>{dashboardOnly ? "View messages" : "Message client"}</Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={dashboardOnly} onClick={() => setChargeOpen(true)}
                    title={
                      (client as any)?.stripePaymentMethodId
                        ? "Charge the card on file"
                        : "No card on file for this client"
                    }
                  >
                    <DollarSign className="h-3.5 w-3.5" />
                    Charge fee
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={dashboardOnly || humanOnlyMutation.isPending || !client}
                    onClick={() => humanOnlyMutation.mutate({ id: clientId, humanOnly: !client?.humanOnly })}
                    aria-pressed={Boolean(client?.humanOnly)}
                    title="When on, this client's messages and health details are never sent to the AI, and only you reply"
                  >
                    {client?.humanOnly ? "AI off: human only" : "Set human only"}
                  </Button>
                  {!editing ? (
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={startEdit}>
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="gap-1.5"
                      onClick={() => updateMutation.mutate({ id: clientId, ...editData })}
                      disabled={updateMutation.isPending}
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <Tabs defaultValue={window.location.hash.startsWith("#visit-")?"appointments":"profile"}>
              <TabsList className="mb-6 max-w-full overflow-x-auto">
                <TabsTrigger value="profile">Profile</TabsTrigger>
                <TabsTrigger value="appointments">
                  Appointments
                  {appointments.length > 0 && (
                    <Badge variant="secondary" className="ml-1.5 text-xs px-1.5 py-0 h-4">
                      {appointments.length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="notes">
                  Notes
                  {notes.length > 0 && (
                    <Badge variant="secondary" className="ml-1.5 text-xs px-1.5 py-0 h-4">
                      {notes.length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="history">
                  Messages
                  {thread.length > 0 && (
                    <Badge variant="secondary" className="ml-1.5 text-xs px-1.5 py-0 h-4">
                      {thread.length}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="forms">
                  Forms
                  {submissions && submissions.length > 0 && (
                    <Badge variant="secondary" className="ml-1.5 text-xs px-1.5 py-0 h-4">
                      {submissions.length}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              {/* Profile Tab */}
              <TabsContent value="profile" className="space-y-6">
                {client && <section className={`${CARD} p-5 space-y-3`}>
                  <h2 className="text-lg text-white">Purchased packages</h2>
                  {data?.purchases?.length ? data.purchases.map(p=>{
                    const available = packageRedemptionIssue(p) === null;
                    return <div key={p.id} id={`purchase-${p.id}`} className="text-sm py-2 border-b border-border target:ring-2 target:ring-primary">
                      <p>#{p.id} · {p.name} · {format(businessDate(p.purchasedAt),"MMM d, yyyy")}</p>
                      <p className="text-white/65">{available ? `${p.sessionsTotal-p.sessionsUsed} of ${p.sessionsTotal} sessions remaining` : p.sessionsUsed === p.sessionsTotal ? "0 sessions remaining" : "Unavailable for booking"}</p>
                    </div>;
                  }) : <p className="text-sm text-white/60">No purchases recorded.</p>}
                  {(!dashboardOnly || ownerTrial) && <RecordPackageSale key={clientId} clientId={clientId} clientName={client.name} />}
                </section>}
                {/* Summary cards */}
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className={`${CARD} p-5 flex flex-col`}>
                    <p className="microlabel mb-3">Revenue</p>
                    <p className="text-2xl font-medium text-white">${totalRevenue.toFixed(0)}</p>
                    <p className="text-[13px] text-muted-foreground mt-2 leading-relaxed">
                      {completedAppts.length} completed · {client?.noShowCount ?? 0} no-show
                      {(client?.noShowCount ?? 0) === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className={`${CARD} p-5 flex flex-col`}>
                    <p className="microlabel mb-3">Plan</p>
                    <p className="text-lg font-medium text-white">{data?.purchases?.some(p => !packageRedemptionIssue(p)) ? "Session credits available" : "Pays per session"}</p>
                    <p className="text-[13px] text-muted-foreground mt-2 leading-relaxed">
                      {cadenceWeeks
                        ? `Books every ${cadenceWeeks} week${cadenceWeeks === 1 ? "" : "s"}`
                        : `${appointments.length} appointment${appointments.length === 1 ? "" : "s"} total`}
                    </p>
                  </div>
                  <div className={`${CARD} p-5 flex flex-col`}>
                    <p className="microlabel mb-3">Waiver</p>
                    {signedWaiver ? (
                      <>
                        <Badge variant="olive">Signed</Badge>
                        <p className="text-[13px] text-muted-foreground mt-3 leading-relaxed">
                          {signedWaiver.templateName}
                          {signedWaiver.signedAt &&
                            ` · signed ${format(new Date(signedWaiver.signedAt), "MMM d, yyyy")}`}
                        </p>
                      </>
                    ) : (
                      <>
                        <Badge variant="amber">Signature needed</Badge>
                        <p className="text-[13px] text-muted-foreground mt-3 leading-relaxed">
                          {sortedSubs.length > 0
                            ? `${sortedSubs.length} form${sortedSubs.length === 1 ? "" : "s"} on file · no signed waiver`
                            : "No forms on file — send an intake link from the Forms tab"}
                        </p>
                      </>
                    )}
                  </div>
                </div>

                {/* Latest session note */}
                {latestNote && (
                  <div className={`${CARD} p-5 sm:p-6`}>
                    <p className="microlabel mb-3">
                      Latest session note · {format(new Date(latestNote.createdAt), "MMM d")}
                    </p>
                    <p className="text-[15px] text-white/85 leading-relaxed">{latestNote.note}</p>
                  </div>
                )}

                {/* Visit history */}
                <div>
                  <h2 className="text-xl font-medium text-white mb-2">Visit History</h2>
                  {sortedAppointments.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 border-b border-border">
                      No visits yet.
                    </p>
                  ) : (
                    sortedAppointments.map((appt) => {
                      const cfg = APPT_STATUS_CONFIG[appt.status] ?? APPT_STATUS_CONFIG.scheduled;
                      const meta =
                        [appt.status !== "completed" ? cfg.label : null, appt.notes]
                          .filter(Boolean)
                          .join(" · ") || format(new Date(appt.startTime), "h:mm a");
                      return (
                        <div
                          key={appt.id}
                          className="flex items-baseline gap-4 py-4 border-b border-border"
                        >
                          <span className="w-24 sm:w-28 shrink-0 text-sm text-muted-foreground">
                            {format(new Date(appt.startTime), "MMM d, yyyy")}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] text-white font-medium">
                              {appt.serviceType.includes(" — ") ? appt.serviceType : `${appt.serviceType} — ${appt.durationMinutes} min`}
                            </p>
                            <p className="text-sm text-muted-foreground mt-0.5 truncate">{meta}</p>
                          </div>
                          <span className="shrink-0 text-sm font-medium text-white">
                            {appt.price != null ? `$${appt.price}` : "—"}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Contact information (view + edit) */}
                <div className={`${CARD} p-5 sm:p-6`}>
                  <p className="microlabel mb-4">Contact Information</p>
                  {editing ? (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="clientdetail-name" className="text-xs">Name</Label>
                        <Input id="clientdetail-name"
                          value={editData.name}
                          onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="clientdetail-status" className="text-xs">Status</Label>
                        <Select
                          value={editData.status}
                          onValueChange={(v) => setEditData({ ...editData, status: v })}
                        >
                          <SelectTrigger id="clientdetail-status">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="vip">VIP</SelectItem>
                            <SelectItem value="blocked">Blocked</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="clientdetail-phone" className="text-xs">Phone</Label>
                        <Input id="clientdetail-phone"
                          value={editData.phone}
                          onChange={(e) => setEditData({ ...editData, phone: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="clientdetail-email" className="text-xs">Email</Label>
                        <Input id="clientdetail-email"
                          value={editData.email}
                          onChange={(e) => setEditData({ ...editData, email: e.target.value })}
                          type="email"
                        />
                      </div>
                      <div className="col-span-2 space-y-1.5">
                        <Label htmlFor="clientdetail-preferences" className="text-xs">Preferences</Label>
                        <Textarea id="clientdetail-preferences"
                          value={editData.preferences}
                          onChange={(e) => setEditData({ ...editData, preferences: e.target.value })}
                          className="resize-none min-h-[80px]"
                        />
                      </div>
                      <div className="col-span-2 space-y-1.5">
                        <Label htmlFor="clientdetail-summary" className="text-xs">Client Summary</Label>
                        <Textarea id="clientdetail-summary"
                          value={editData.summary}
                          onChange={(e) => setEditData({ ...editData, summary: e.target.value })}
                          className="resize-none min-h-[100px]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Phone</p>
                          <p className="flex items-center gap-1.5 text-white/85">
                            <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                            {client?.phone ?? "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Email</p>
                          <p className="flex items-center gap-1.5 text-white/85">
                            <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                            {client?.email ?? "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Channel</p>
                          <p className="capitalize text-white/85">{client?.channel}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Client Since</p>
                          <p className="text-white/85">
                            {client?.createdAt ? format(new Date(client.createdAt), "MMM d, yyyy") : "—"}
                          </p>
                        </div>
                      </div>
                      {client?.preferences && (
                        <>
                          <Separator className="bg-white/[0.06]" />
                          <div>
                            <p className="text-xs text-muted-foreground mb-1.5">Preferences</p>
                            <p className="text-sm text-white/85 bg-card border border-border rounded-xl p-3">
                              {client.preferences}
                            </p>
                          </div>
                        </>
                      )}
                      {client?.summary && (
                        <>
                          <Separator className="bg-white/[0.06]" />
                          <div>
                            <p className="text-xs text-muted-foreground mb-1.5">Client Summary</p>
                            <p className="text-sm text-white/70 leading-relaxed">{client.summary}</p>
                          </div>
                        </>
                      )}
                      {client?.isFlagged && client.flagReason && (
                        <>
                          <Separator className="bg-white/[0.06]" />
                          <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-3">
                            <p className="text-xs font-medium text-red-300 mb-1 flex items-center gap-1.5">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Flag Reason
                            </p>
                            <p className="text-sm text-red-200">{client.flagReason}</p>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Health & Safety — structured clinical fields, exempt from
                    the 90-day conversation purge, fed to the AI agent. */}
                <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 backdrop-blur-xl p-5 sm:p-6">
                  <p className="microlabel mb-4 flex items-center gap-1.5 !text-amber-200/70">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                    Health &amp; Safety
                  </p>
                  {editing ? (
                    <div className="space-y-3">
                      {([
                        { key: "contraindications", label: "Contraindications", ph: "e.g. blood thinners — no deep tissue; pregnancy" },
                        { key: "injuries", label: "Injuries", ph: "e.g. torn right rotator cuff (2025), lower-back strain" },
                        { key: "healthNotes", label: "Other health notes", ph: "e.g. latex allergy, prefers light pressure on neck" },
                      ] as const).map((f) => (
                        <div key={f.key} className="space-y-1.5">
                          <Label className="text-xs">{f.label}</Label>
                          <Textarea aria-label={f.label}
                            value={editData[f.key] ?? ""}
                            onChange={(e) => setEditData({ ...editData, [f.key]: e.target.value })}
                            placeholder={f.ph}
                            className="resize-none min-h-[64px]"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (client as any)?.contraindications || (client as any)?.injuries || (client as any)?.healthNotes ? (
                    <div className="space-y-3 text-sm">
                      {(client as any)?.contraindications && (
                        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3">
                          <p className="text-xs font-medium text-amber-300 mb-1">Contraindications</p>
                          <p className="text-amber-100">{(client as any).contraindications}</p>
                        </div>
                      )}
                      {(client as any)?.injuries && (
                        <div>
                          <p className="text-xs text-amber-200/60 mb-1">Injuries</p>
                          <p className="text-white/85">{(client as any).injuries}</p>
                        </div>
                      )}
                      {(client as any)?.healthNotes && (
                        <div>
                          <p className="text-xs text-amber-200/60 mb-1">Other health notes</p>
                          <p className="text-white/85">{(client as any).healthNotes}</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Nothing recorded. Use Edit to add contraindications, injuries, or other clinical notes —
                      these are kept permanently (never purged with old messages) and the AI factors them into
                      booking suggestions.
                    </p>
                  )}
                </div>

                {/* Bottom actions */}
                <div className="flex flex-wrap gap-3 pt-2">
                  <Button onClick={() => setLocation("/calendar")}>{dashboardOnly ? "View Calendar" : "Book a Session"}</Button>
                  <Button variant="outline" onClick={() => setLocation(`/inbox/${clientId}`)}>
                    Message {firstName}
                  </Button>
                </div>
              </TabsContent>

              {/* Appointments Tab */}
              <TabsContent value="appointments" className="space-y-3">
                {appointments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 gap-2 text-muted-foreground">
                    <Calendar className="h-8 w-8 opacity-40" />
                    <p className="text-sm">No appointments yet</p>
                  </div>
                ) : (
                  appointments.map((appt) => {
                    const cfg = APPT_STATUS_CONFIG[appt.status] ?? APPT_STATUS_CONFIG.scheduled;
                    const StatusIcon = cfg.icon;
                    return (
                      <div key={appt.id} id={`visit-${appt.id}`} className={`${CARD} p-5 target:ring-2 target:ring-primary`}>
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="font-medium text-sm text-white">{appt.serviceType}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {format(businessDate(appt.startTime), "EEEE, MMMM d, yyyy h:mm a")} CT
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {appt.durationMinutes} min · {appt.price ? `$${appt.price}` : "No price set"}
                            </p>
                            {appt.notes && (
                              <p className="text-xs text-muted-foreground mt-1 italic">{appt.notes}</p>
                            )}
                          </div>
                          <div className={`flex items-center gap-1 text-xs font-medium ${cfg.className}`}>
                            <StatusIcon className="h-3.5 w-3.5" />
                            {cfg.label}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </TabsContent>

              {/* Notes Tab */}
              <TabsContent value="notes" className="space-y-3">
                <div className={`${CARD} p-5 space-y-3`}>
                  <Textarea aria-label="New client note"
                    placeholder="Add a note about this client..."
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    className="resize-none min-h-[80px] text-sm"
                  />
                  <label className="flex gap-2 text-sm"><input type="checkbox" checked={shared} onChange={e=>setShared(e.target.checked)}/>Share this note in the client portal</label>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => addNoteMutation.mutate({ clientId, note: newNote, sharedWithClient:shared })}
                    disabled={!newNote.trim() || addNoteMutation.isPending}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Note
                  </Button>
                </div>

                {notes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-32 gap-2 text-muted-foreground">
                    <p className="text-sm">No notes yet</p>
                  </div>
                ) : (
                  notes.map((note) => (
                    <div key={note.id} className={`${CARD} p-5`}>
                      <div className="flex items-start gap-3">
                        <div className="h-6 w-6 rounded-full border border-border bg-white/[0.06] flex items-center justify-center shrink-0 mt-0.5">
                          {note.createdBy === "ai" ? (
                            <Bot className="h-3 w-3 text-white/70" />
                          ) : (
                            <User className="h-3 w-3 text-white/70" />
                          )}
                        </div>
                        <div className="flex-1">
                          {editingNote?.id === note.id ? <div className="grid gap-3">
                            <Textarea aria-label="Edit note text" value={editingNote.note} onChange={e=>setEditingNote({...editingNote,note:e.target.value})}/>
                            <label className="flex gap-2 text-sm"><input type="checkbox" checked={editingNote.sharedWithClient} onChange={e=>setEditingNote({...editingNote,sharedWithClient:e.target.checked})}/>Visible in the client portal</label>
                            <div className="flex gap-2">
                              <Button size="sm" disabled={!editingNote.note.trim() || editNote.isPending} onClick={()=>editNote.mutate({clientId,...editingNote})}>Save note</Button>
                              <Button size="sm" variant="outline" onClick={()=>setEditingNote(undefined)}>Cancel</Button>
                            </div>
                          </div> : <>
                            <p className="text-sm text-white/85 leading-relaxed whitespace-pre-wrap break-words">{note.note}</p>
                            <div className="flex flex-wrap gap-2 items-center mt-2">
                              <span className="text-xs text-white/70 mr-auto">{note.sharedWithClient ? "Shared with client" : "Private"}</span>
                              <Button size="sm" variant="outline" onClick={()=>setEditingNote({id:note.id,note:note.note,sharedWithClient:note.sharedWithClient})}>Edit note</Button>
                              <Button size="sm" variant="outline" disabled={deleteNote.isPending} onClick={()=>{if(window.confirm("Remove this note from the profile and client portal?")) deleteNote.mutate({clientId,id:note.id});}}>Delete note</Button>
                            </div>
                          </>}
                          <p className="text-xs text-muted-foreground mt-1.5">
                            {note.createdBy === "ai" ? "AI" : "Yessenia"} ·{" "}
                            {formatDistanceToNow(new Date(note.createdAt), { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              {/* Message History Tab */}
              <TabsContent value="history" className="space-y-2">
                <Button onClick={()=>setLocation(`/inbox/${clientId}`)}>{dashboardOnly ? "View messages" : "Write a message"}</Button>
                {thread.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 gap-2 text-muted-foreground">
                    <MessageSquare className="h-8 w-8 opacity-40" />
                    <p className="text-sm">No messages yet</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {thread.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.direction === "outbound" ? "justify-end" : "justify-start"}`}
                      >
                        <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                          msg.direction === "outbound"
                            ? msg.senderType === "ai"
                              ? "border border-primary bg-secondary text-primary"
                              : "border border-border bg-white/10 text-white"
                            : "border border-border bg-card text-white/85"
                        }`}>
                          <p>{msg.body}</p>
                          {!dashboardOnly && msg.direction==="inbound" && msg.channel==="sms" && <Button size="sm" variant="outline" className="mt-2" disabled={forward.isPending}
                            onClick={()=>{if(window.confirm("Forward this text, including its contents, to the configured owner phone? Only forward information appropriate for SMS.")) forward.mutate({clientId,messageId:msg.id});}}>Forward to owner</Button>}
                          <p className="text-xs opacity-60 mt-1">
                            {format(new Date(msg.createdAt), "MMM d, h:mm a")}
                            {msg.senderType === "ai" && " · AI"}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Forms Tab */}
              <TabsContent value="forms" className="space-y-4">
                {/* Generate link button */}
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    {submissions?.length
                      ? `${submissions.length} form${submissions.length === 1 ? "" : "s"} submitted`
                      : "No forms submitted yet"}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={dashboardOnly || generateLinkMutation.isPending}
                    onClick={() => generateLinkMutation.mutate({ clientId })}
                  >
                    <Link className="h-3.5 w-3.5" />
                    {generateLinkMutation.isPending ? "Generating..." : "Generate Intake Link"}
                  </Button>
                </div>

                {submissionsLoading ? (
                  <div className="space-y-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Skeleton key={i} className="h-20 rounded-2xl" />
                    ))}
                  </div>
                ) : !submissions?.length ? (
                  <div className="rounded-2xl border border-dashed border-border bg-card backdrop-blur-xl flex flex-col items-center justify-center py-10 text-center px-6">
                    <FileText className="h-8 w-8 text-muted-foreground mb-3" />
                    <p className="text-sm text-muted-foreground mb-1">No intake forms completed</p>
                    <p className="text-xs text-muted-foreground">
                      Generate and send an intake link for this client to fill out before their visit.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {submissions.map((sub) => (
                      <FormSubmissionCard key={sub.id} submission={sub} />
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>

      {/* Charge card-on-file dialog */}
      <Dialog open={chargeOpen} onOpenChange={setChargeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Charge {client?.name ?? "client"}</DialogTitle>
            <DialogDescription>
              {(client as any)?.stripePaymentMethodId
                ? `Charges the ${(client as any)?.cardBrand ?? "card"} •••• ${(client as any)?.cardLast4 ?? "????"} on file and records a paid invoice.`
                : "This client has no card on file — they can save one from their account page, or it's saved automatically when they pay a deposit."}
            </DialogDescription>
          </DialogHeader>
          {(client as any)?.stripePaymentMethodId && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="fee-amount">Amount (USD)</Label>
                  <Input
                    id="fee-amount"
                    className="mt-1.5"
                    type="number"
                    min="0.50"
                    max="500"
                    step="0.01"
                    placeholder="25.00"
                    value={chargeAmount}
                    onChange={(e) => setChargeAmount(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="clientdetail-charge-reason">Reason</Label>
                  <Select value={chargeReason} onValueChange={(v) => setChargeReason(v as any)}>
                    <SelectTrigger id="clientdetail-charge-reason" className="mt-1.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="no_show">No-show fee</SelectItem>
                      <SelectItem value="late_cancellation">Late cancellation fee</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label htmlFor="fee-note">Note (optional, shown on the invoice)</Label>
                <Input
                  id="fee-note"
                  className="mt-1.5"
                  maxLength={200}
                  value={chargeNote}
                  onChange={(e) => setChargeNote(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="ghost" onClick={() => setChargeOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={chargeFeeMutation.isPending}
                  onClick={() => {
                    const cents = Math.round(parseFloat(chargeAmount) * 100);
                    if (!Number.isFinite(cents) || cents < 50 || cents > 50_000) {
                      toast.error("Enter an amount between $0.50 and $500");
                      return;
                    }
                    chargeFeeMutation.mutate({
                      clientId,
                      amountCents: cents,
                      reason: chargeReason,
                      note: chargeNote.trim() || undefined,
                    });
                  }}
                >
                  {chargeFeeMutation.isPending ? "Charging…" : "Charge card"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

const CATEGORY_COLORS: Record<string, string> = {
  medical: "border-red-400/30 bg-red-400/10 text-red-300",
  waiver: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  preferences: "border-blue-400/30 bg-blue-400/10 text-blue-300",
  emergency: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
};

const CATEGORY_LABELS: Record<string, string> = {
  medical: "Medical",
  waiver: "Waiver",
  preferences: "Preferences",
  emergency: "Emergency",
};

function FormSubmissionCard({ submission }: { submission: any }) {
  const [expanded, setExpanded] = useState(false);
  const responses = submission.responses as Record<string, unknown>;
  const entries = Object.entries(responses).filter(([_, v]) => v !== "" && v !== false && v != null);

  return (
    <div className={`${CARD} p-5`}>
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left flex items-center gap-3"
      >
        <div className="h-9 w-9 rounded-lg border border-border bg-white/[0.06] flex items-center justify-center shrink-0">
          <FileText className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-medium text-sm text-white truncate">{submission.templateName}</p>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full border uppercase tracking-[0.1em] ${CATEGORY_COLORS[submission.templateCategory] ?? "border-border bg-white/[0.06] text-white/60"}`}>
              {CATEGORY_LABELS[submission.templateCategory] ?? submission.templateCategory}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Submitted {format(new Date(submission.createdAt), "MMM d, yyyy 'at' h:mm a")}
            {submission.signedAt && " · Signed"}
          </p>
        </div>
        <span className="text-muted-foreground text-xs shrink-0">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="mt-4 pt-3 border-t border-border space-y-2.5">
          {entries.map(([key, value]) => (
            <div key={key} className="flex gap-3 text-sm">
              <span className="text-muted-foreground font-medium min-w-0 shrink-0 text-xs uppercase tracking-wide pt-0.5" style={{ maxWidth: 120 }}>
                {key}
              </span>
              <span className="text-white/85 text-sm">
                {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
