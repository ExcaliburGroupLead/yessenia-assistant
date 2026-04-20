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
  Gift,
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

const DURATION_BENCHMARKS = [30, 60, 90, 120] as const;

type ServiceVariant = { durationMinutes: number; price: number };
type Service = { name: string; description: string; variants: ServiceVariant[] };
type AddOn = { name: string; durationMinutes: number; price: number; description?: string };

const DEFAULT_SERVICES: Service[] = [
  {
    name: "Pre/Post Event Assisted Stretching",
    description: "Targeted assisted stretching to prepare for or recover from activity.",
    variants: [
      { durationMinutes: 30, price: 50 },
      { durationMinutes: 60, price: 95 },
      { durationMinutes: 90, price: 140 },
    ],
  },
  {
    name: "Deep Tissue Massage",
    description: "Deep, focused work to release chronic tension and trigger points.",
    variants: [
      { durationMinutes: 60, price: 115 },
      { durationMinutes: 90, price: 170 },
      { durationMinutes: 120, price: 230 },
    ],
  },
  {
    name: "Sports Massage",
    description: "Performance-oriented bodywork for athletes and active clients.",
    variants: [
      { durationMinutes: 90, price: 190 },
      { durationMinutes: 120, price: 250 },
    ],
  },
  {
    name: "Scraping / Cupping Therapy",
    description: "Myofascial release using cups and IASTM tools.",
    variants: [
      { durationMinutes: 60, price: 125 },
    ],
  },
];

const DEFAULT_ADDONS: AddOn[] = [
  { name: "Hemp Infusion", durationMinutes: 5, price: 25 },
  { name: "Hot Stones + Aromatherapy", durationMinutes: 10, price: 25 },
  { name: "Magnesium-Infused Scrub", durationMinutes: 15, price: 35 },
];

// Accepts either the new variants shape or legacy flat services
function normalizeServices(raw: any): Service[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: any) => {
    if (Array.isArray(s?.variants) && s.variants.length > 0) {
      return {
        name: String(s.name ?? ""),
        description: String(s.description ?? ""),
        variants: s.variants.map((v: any) => ({
          durationMinutes: Number(v.durationMinutes) || 60,
          price: Number(v.price) || 0,
        })),
      };
    }
    return {
      name: String(s.name ?? ""),
      description: String(s.description ?? ""),
      variants: [
        {
          durationMinutes: Number(s.durationMinutes) || 60,
          price: Number(s.price) || 0,
        },
      ],
    };
  });
}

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
  const [hours, setHours] = useState<Record<string, { open: string; close: string; enabled: boolean }>>(DEFAULT_HOURS);
  const [services, setServices] = useState<Service[]>(DEFAULT_SERVICES);
  const [addOns, setAddOns] = useState<AddOn[]>(DEFAULT_ADDONS);

  // Packages (admin)
  const { data: packages, refetch: refetchPackages } = trpc.packages.list.useQuery();
  const createPackage = trpc.packages.create.useMutation({
    onSuccess: () => {
      toast.success("Package created");
      refetchPackages();
    },
    onError: (e) => toast.error(e.message),
  });
  const updatePackage = trpc.packages.update.useMutation({
    onSuccess: () => {
      toast.success("Package saved");
      refetchPackages();
    },
  });
  const removePackage = trpc.packages.remove.useMutation({
    onSuccess: () => {
      toast.success("Package deleted");
      refetchPackages();
    },
  });
  const [newPackage, setNewPackage] = useState({
    name: "",
    description: "",
    price: 0,
    sessionCount: 5,
    expiresAfterDays: 180,
  });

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
      setHours((settings.businessHours as any) ?? DEFAULT_HOURS);
      const loaded = normalizeServices(settings.services);
      setServices(loaded.length > 0 ? loaded : DEFAULT_SERVICES);
      setAddOns(((settings as any).addOns as AddOn[] | null) ?? DEFAULT_ADDONS);
    }
  }, [settings]);

  const handleSaveBusiness = () => {
    updateMutation.mutate({
      businessName,
      ownerName,
      phone: businessPhone,
      email: businessEmail,
      cancellationPolicy,
    });
  };

  const handleSaveAI = () => {
    updateMutation.mutate({
      autoReplyThreshold,
      handOffThreshold,
    });
  };

  const handleSaveHours = () => {
    updateMutation.mutate({ businessHours: hours });
  };

  const handleSaveServices = () => {
    updateMutation.mutate({ services, addOns });
  };

  const handleResetStarterMenu = () => {
    setServices(DEFAULT_SERVICES);
    setAddOns(DEFAULT_ADDONS);
    toast.info("Starter menu loaded — click Save to apply.");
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
              <TabsTrigger value="packages" className="gap-2">
                <Gift className="h-3.5 w-3.5" />
                Packages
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
                    </div>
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
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">Service Menu</CardTitle>
                    <CardDescription>
                      Each service can offer multiple duration variants (30 / 60 / 90 / 120 minutes).
                      Clients pick a service and then a variant on the booking page.
                    </CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleResetStarterMenu} className="gap-1.5 shrink-0">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Load starter menu
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  {services.map((svc, i) => (
                    <div key={i} className="rounded-lg border p-4 space-y-3 bg-card">
                      <div className="flex items-center gap-3">
                        <Input
                          value={svc.name}
                          onChange={(e) => {
                            const updated = [...services];
                            updated[i] = { ...svc, name: e.target.value };
                            setServices(updated);
                          }}
                          placeholder="Service name"
                          className="flex-1 font-medium"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 text-destructive hover:text-destructive shrink-0"
                          onClick={() => setServices(services.filter((_, j) => j !== i))}
                          aria-label="Delete service"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <Textarea
                        value={svc.description}
                        onChange={(e) => {
                          const updated = [...services];
                          updated[i] = { ...svc, description: e.target.value };
                          setServices(updated);
                        }}
                        placeholder="One-line description for the booking page"
                        rows={2}
                        className="text-sm"
                      />

                      <div className="space-y-2">
                        <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
                          Duration variants
                        </div>
                        {svc.variants.map((variant, vi) => (
                          <div key={vi} className="flex items-center gap-2">
                            <select
                              value={variant.durationMinutes}
                              onChange={(e) => {
                                const updated = [...services];
                                const variants = [...svc.variants];
                                variants[vi] = { ...variant, durationMinutes: parseInt(e.target.value) };
                                updated[i] = { ...svc, variants };
                                setServices(updated);
                              }}
                              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                            >
                              {DURATION_BENCHMARKS.map((m) => (
                                <option key={m} value={m}>
                                  {m} min
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center flex-1">
                              <span className="inline-flex items-center h-9 px-2.5 rounded-l-md border border-r-0 border-input bg-muted text-muted-foreground text-sm">
                                $
                              </span>
                              <Input
                                type="number"
                                value={variant.price}
                                onChange={(e) => {
                                  const updated = [...services];
                                  const variants = [...svc.variants];
                                  variants[vi] = { ...variant, price: parseFloat(e.target.value) || 0 };
                                  updated[i] = { ...svc, variants };
                                  setServices(updated);
                                }}
                                placeholder="Price"
                                className="rounded-l-none"
                              />
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-muted-foreground hover:text-destructive shrink-0"
                              onClick={() => {
                                if (svc.variants.length <= 1) {
                                  toast.error("At least one variant is required.");
                                  return;
                                }
                                const updated = [...services];
                                updated[i] = {
                                  ...svc,
                                  variants: svc.variants.filter((_, k) => k !== vi),
                                };
                                setServices(updated);
                              }}
                              aria-label="Remove variant"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => {
                            const updated = [...services];
                            const existing = new Set(svc.variants.map((v) => v.durationMinutes));
                            const next =
                              DURATION_BENCHMARKS.find((m) => !existing.has(m)) ??
                              DURATION_BENCHMARKS[0];
                            updated[i] = {
                              ...svc,
                              variants: [...svc.variants, { durationMinutes: next, price: 0 }],
                            };
                            setServices(updated);
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add duration variant
                        </Button>
                      </div>
                    </div>
                  ))}

                  <Button
                    variant="outline"
                    className="w-full gap-1.5"
                    onClick={() =>
                      setServices([
                        ...services,
                        { name: "", description: "", variants: [{ durationMinutes: 60, price: 0 }] },
                      ])
                    }
                  >
                    <Plus className="h-4 w-4" />
                    Add another service
                  </Button>

                  <Button onClick={handleSaveServices} disabled={updateMutation.isPending} className="gap-2 w-full">
                    <Save className="h-4 w-4" />
                    Save services & add-ons
                  </Button>
                </CardContent>
              </Card>

              {/* ── Add-ons ─────────────────────────────────────────── */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Add-ons</CardTitle>
                  <CardDescription>
                    Short add-on treatments that clients can layer onto any service at booking.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {addOns.map((ao, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        value={ao.name}
                        onChange={(e) => {
                          const updated = [...addOns];
                          updated[i] = { ...ao, name: e.target.value };
                          setAddOns(updated);
                        }}
                        placeholder="Add-on name"
                        className="flex-1"
                      />
                      <div className="flex items-center">
                        <Input
                          type="number"
                          value={ao.durationMinutes}
                          onChange={(e) => {
                            const updated = [...addOns];
                            updated[i] = { ...ao, durationMinutes: parseInt(e.target.value) || 0 };
                            setAddOns(updated);
                          }}
                          className="w-20 rounded-r-none"
                          placeholder="min"
                        />
                        <span className="inline-flex items-center h-9 px-2 border border-l-0 rounded-r-md bg-muted text-muted-foreground text-xs">
                          min
                        </span>
                      </div>
                      <div className="flex items-center">
                        <span className="inline-flex items-center h-9 px-2.5 rounded-l-md border border-r-0 bg-muted text-muted-foreground text-sm">
                          $
                        </span>
                        <Input
                          type="number"
                          value={ao.price}
                          onChange={(e) => {
                            const updated = [...addOns];
                            updated[i] = { ...ao, price: parseFloat(e.target.value) || 0 };
                            setAddOns(updated);
                          }}
                          className="w-24 rounded-l-none"
                          placeholder="Price"
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-destructive hover:text-destructive shrink-0"
                        onClick={() => setAddOns(addOns.filter((_, j) => j !== i))}
                        aria-label="Delete add-on"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}

                  <Button
                    variant="outline"
                    className="w-full gap-1.5"
                    onClick={() =>
                      setAddOns([
                        ...addOns,
                        { name: "", durationMinutes: 10, price: 0 },
                      ])
                    }
                  >
                    <Plus className="h-4 w-4" />
                    Add another add-on
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>
            {/* Packages Tab */}
            <TabsContent value="packages" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Service Packages</CardTitle>
                  <CardDescription>
                    Define prepaid session bundles that clients can buy from their portal.
                    Each purchase locks in the price and rules at the time of sale.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {packages && packages.length > 0 ? (
                    packages.map((pkg) => (
                      <div key={pkg.id} className="rounded-lg border p-4 bg-card">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex-1">
                            <Input
                              value={pkg.name}
                              onChange={(e) =>
                                updatePackage.mutate({ id: pkg.id, name: e.target.value })
                              }
                              className="font-medium border-none px-0 focus-visible:ring-0 shadow-none"
                            />
                            <Textarea
                              value={pkg.description ?? ""}
                              onChange={(e) =>
                                updatePackage.mutate({ id: pkg.id, description: e.target.value })
                              }
                              placeholder="Short description shown to clients"
                              rows={2}
                              className="text-xs mt-1"
                            />
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 text-destructive hover:text-destructive shrink-0"
                            onClick={() => removePackage.mutate({ id: pkg.id })}
                            aria-label="Delete package"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="grid sm:grid-cols-4 gap-3">
                          <div>
                            <Label className="text-xs font-medium mb-1 block">Price ($)</Label>
                            <Input
                              type="number"
                              value={pkg.price}
                              onChange={(e) =>
                                updatePackage.mutate({
                                  id: pkg.id,
                                  price: parseFloat(e.target.value) || 0,
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label className="text-xs font-medium mb-1 block">Sessions</Label>
                            <Input
                              type="number"
                              value={pkg.sessionCount}
                              onChange={(e) =>
                                updatePackage.mutate({
                                  id: pkg.id,
                                  sessionCount: parseInt(e.target.value) || 1,
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label className="text-xs font-medium mb-1 block">Expires (days)</Label>
                            <Input
                              type="number"
                              value={pkg.expiresAfterDays ?? ""}
                              placeholder="never"
                              onChange={(e) =>
                                updatePackage.mutate({
                                  id: pkg.id,
                                  expiresAfterDays: e.target.value
                                    ? parseInt(e.target.value)
                                    : null,
                                })
                              }
                            />
                          </div>
                          <div className="flex items-end">
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                              <Switch
                                checked={pkg.isActive}
                                onCheckedChange={(v) =>
                                  updatePackage.mutate({ id: pkg.id, isActive: v })
                                }
                              />
                              <span>Available for purchase</span>
                            </label>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                      No packages yet. Create one below.
                    </div>
                  )}

                  {/* New package form */}
                  <div className="rounded-lg border p-4 bg-muted/20 space-y-3">
                    <div className="text-xs uppercase tracking-wider font-medium text-muted-foreground">
                      Add new package
                    </div>
                    <Input
                      value={newPackage.name}
                      onChange={(e) => setNewPackage({ ...newPackage, name: e.target.value })}
                      placeholder="e.g. Sports Recovery Pack (5 × 90 min)"
                    />
                    <Textarea
                      value={newPackage.description}
                      onChange={(e) =>
                        setNewPackage({ ...newPackage, description: e.target.value })
                      }
                      placeholder="Description shown to clients"
                      rows={2}
                    />
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <Label className="text-xs font-medium mb-1 block">Price ($)</Label>
                        <Input
                          type="number"
                          value={newPackage.price || ""}
                          onChange={(e) =>
                            setNewPackage({
                              ...newPackage,
                              price: parseFloat(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label className="text-xs font-medium mb-1 block">Sessions</Label>
                        <Input
                          type="number"
                          value={newPackage.sessionCount}
                          onChange={(e) =>
                            setNewPackage({
                              ...newPackage,
                              sessionCount: parseInt(e.target.value) || 1,
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label className="text-xs font-medium mb-1 block">Expires (days)</Label>
                        <Input
                          type="number"
                          value={newPackage.expiresAfterDays}
                          onChange={(e) =>
                            setNewPackage({
                              ...newPackage,
                              expiresAfterDays: parseInt(e.target.value) || 180,
                            })
                          }
                        />
                      </div>
                    </div>
                    <Button
                      onClick={() => {
                        if (!newPackage.name || newPackage.sessionCount < 1) {
                          toast.error("Name and session count are required.");
                          return;
                        }
                        createPackage.mutate(
                          {
                            name: newPackage.name,
                            description: newPackage.description || undefined,
                            price: newPackage.price,
                            sessionCount: newPackage.sessionCount,
                            applicableServices: ["*"],
                            applicableVariantMinutes: null,
                            expiresAfterDays: newPackage.expiresAfterDays || null,
                            isActive: true,
                          },
                          {
                            onSuccess: () =>
                              setNewPackage({
                                name: "",
                                description: "",
                                price: 0,
                                sessionCount: 5,
                                expiresAfterDays: 180,
                              }),
                          },
                        );
                      }}
                      disabled={createPackage.isPending}
                      className="w-full gap-2"
                    >
                      <Plus className="h-4 w-4" />
                      Create package
                    </Button>
                  </div>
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
