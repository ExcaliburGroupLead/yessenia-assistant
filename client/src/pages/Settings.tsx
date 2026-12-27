import TrialAgent from "@/components/TrialAgent";
import TrialConnections from "@/components/TrialConnections";
import { ownerTrial, dashboardOnly, setupOnly } from "@/dashboardMode";
import VisitPayment from "@/components/VisitPayment";
import { bodyworkSection, missingBodyworkOptions } from "@shared/bodywork";
import PackageManagement from "@/components/PackageManagement";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Bot,
  Building2,
  Calendar,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  Mail,
  MessageSquare,
  PhoneCall,
  RotateCcw,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

// ─── Design language ─────────────────────────────────────────────────────────
const PANEL = "rounded-2xl border border-border bg-card backdrop-blur-xl p-6";
const DASHED_PILL =
  "rounded-full border border-dashed border-primary text-white/70 hover:text-white hover:border-primary px-5 py-2 text-sm transition-colors";
const NUMBER_INPUT_RESET =
  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_SHORT: Record<string, string> = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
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

type FlatService = { name: string; durationMinutes: number; price: number; description: string };

const DEFAULT_SERVICES: FlatService[] = [];

// Matches names like "Deep Tissue Massage — 60 Min" (same rule the backend uses
// to group the flat list into the booking flow's service cards).
const SERVICE_SUFFIX_RE = /^(.*?)\s*—\s*(\d+)\s*Min$/i;
function serviceBaseName(name: string): string {
  const m = SERVICE_SUFFIX_RE.exec(name);
  return m ? m[1] : name;
}

type ServiceGroup = {
  base: string;
  description: string;
  slots: Array<{ index: number; durationMinutes: number; price: number }>;
};

// ─── Blur-commit inputs ───────────────────────────────────────────────────────
// Duration and name edits regroup rows, so they commit on blur/Enter instead of
// per keystroke — otherwise a row could jump sections mid-typing.
function CommitTextInput({
  label,
  value,
  onCommit,
  className,
  placeholder,
  disabled,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input aria-label={label}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const trimmed = draft.trim();
        if (trimmed && trimmed !== value) onCommit(trimmed);
        else setDraft(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={className}
    />
  );
}

function CommitNumberInput({
  label,
  value,
  onCommit,
  className,
  disabled,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  className?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return (
    <input aria-label={label}
      type="number"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const parsed = parseFloat(draft);
        if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
        else setDraft(String(value));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={cn(NUMBER_INPUT_RESET, className)}
    />
  );
}

function CalendarAccessCheck({ calendarId }: { calendarId: string }) {
  const check = trpc.integrations.checkCalendar.useMutation({ retry: false });
  const messages = {
    write_access: "Google matched this ID and reports permission to edit events. No event was created.",
    read_only: "Google matched this ID but did not grant permission to edit events.",
    unavailable: "Could not verify access. Check the calendar sharing settings and the Google connection.",
    mismatch: "Google returned a different calendar ID. Confirm the exact studio calendar before syncing.",
    changed: "The saved destination changed. Reload Settings before checking again.",
    explicit_id_required: "Use the exact studio Calendar ID to verify access.",
  };
  if (calendarId.toLowerCase() === "primary") {
    return <p className="text-sm text-white/80">{messages.explicit_id_required}</p>;
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-white/70">
        Compare this ID with the studio calendar in Google Calendar under Settings and sharing → Integrate calendar.
      </p>
      <Button type="button" variant="outline" disabled={check.isPending}
        onClick={() => check.mutate({ expectedId: calendarId })}>
        {check.isPending ? "Checking access…" : "Check Calendar access"}
      </Button>
      <p role="status" className="text-sm text-white/90">
        {check.isError ? messages.unavailable : check.data && messages[check.data]}
      </p>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function Settings() {
  const utils = trpc.useUtils();
  const { data: settings, isLoading } = trpc.settings.get.useQuery();
  const updateMutation = trpc.settings.update.useMutation({
    onSuccess: () => {
      utils.settings.get.invalidate();
      utils.integrations.status.invalidate();
      toast.success("Settings saved");
    },
    onError: () => toast.error("Failed to save settings"),
  });

  const [calendarDraft, setCalendarDraft] = useState<string | undefined>();
  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [cancellationPolicy, setCancellationPolicy] = useState("");
  const [autoReplyThreshold, setAutoReplyThreshold] = useState(0.8);
  const [handOffThreshold, setHandOffThreshold] = useState(0.5);
  const [agentMode, setAgentMode] = useState<"auto" | "handoff_all" | "paused">("handoff_all");
  const [requireDeposit, setRequireDeposit] = useState(true);
  const [paymentMode, setPaymentMode] = useState<"stripe" | "zelle">("zelle");
  const [requireIntakeSigned, setRequireIntakeSigned] = useState(true);
  const [rebookRemindersEnabled, setRebookRemindersEnabled] = useState(false);
  const [rebookAfterDays, setRebookAfterDays] = useState(45);
  const [hours, setHours] = useState<Record<string, { open: string; close: string; enabled: boolean }>>(DEFAULT_HOURS);
  const [services, setServices] = useState<FlatService[]>(DEFAULT_SERVICES);
  // Groups toggled off are excluded from the services array when you save.
  const [inactiveBases, setInactiveBases] = useState<Set<string>>(new Set());

  // Integrations
  // Keep provider reads out of unrelated settings requests, including the isolated review.
  const [tab, setTab] = useState(ownerTrial && window.location.hash === "#integrations" ? "integrations" : window.location.hash === "#packages" ? "packages" : "business");
  const { data: integrationStatus, refetch: refetchIntegrations, isFetching: checkingIntegrations, isError: integrationsFailed } = trpc.integrations.status.useQuery(undefined, {
    enabled: !ownerTrial && tab === "integrations",
  });
  const [testSmsTo, setTestSmsTo] = useState("");
  const [testSmsMsg, setTestSmsMsg] = useState("Hello! This is a test message from Yessenia's assistant.");
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testEmailSubject, setTestEmailSubject] = useState("Test Email from Yessenia");
  const [testEmailBody, setTestEmailBody] = useState("Hello! This is a test email from Yessenia's assistant.");

  const testSmsMutation = trpc.integrations.testSms.useMutation({
    onSuccess: (res) => (res.success ? toast.success("SMS sent successfully!") : toast.error(`SMS failed: ${res.error}`)),
    onError: () => toast.error("Failed to send test SMS"),
  });
  const testEmailMutation = trpc.integrations.testEmail.useMutation({
    onSuccess: (res) => (res.success ? toast.success("Email sent successfully!") : toast.error(`Email failed: ${res.error}`)),
    onError: () => toast.error("Failed to send test email"),
  });
  const monitor = trpc.integrations.startBookingMonitor.useMutation({
    onSuccess: () => { toast.success("Booking monitor started"); void refetchIntegrations(); },
    onError: () => toast.error("Could not start monitoring. Check mailbox access and sync history."),
  });
  const disconnectGmailMutation = trpc.integrations.disconnectGmail.useMutation({
    onSuccess: () => {
      toast.success("Gmail disconnected");
      refetchIntegrations();
    },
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
      setPaymentMode(((settings as { paymentMode?: "stripe" | "zelle" }).paymentMode ?? "zelle"));
      setRequireIntakeSigned(settings.requireIntakeSigned ?? true);
      setRebookRemindersEnabled(settings.rebookRemindersEnabled ?? false);
      setRebookAfterDays(settings.rebookAfterDays ?? 45);
      setHours((settings.businessHours as any) ?? DEFAULT_HOURS);
      setServices(((settings.services as any[]) ?? DEFAULT_SERVICES) as FlatService[]);
      setInactiveBases(new Set());
    }
  }, [settings]);

  // ── Grouped services (mirrors the backend's booking-flow grouping) ──────────
  const { groups, enhancements } = useMemo(() => {
    const groups: ServiceGroup[] = [];
    const enhancements: Array<{ index: number; svc: FlatService }> = [];
    services.forEach((svc, index) => {
      if (svc.durationMinutes <= 15) {
        enhancements.push({ index, svc });
        return;
      }
      const base = serviceBaseName(svc.name);
      let group = groups.find((g) => g.base === base);
      if (!group) {
        group = { base, description: svc.description, slots: [] };
        groups.push(group);
      }
      group.slots.push({ index, durationMinutes: svc.durationMinutes, price: svc.price });
    });
    return { groups, enhancements };
  }, [services]);

  const updateServiceEntry = (index: number, patch: Partial<FlatService>) => {
    setServices((prev) =>
      prev.map((svc, i) => {
        if (i !== index) return svc;
        const next = { ...svc, ...patch };
        if (patch.durationMinutes !== undefined) {
          next.durationMinutes = Math.max(1, Math.round(patch.durationMinutes));
          // Keep the "<base> — <N> Min" name suffix in sync with the duration.
          if (SERVICE_SUFFIX_RE.test(svc.name)) {
            next.name = `${serviceBaseName(svc.name)} — ${next.durationMinutes} Min`;
          }
        }
        if (patch.price !== undefined) next.price = Math.max(0, patch.price);
        return next;
      })
    );
  };

  const removeServiceEntry = (index: number) => {
    setServices((prev) => prev.filter((_, i) => i !== index));
  };

  const renameGroup = (group: ServiceGroup, newBase: string) => {
    if (!newBase || newBase === group.base) return;
    const indices = new Set(group.slots.map((s) => s.index));
    setServices((prev) =>
      prev.map((svc, i) => {
        if (!indices.has(i)) return svc;
        return {
          ...svc,
          name: SERVICE_SUFFIX_RE.test(svc.name) ? `${newBase} — ${svc.durationMinutes} Min` : newBase,
        };
      })
    );
    setInactiveBases((prev) => {
      if (!prev.has(group.base)) return prev;
      const next = new Set(prev);
      next.delete(group.base);
      next.add(newBase);
      return next;
    });
  };

  const removeGroup = (group: ServiceGroup) => {
    const indices = new Set(group.slots.map((s) => s.index));
    setServices((prev) => prev.filter((_, i) => !indices.has(i)));
    setInactiveBases((prev) => {
      if (!prev.has(group.base)) return prev;
      const next = new Set(prev);
      next.delete(group.base);
      return next;
    });
  };

  const toggleGroupActive = (group: ServiceGroup, active: boolean) => {
    setInactiveBases((prev) => {
      const next = new Set(prev);
      if (active) next.delete(group.base);
      else next.add(group.base);
      return next;
    });
  };

  const addTimeSlot = (group: ServiceGroup) => {
    const maxDuration = Math.max(...group.slots.map((s) => s.durationMinutes));
    const duration = maxDuration + 30;
    const lastIndex = Math.max(...group.slots.map((s) => s.index));
    const entry: FlatService = {
      name: `${group.base} — ${duration} Min`,
      durationMinutes: duration,
      price: 0,
      description: group.description,
    };
    setServices((prev) => [...prev.slice(0, lastIndex + 1), entry, ...prev.slice(lastIndex + 1)]);
  };

  const addServiceGroup = () => {
    const name = window.prompt("New service name (e.g. Deep Tissue Massage):");
    if (!name?.trim()) return;
    const description = window.prompt(ownerTrial ? "Short description for the studio catalog." : "Short description (shown in the booking flow):") ?? "";
    const base = serviceBaseName(name.trim());
    setServices((prev) => [
      ...prev,
      { name: `${base} — 60 Min`, durationMinutes: 60, price: 0, description: description.trim() },
    ]);
  };

  const addEnhancement = () => {
    const name = window.prompt("New enhancement name (e.g. Cupping Add-On):");
    if (!name?.trim()) return;
    const description = window.prompt("Short description:") ?? "";
    setServices((prev) => [
      ...prev,
      { name: name.trim(), durationMinutes: 15, price: 0, description: description.trim() },
    ]);
  };

  // ── Save handlers (same payload shapes the backend already expects) ─────────
  const handleSaveBusiness = () => {
    updateMutation.mutate({
      businessName,
      ownerName,
      phone: businessPhone,
      email: businessEmail,
      cancellationPolicy,
      ...(dashboardOnly ? {} : { requireDeposit, paymentMode, requireIntakeSigned, rebookRemindersEnabled, rebookAfterDays }),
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

  const missingOptions = missingBodyworkOptions(services);
  const handleSaveServices = () => {
    const payload = services.filter(
      (svc) => svc.durationMinutes <= 15 || !inactiveBases.has(serviceBaseName(svc.name))
    );
    updateMutation.mutate({ services: payload });
  };

  if ((setupOnly || ownerTrial) && !isLoading && !settings) {
    return <DashboardLayout><p role="alert" className="p-8">Studio settings could not be loaded. <a className="underline" href="/settings">Try again</a></p></DashboardLayout>;
  }

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="px-5 sm:px-8 py-8 max-w-5xl space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="px-5 sm:px-8 py-8 max-w-5xl">
        {/* Header */}
        <p className="eyebrow">Settings</p>
        {!ownerTrial && settings?.automaticMessages === false && (
          <p role="status" className="mt-4 rounded-xl border border-muted-olive bg-deep-olive p-4 text-sm text-white">
            Automatic messages are off. Check the inbox and contact clients manually.
            Saved automation preferences will stay inactive until messaging is enabled on the server.
          </p>
        )}
        <h1 className="mt-3 text-3xl sm:text-[36px] font-medium text-white">{setupOnly || ownerTrial ? "Studio settings" : "Services, hours & products"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{dashboardOnly ? "Save studio settings here. The public service menu stays unchanged during setup." : "What you change here drives the booking flow and the shop."}</p>

        <Tabs value={tab} onValueChange={setTab} className="mt-8 gap-6">
          <TabsList className={ownerTrial ? "grid h-auto w-full grid-cols-2 gap-1 rounded-2xl sm:grid-cols-3 xl:grid-cols-6" : "h-auto flex-wrap"}>
            <TabsTrigger value="business" className="gap-2">
              <Building2 className="h-3.5 w-3.5" />
              Business
            </TabsTrigger>
            <TabsTrigger disabled={dashboardOnly && !ownerTrial} value="ai" className="gap-2">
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
            <TabsTrigger value="packages">Packages</TabsTrigger>
            <TabsTrigger disabled={dashboardOnly && !ownerTrial} value="integrations" className="gap-2">
              <Zap className="h-3.5 w-3.5" />
              Integrations
            </TabsTrigger>
          </TabsList>

          <TabsContent value="packages"><PackageManagement /></TabsContent>

          {/* ── Business Tab ─────────────────────────────────────────────── */}
          <TabsContent value="business" className="space-y-6">
            <section className={PANEL}>
              <p className="microlabel">Business Profile</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {setupOnly || ownerTrial ? "These details are private to the studio. Saving them keeps the public booking number and website unchanged." : "Used by the AI to represent your business in client communications."}
              </p>
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-business" className="text-xs text-white/60">Business Name</Label>
                  <Input id="settings-business"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Serenity Massage Studio"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settings-owner" className="text-xs text-white/60">Owner Name</Label>
                  <Input id="settings-owner" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Your name" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settings-phone" className="text-xs text-white/60">Internal studio phone</Label>
                  <Input id="settings-phone" aria-describedby="phone-help"
                    value={businessPhone}
                    onChange={(e) => setBusinessPhone(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                  />
                  <p id="phone-help" className="text-xs text-muted-foreground">Keep personal numbers private. Only the configured studio lines appear on the website.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settings-email" className="text-xs text-white/60">Business Email</Label>
                  <Input id="settings-email"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="hello@yourbusiness.com"
                    type="email"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="settings-cancellation" className="text-xs text-white/60">Cancellation Policy</Label>
                  <Textarea id="settings-cancellation"
                    value={cancellationPolicy}
                    onChange={(e) => setCancellationPolicy(e.target.value)}
                    placeholder="e.g. 24-hour cancellation notice required. Late cancellations may be charged 50% of service fee."
                    className="resize-none min-h-[80px] text-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    {ownerTrial
                      ? "Saved for studio setup. This doesn’t change the public cancellation policy or send reminders."
                      : "Shown on the booking page and included in every confirmation and reminder."}
                  </p>
                </div>
              </div>
            </section>

            {!dashboardOnly && <>
            <section className={PANEL}>
              <p className="microlabel">How Clients Pay</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Zelle details are shown in person on this owner screen or in Calendar.
                Check for a prior payment before showing the code.
              </p>
              {settings?.paymentMode === "zelle" && <div className="mt-3"><VisitPayment /></div>}
              <div className="mt-4 flex gap-2">
                {([
                  { key: "zelle", label: "Zelle — pay at visit" },
                  { key: "stripe", label: "Card via Stripe" },
                ] as const).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPaymentMode(opt.key)}
                    className={cn(
                      "h-9 px-4 rounded-full text-[13px] border transition-colors",
                      paymentMode === opt.key
                        ? "bg-white text-black border-white"
                        : "border-primary text-white/70 hover:border-primary hover:text-white"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            <section className={PANEL}>
              <p className="microlabel">Booking Requirements</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Appointments stay "scheduled" until every requirement below is met, then flip to "confirmed"
                automatically.
              </p>
              <div className="mt-5 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-white/85">Require payment at booking</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      With payment processing connected, every booking (web or text) collects the
                      full session total upfront — always. This switch only matters if payment
                      processing goes down: on = block bookings until it's back, off = accept
                      bookings without payment.
                    </p>
                  </div>
                  <Switch aria-label="Require payment at booking" checked={requireDeposit} onCheckedChange={setRequireDeposit} />
                </div>
                <div className="flex items-start justify-between gap-4 border-t border-white/[0.07] pt-5">
                  <div>
                    <p className="text-sm text-white/85">Require signed consent &amp; intake forms</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Clients can sign after booking or in Account. Confirmation requires all required forms.
                    </p>
                  </div>
                  <Switch aria-label="Require signed consent and intake forms" checked={requireIntakeSigned} onCheckedChange={setRequireIntakeSigned} />
                </div>
              </div>
            </section>

            <section className={PANEL}>
              <p className="microlabel">Rebooking Reminders</p>
              <div className="mt-4 flex items-start justify-between gap-4">
                <p className="text-xs text-muted-foreground max-w-lg">
                  A gentle "ready for another session?" text to lapsed clients who gave SMS consent. Off by default —
                  this is promotional, so turn it on only when you want it.
                </p>
                <Switch aria-label="Rebooking reminders" disabled={!ownerTrial && settings?.automaticMessages === false} checked={rebookRemindersEnabled} onCheckedChange={setRebookRemindersEnabled} />
              </div>
              {rebookRemindersEnabled && (
                <div className="mt-4 flex items-center gap-3 border-t border-white/[0.07] pt-4">
                  <Label htmlFor="settings-lapsed-days" className="text-xs text-muted-foreground whitespace-nowrap">Consider a client lapsed after</Label>
                  <Input id="settings-lapsed-days"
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
            </section>
            </>}

            <Button onClick={handleSaveBusiness} disabled={updateMutation.isPending || (dashboardOnly && !settings)}>
              Save Changes
            </Button>
          </TabsContent>

          {/* ── AI Tab ───────────────────────────────────────────────────── */}
          <TabsContent value="ai" className="space-y-6">
            {ownerTrial ? <TrialAgent
              key={settings?.agentMode}
              saved={settings?.agentMode}
              saving={updateMutation.isPending}
              save={(mode) => updateMutation.mutate({ agentMode: mode })}
            /> : <>
            <section className={PANEL}>
              <p className="microlabel">Agent Mode</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Controls what the AI agent is allowed to do with client messages. This is your kill switch.
              </p>
              <div className="mt-5 space-y-2.5">
                {(
                  [
                    {
                      value: "auto" as const,
                      label: "Auto",
                      description:
                        "Agent replies to clients on its own when confident. Uncertain or sensitive messages still come to you.",
                    },
                    {
                      value: "handoff_all" as const,
                      label: "Review everything",
                      description:
                        "Agent drafts replies, but nothing is sent until you approve it. Recommended while building trust.",
                    },
                    {
                      value: "paused" as const,
                      label: "Paused",
                      description:
                        "Agent is off. Incoming messages are logged and sent straight to you — no AI processing at all.",
                    },
                  ]
                ).map((opt) => {
                  const selected = agentMode === opt.value;
                  const paused = opt.value === "paused";
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!ownerTrial && settings?.automaticMessages === false}
                      onClick={() => setAgentMode(opt.value)}
                      className={cn(
                        "w-full text-left rounded-xl border p-4 transition-colors",
                        selected
                          ? paused
                            ? "border-[#5a4326] bg-[#3d2f1a]/40"
                            : "border-primary bg-white/[0.07]"
                          : "border-border hover:border-primary hover:bg-secondary"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "h-2.5 w-2.5 rounded-full shrink-0",
                            selected ? (paused ? "bg-[#d9b98a]" : "bg-white") : "border border-primary"
                          )}
                        />
                        <span className="text-sm text-white">{opt.label}</span>
                      </div>
                      <p className="mt-1.5 ml-5 text-xs text-muted-foreground">{opt.description}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className={PANEL}>
              <p className="microlabel">Confidence Thresholds</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Auto-reply threshold: AI sends automatically above this level. Hand-off threshold: below this, always
                flag for review.
              </p>

              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm text-white/85">Auto-Reply Threshold</Label>
                  <span className="text-sm font-medium text-white">{Math.round(autoReplyThreshold * 100)}%</span>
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

              <div className="my-6 border-t border-border" />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm text-white/85">Hand-Off Threshold (always review below)</Label>
                  <span className="text-sm font-medium text-[#d9b98a]">{Math.round(handOffThreshold * 100)}%</span>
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
            </section>

            <Button onClick={handleSaveAI} disabled={updateMutation.isPending || (dashboardOnly && !settings)}>
              Save Changes
            </Button>
            </>}
          </TabsContent>

          {/* ── Hours Tab ────────────────────────────────────────────────── */}
          <TabsContent value="hours" className="space-y-6">
            <section className={PANEL}>
              <p className="microlabel">Booking Hours</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {setupOnly || ownerTrial ? "Save regular studio hours. Visitors still text the studio to request a time." : "The AI uses these hours to schedule appointments and set client expectations."}
              </p>
              <div className="mt-3">
                {DAYS.map((day) => {
                  const h = hours[day] ?? { open: "09:00", close: "18:00", enabled: true };
                  return (
                    <div
                      key={day}
                      className={cn("flex items-center gap-4 py-3 border-b border-border last:border-0", ownerTrial && "flex-wrap gap-2")}
                    >
                      <span className="w-10 text-sm text-white/70">{DAY_SHORT[day]}</span>
                      <Switch aria-label={"Open on " + day}
                        checked={h.enabled}
                        onCheckedChange={(v) => setHours({ ...hours, [day]: { ...h, enabled: v } })}
                      />
                      {h.enabled ? (
                        <div className="flex items-center gap-2">
                          <Input aria-label={day + " opening time"}
                            type="time"
                            value={h.open}
                            onChange={(e) => setHours({ ...hours, [day]: { ...h, open: e.target.value } })}
                            className={ownerTrial ? "h-8 w-24 px-1 text-sm sm:w-28" : "h-8 w-28 text-sm"}
                          />
                          <span className="text-xs text-muted-foreground">to</span>
                          <Input aria-label={day + " closing time"}
                            type="time"
                            value={h.close}
                            onChange={(e) => setHours({ ...hours, [day]: { ...h, close: e.target.value } })}
                            className={ownerTrial ? "h-8 w-24 px-1 text-sm sm:w-28" : "h-8 w-28 text-sm"}
                          />
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">Closed</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <Button onClick={handleSaveHours} disabled={updateMutation.isPending || (dashboardOnly && !settings)}>
              Save Changes
            </Button>
          </TabsContent>

          {/* ── Services Tab ─────────────────────────────────────────────── */}
          <TabsContent value="services" className="space-y-6">
            <section className={PANEL}>
              <p className="microlabel">Services &amp; Pricing</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {setupOnly || ownerTrial ? "Manage the studio list by duration. Saving a disabled service removes it from this list. Public prices stay unchanged." : "Grouped by service — each time slot is a bookable duration. Toggling a service off removes it from the booking flow when you save."}
              </p>

              {settings && missingOptions.length > 0 && (
                <details className="mt-4 rounded-xl bg-secondary border p-4">
                  <summary className="cursor-pointer">Review missing bodywork options ({missingOptions.length})</summary>
                  <p className="text-sm text-muted-foreground mt-3">Add individual options to this draft. Existing prices stay as entered. Review all changes before saving.</p>
                  <ul className="mt-3 space-y-2">
                    {missingOptions.map(option => (
                      <li key={option.name}>
                        <Button type="button" variant="outline" className="whitespace-normal h-auto text-left"
                          disabled={inactiveBases.has(serviceBaseName(option.name))}
                          onClick={() => setServices(prev => [...prev, option])}>
                          Add {option.name} · ${option.price}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="mt-5 divide-y divide-border">
                {groups.map((group) => {
                  const inactive = inactiveBases.has(group.base);
                  return (
                    <div key={group.base} className="py-5 first:pt-0 last:pb-0">
                      <p className="microlabel mb-2">{bodyworkSection(group.base)}</p>
                      <div className="flex items-center gap-3">
                        <CommitTextInput label={"Service name for " + group.base}
                          value={group.base}
                          onCommit={(v) => renameGroup(group, v)}
                          placeholder="Service name"
                          className={cn(
                            "min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:text-muted-foreground border-b border-transparent focus:border-primary transition-colors",
                            inactive ? "text-muted-foreground" : "text-white"
                          )}
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <Switch aria-label={"Active service " + group.base} checked={!inactive} onCheckedChange={(v) => toggleGroupActive(group, v)} />
                          <span className={cn("text-xs", inactive ? "text-muted-foreground" : "text-white/70")}>
                            {inactive ? "Off" : "Active"}
                          </span>
                          <button
                            type="button"
                            title="Remove service"
                            onClick={() => removeGroup(group)}
                            className="ml-1 p-1 text-muted-foreground hover:text-white transition-colors"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div
                        className={cn(
                          "mt-3 flex flex-wrap items-center gap-3",
                          inactive && "opacity-40 pointer-events-none"
                        )}
                      >
                        {group.slots.map((slot) => (
                          <div
                            key={slot.index}
                            className="flex items-center gap-1.5 rounded-xl border border-border bg-card pl-3 pr-1.5 py-1.5"
                          >
                            <CommitNumberInput label={group.base + " duration in minutes, slot " + (slot.index + 1)}
                              value={slot.durationMinutes}
                              onCommit={(v) => updateServiceEntry(slot.index, { durationMinutes: v })}
                              className="w-10 bg-transparent text-right text-sm text-white outline-none"
                            />
                            <span className="text-xs text-muted-foreground">min</span>
                            <span className="pl-2 text-xs text-muted-foreground">$</span>
                            <CommitNumberInput label={group.base + " price, slot " + (slot.index + 1)}
                              value={slot.price}
                              onCommit={(v) => updateServiceEntry(slot.index, { price: v })}
                              className="w-12 bg-transparent text-sm text-white outline-none"
                            />
                            <button
                              type="button"
                              title="Remove time slot"
                              onClick={() => removeServiceEntry(slot.index)}
                              className="p-1 text-muted-foreground hover:text-white transition-colors"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addTimeSlot(group)}
                          className={cn(DASHED_PILL, "px-4 py-1.5 text-[13px]")}
                        >
                          + Add Time Slot
                        </button>
                      </div>
                    </div>
                  );
                })}
                {groups.length === 0 && (
                  <p className="py-5 text-sm text-muted-foreground">No services yet — add your first one below.</p>
                )}
              </div>

              <div className="mt-5 border-t border-white/[0.07] pt-5">
                <button type="button" onClick={addServiceGroup} className={DASHED_PILL}>
                  + Add Service
                </button>
              </div>
            </section>

            <section className={PANEL}>
              <p className="microlabel">Enhancements — Optional Add-Ons</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Short add-ons (15 minutes or less) clients can attach to any session.
              </p>

              <div className="mt-3">
                {enhancements.map(({ index, svc }) => (
                  <div
                    key={index}
                    className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0"
                  >
                    <CommitTextInput label={"Enhancement name for " + svc.name}
                      value={svc.name}
                      onCommit={(v) => updateServiceEntry(index, { name: v })}
                      placeholder="Enhancement name"
                      className="min-w-[160px] flex-1 bg-transparent text-sm text-white outline-none placeholder:text-muted-foreground border-b border-transparent focus:border-primary transition-colors"
                    />
                    <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card pl-3 pr-1.5 py-1.5">
                      <CommitNumberInput label={svc.name + " duration in minutes"}
                        value={svc.durationMinutes}
                        onCommit={(v) => updateServiceEntry(index, { durationMinutes: v })}
                        className="w-10 bg-transparent text-right text-sm text-white outline-none"
                      />
                      <span className="text-xs text-muted-foreground">min</span>
                      <span className="pl-2 text-xs text-muted-foreground">$</span>
                      <CommitNumberInput label={svc.name + " price"}
                        value={svc.price}
                        onCommit={(v) => updateServiceEntry(index, { price: v })}
                        className="w-12 bg-transparent text-sm text-white outline-none"
                      />
                      <button
                        type="button"
                        title="Remove enhancement"
                        onClick={() => removeServiceEntry(index)}
                        className="p-1 text-muted-foreground hover:text-white transition-colors"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {enhancements.length === 0 && (
                  <p className="py-3 text-sm text-muted-foreground">No enhancements yet.</p>
                )}
              </div>

              <div className="mt-4">
                <button type="button" onClick={addEnhancement} className={cn(DASHED_PILL, "px-4 py-1.5 text-[13px]")}>
                  + Add Enhancement
                </button>
              </div>
            </section>

            {!setupOnly && <ShopProductsPanel />}

            <Button onClick={handleSaveServices} disabled={!settings || updateMutation.isPending}>
              Save Changes
            </Button>
          </TabsContent>

          {/* ── Integrations Tab ─────────────────────────────────────────── */}
          <TabsContent value="integrations" className="space-y-6">
            {ownerTrial ? <TrialConnections /> : <>
            <section className={PANEL} aria-labelledby="voice-heading">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="voice-heading" className="flex items-center gap-3 text-[15px] font-medium text-white">
                  <PhoneCall className="h-4 w-4" aria-hidden="true" /> Call forwarding
                </h2>
                <Badge variant={integrationStatus?.voice?.configured ? "olive" : "secondary"}>
                  {!integrationStatus?.voice ? "Status unavailable"
                    : integrationStatus.voice.configured ? "Configured · verify calls"
                    : integrationStatus.voice.requested ? "Setup incomplete" : "Off"}
                </Badge>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                Forward studio calls to a private phone. Answer and press 1 to take the call.
                Text messages stay separate.
              </p>
              {integrationStatus?.voice?.configured ? (
                <dl className="mt-4 grid gap-1 break-all text-sm">
                  <dt className="text-muted-foreground">Public studio line</dt>
                  <dd>{integrationStatus.voice.line}</dd>
                  <dt className="mt-2 text-muted-foreground">Incoming voice webhook (POST)</dt>
                  <dd>{integrationStatus.voice.webhook}</dd>
                </dl>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  Setup requires a voice-capable studio line and a separate destination
                  configured on the server. Keep personal numbers out of the public business profile.
                </p>
              )}
            </section>

            {/* Twilio SMS */}
            <section className={PANEL}>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-white/[0.06] text-white/70">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[15px] font-medium text-white">Twilio SMS</p>
                    <p className="text-xs text-muted-foreground">Send and receive SMS messages from clients</p>
                  </div>
                </div>
                {integrationStatus?.twilio.configured ? (
                  <Badge variant="olive">Connected</Badge>
                ) : (
                  <Badge variant="secondary">Not configured</Badge>
                )}
              </div>
              <div className="mt-5 space-y-4">
                {integrationStatus?.twilio.configured ? (
                  <>
                    <div className="space-y-2 rounded-xl border border-border bg-card p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Phone Number</span>
                        <span className="font-mono text-white/85">{integrationStatus.twilio.phoneNumber}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Inbound Webhook URL</span>
                        <div className="flex items-center gap-2">
                          <span className="max-w-[260px] truncate font-mono text-xs text-white/70">
                            {window.location.origin}
                            {integrationStatus.twilio.webhookUrl}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-white/60 hover:text-white"
                            onClick={() => {
                              navigator.clipboard.writeText(
                                `${window.location.origin}${integrationStatus.twilio.webhookUrl}`
                              );
                              toast.success("Copied!");
                            }}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                    <div className="border-t border-border pt-4 space-y-3">
                      <p className="text-sm text-white/85">Send Test SMS</p>
                      <div className="flex flex-wrap gap-2">
                        <Input aria-label="Test SMS recipient"
                          value={testSmsTo}
                          onChange={(e) => setTestSmsTo(e.target.value)}
                          placeholder="+1 (555) 000-0000"
                          className="w-48"
                        />
                        <Input aria-label="Test SMS message"
                          value={testSmsMsg}
                          onChange={(e) => setTestSmsMsg(e.target.value)}
                          placeholder="Test message"
                          className="min-w-[200px] flex-1"
                        />
                        <Button
                          onClick={() => testSmsMutation.mutate({ to: testSmsTo, message: testSmsMsg })}
                          disabled={!testSmsTo || testSmsMutation.isPending}
                          className="gap-2"
                        >
                          <MessageSquare className="h-4 w-4" />
                          Send
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3 rounded-xl border border-dashed border-primary p-5 text-sm text-muted-foreground">
                    <p>To enable SMS, add the following secrets to your project:</p>
                    <div className="space-y-1 rounded-lg border border-border bg-black/30 p-3 font-mono text-xs text-white/70">
                      <div>TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx</div>
                      <div>TWILIO_AUTH_TOKEN=your_auth_token</div>
                      <div>TWILIO_PHONE_NUMBER=+15551234567</div>
                    </div>
                    <p>Then set your Twilio webhook URL to:</p>
                    <div className="flex items-center justify-between rounded-lg border border-border bg-black/30 p-2 font-mono text-xs text-white/70">
                      <span>{window.location.origin}/api/webhooks/twilio/inbound</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-white/60 hover:text-white"
                        onClick={() => {
                          navigator.clipboard.writeText(`${window.location.origin}/api/webhooks/twilio/inbound`);
                          toast.success("Copied!");
                        }}
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                    </div>
                    <a
                      href="https://console.twilio.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white underline underline-offset-4"
                    >
                      Open Twilio Console <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            </section>

            {/* Gmail */}
            <section className={PANEL}>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-white/[0.06] text-white/70">
                    <Mail className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[15px] font-medium text-white">Gmail</p>
                    <p className="text-xs text-muted-foreground">Send and receive emails via your Gmail account</p>
                  </div>
                </div>
                {integrationStatus?.gmail.connected ? (
                  <Badge variant="olive">Connected</Badge>
                ) : integrationStatus?.gmail.configured ? (
                  <Badge variant="amber">Not authorized</Badge>
                ) : (
                  <Badge variant="secondary">Not configured</Badge>
                )}
              </div>
              <div className="mt-5 space-y-4">
                {integrationStatus?.gmail.connected ? (
                  <>
                    <div className="space-y-2 rounded-xl border border-border bg-card p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Connected Account</span>
                        <span className="text-white/85">{integrationStatus.gmail.connectedEmail ?? "Mailbox verification required"}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Push Webhook URL</span>
                        <div className="flex items-center gap-2">
                          <span className="max-w-[260px] truncate font-mono text-xs text-white/70">
                            {window.location.origin}
                            {integrationStatus.gmail.webhookUrl}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-white/60 hover:text-white"
                            onClick={() => {
                              navigator.clipboard.writeText(
                                `${window.location.origin}${integrationStatus.gmail.webhookUrl}`
                              );
                              toast.success("Copied!");
                            }}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-border p-4 text-sm space-y-2">
                      <p className="font-medium">Booking assistant</p>
                      {integrationStatus.gmail.bookingMonitor === "polling" ? (
                        <p role="status">Checks new booking emails every minute. Use the subject “Session request”. Routine visits appear in Calendar and your evening brief.</p>
                      ) : integrationStatus.gmail.bookingMonitor === "start" ? (
                        <>
                          <p>Start with new messages only in the account shown above. The assistant checks booking subjects such as “Session request”, replies to customers and books open times. Disconnect Gmail to stop.</p>
                          <Button disabled={monitor.isPending} onClick={() => monitor.mutate({mailbox:integrationStatus.gmail.connectedEmail!})}>Start monitoring new booking email</Button>
                        </>
                      ) : (
                        <p role="status">{integrationStatus.gmail.bookingMonitor === "push"
                          ? "This mailbox uses Gmail push. Check its subscription separately."
                          : integrationStatus.gmail.bookingMonitor === "reconcile"
                            ? "Monitoring paused. Reconcile mailbox history before restarting."
                            : "Booking email monitoring is off. Verify the designated studio inbox and server automation settings."}</p>
                      )}
                    </div>
                    {integrationStatus.gmail.uncertainMessages > 0 && (
                      <p className="text-sm text-amber-200" role="status">{integrationStatus.gmail.uncertainMessages} incoming message(s) require reconciliation before retrying.</p>
                    )}
                    <div className="border-t border-border pt-4 space-y-3">
                      <p className="text-sm text-white/85">Send Test Email</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input aria-label="Test email recipient"
                          value={testEmailTo}
                          onChange={(e) => setTestEmailTo(e.target.value)}
                          placeholder="recipient@example.com"
                        />
                        <Input aria-label="Test email subject"
                          value={testEmailSubject}
                          onChange={(e) => setTestEmailSubject(e.target.value)}
                          placeholder="Subject"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Input aria-label="Test email message"
                          value={testEmailBody}
                          onChange={(e) => setTestEmailBody(e.target.value)}
                          placeholder="Email body"
                          className="min-w-[200px] flex-1"
                        />
                        <Button
                          onClick={() =>
                            testEmailMutation.mutate({ to: testEmailTo, subject: testEmailSubject, body: testEmailBody })
                          }
                          disabled={!testEmailTo || testEmailMutation.isPending}
                          className="gap-2"
                        >
                          <Mail className="h-4 w-4" />
                          Send
                        </Button>
                      </div>
                    </div>
                    <div className="border-t border-border pt-4">
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2 border-red-400/30 text-red-300 hover:border-red-400/50 hover:bg-red-400/10 hover:text-red-200"
                        onClick={() => disconnectGmailMutation.mutate()}
                        disabled={disconnectGmailMutation.isPending}
                      >
                        <X className="h-4 w-4" />
                        Disconnect Gmail
                      </Button>
                    </div>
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
                  <div className="space-y-3 rounded-xl border border-dashed border-primary p-5 text-sm text-muted-foreground">
                    <p>To enable Gmail, add the following secrets to your project:</p>
                    <div className="space-y-1 rounded-lg border border-border bg-black/30 p-3 font-mono text-xs text-white/70">
                      <div>GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com</div>
                      <div>GOOGLE_CLIENT_SECRET=your_client_secret</div>
                    </div>
                    <p className="text-xs">
                      Create credentials in the{" "}
                      <a
                        href="https://console.cloud.google.com/apis/credentials"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-white/80 hover:text-white underline underline-offset-4"
                      >
                        Google Cloud Console <ExternalLink className="h-3 w-3" />
                      </a>
                      . Enable the Gmail API and add your domain as an authorized redirect URI:
                    </p>
                    <div className="rounded-lg border border-border bg-black/30 p-2 font-mono text-xs text-white/70">
                      {window.location.origin}/api/oauth/google/callback
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Google Calendar */}
            <section className={PANEL}>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-white/[0.06] text-white/70">
                    <Calendar className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[15px] font-medium text-white">Google Calendar</p>
                    <p className="text-xs text-muted-foreground">Check the appointment calendar and its permissions</p>
                  </div>
                </div>
                {checkingIntegrations || integrationsFailed ? (
                  <Badge variant="secondary">Unverified</Badge>
                ) : integrationStatus?.calendar?.configured ? (
                  <Badge variant="olive">Configured</Badge>
                ) : (
                  <Badge variant="secondary">Not connected</Badge>
                )}
              </div>
              <div className="mt-5 space-y-4">
                {checkingIntegrations ? (
                  <p role="status">Loading Calendar settings…</p>
                ) : integrationsFailed ? (
                  <Button variant="outline" onClick={() => void refetchIntegrations()}>Retry loading Calendar settings</Button>
                ) : integrationStatus?.calendar?.configured ? (
                  <>
                    <p className="text-sm text-white/70 break-words">
                      {integrationStatus.calendar.serviceAccount ? "Service account" : "Google account"} · Selected calendar: {integrationStatus.calendar.calendarId}
                    </p>
                    <p className="text-sm text-white/70">{integrationStatus.calendar.syncEnabled
                      ? "Sync enabled. Visits appear as private Busy blocks without invitations."
                      : "Sync is off or the selected calendar does not match the server setting."}</p>
                    {calendarDraft === undefined && !updateMutation.isPending && (
                      <CalendarAccessCheck key={integrationStatus.calendar.calendarId} calendarId={integrationStatus.calendar.calendarId} />
                    )}
                  </>
                ) : (
                  <p className="text-sm text-white/60">
                    Connect Gmail above with Calendar access, or configure a Google service account
                    and share the appointment calendar with it. Saving an ID alone does not connect Google.
                  </p>
                )}
                <div className="space-y-2">
                  <Label htmlFor="appointment-calendar-id">Calendar ID</Label>
                  <Input id="appointment-calendar-id" maxLength={255} placeholder="Use configured default"
                    value={calendarDraft ?? settings?.googleCalendarId ?? ""}
                    disabled={updateMutation.isPending || (dashboardOnly && !settings)}
                    onChange={e => setCalendarDraft(e.target.value)} />
                  <p className="text-xs text-muted-foreground">Clear to use the server default. Sync requires an approved calendar ID. Reconcile existing events before changing calendars.</p>
                  <Button disabled={calendarDraft === undefined || updateMutation.isPending}
                    onClick={() => updateMutation.mutate({ googleCalendarId: calendarDraft?.trim() || null },
                      { onSuccess: () => setCalendarDraft(undefined) })}>Save Calendar ID</Button>
                </div>
              </div>
            </section>

            {/* Public Booking Link */}
            <section className={PANEL}>
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-white/[0.06] text-white/70">
                  <ExternalLink className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[15px] font-medium text-white">Online Booking</p>
                  <p className="text-xs text-muted-foreground">Share this link so clients can book appointments directly</p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                <div className="flex gap-2">
                  <Input aria-label="Integration URL" readOnly value={`${window.location.origin}/book`} className="h-9 font-mono text-sm" />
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
              </div>
            </section>

            {/* Reset Data */}
            {!dashboardOnly && <ResetDataPanel />}

            {/* How it works */}
            <section className={cn(PANEL, "bg-card")}>
              <p className="microlabel">How The Integrations Work</p>
              <div className="mt-4 space-y-2 text-sm text-muted-foreground">
                <p>
                  <strong className="font-medium text-white/80">Inbound SMS:</strong> When a client texts your Twilio
                  number, Twilio forwards the message to your webhook. Review incoming messages in the inbox.
                </p>
                <p>
                  <strong className="font-medium text-white/80">Inbound Email:</strong> Start the booking monitor for the designated studio mailbox. Connecting Gmail alone does not import messages.
                </p>
                <p>
                  <strong className="font-medium text-white/80">Outbound:</strong> Manual replies use the selected channel. Automatic confirmations and reminders require server activation.
                </p>
              </div>
            </section>
            </>}
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}

// ─── Shop products (read-only glance — CRUD lives on /products) ──────────────
function ShopProductsPanel() {
  const { data: products, isLoading } = trpc.shop.adminProducts.useQuery();

  return (
    <section className={PANEL}>
      <div className="flex items-center justify-between gap-4">
        <p className="microlabel">Shop Products</p>
        <Button variant="outline" size="sm" asChild>
          <a href="/products">Manage in Shop →</a>
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        A quick look at what's on the shelf. Prices, photos, and stock are managed on the Shop page.
      </p>

      {isLoading ? (
        <div className="mt-4 space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-9 rounded-lg" />
          ))}
        </div>
      ) : products && products.length > 0 ? (
        <div className="mt-3 divide-y divide-border">
          {products.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-4 py-2.5">
              <p className={cn("truncate text-sm", p.isActive ? "text-white/85" : "text-muted-foreground")}>{p.name}</p>
              <div className="flex shrink-0 items-center gap-3">
                <span className={cn("text-sm tabular-nums", p.isActive ? "text-white/70" : "text-muted-foreground")}>
                  ${(p.priceCents / 100).toFixed(p.priceCents % 100 === 0 ? 0 : 2)}
                </span>
                <Badge variant={p.isActive ? "olive" : "secondary"}>{p.isActive ? "In Stock" : "Hidden"}</Badge>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">No products yet — add your first one on the Shop page.</p>
      )}
    </section>
  );
}

// ─── Reset demo data ──────────────────────────────────────────────────────────
function ResetDataPanel() {
  const [confirming, setConfirming] = useState(false);
  const utils = trpc.useUtils();
  const resetMutation = trpc.seed.reset.useMutation({
    onSuccess: () => {
      toast.success("All data wiped — menu, forms, and products restored.");
      setConfirming(false);
      // Invalidate everything
      utils.invalidate();
    },
    onError: () => toast.error("Failed to reset data"),
  });

  return (
    <section className={cn(PANEL, "border-red-400/20")}>
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-400/20 bg-red-400/10 text-red-300">
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div>
          <p className="text-[15px] font-medium text-white">Reset Demo Data</p>
          <p className="text-xs text-muted-foreground">Delete ALL clients, messages, and appointments. The service menu, forms, and shop products are restored — no demo content is created</p>
        </div>
      </div>
      <div className="mt-5">
        {confirming ? (
          <div className="space-y-3">
            <p className="text-sm text-red-300/90">
              This will permanently delete all clients, messages, appointments, and notes, then re-create demo data.
              This cannot be undone.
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
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-white" />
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
            className="gap-1.5 border-red-400/30 text-red-300 hover:border-red-400/50 hover:bg-red-400/10 hover:text-red-200"
            onClick={() => setConfirming(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Wipe All Data
          </Button>
        )}
      </div>
    </section>
  );
}
