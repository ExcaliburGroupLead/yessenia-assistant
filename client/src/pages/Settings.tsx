import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  AlertTriangle,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  Mail,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_LABELS: Record<string, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

const DEFAULT_HOURS: Record<string, { open: string; close: string; enabled: boolean }> = {
  monday: { open: "09:00", close: "18:00", enabled: true },
  tuesday: { open: "09:00", close: "18:00", enabled: true },
  wednesday: { open: "09:00", close: "18:00", enabled: true },
  thursday: { open: "09:00", close: "18:00", enabled: true },
  friday: { open: "09:00", close: "17:00", enabled: true },
  saturday: { open: "10:00", close: "16:00", enabled: true },
  sunday: { open: "10:00", close: "14:00", enabled: false },
};

const DEFAULT_SERVICES = [
  { name: "Swedish Massage", durationMinutes: 60, price: 90, description: "Gentle, relaxing full-body massage" },
  { name: "Deep Tissue Massage", durationMinutes: 60, price: 110, description: "Targets deep muscle layers for tension relief" },
  { name: "Hot Stone Massage", durationMinutes: 90, price: 140, description: "Heated stones for deep relaxation" },
  { name: "Prenatal Massage", durationMinutes: 60, price: 100, description: "Safe and soothing massage for expecting mothers" },
  { name: "Sports Massage", durationMinutes: 75, price: 120, description: "Focused on athletic performance and recovery" },
];

export default function Settings() {
  const utils = trpc.useUtils();
  const { data: settings, isLoading } = trpc.settings.get.useQuery();
  const updateMutation = trpc.settings.update.useMutation({
    onSuccess: () => {
      utils.settings.get.invalidate();
      toast.success("Settings saved");
    },
    onError: () => toast.error("Failed to save settings"),
  });

  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [cancellationPolicy, setCancellationPolicy] = useState("");
  const [autoReplyThreshold, setAutoReplyThreshold] = useState(0.8);
  const [handOffThreshold, setHandOffThreshold] = useState(0.5);
  const [agentMode, setAgentMode] = useState<"auto" | "handoff_all" | "paused">("handoff_all");
  const [requireDeposit, setRequireDeposit] = useState(true);
  const [requireIntakeSigned, setRequireIntakeSigned] = useState(true);
  const [rebookRemindersEnabled, setRebookRemindersEnabled] = useState(false);
  const [rebookAfterDays, setRebookAfterDays] = useState(45);
  const [hours, setHours] = useState<Record<string, { open: string; close: string; enabled: boolean }>>(DEFAULT_HOURS);
  const [services, setServices] = useState(DEFAULT_SERVICES);
  const [newService, setNewService] = useState({ name: "", durationMinutes: 60, price: 0, description: "" });

  // Integrations
  const { data: integrationStatus, refetch: refetchIntegrations } = trpc.integrations.status.useQuery();
  const [testSmsTo, setTestSmsTo] = useState("");
  const [testSmsMsg, setTestSmsMsg] = useState("Hello! This is a test message from Yessenia's assistant.");
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testEmailSubject, setTestEmailSubject] = useState("Test Email from Yessenia");
  const [testEmailBody, setTestEmailBody] = useState("Hello! This is a test email from Yessenia's assistant.");

  const testSmsMutation = trpc.integrations.testSms.useMutation({
    onSuccess: (res) => res.success ? toast.success("SMS sent successfully!") : toast.error(`SMS failed: ${res.error}`),
    onError: () => toast.error("Failed to send test SMS"),
  });
  const testEmailMutation = trpc.integrations.testEmail.useMutation({
    onSuccess: (res) => res.success ? toast.success("Email sent successfully!") : toast.error(`Email failed: ${res.error}`),
    onError: () => toast.error("Failed to send test email"),
  });
  const disconnectGmailMutation = trpc.integrations.disconnectGmail.useMutation({
    onSuccess: () => { toast.success("Gmail disconnected"); refetchIntegrations(); },
  });

  useEffect(() => {
    if (settings) {
      setBusinessName(settings.businessName ?? "");
      setOwnerName(settings.ownerName ?? "");
      setBusinessPhone(settings.phone ?? "");
      setBusinessEmail(settings.email ?? "");
      setCancellationPolicy(settings.cancellationPolicy ?? "");
      setAutoReplyThreshold(settings.autoReplyThreshold ?? 0.8);
      setHandOffThreshold(settings.handOffThreshold ?? 0.5);
      setAgentMode(settings.agentMode ?? "handoff_all");
      setRequireDeposit(settings.requireDeposit ?? true);
      setRequireIntakeSigned(settings.requireIntakeSigned ?? true);
      setRebookRemindersEnabled(settings.rebookRemindersEnabled ?? false);
      setRebookAfterDays(settings.rebookAfterDays ?? 45);
      setHours((settings.businessHours as any) ?? DEFAULT_HOURS);
      setServices((settings.services as any[]) ?? DEFAULT_SERVICES);
    }
  }, [settings]);

  const handleSaveBusiness = () => {
    updateMutation.mutate({
      businessName,
      ownerName,
      phone: businessPhone,
      email: businessEmail,
      cancellationPolicy,
      requireDeposit,
      requireIntakeSigned,
      rebookRemindersEnabled,
      rebookAfterDays,
    });
  };

  const handleSaveAI = () => {
    updateMutation.mutate({
      autoReplyThreshold,
      handOffThreshold,
      agentMode,
    });
  };

  const handleSaveHours = () => {
    updateMutation.mutate({ businessHours: hours });
  };

  const handleSaveServices = () => {
    updateMutation.mutate({ services });
  };

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="p-6 space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b bg-background shrink-0">
          <h1
            className="text-2xl font-semibold"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Settings
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Configure your business, AI behavior, and scheduling
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <Tabs defaultValue="business" className="space-y-6">
            <TabsList className="flex-wrap">
              <TabsTrigger value="business" className="gap-2">
                <Building2 className="h-3.5 w-3.5" />
                Business
              </TabsTrigger>
              <TabsTrigger value="ai" className="gap-2">
                <Bot className="h-3.5 w-3.5" />
                AI Agent
              </TabsTrigger>
              <TabsTrigger value="hours" className="gap-2">
                <Clock className="h-3.5 w-3.5" />
                Hours
              </TabsTrigger>
              <TabsTrigger value="services" className="gap-2">
                <DollarSign className="h-3.5 w-3.5" />
                Services
              </TabsTrigger>
              <TabsTrigger value="integrations" className="gap-2">
                <Zap className="h-3.5 w-3.5" />
                Integrations
              </TabsTrigger>
            </TabsList>

            {/* Business Tab */}
            <TabsContent value="business">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Business Information</CardTitle>
                  <CardDescription>
                    This information is used by the AI to represent your business in client communications.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Business Name</Label>
                      <Input
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="e.g. Serenity Massage Studio"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Owner Name</Label>
                      <Input
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Your name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Business Phone</Label>
                      <Input
                        value={businessPhone}
                        onChange={(e) => setBusinessPhone(e.target.value)}
                        placeholder="+1 (555) 000-0000"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Business Email</Label>
                      <Input
                        value={businessEmail}
                        onChange={(e) => setBusinessEmail(e.target.value)}
                        placeholder="hello@yourbusiness.com"
                        type="email"
                      />
                    </div>
                    <div className="col-span-2 space-y-1.5">
                      <Label>Cancellation Policy</Label>
                      <Textarea
                        value={cancellationPolicy}
                        onChange={(e) => setCancellationPolicy(e.target.value)}
                        placeholder="e.g. 24-hour cancellation notice required. Late cancellations may be charged 50% of service fee."
                        className="resize-none min-h-[80px] text-sm"
                      />
                      <p className="text-xs text-muted-foreground">
                        Shown on the booking page and included in every confirmation and reminder.
                      </p>
                    </div>
                  </div>

                  {/* Booking requirements */}
                  <div className="pt-4 border-t space-y-4">
                    <div>
                      <p className="text-sm font-medium">Booking Requirements</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Appointments stay "scheduled" until every requirement below is met, then flip to "confirmed" automatically.
                      </p>
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm">Require a deposit</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Clients pay the deposit at booking (only applies once Stripe is connected).
                        </p>
                      </div>
                      <Switch checked={requireDeposit} onCheckedChange={setRequireDeposit} />
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm">Require signed consent &amp; intake forms</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          The appointment isn't confirmed until the client signs their forms (link is sent with the confirmation).
                        </p>
                      </div>
                      <Switch checked={requireIntakeSigned} onCheckedChange={setRequireIntakeSigned} />
                    </div>
                  </div>

                  {/* Rebooking reminders */}
                  <div className="pt-4 border-t space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Rebooking reminders</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          A gentle "ready for another session?" text to lapsed clients who gave SMS consent.
                          Off by default — this is promotional, so turn it on only when you want it.
                        </p>
                      </div>
                      <Switch checked={rebookRemindersEnabled} onCheckedChange={setRebookRemindersEnabled} />
                    </div>
                    {rebookRemindersEnabled && (
                      <div className="flex items-center gap-3">
                        <Label className="text-xs whitespace-nowrap">Consider a client lapsed after</Label>
                        <Input
                          type="number"
                          min={7}
                          max={365}
                          className="w-24"
                          value={rebookAfterDays}
                          onChange={(e) => setRebookAfterDays(parseInt(e.target.value) || 45)}
                        />
                        <span className="text-xs text-muted-foreground">days without a visit</span>
                      </div>
                    )}
                  </div>

                  <Button onClick={handleSaveBusiness} disabled={updateMutation.isPending} className="gap-2">
                    <Save className="h-4 w-4" />
                    Save Business Info
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* AI Tab */}
            <TabsContent value="ai" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Agent Mode</CardTitle>
                  <CardDescription>
                    Controls what the AI agent is allowed to do with client messages. This is your kill switch.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {([
                    {
                      value: "auto" as const,
                      label: "Auto",
                      description: "Agent replies to clients on its own when confident. Uncertain or sensitive messages still come to you.",
                    },
                    {
                      value: "handoff_all" as const,
                      label: "Review everything",
                      description: "Agent drafts replies, but nothing is sent until you approve it. Recommended while building trust.",
                    },
                    {
                      value: "paused" as const,
                      label: "Paused",
                      description: "Agent is off. Incoming messages are logged and sent straight to you — no AI processing at all.",
                    },
                  ]).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAgentMode(opt.value)}
                      className={`w-full text-left rounded-lg border p-3 transition-colors ${
                        agentMode === opt.value
                          ? opt.value === "paused"
                            ? "border-destructive bg-destructive/5"
                            : "border-primary bg-primary/5"
                          : "hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className={`h-3 w-3 rounded-full border-2 ${
                            agentMode === opt.value
                              ? opt.value === "paused"
                                ? "border-destructive bg-destructive"
                                : "border-primary bg-primary"
                              : "border-muted-foreground/40"
                          }`}
                        />
                        <span className="text-sm font-medium">{opt.label}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 ml-5">{opt.description}</p>
                    </button>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">AI Confidence Thresholds</CardTitle>
                  <CardDescription>
                    Auto-reply threshold: AI sends automatically above this level. Hand-off threshold: below this, always flag for review.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label>Auto-Reply Threshold</Label>
                      <span className="text-sm font-semibold text-primary">
                        {Math.round(autoReplyThreshold * 100)}%
                      </span>
                    </div>
                    <Slider
                      value={[autoReplyThreshold * 100]}
                      onValueChange={([v]) => setAutoReplyThreshold(v / 100)}
                      min={50}
                      max={99}
                      step={1}
                      className="w-full"
                    />
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>50% — More auto-replies</span>
                      <span>99% — Fewer auto-replies</span>
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label>Hand-Off Threshold (always review below)</Label>
                      <span className="text-sm font-semibold text-amber-600">
                        {Math.round(handOffThreshold * 100)}%
                      </span>
                    </div>
                    <Slider
                      value={[handOffThreshold * 100]}
                      onValueChange={([v]) => setHandOffThreshold(v / 100)}
                      min={10}
                      max={80}
                      step={1}
                      className="w-full"
                    />
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>10% — Rarely flag</span>
                      <span>80% — Flag most messages</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Button onClick={handleSaveAI} disabled={updateMutation.isPending} className="gap-2">
                <Save className="h-4 w-4" />
                Save AI Settings
              </Button>
            </TabsContent>

            {/* Hours Tab */}
            <TabsContent value="hours">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Business Hours</CardTitle>
                  <CardDescription>
                    The AI uses these hours to schedule appointments and set client expectations.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {DAYS.map((day) => {
                    const h = hours[day] ?? { open: "09:00", close: "18:00", enabled: true };
                    return (
                      <div key={day} className="flex items-center gap-4">
                        <div className="w-24 text-sm font-medium">{DAY_LABELS[day]}</div>
                        <Switch
                          checked={h.enabled}
                          onCheckedChange={(v) =>
                            setHours({ ...hours, [day]: { ...h, enabled: v } })
                          }
                        />
                        {h.enabled ? (
                          <div className="flex items-center gap-2 flex-1">
                            <Input
                              type="time"
                              value={h.open}
                              onChange={(e) =>
                                setHours({ ...hours, [day]: { ...h, open: e.target.value } })
                              }
                              className="w-32"
                            />
                            <span className="text-muted-foreground text-sm">to</span>
                            <Input
                              type="time"
                              value={h.close}
                              onChange={(e) =>
                                setHours({ ...hours, [day]: { ...h, close: e.target.value } })
                              }
                              className="w-32"
                            />
                          </div>
                        ) : (
                          <span className="text-sm text-muted-foreground">Closed — not available</span>
                        )}
                      </div>
                    );
                  })}
                  <Separator className="my-2" />
                  <Button onClick={handleSaveHours} disabled={updateMutation.isPending} className="gap-2">
                    <Save className="h-4 w-4" />
                    Save Hours
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Services Tab */}
            <TabsContent value="services" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Service Menu</CardTitle>
                  <CardDescription>
                    Services offered, durations, and pricing. The AI uses this to answer booking inquiries.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {services.map((svc, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <Input
                        value={svc.name}
                        onChange={(e) => {
                          const updated = [...services];
                          updated[i] = { ...svc, name: e.target.value };
                          setServices(updated);
                        }}
                        placeholder="Service name"
                        className="flex-1"
                      />
                      <Input
                        type="number"
                        value={svc.durationMinutes}
                        onChange={(e) => {
                          const updated = [...services];
                          updated[i] = { ...svc, durationMinutes: parseInt(e.target.value) };
                          setServices(updated);
                        }}
                        className="w-20"
                        placeholder="min"
                      />
                      <Input
                        type="number"
                        value={svc.price}
                        onChange={(e) => {
                          const updated = [...services];
                          updated[i] = { ...svc, price: parseFloat(e.target.value) };
                          setServices(updated);
                        }}
                        className="w-24"
                        placeholder="$"
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-destructive hover:text-destructive"
                        onClick={() => setServices(services.filter((_, j) => j !== i))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}

                  <div className="flex items-center gap-3 pt-2 border-t">
                    <Input
                      value={newService.name}
                      onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                      placeholder="New service name"
                      className="flex-1"
                    />
                    <Input
                      type="number"
                      value={newService.durationMinutes}
                      onChange={(e) =>
                        setNewService({ ...newService, durationMinutes: parseInt(e.target.value) })
                      }
                      className="w-20"
                      placeholder="min"
                    />
                    <Input
                      type="number"
                      value={newService.price}
                      onChange={(e) =>
                        setNewService({ ...newService, price: parseFloat(e.target.value) })
                      }
                      className="w-24"
                      placeholder="$"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => {
                        if (!newService.name) return;
                        setServices([...services, newService]);
                        setNewService({ name: "", durationMinutes: 60, price: 0, description: "" });
                      }}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="text-xs text-muted-foreground">
                    Format: Name · Duration (minutes) · Price ($)
                  </div>

                  <Button onClick={handleSaveServices} disabled={updateMutation.isPending} className="gap-2">
                    <Save className="h-4 w-4" />
                    Save Services
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Products &amp; Merch</CardTitle>
                  <CardDescription>
                    Items sold in the online shop (like the CBD recovery topical) are managed on the Shop page.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button variant="outline" size="sm" className="gap-2" onClick={() => (window.location.href = "/products")}>
                    <ExternalLink className="h-3.5 w-3.5" />
                    Manage products in Shop
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
            {/* Integrations Tab */}
            <TabsContent value="integrations" className="space-y-6">

              {/* Twilio SMS Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-red-50 flex items-center justify-center">
                        <MessageSquare className="h-4.5 w-4.5 text-red-600" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Twilio SMS</CardTitle>
                        <CardDescription>Send and receive SMS messages from clients</CardDescription>
                      </div>
                    </div>
                    {integrationStatus?.twilio.configured ? (
                      <div className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
                        <CheckCircle2 className="h-4 w-4" />
                        Connected
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <XCircle className="h-4 w-4" />
                        Not configured
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {integrationStatus?.twilio.configured ? (
                    <>
                      <div className="rounded-lg bg-muted/50 p-3 space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Phone Number</span>
                          <span className="font-mono font-medium">{integrationStatus.twilio.phoneNumber}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Inbound Webhook URL</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs truncate max-w-[260px]">{window.location.origin}{integrationStatus.twilio.webhookUrl}</span>
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}${integrationStatus.twilio.webhookUrl}`); toast.success("Copied!"); }}>
                              <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                      <Separator />
                      <div className="space-y-3">
                        <p className="text-sm font-medium">Send Test SMS</p>
                        <div className="flex gap-2">
                          <Input value={testSmsTo} onChange={(e) => setTestSmsTo(e.target.value)} placeholder="+1 (555) 000-0000" className="w-48" />
                          <Input value={testSmsMsg} onChange={(e) => setTestSmsMsg(e.target.value)} placeholder="Test message" className="flex-1" />
                          <Button onClick={() => testSmsMutation.mutate({ to: testSmsTo, message: testSmsMsg })} disabled={!testSmsTo || testSmsMutation.isPending} className="gap-2">
                            <MessageSquare className="h-4 w-4" />
                            Send
                          </Button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground space-y-3">
                      <p>To enable SMS, add the following secrets to your project:</p>
                      <div className="font-mono text-xs space-y-1 bg-muted/50 rounded p-3">
                        <div>TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx</div>
                        <div>TWILIO_AUTH_TOKEN=your_auth_token</div>
                        <div>TWILIO_PHONE_NUMBER=+15551234567</div>
                      </div>
                      <p>Then set your Twilio webhook URL to:</p>
                      <div className="font-mono text-xs bg-muted/50 rounded p-2 flex items-center justify-between">
                        <span>{window.location.origin}/api/webhooks/twilio/inbound</span>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/api/webhooks/twilio/inbound`); toast.success("Copied!"); }}>
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                      <a href="https://console.twilio.com" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs">
                        Open Twilio Console <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Gmail Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-blue-50 flex items-center justify-center">
                        <Mail className="h-4.5 w-4.5 text-blue-600" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Gmail</CardTitle>
                        <CardDescription>Send and receive emails via your Gmail account</CardDescription>
                      </div>
                    </div>
                    {integrationStatus?.gmail.connected ? (
                      <div className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
                        <CheckCircle2 className="h-4 w-4" />
                        Connected
                      </div>
                    ) : integrationStatus?.gmail.configured ? (
                      <div className="flex items-center gap-1.5 text-sm text-amber-600">
                        <XCircle className="h-4 w-4" />
                        Not authorized
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <XCircle className="h-4 w-4" />
                        Not configured
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {integrationStatus?.gmail.connected ? (
                    <>
                      <div className="rounded-lg bg-muted/50 p-3 space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Connected Account</span>
                          <span className="font-medium">{integrationStatus.gmail.connectedEmail}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Push Webhook URL</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs truncate max-w-[260px]">{window.location.origin}{integrationStatus.gmail.webhookUrl}</span>
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}${integrationStatus.gmail.webhookUrl}`); toast.success("Copied!"); }}>
                              <Copy className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                      <Separator />
                      <div className="space-y-3">
                        <p className="text-sm font-medium">Send Test Email</p>
                        <div className="grid grid-cols-2 gap-2">
                          <Input value={testEmailTo} onChange={(e) => setTestEmailTo(e.target.value)} placeholder="recipient@example.com" />
                          <Input value={testEmailSubject} onChange={(e) => setTestEmailSubject(e.target.value)} placeholder="Subject" />
                        </div>
                        <div className="flex gap-2">
                          <Input value={testEmailBody} onChange={(e) => setTestEmailBody(e.target.value)} placeholder="Email body" className="flex-1" />
                          <Button onClick={() => testEmailMutation.mutate({ to: testEmailTo, subject: testEmailSubject, body: testEmailBody })} disabled={!testEmailTo || testEmailMutation.isPending} className="gap-2">
                            <Mail className="h-4 w-4" />
                            Send
                          </Button>
                        </div>
                      </div>
                      <Separator />
                      <Button variant="outline" size="sm" className="text-destructive hover:text-destructive gap-2" onClick={() => disconnectGmailMutation.mutate()} disabled={disconnectGmailMutation.isPending}>
                        <XCircle className="h-4 w-4" />
                        Disconnect Gmail
                      </Button>
                    </>
                  ) : integrationStatus?.gmail.configured ? (
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        Google OAuth is configured. Click below to authorize access to your Gmail account.
                      </p>
                      <Button asChild className="gap-2">
                        <a href={`/api/oauth/google/start?origin=${encodeURIComponent(window.location.origin)}`}>
                          <Mail className="h-4 w-4" />
                          Connect Gmail Account
                        </a>
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground space-y-3">
                      <p>To enable Gmail, add the following secrets to your project:</p>
                      <div className="font-mono text-xs space-y-1 bg-muted/50 rounded p-3">
                        <div>GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com</div>
                        <div>GOOGLE_CLIENT_SECRET=your_client_secret</div>
                      </div>
                      <p className="text-xs">Create credentials in the <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">Google Cloud Console <ExternalLink className="h-3 w-3" /></a>. Enable the Gmail API and add your domain as an authorized redirect URI:</p>
                      <div className="font-mono text-xs bg-muted/50 rounded p-2">
                        {window.location.origin}/api/oauth/google/callback
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Google Calendar Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-lg bg-blue-50 flex items-center justify-center">
                        <Calendar className="h-4.5 w-4.5 text-blue-600" />
                      </div>
                      <div>
                        <CardTitle className="text-base">Google Calendar</CardTitle>
                        <CardDescription>Sync appointments to your calendar automatically</CardDescription>
                      </div>
                    </div>
                    {integrationStatus?.gmail.connected ? (
                      <div className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
                        <CheckCircle2 className="h-4 w-4" />
                        Syncing
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <XCircle className="h-4 w-4" />
                        Not connected
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {integrationStatus?.gmail.connected ? (
                    <>
                      <div className="text-sm text-muted-foreground">
                        Appointments will automatically sync to your Google Calendar when created, updated, or cancelled.
                      </div>
                      <div className="space-y-2">
                        <Label className="text-sm">Calendar ID <span className="text-muted-foreground font-normal">(optional — defaults to primary)</span></Label>
                        <div className="flex gap-2">
                          <Input
                            placeholder="primary"
                            value={settings?.googleCalendarId ?? ""}
                            onChange={(e) => {
                              updateMutation.mutate({ googleCalendarId: e.target.value || undefined });
                            }}
                            className="h-9 text-sm"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="text-sm text-muted-foreground">
                      Connect your Gmail account above to enable Google Calendar sync. The same OAuth connection powers both email and calendar features.
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Public Booking Link */}
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                      <ExternalLink className="h-4.5 w-4.5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-base">Online Booking</CardTitle>
                      <CardDescription>Share this link so clients can book appointments directly</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex gap-2">
                    <Input readOnly value={`${window.location.origin}/book`} className="h-9 text-sm font-mono" />
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 gap-1.5"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/book`);
                        toast.success("Booking link copied!");
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </Button>
                  </div>
                  <Button variant="outline" size="sm" className="gap-1.5" asChild>
                    <a href="/book" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Preview booking page
                    </a>
                  </Button>
                </CardContent>
              </Card>

              {/* Reset Data */}
              <ResetDataCard />

              {/* How it works */}
              <Card className="bg-muted/30">
                <CardHeader>
                  <CardTitle className="text-sm">How the integrations work</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-2">
                  <p><strong>Inbound SMS:</strong> When a client texts your Twilio number, Twilio forwards the message to your webhook. The AI agent processes it and either auto-replies or flags it for your review.</p>
                  <p><strong>Inbound Email:</strong> Gmail push notifications (via Google Cloud Pub/Sub) alert your server when a new email arrives. The AI processes it the same way as SMS.</p>
                  <p><strong>Outbound:</strong> When the AI auto-replies or you send a manual reply, it goes out via the client's preferred channel (SMS or email). Appointment confirmations and 24-hour reminders are sent automatically.</p>
                </CardContent>
              </Card>

            </TabsContent>

          </Tabs>
        </div>
      </div>
    </DashboardLayout>
  );
}

function ResetDataCard() {
  const [confirming, setConfirming] = useState(false);
  const utils = trpc.useUtils();
  const resetMutation = trpc.seed.reset.useMutation({
    onSuccess: () => {
      toast.success("All data has been reset and re-seeded.");
      setConfirming(false);
      // Invalidate everything
      utils.invalidate();
    },
    onError: () => toast.error("Failed to reset data"),
  });

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="h-4.5 w-4.5 text-destructive" />
          </div>
          <div>
            <CardTitle className="text-base">Reset Demo Data</CardTitle>
            <CardDescription>Delete all data and re-seed with fresh demo content</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {confirming ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive font-medium">
              This will permanently delete all clients, messages, appointments, and notes, then re-create demo data. This cannot be undone.
            </p>
            <div className="flex gap-2">
              <Button
                variant="destructive"
                size="sm"
                className="gap-1.5"
                disabled={resetMutation.isPending}
                onClick={() => resetMutation.mutate()}
              >
                {resetMutation.isPending ? (
                  <>
                    <span className="h-3.5 w-3.5 border-2 border-destructive-foreground/30 border-t-destructive-foreground rounded-full animate-spin" />
                    Resetting...
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Yes, reset everything
                  </>
                )}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-destructive hover:text-destructive"
            onClick={() => setConfirming(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset & Re-seed
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
