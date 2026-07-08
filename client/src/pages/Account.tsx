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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BUSINESS_TIMEZONE } from "@shared/const";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Leaf,
  LayoutDashboard,
  LogOut,
  Package,
  PenLine,
  Phone,
  Save,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

// Appointments happen at the studio — always render Houston (Central) time.
function fmtDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  });
}

function fmtTime(d: Date | string) {
  return new Date(d).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: BUSINESS_TIMEZONE,
  });
}

const STATUS_STYLES: Record<string, string> = {
  scheduled: "bg-primary/10 text-primary",
  confirmed: "bg-primary/10 text-primary",
  completed: "bg-muted text-muted-foreground",
  cancelled: "bg-destructive/10 text-destructive",
  no_show: "bg-destructive/10 text-destructive",
};

const DEPOSIT_LABELS: Record<string, string> = {
  pending: "Deposit pending",
  paid: "Deposit paid",
  refunded: "Deposit refunded",
  failed: "Deposit failed",
};

type CustomerAppointment = {
  id: number;
  serviceType: string;
  durationMinutes: number;
  price: number | null;
  startTime: Date;
  endTime: Date;
  status: string;
  depositStatus: string;
  depositAmountCents: number | null;
};

function AppointmentCard({
  appt,
  emphasized,
  onCancel,
}: {
  appt: CustomerAppointment;
  emphasized?: boolean;
  onCancel?: () => void;
}) {
  const cancellable =
    !!onCancel && (appt.status === "scheduled" || appt.status === "confirmed");
  return (
    <div
      className={cn(
        "rounded-xl border p-4 sm:p-5 bg-card",
        emphasized && "border-primary/30 shadow-md shadow-primary/5"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-sm leading-tight">{appt.serviceType}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3 w-3" />
              {fmtDate(appt.startTime)}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {fmtTime(appt.startTime)} · {appt.durationMinutes} min
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span
            className={cn(
              "text-[11px] font-medium px-2 py-0.5 rounded-full capitalize",
              STATUS_STYLES[appt.status] ?? "bg-muted text-muted-foreground"
            )}
          >
            {appt.status.replace("_", " ")}
          </span>
          {appt.depositStatus !== "none" && DEPOSIT_LABELS[appt.depositStatus] && (
            <span className="text-[11px] text-muted-foreground">
              {DEPOSIT_LABELS[appt.depositStatus]}
              {appt.depositAmountCents != null && ` · $${(appt.depositAmountCents / 100).toFixed(2)}`}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between mt-3">
        <p className="text-xs text-muted-foreground">
          {appt.price != null ? `$${appt.price.toFixed(2)}` : ""}
        </p>
        {cancellable && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-destructive hover:text-destructive"
            onClick={onCancel}
          >
            Cancel appointment
          </Button>
        )}
      </div>
    </div>
  );
}

export default function Account() {
  const [, setLocation] = useLocation();
  const { user, loading, logout } = useAuth({ redirectOnUnauthenticated: true });

  const { data: me, isLoading: meLoading } = trpc.account.me.useQuery(undefined, {
    enabled: !!user,
  });
  const { data: appts, isLoading: apptsLoading } = trpc.account.appointments.useQuery(undefined, {
    enabled: !!user,
  });
  const { data: orders } = trpc.account.orders.useQuery(undefined, { enabled: !!user });
  const { data: myWaitlist } = trpc.account.waitlist.useQuery(undefined, { enabled: !!user });
  const { data: forms } = trpc.account.intakeForms.useQuery(undefined, { enabled: !!user });

  const leaveWaitlistMutation = trpc.account.leaveWaitlist.useMutation({
    onSuccess: () => {
      utils.account.waitlist.invalidate();
      toast.success("Removed from the waitlist");
    },
    onError: () => toast.error("Couldn't update the waitlist"),
  });
  const { data: info } = trpc.booking.info.useQuery();

  const intakeLinkMutation = trpc.account.getIntakeLink.useMutation({
    onSuccess: (res) => setLocation(res.path),
    onError: (e) => toast.error(e.message || "Couldn't open your forms"),
  });
  const pendingForms = forms?.filter((f) => !f.completed) ?? [];

  // Card on file (Stripe-hosted save; we never touch card numbers)
  const cardSetupMutation = trpc.account.getCardSetupLink.useMutation({
    onSuccess: (res) => {
      if (res.success && res.url) {
        window.location.href = res.url;
      } else {
        toast.error("Card saving isn't available yet — ask us at your next visit.");
      }
    },
    onError: (e) => toast.error(e.message || "Couldn't start card setup"),
  });
  const removeCardMutation = trpc.account.removeCard.useMutation({
    onSuccess: () => {
      utils.account.me.invalidate();
      toast.success("Card removed");
    },
    onError: () => toast.error("Couldn't remove the card"),
  });

  // Returning from the Stripe card-save page
  useEffect(() => {
    const cardResult = new URLSearchParams(window.location.search).get("card");
    if (cardResult === "saved") {
      toast.success("Card saved securely — thank you!");
      utils.account.me.invalidate();
      window.history.replaceState({}, "", "/account");
    } else if (cardResult === "cancelled") {
      window.history.replaceState({}, "", "/account");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [cancelTarget, setCancelTarget] = useState<CustomerAppointment | null>(null);
  const cancelMutation = trpc.account.cancelAppointment.useMutation({
    onSuccess: (res) => {
      utils.account.appointments.invalidate();
      setCancelTarget(null);
      if (res.refunded) {
        toast.success("Appointment cancelled — your deposit will be returned to your card.");
      } else if (res.withinFreeWindow) {
        toast.success("Appointment cancelled.");
      } else {
        toast.success("Appointment cancelled. Per our policy, the deposit is retained inside 48 hours.");
      }
    },
    onError: (e) => {
      setCancelTarget(null);
      toast.error(e.message || "Couldn't cancel — please call or text us.");
    },
  });
  const cancelTargetIsFree = cancelTarget
    ? new Date(cancelTarget.startTime).getTime() - Date.now() >= 48 * 3_600_000
    : false;

  const utils = trpc.useUtils();
  const [profile, setProfile] = useState({ name: "", phone: "", smsConsent: false });
  const [profileDirty, setProfileDirty] = useState(false);

  useEffect(() => {
    if (me?.client) {
      setProfile({
        name: me.client.name ?? "",
        phone: me.client.phone ?? "",
        smsConsent: me.client.smsConsent ?? false,
      });
      setProfileDirty(false);
    }
  }, [me?.client]);

  const updateProfileMutation = trpc.account.updateProfile.useMutation({
    onSuccess: () => {
      utils.account.me.invalidate();
      setProfileDirty(false);
      toast.success("Details saved");
    },
    onError: (e) => toast.error(e.message || "Failed to save details"),
  });

  const saveProfile = () => {
    if (!profile.name.trim()) {
      toast.error("Please enter your name");
      return;
    }
    updateProfileMutation.mutate({
      name: profile.name,
      phone: profile.phone || undefined,
      smsConsent: profile.smsConsent,
    });
  };

  const businessName = info?.businessName ?? "Yessenia's Massage Therapy";
  const firstName = (me?.client?.name ?? me?.user.name ?? "").split(" ")[0];

  if (loading || (user && meLoading)) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!user) return null; // useAuth redirects to login

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span
              className="font-semibold text-sm"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1rem" }}
            >
              {businessName}
            </span>
          </a>
          <div className="flex items-center gap-1">
            {me?.user.role === "admin" && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setLocation("/inbox")}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </Button>
            )}
            <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => logout()}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div className="mb-8">
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              Your appointments and bookings, all in one place.
            </p>
          </div>

          {/* Consent & intake forms needing signature */}
          {pendingForms.length > 0 && (
            <section className="mb-8">
              <div className="rounded-xl border border-amber-300/60 bg-amber-50/60 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <FileText className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">Forms that need your signature</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {pendingForms.map((f) => f.name).join(" · ")}
                    </p>
                    <Button
                      size="sm"
                      className="mt-3 gap-1.5"
                      onClick={() => intakeLinkMutation.mutate()}
                      disabled={intakeLinkMutation.isPending}
                    >
                      <PenLine className="h-3.5 w-3.5" />
                      {intakeLinkMutation.isPending ? "Opening…" : "Review & sign"}
                    </Button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Upcoming */}
          <section className="mb-10">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-medium text-muted-foreground">Upcoming appointments</h2>
              <Button size="sm" className="gap-1.5" onClick={() => setLocation("/book")}>
                Book a session
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>

            {apptsLoading ? (
              <Skeleton className="h-28 rounded-xl" />
            ) : appts && appts.upcoming.length > 0 ? (
              <div className="space-y-3">
                {appts.upcoming.map((a, i) => (
                  <AppointmentCard
                    key={a.id}
                    appt={a as CustomerAppointment}
                    emphasized={i === 0}
                    onCancel={() => setCancelTarget(a as CustomerAppointment)}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed p-8 text-center">
                <Sparkles className="h-6 w-6 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground mb-4">
                  {me?.client
                    ? "No upcoming appointments."
                    : "We couldn't find any bookings under this email yet."}
                </p>
                <Button variant="outline" size="sm" onClick={() => setLocation("/book")}>
                  Book your first session
                </Button>
              </div>
            )}
          </section>

          {/* History */}
          {appts && appts.past.length > 0 && (
            <section className="mb-10">
              <h2 className="text-sm font-medium text-muted-foreground mb-3">Past appointments</h2>
              <div className="space-y-3">
                {appts.past.map((a) => (
                  <AppointmentCard key={a.id} appt={a as CustomerAppointment} />
                ))}
              </div>
            </section>
          )}

          {/* Waitlist */}
          {myWaitlist && myWaitlist.length > 0 && (
            <section className="mb-10">
              <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                On the waitlist
              </h2>
              <div className="space-y-3">
                {myWaitlist.map((w) => (
                  <div key={w.id} className="rounded-xl border bg-card p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{w.serviceName}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {w.preferredDate
                          ? new Date(w.preferredDate + "T12:00:00").toLocaleDateString("en-US", {
                              weekday: "long",
                              month: "long",
                              day: "numeric",
                            })
                          : "Any date"}
                        {w.status === "notified" && " · a spot was offered — book soon!"}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-destructive hover:text-destructive shrink-0"
                      onClick={() => leaveWaitlistMutation.mutate({ id: w.id })}
                      disabled={leaveWaitlistMutation.isPending}
                    >
                      Leave
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Shop orders */}
          {orders && orders.length > 0 && (
            <section className="mb-10">
              <h2 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5" />
                Your orders
              </h2>
              <div className="space-y-3">
                {orders.map((o) => (
                  <div key={o.id} className="rounded-xl border bg-card p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {o.productName ?? "Product"} ×{o.quantity}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {new Date(o.createdAt).toLocaleDateString("en-US", {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-sm font-semibold">${(o.amountCents / 100).toFixed(2)}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground capitalize">
                        {o.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Your details */}
          {me?.client && (
            <section className="mb-10">
              <h2 className="text-sm font-medium text-muted-foreground mb-3">Your details</h2>
              <div className="rounded-xl border bg-card p-4 sm:p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="acct-name" className="text-xs">Name</Label>
                    <Input
                      id="acct-name"
                      className="mt-1.5"
                      value={profile.name}
                      onChange={(e) => { setProfile({ ...profile, name: e.target.value }); setProfileDirty(true); }}
                    />
                  </div>
                  <div>
                    <Label htmlFor="acct-phone" className="text-xs">Phone</Label>
                    <Input
                      id="acct-phone"
                      type="tel"
                      className="mt-1.5"
                      placeholder="(555) 123-4567"
                      value={profile.phone}
                      onChange={(e) => { setProfile({ ...profile, phone: e.target.value }); setProfileDirty(true); }}
                    />
                  </div>
                </div>
                <div className="flex items-start justify-between gap-4 pt-1">
                  <div>
                    <p className="text-sm font-medium">Appointment texts</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Confirmations and reminders by SMS. Turning this off stops all texts to you.
                    </p>
                  </div>
                  <Switch
                    checked={profile.smsConsent}
                    onCheckedChange={(v) => { setProfile({ ...profile, smsConsent: v }); setProfileDirty(true); }}
                  />
                </div>
                {profileDirty && (
                  <div className="flex justify-end pt-1">
                    <Button size="sm" className="gap-1.5" onClick={saveProfile} disabled={updateProfileMutation.isPending}>
                      <Save className="h-3.5 w-3.5" />
                      Save changes
                    </Button>
                  </div>
                )}

                {/* Card on file */}
                <div className="flex items-start justify-between gap-4 pt-3 border-t">
                  <div>
                    <p className="text-sm font-medium">Card on file</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {me.client.hasCardOnFile
                        ? `${(me.client.cardBrand ?? "Card").replace(/^\w/, (c) => c.toUpperCase())} •••• ${me.client.cardLast4 ?? "????"} — stored securely by Stripe.`
                        : "Save a card for faster checkout. Stored securely by Stripe — we never see the number."}
                    </p>
                  </div>
                  {me.client.hasCardOnFile ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-destructive hover:text-destructive shrink-0"
                      onClick={() => removeCardMutation.mutate()}
                      disabled={removeCardMutation.isPending}
                    >
                      Remove
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs shrink-0"
                      onClick={() => cardSetupMutation.mutate()}
                      disabled={cardSetupMutation.isPending}
                    >
                      {cardSetupMutation.isPending ? "Opening…" : "Save a card"}
                    </Button>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* All forms signed */}
          {forms && forms.length > 0 && pendingForms.length === 0 && (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mb-3">
              <CheckCircle2 className="h-3 w-3 text-primary" />
              All intake &amp; consent forms are signed and on file.
            </p>
          )}

          {/* Reschedule / cancel note */}
          {info?.phone && (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Phone className="h-3 w-3" />
              Need to reschedule or cancel? Call or text us at {info.phone}.
            </p>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} {businessName}</p>
          <p className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Powered by Yessenia AI
          </p>
        </div>
      </footer>

      {/* Cancel confirmation */}
      <AlertDialog open={!!cancelTarget} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this appointment?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelTarget && (
                <>
                  {cancelTarget.serviceType} on {fmtDate(cancelTarget.startTime)} at{" "}
                  {fmtTime(cancelTarget.startTime)}.{" "}
                  {cancelTargetIsFree
                    ? cancelTarget.depositStatus === "paid"
                      ? "You're outside the 48-hour window, so your deposit will be refunded to your card."
                      : "You're outside the 48-hour window — no charge for cancelling."
                    : "This is less than 48 hours before your appointment — per our policy, the deposit is retained."}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelMutation.isPending}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={cancelMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (cancelTarget) cancelMutation.mutate({ appointmentId: cancelTarget.id });
              }}
            >
              {cancelMutation.isPending ? "Cancelling…" : "Yes, cancel"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
