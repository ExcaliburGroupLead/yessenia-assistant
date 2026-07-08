import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  Copy,
  DollarSign,
  Edit3,
  ExternalLink,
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
import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";

const APPT_STATUS_CONFIG = {
  scheduled: { label: "Scheduled", icon: Clock, className: "text-blue-300" },
  confirmed: { label: "Confirmed", icon: CheckCircle2, className: "text-emerald-300" },
  completed: { label: "Completed", icon: CheckCircle2, className: "text-white/45" },
  cancelled: { label: "Cancelled", icon: XCircle, className: "text-red-500" },
  no_show: { label: "No Show", icon: AlertTriangle, className: "text-amber-500" },
};

export default function ClientDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const clientId = parseInt(id ?? "0");

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.clients.get.useQuery({ id: clientId }, { enabled: !!clientId });

  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<any>({});
  const [newNote, setNewNote] = useState("");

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

  const addNoteMutation = trpc.clients.addNote.useMutation({
    onSuccess: () => {
      utils.clients.get.invalidate({ id: clientId });
      setNewNote("");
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

  const totalRevenue = appointments
    .filter((a) => a.status === "completed")
    .reduce((sum, a) => sum + (a.price ?? 0), 0);

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b bg-background flex items-center gap-3 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/clients")} className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          {isLoading ? (
            <Skeleton className="h-8 w-48" />
          ) : (
            <div className="flex items-center gap-3 flex-1">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-base font-semibold text-primary">
                  {client?.name?.charAt(0).toUpperCase()}
                </span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2
                    className="font-semibold text-lg"
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                  >
                    {client?.name}
                  </h2>
                  {client?.status === "vip" && (
                    <Badge className="text-xs px-1.5 py-0 h-5 bg-amber-500/15 text-amber-300 border-amber-500/25">
                      <Star className="h-2.5 w-2.5 mr-1" />VIP
                    </Badge>
                  )}
                  {client?.isFlagged && (
                    <Badge variant="destructive" className="text-xs px-1.5 py-0 h-5">
                      <AlertTriangle className="h-2.5 w-2.5 mr-1" />Flagged
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {client?.phone ?? client?.email ?? "No contact info"}
                </p>
              </div>
              <div className="ml-auto flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => setLocation(`/inbox/${clientId}`)}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Message
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => setChargeOpen(true)}
                  title={
                    (client as any)?.stripePaymentMethodId
                      ? "Charge the card on file"
                      : "No card on file for this client"
                  }
                >
                  <DollarSign className="h-3.5 w-3.5" />
                  Charge fee
                </Button>
                {!editing ? (
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={startEdit}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    className="gap-1.5 text-xs"
                    onClick={() => updateMutation.mutate({ id: clientId, ...editData })}
                    disabled={updateMutation.isPending}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-6 space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-32 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="p-6 space-y-6">
              {/* Stats row */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: "Total Appointments", value: appointments.length, icon: Calendar },
                  { label: "Completed", value: appointments.filter((a) => a.status === "completed").length, icon: CheckCircle2 },
                  { label: "No-Shows", value: client?.noShowCount ?? 0, icon: AlertTriangle },
                  { label: "Total Revenue", value: `$${totalRevenue.toFixed(0)}`, icon: Star },
                ].map((stat) => (
                  <Card key={stat.label}>
                    <CardContent className="p-4 flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <stat.icon className="h-4 w-4 text-primary" />
                      </div>
                      <div>
                        <p className="text-lg font-semibold">{stat.value}</p>
                        <p className="text-xs text-muted-foreground">{stat.label}</p>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              <Tabs defaultValue="profile">
                <TabsList className="mb-4">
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
                <TabsContent value="profile" className="space-y-4">
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium">Contact Information</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {editing ? (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs">Name</Label>
                            <Input
                              value={editData.name}
                              onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">Status</Label>
                            <Select
                              value={editData.status}
                              onValueChange={(v) => setEditData({ ...editData, status: v })}
                            >
                              <SelectTrigger>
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
                            <Label className="text-xs">Phone</Label>
                            <Input
                              value={editData.phone}
                              onChange={(e) => setEditData({ ...editData, phone: e.target.value })}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">Email</Label>
                            <Input
                              value={editData.email}
                              onChange={(e) => setEditData({ ...editData, email: e.target.value })}
                              type="email"
                            />
                          </div>
                          <div className="col-span-2 space-y-1.5">
                            <Label className="text-xs">Preferences</Label>
                            <Textarea
                              value={editData.preferences}
                              onChange={(e) => setEditData({ ...editData, preferences: e.target.value })}
                              className="resize-none min-h-[80px]"
                            />
                          </div>
                          <div className="col-span-2 space-y-1.5">
                            <Label className="text-xs">Client Summary</Label>
                            <Textarea
                              value={editData.summary}
                              onChange={(e) => setEditData({ ...editData, summary: e.target.value })}
                              className="resize-none min-h-[100px]"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">Phone</p>
                              <p className="flex items-center gap-1.5">
                                <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                                {client?.phone ?? "—"}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">Email</p>
                              <p className="flex items-center gap-1.5">
                                <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                                {client?.email ?? "—"}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">Channel</p>
                              <p className="capitalize">{client?.channel}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">Client Since</p>
                              <p>{client?.createdAt ? format(new Date(client.createdAt), "MMM d, yyyy") : "—"}</p>
                            </div>
                          </div>
                          {client?.preferences && (
                            <>
                              <Separator />
                              <div>
                                <p className="text-xs text-muted-foreground mb-1.5">Preferences</p>
                                <p className="text-sm bg-muted/50 rounded-lg p-3">{client.preferences}</p>
                              </div>
                            </>
                          )}
                          {client?.summary && (
                            <>
                              <Separator />
                              <div>
                                <p className="text-xs text-muted-foreground mb-1.5">Client Summary</p>
                                <p className="text-sm text-muted-foreground leading-relaxed">{client.summary}</p>
                              </div>
                            </>
                          )}
                          {client?.isFlagged && client.flagReason && (
                            <>
                              <Separator />
                              <div className="bg-red-500/15 rounded-lg p-3 border border-red-500/25">
                                <p className="text-xs font-medium text-red-300 mb-1 flex items-center gap-1.5">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Flag Reason
                                </p>
                                <p className="text-sm text-red-300">{client.flagReason}</p>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Health & Safety — structured clinical fields, exempt from
                      the 90-day conversation purge, fed to the AI agent. */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                        Health &amp; Safety
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {editing ? (
                        <div className="space-y-3">
                          {([
                            { key: "contraindications", label: "Contraindications", ph: "e.g. blood thinners — no deep tissue; pregnancy" },
                            { key: "injuries", label: "Injuries", ph: "e.g. torn right rotator cuff (2025), lower-back strain" },
                            { key: "healthNotes", label: "Other health notes", ph: "e.g. latex allergy, prefers light pressure on neck" },
                          ] as const).map((f) => (
                            <div key={f.key} className="space-y-1.5">
                              <Label className="text-xs">{f.label}</Label>
                              <Textarea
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
                            <div className="bg-amber-500/15 border border-amber-500/25 rounded-lg p-3">
                              <p className="text-xs font-medium text-amber-300 mb-1">Contraindications</p>
                              <p className="text-amber-200">{(client as any).contraindications}</p>
                            </div>
                          )}
                          {(client as any)?.injuries && (
                            <div>
                              <p className="text-xs text-muted-foreground mb-1">Injuries</p>
                              <p>{(client as any).injuries}</p>
                            </div>
                          )}
                          {(client as any)?.healthNotes && (
                            <div>
                              <p className="text-xs text-muted-foreground mb-1">Other health notes</p>
                              <p>{(client as any).healthNotes}</p>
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
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Appointments Tab */}
                <TabsContent value="appointments" className="space-y-3">
                  {appointments.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-40 gap-2 text-muted-foreground">
                      <Calendar className="h-8 w-8 opacity-30" />
                      <p className="text-sm">No appointments yet</p>
                    </div>
                  ) : (
                    appointments.map((appt) => {
                      const cfg = APPT_STATUS_CONFIG[appt.status] ?? APPT_STATUS_CONFIG.scheduled;
                      const StatusIcon = cfg.icon;
                      return (
                        <Card key={appt.id}>
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between">
                              <div>
                                <p className="font-medium text-sm">{appt.serviceType}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {format(new Date(appt.startTime), "EEEE, MMMM d, yyyy")} at{" "}
                                  {format(new Date(appt.startTime), "h:mm a")}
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
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </TabsContent>

                {/* Notes Tab */}
                <TabsContent value="notes" className="space-y-3">
                  <Card>
                    <CardContent className="p-4 space-y-3">
                      <Textarea
                        placeholder="Add a note about this client..."
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        className="resize-none min-h-[80px] text-sm"
                      />
                      <Button
                        size="sm"
                        className="gap-1.5"
                        onClick={() => addNoteMutation.mutate({ clientId, note: newNote })}
                        disabled={!newNote.trim() || addNoteMutation.isPending}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Note
                      </Button>
                    </CardContent>
                  </Card>

                  {notes.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-32 gap-2 text-muted-foreground">
                      <p className="text-sm">No notes yet</p>
                    </div>
                  ) : (
                    notes.map((note) => (
                      <Card key={note.id}>
                        <CardContent className="p-4">
                          <div className="flex items-start gap-2">
                            <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                              {note.createdBy === "ai" ? (
                                <Bot className="h-3 w-3 text-primary" />
                              ) : (
                                <User className="h-3 w-3 text-primary" />
                              )}
                            </div>
                            <div className="flex-1">
                              <p className="text-sm leading-relaxed">{note.note}</p>
                              <p className="text-xs text-muted-foreground mt-1.5">
                                {note.createdBy === "ai" ? "AI" : "Yessenia"} ·{" "}
                                {formatDistanceToNow(new Date(note.createdAt), { addSuffix: true })}
                              </p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </TabsContent>

                {/* Message History Tab */}
                <TabsContent value="history" className="space-y-2">
                  {thread.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-40 gap-2 text-muted-foreground">
                      <MessageSquare className="h-8 w-8 opacity-30" />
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
                                ? "bg-emerald-500/15 text-emerald-200"
                                : "bg-primary/10 text-primary"
                              : "bg-card border border-border"
                          }`}>
                            <p>{msg.body}</p>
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
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">
                      {submissions?.length
                        ? `${submissions.length} form${submissions.length === 1 ? "" : "s"} submitted`
                        : "No forms submitted yet"}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      disabled={generateLinkMutation.isPending}
                      onClick={() => generateLinkMutation.mutate({ clientId })}
                    >
                      <Link className="h-3.5 w-3.5" />
                      {generateLinkMutation.isPending ? "Generating..." : "Generate Intake Link"}
                    </Button>
                  </div>

                  {submissionsLoading ? (
                    <div className="space-y-3">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <Skeleton key={i} className="h-20 rounded-xl" />
                      ))}
                    </div>
                  ) : !submissions?.length ? (
                    <Card className="border-dashed">
                      <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                        <FileText className="h-8 w-8 text-muted-foreground/40 mb-3" />
                        <p className="text-sm text-muted-foreground mb-1">No intake forms completed</p>
                        <p className="text-xs text-muted-foreground">
                          Generate and send an intake link for this client to fill out before their visit.
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {submissions.map((sub) => (
                        <FormSubmissionCard key={sub.id} submission={sub} />
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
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
                  <Label>Reason</Label>
                  <Select value={chargeReason} onValueChange={(v) => setChargeReason(v as any)}>
                    <SelectTrigger className="mt-1.5">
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
  medical: "bg-red-500/15 text-red-300 border-red-500/25",
  waiver: "bg-amber-500/15 text-amber-300 border-amber-500/25",
  preferences: "bg-blue-500/15 text-blue-300 border-blue-500/25",
  emergency: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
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
    <Card>
      <CardContent className="p-4">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full text-left flex items-center gap-3"
        >
          <div className="h-9 w-9 rounded-lg bg-secondary flex items-center justify-center shrink-0">
            <FileText className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="font-medium text-sm truncate">{submission.templateName}</p>
              <span className={`text-[10px] px-1.5 py-0.5 rounded border ${CATEGORY_COLORS[submission.templateCategory] ?? "bg-secondary text-muted-foreground"}`}>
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
          <div className="mt-4 pt-3 border-t space-y-2.5">
            {entries.map(([key, value]) => (
              <div key={key} className="flex gap-3 text-sm">
                <span className="text-muted-foreground font-medium min-w-0 shrink-0 text-xs uppercase tracking-wide pt-0.5" style={{ maxWidth: 120 }}>
                  {key}
                </span>
                <span className="text-foreground text-sm">
                  {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
