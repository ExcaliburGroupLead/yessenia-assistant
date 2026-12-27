import { cancellationDeadline, CANCELLATION_NOTICE_HOURS, hasCancellationNotice } from "@shared/cancellation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PublicFooter } from "@/components/PublicShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { createRescheduleRequests } from "@/lib/rescheduleRequests";
import { cn } from "@/lib/utils";
import { BUSINESS_TIMEZONE } from "@shared/const";
import { packageRedemptionIssue } from "@shared/packageEligibility";
import { businessCalendarDaysUntil, businessWallInput } from "@shared/businessTime";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

// ─── Formatting helpers ──────────────────────────────────────────────────────
function fmtDate(d: Date | string, opts?: Intl.DateTimeFormatOptions) {
  return new Date(d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: BUSINESS_TIMEZONE,
    ...opts,
  });
}
function fmtShortDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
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
function daysUntil(d: Date | string) {
  return businessCalendarDaysUntil(d);
}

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
  homework?: string | null;
};

/** Thin progress bar in the design's style. */
function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-1 rounded-full bg-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-white/85" style={{ width: `${pct}%` }} />
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────
export default function Account() {
  const [, setLocation] = useLocation();
  const { user, loading, logout } = useAuth();

  const { data: me, isLoading: meLoading, error: meError, refetch: reloadMe } = trpc.account.me.useQuery(undefined, {
    enabled: !!user,
  });
  const { data: appts, isLoading: apptsLoading, error: apptsError, refetch: reloadAppointments } = trpc.account.appointments.useQuery(undefined, {
    enabled: !!user,
  });
  const { data: forms, isSuccess: formsLoaded, error: formsError,
    isFetching: formsFetching, refetch: reloadForms } = trpc.account.intakeForms.useQuery(undefined, { enabled: !!user });
  const { data: myWaitlist } = trpc.account.waitlist.useQuery(undefined, { enabled: !!user });
  const { data: orders } = trpc.account.orders.useQuery(undefined, { enabled: !!user });
  const { data: pkgData, isSuccess: packagesLoaded, error: packagesError,
    isFetching: packagesFetching, refetch: reloadPackages } = trpc.account.packages.useQuery(undefined, { enabled: !!user });
  const { data: balance, isLoading: balanceLoading, error: balanceError, refetch: reloadBalance } = trpc.account.balance.useQuery(undefined, { enabled: !!user });
  const { data: referral } = trpc.account.referralInfo.useQuery(undefined, { enabled: !!user });

  const utils = trpc.useUtils();

  // Redirect signed-out visitors to login
  useEffect(() => {
    if (!loading && !user) setLocation("/login");
  }, [loading, user, setLocation]);

  // ── Profile editing ─────────────────────────────────────────────
  const [profile, setProfile] = useState({ name: "", phone: "", smsConsent: false, marketingTexts: false });
  const [profileDirty, setProfileDirty] = useState(false);
  useEffect(() => {
    if (me?.client) {
      setProfile({
        name: me.client.name ?? "",
        phone: me.client.phone ?? "",
        smsConsent: me.client.smsConsent ?? false,
        marketingTexts: me.client.marketingTexts ?? false,
      });
      setProfileDirty(false);
    }
  }, [me?.client]);

  const updateProfileMutation = trpc.account.updateProfile.useMutation({
    onSuccess: () => {
      utils.account.me.invalidate();
      setProfileDirty(false);
      toast.success("Profile updated");
    },
    onError: (e) => toast.error(e.message || "Couldn't save your changes"),
  });
  const saveProfile = () =>
    updateProfileMutation.mutate({
      name: profile.name.trim() || undefined,
      phone: profile.phone.trim() || undefined,
      smsConsent: profile.smsConsent !== me?.client?.smsConsent ? profile.smsConsent : undefined,
      enableSmsChannel: me?.client?.emailOnly && profile.smsConsent ? true : undefined,
      marketingTexts: profile.marketingTexts !== me?.client?.marketingTexts ||
        profile.phone.trim() !== (me?.client?.phone ?? "") ? profile.marketingTexts : undefined,
    });

  // ── Cancel ──────────────────────────────────────────────────────
  const [cancelTarget, setCancelTarget] = useState<CustomerAppointment | null>(null);
  const [cancelFeedback, setCancelFeedback] = useState<{ message: string; needsReview: boolean } | null>(null);
  const cancelMutation = trpc.account.cancelAppointment.useMutation({
    onSuccess: (res) => {
      utils.account.appointments.invalidate();
      utils.account.packages.invalidate();
      setCancelTarget(null);
      const needsReview = res.refundNeedsReview || Boolean(res.refundError);
      const message = res.refunded
        ? "Appointment cancelled. Your card refund request was accepted; your bank may take time to post it."
        : needsReview
          ? "Appointment cancelled. An automatic refund has not been confirmed. Please contact the practice to review your payment."
          : "Appointment cancelled.";
      setCancelFeedback({ message, needsReview });
      toast.success(message);
    },
    onError: (e) => toast.error(e.message || "Couldn't cancel — please email us through the contact page."),
  });
  // Refresh an open dialog when the notice period elapses. The server
  // makes the final decision when it records the cancellation.
  const [, refreshCutoff] = useState(0);
  useEffect(() => {
    if (!cancelTarget) return;
    const delay = cancellationDeadline(new Date(cancelTarget.startTime)) - Date.now() + 1;
    if (delay <= 0 || delay > 2_147_483_647) return;
    const timer = window.setTimeout(() => refreshCutoff(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [cancelTarget]);
  const cancelTargetIsFree = cancelTarget && hasCancellationNotice(new Date(cancelTarget.startTime));

  const [rescheduleRequests] = useState(createRescheduleRequests);

  // ── Reschedule ──────────────────────────────────────────────────
  const [rescheduleTarget, setRescheduleTarget] = useState<CustomerAppointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState<string | null>(null);
  const { data: rescheduleSlots, isFetching: rescheduleSlotsFetching, isSuccess: rescheduleSlotsReady, error: rescheduleSlotsError } =
    trpc.account.rescheduleAvailability.useQuery(
      { date: rescheduleDate, appointmentId: rescheduleTarget?.id ?? 0 },
      { enabled: !!rescheduleDate && !!rescheduleTarget }
    );
  // One list drives both the empty state and confirmation eligibility. Compare
  // instants so an offset representation cannot offer the current appointment.
  const alternativeRescheduleSlots = useMemo(() =>
    (rescheduleSlots?.slots ?? []).filter(slot =>
      new Date(slot.time).getTime() !== new Date(rescheduleTarget?.startTime ?? 0).getTime()),
    [rescheduleSlots, rescheduleTarget?.startTime]);
  const selectedRescheduleChoice = alternativeRescheduleSlots.find(slot =>
    rescheduleSlot !== null && new Date(slot.time).getTime() === new Date(rescheduleSlot).getTime());
  const rescheduleAvailabilityVerified = !!rescheduleTarget && !!rescheduleDate &&
    rescheduleSlotsReady && !rescheduleSlotsFetching && !rescheduleSlotsError;
  useEffect(() => {
    // Keep a valid choice through refresh, but discard a removed choice once the
    // refreshed list is authoritative. Fetch/error states never allow submission.
    if (rescheduleAvailabilityVerified && rescheduleSlot && !selectedRescheduleChoice) {
      setRescheduleSlot(null);
    }
  }, [rescheduleAvailabilityVerified, rescheduleSlot, selectedRescheduleChoice]);
  const rescheduleMutation = trpc.account.reschedule.useMutation({
    onSuccess: (_result, input) => {
      rescheduleRequests.complete(input.appointmentId, input.expectedStartTime, input.startTime);
      utils.account.appointments.invalidate();
      setRescheduleTarget(null);
      setRescheduleDate("");
      setRescheduleSlot(null);
      toast.success("Appointment moved — see you then!");
    },
    onError: (e) => toast.error(e.message || "Couldn't reschedule — please email us through the contact page."),
  });

  const canConfirmReschedule = rescheduleAvailabilityVerified && !!selectedRescheduleChoice && !rescheduleMutation.isPending;

  // ── Pay invoice ─────────────────────────────────────────────────
  const payInvoiceMutation = trpc.account.payInvoice.useMutation({
    onSuccess: (res) => {
      if (res.success && res.url) window.location.href = res.url;
      else toast.info("Online payment isn't set up yet — we'll take it at your next visit.");
    },
    onError: (e) => toast.error(e.message || "Couldn't start the payment."),
  });

  // ── Forms ───────────────────────────────────────────────────────
  const intakeLinkMutation = trpc.account.getIntakeLink.useMutation({
    onSuccess: (res) => setLocation(res.path),
    onError: () => toast.error("Couldn't open your forms. Please try again."),
  });

  // ── Cards / waitlist / misc ─────────────────────────────────────
  const cardSetupMutation = trpc.account.getCardSetupLink.useMutation({
    onSuccess: (res) => {
      if (res.success && res.url) window.location.href = res.url;
      else toast.info("Card saving isn't available yet.");
    },
  });
  const removeCardMutation = trpc.account.removeCard.useMutation({
    onSuccess: () => {
      utils.account.me.invalidate();
      toast.success("Card removed");
    },
  });
  const leaveWaitlistMutation = trpc.account.leaveWaitlist.useMutation({
    onSuccess: () => utils.account.waitlist.invalidate(),
  });

  // ── Derived ─────────────────────────────────────────────────────
  const firstName = (me?.client?.name ?? me?.user.name ?? "").split(" ")[0];
  const upcoming = [...((appts?.upcoming ?? []) as CustomerAppointment[])]
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime() || a.id - b.id);
  const past = (appts?.past ?? []) as CustomerAppointment[];
  const nextSession = upcoming[0];
  const laterSessions = upcoming.slice(1);

  // Full-year totals come from the server, never the capped recent history.
  const annualSummary = apptsError ? undefined : appts?.annualSummary;

  const activePackage = pkgData?.packages.find((p) => packageRedemptionIssue(p) === null);

  // Most recent session instructions — surfaced up top so they aren't missed.
  const latestHomework = useMemo(() => {
    return (
      [...upcoming, ...past]
        .filter((a) => a.homework?.trim() && a.status !== "cancelled")
        .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())[0] ?? null
    );
  }, [upcoming, past]);

  if (loading || (user && meLoading)) {
    return (
      <div className="min-h-screen">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 space-y-6">
          <Skeleton className="h-10 w-72 bg-white/[0.06]" />
          <Skeleton className="h-40 rounded-2xl bg-white/[0.06]" />
          <Skeleton className="h-40 rounded-2xl bg-white/[0.06]" />
        </div>
      </div>
    );
  }
  if (!user) return null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Nav */}
      <header className="frost border-b border-border sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <a href="/" className="text-[17px] font-medium tracking-[0.01em] text-white">
            Yessie's Bodywork
          </a>
          <nav className="flex items-center gap-3 sm:gap-6">
            <a href="/shop" className="text-sm text-white/80 hover:text-white transition-colors hidden sm:block">
              Shop
            </a>
            <a href="/book" className="text-sm text-white/80 hover:text-white transition-colors hidden sm:block">
              Book a Session
            </a>
            <span className="h-8 w-8 rounded-full bg-white/10 border border-border flex items-center justify-center text-xs text-white">
              {(firstName || "Y").charAt(0).toUpperCase()}
            </span>
            <button
              onClick={() => logout()}
              className="text-sm text-white/60 hover:text-white transition-colors"
            >
              Sign Out
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-14 w-full">
          {cancelFeedback && <div role="status" className="mb-6 rounded-xl border border-primary p-4 text-white/90">
            <p>{cancelFeedback.message}</p>
            {cancelFeedback.needsReview && <a href="/contact" className="underline">Contact the practice about this payment</a>}
          </div>}
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-10">
            <div>
              <p className="eyebrow mb-3">Your account</p>
              <h1 className="text-3xl sm:text-[40px] font-medium text-white leading-tight">
                Welcome back{firstName ? `, ${firstName}` : ""}.
              </h1>
              <p className="microlabel mt-3 flex flex-wrap gap-x-5 gap-y-1">
                {apptsLoading ? <span>Loading annual summary…</span> : annualSummary ? <>
                  <span>{annualSummary.completedVisits} {annualSummary.completedVisits === 1 ? "visit" : "visits"} marked complete in {annualSummary.year}</span>
                  {annualSummary.scheduledMinutes > 0 && <span>{new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(annualSummary.scheduledMinutes / 60)} scheduled hours for those visits</span>}
                </> : <span>Annual summary unavailable.</span>}
              </p>
            </div>
            <Button asChild>
              <a href="/book">Book a Session</a>
            </Button>
          </div>

          {/* Row 1: next session + balance */}
          <div className="grid gap-5 lg:grid-cols-3 mb-5">
            <div className="lg:col-span-2 rounded-2xl border border-border bg-card backdrop-blur-xl p-6">
              <div className="flex items-start justify-between gap-3 mb-4">
                <p className="microlabel">Next session</p>
                {nextSession && daysUntil(nextSession.startTime) <= 14 && (
                  <Badge variant="amber">
                    {daysUntil(nextSession.startTime) <= 0
                      ? "Today"
                      : daysUntil(nextSession.startTime) === 1
                        ? "Tomorrow"
                        : `In ${daysUntil(nextSession.startTime)} days`}
                  </Badge>
                )}
              </div>
              {apptsLoading ? (
                <Skeleton className="h-24 bg-white/[0.06]" />
              ) : apptsError ? (
                <div role="alert" className="text-sm text-white/70">
                  <p>We couldn't load your appointments. Please retry before booking again.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => void reloadAppointments()}>Retry appointments</Button>
                </div>
              ) : nextSession ? (
                <>
                  <section aria-label={`Appointment: ${nextSession.serviceType} — ${fmtDate(nextSession.startTime, { year: "numeric" })} · ${fmtTime(nextSession.startTime)}`}>
                    <h2 className="text-xl font-medium text-white">{nextSession.serviceType}</h2>
                    <p className="text-sm text-white/70 mt-2">Appointment status: <span className="capitalize">{nextSession.status.replaceAll("_", " ")}</span></p>
                    <p className="text-sm text-white/60 mt-1">{nextSession.depositStatus === "paid" ? "Payment recorded or covered by your package." : nextSession.depositStatus === "refunded" ? "Payment refunded." : nextSession.depositStatus === "pending" ? "Online payment is pending." : "No payment recorded for this visit. Follow your booking payment instructions."}</p>
                    <p className="text-sm text-white/70 mt-1.5">
                      {fmtDate(nextSession.startTime)} · {fmtTime(nextSession.startTime)}
                    </p>
                    <p className="text-[13px] text-muted-foreground mt-0.5">The Studio — Houston, TX</p>
                    <div className="flex items-center gap-4 mt-5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRescheduleTarget(nextSession)}
                      >
                        Reschedule
                      </Button>
                      <button
                        onClick={() => setCancelTarget(nextSession)}
                        className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-white transition-colors"
                      >
                        Cancel Session
                      </button>
                    </div>
                  </section>
                  {laterSessions.length > 0 && (
                    <div className="border-t border-border mt-5 pt-4 space-y-5">
                      <p className="microlabel">Other upcoming visits</p>
                      {laterSessions.map((appointment) => (
                        <section key={appointment.id}
                          aria-label={`Appointment: ${appointment.serviceType} — ${fmtDate(appointment.startTime, { year: "numeric" })} · ${fmtTime(appointment.startTime)}`}>
                          <h3 className="text-base font-medium text-white">{appointment.serviceType}</h3>
                          <p className="text-sm text-white/70 mt-1.5">
                            {fmtDate(appointment.startTime)} · {fmtTime(appointment.startTime)}
                          </p>
                          <div className="flex flex-wrap items-center gap-4 mt-3">
                            <Button variant="outline" size="sm" onClick={() => setRescheduleTarget(appointment)}>
                              Reschedule
                            </Button>
                            <button onClick={() => setCancelTarget(appointment)}
                              className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-white transition-colors">
                              Cancel Session
                            </button>
                          </div>
                        </section>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="py-4">
                  <p className="text-sm text-muted-foreground mb-4">
                    {me?.client
                      ? "No upcoming appointments."
                      : "We couldn't find any bookings under this email yet."}
                  </p>
                  <Button variant="outline" size="sm" asChild>
                    <a href="/book">Book your first session</a>
                  </Button>
                </div>
              )}
            </div>

            {/* Balance */}
            <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col">
              <p className="microlabel mb-4">Invoice balance</p>
              {balanceLoading ? <Skeleton className="h-24 bg-white/[0.06]" /> : balanceError ? (
                <div role="alert" className="text-sm text-white/70">
                  <p>We couldn't load your invoice balance.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => void reloadBalance()}>Retry invoice balance</Button>
                </div>
              ) : balance ? (
                <>
                  <p className="text-[28px] font-medium text-white">${balance.total.toFixed(2)}</p>
                  <p className="text-[13px] text-muted-foreground mt-1 flex-1">
                    Invoice {balance.invoiceNumber}
                    {balance.description ? ` · ${balance.description}` : ""}
                    {balance.daysOut > 0 ? ` · ${balance.daysOut} days out` : ""}
                  </p>
                  <Button
                    className="w-full mt-5"
                    onClick={() => payInvoiceMutation.mutate({ invoiceId: balance.invoiceId })}
                    disabled={payInvoiceMutation.isPending}
                  >
                    {payInvoiceMutation.isPending ? "Opening…" : "Pay Now"}
                  </Button>
                </>
              ) : (
                <div className="flex-1 flex flex-col">
                  <p className="text-[28px] font-medium text-white">$0.00</p>
                  <p className="text-[13px] text-muted-foreground mt-1">No unpaid invoices. Session payment may still be due at your visit.</p>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: package · membership · referrals */}
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 mb-5">
            {/* Package */}
            <section aria-label="Packages and membership" className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col">
              <p className="microlabel mb-4">Package</p>
              {packagesError ? (
                <div role="alert" className="text-sm text-white/70">
                  <p>We couldn't load your packages and membership. Previously shown credits are hidden until this lookup succeeds.</p>
                  <Button variant="outline" size="sm" className="mt-3" disabled={packagesFetching}
                    onClick={() => void reloadPackages()}>
                    {packagesFetching ? "Retrying…" : "Retry packages and membership"}
                  </Button>
                </div>
              ) : !packagesLoaded || !pkgData ? (
                <p role="status" className="text-sm text-white/70">Loading packages and membership…</p>
              ) : activePackage ? (
                <>
                  <h3 className="text-[15.5px] font-medium text-white">{activePackage.name}</h3>
                  <p className="text-xs text-white/60">Purchase #{activePackage.id}</p>
                  <div className="mt-3">
                    <ProgressBar value={activePackage.sessionsUsed} max={activePackage.sessionsTotal} />
                  </div>
                  <p className="text-[12.5px] text-muted-foreground mt-2 flex-1">
                    {activePackage.sessionsUsed} of {activePackage.sessionsTotal} used ·{" "}
                    {activePackage.sessionsTotal - activePackage.sessionsUsed} remaining
                    {activePackage.expiresAt &&
                      ` · Expires ${fmtShortDate(activePackage.expiresAt).replace(/, \d{4}$/, "")}`}
                  </p>
                  <Button variant="outline" size="sm" className="w-full mt-4" asChild>
                    <a href={`/book?pkg=${activePackage.id}`}>Use a Session</a>
                  </Button>
                  {pkgData.packages.filter(p => p.id !== activePackage.id && packageRedemptionIssue(p) === null).map(p => (
                    <div className="border-t border-border mt-4 pt-4" key={p.id}>
                      <h3 className="text-sm font-medium text-white">{p.name}</h3>
                      <p className="text-xs text-white/60">Purchase #{p.id}</p>
                      <p className="text-sm text-white/65 mt-1">
                        {p.sessionsUsed} of {p.sessionsTotal} used · {p.sessionsTotal - p.sessionsUsed} remaining
                        {p.expiresAt && ` · Expires ${fmtShortDate(p.expiresAt)}`}
                      </p>
                      <Button variant="outline" size="sm" asChild className="mt-3 w-full">
                        <a href={`/book?pkg=${p.id}`} aria-label={`Book with ${p.name} #${p.id}`}>Book with this package</a>
                      </Button>
                    </div>
                  ))}
                </>
              ) : pkgData.packages.length === 0 && !pkgData.membership ? (
                <>
                  <p className="text-sm text-muted-foreground flex-1">
                    Compare multi-session packages. Your remaining credits will appear here.
                  </p>
                  <Button variant="outline" size="sm" className="w-full mt-4" asChild>
                    <a href="/packages">Browse Packages</a>
                  </Button>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No package is currently available to use.</p>
              )}
              {packagesLoaded && !packagesError && pkgData?.packages.filter(p => p.sessionsTotal > 0 && p.sessionsUsed === p.sessionsTotal).map(p => (
                <p key={p.id} className="text-sm text-muted-foreground mt-3">{p.name} · Purchase #{p.id} · 0 of {p.sessionsTotal} remaining</p>
              ))}
            </section>

            {/* Membership */}
            {packagesLoaded && !packagesError && pkgData?.membership && (
              <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <p className="microlabel">Membership</p>
                  <Badge variant="olive">Active</Badge>
                </div>
                <h3 className="text-[15.5px] font-medium text-white">{pkgData.membership.name}</h3>
                <p className="text-[12.5px] text-muted-foreground mt-2 flex-1">
                  {pkgData.membership.sessionsTotal - pkgData.membership.sessionsUsed} session credit
                  {pkgData.membership.sessionsTotal - pkgData.membership.sessionsUsed === 1 ? "" : "s"}{" "}
                  available
                </p>
              </div>
            )}

            {/* Referrals */}
            {referral && (
              <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col">
                <p className="microlabel mb-4">Referrals</p>
                <h3 className="text-[15.5px] font-medium text-white">
                  {referral.credited >= referral.target
                    ? "Free session earned!"
                    : `${referral.credited} of ${referral.target}${referral.credited === referral.target - 1 ? " — almost there" : ""}`}
                </h3>
                <div className="mt-3">
                  <ProgressBar value={referral.credited} max={referral.target} />
                </div>
                <p className="text-[12.5px] text-muted-foreground mt-2 flex-1">
                  {referral.credited >= referral.target
                    ? "Mention it at your next visit — the 60-min session is on us."
                    : `${referral.target - referral.credited} more booked referral${referral.target - referral.credited === 1 ? "" : "s"} earns a free 60-min session.`}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full mt-4"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(`${window.location.origin}${referral.path}`)
                      .then(() => toast.success("Referral link copied — share away!"))
                      .catch(() => toast.info(`Your link: ${window.location.origin}${referral.path}`));
                  }}
                >
                  Share Your Link
                </Button>
              </div>
            )}
          </div>

          {/* Forms & waivers */}
            <section aria-label="Forms and waivers" className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 mb-10">
              <p className="microlabel mb-5">Forms &amp; Waivers</p>
              {formsError ? (
                <div role="alert" className="text-sm text-white/70">
                  <p>We couldn't load your forms and waivers. Previously shown completion status is hidden until this lookup succeeds.</p>
                  <Button variant="outline" size="sm" className="mt-3" disabled={formsFetching}
                    onClick={() => void reloadForms()}>
                    {formsFetching ? "Retrying…" : "Retry forms and waivers"}
                  </Button>
                </div>
              ) : !formsLoaded || !forms ? (
                <p role="status" className="text-sm text-white/70">Loading forms and waivers…</p>
              ) : forms.length === 0 ? (
                <p className="text-sm text-white/70">No forms or waivers are currently listed.</p>
              ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {forms.map((form) => (
                  <div
                    key={`${form.templateId}:${form.appointmentId ?? "client"}`}
                    className="rounded-xl border border-border bg-secondary p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[15px] font-medium text-white">{form.name}</h3>
                      {form.completed ? (
                        <Badge variant="olive">Completed</Badge>
                      ) : (
                        <Badge variant="amber">Needs completion</Badge>
                      )}
                    </div>
                    <p className="text-[13px] text-white/65 mt-2">
                      {form.appointmentStartTime ? `For ${fmtDate(form.appointmentStartTime, { weekday: "short" })} at ${fmtTime(form.appointmentStartTime)}` : "Once per client"}
                    </p>
                    <p className="text-[13px] text-muted-foreground mt-2">
                      {form.completed
                        ? "Completed and on file."
                        : form.unavailable ? "Your saved check-in requires a full intake, but the form is unavailable. Contact the practice before this visit." : "Open your forms list to complete what is needed before your visit."}
                    </p>
                    <div className="flex items-center gap-4 mt-3">
                      {form.unavailable && <a href="/contact" className="text-[13px] text-white underline">Contact the practice</a>}
                      {!form.completed && !form.unavailable && (
                        <button
                          onClick={() => intakeLinkMutation.mutate(form.appointmentId ? { appointmentId: form.appointmentId } : undefined)}
                          disabled={intakeLinkMutation.isPending}
                          className="text-[13px] text-white underline underline-offset-4 hover:text-white/80"
                        >
                          {intakeLinkMutation.isPending ? "Opening…" : form.appointmentId ? "Complete visit forms" : "Open forms to sign"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              )}
            </section>

          {/* Waitlist entries */}
          {myWaitlist && myWaitlist.length > 0 && (
            <div className="mb-10">
              <p className="microlabel mb-4">On the waitlist</p>
              <div className="space-y-3">
                {myWaitlist.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-2xl border border-border bg-card backdrop-blur-xl p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{w.serviceName}</p>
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
                    <button
                      onClick={() => leaveWaitlistMutation.mutate({ id: w.id })}
                      disabled={leaveWaitlistMutation.isPending}
                      className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-white shrink-0"
                    >
                      Leave
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {meError ? (
            <div role="alert" className="mb-8 text-white/75">Couldn't load your profile or shared notes.{" "}
              <button className="underline" onClick={() => void reloadMe()}>Retry profile</button>
            </div>
          ) : me && !me.client ? (
            <p className="mb-8 text-white/75">No client profile linked. Sign in with your booking email or{" "}
              <a className="underline" href="/contact">contact the practice</a> for help.</p>
          ) : me?.client && (
            <section aria-label="Notes shared with you" className="mb-12">
              <h2 className="text-xl font-medium text-white mb-3">Notes shared with you</h2>
              {me.sharedNotes?.length ? me.sharedNotes.map(note => (
                <article key={note.id} className="py-4 border-t border-border">
                  <p className="text-sm text-white/60">{fmtShortDate(note.createdAt)}</p>
                  <p className="mt-2 text-white/90 whitespace-pre-wrap break-words">{note.note}</p>
                </article>
              )) : <p className="text-sm text-white/60">No shared notes yet.</p>}
            </section>
          )}

          {/* Homework from the latest session */}
          {latestHomework && (
            <div className="mb-12">
              <h2 className="text-xl font-medium text-white mb-2">Your Homework</h2>
              <div className="rounded-2xl border border-primary/25 bg-primary/[0.06] p-6 max-w-2xl">
                <p className="microlabel mb-2.5">
                  From your {fmtShortDate(latestHomework.startTime)}{" "}
                  {latestHomework.serviceType.split(" — ")[0]} session
                </p>
                <p className="text-[14.5px] text-white/85 whitespace-pre-wrap leading-relaxed">
                  {latestHomework.homework}
                </p>
              </div>
            </div>
          )}

          {/* Past visits */}
          <div className="mb-12">
            <div className="flex items-baseline gap-3 mb-2">
              <h2 className="text-xl font-medium text-white">Past Visits</h2>
              {past.length > 0 && <span className="text-[13px] text-muted-foreground">{past.length} shown</span>}
            </div>
            {apptsLoading ? <p>Loading visit history…</p> : apptsError ?
              <p>Visit history unavailable. <button className="underline" onClick={() => void reloadAppointments()}>Retry visit history</button></p>
              : past.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 border-t border-border">
                Your visit history will appear here after your first session.
              </p>
            ) : (
              <div className="border-t border-border">
                {past.map((a) => (
                  <div key={a.id} className="py-4 border-b border-border">
                    <div className="flex items-center gap-4">
                      <p className="text-[13px] text-muted-foreground w-28 shrink-0">{fmtShortDate(a.startTime)}</p>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14.5px] font-medium text-white truncate">{a.serviceType}</p>
                        <p className="text-[12.5px] text-muted-foreground mt-0.5 capitalize">{a.status.replace("_", " ")}</p>
                      </div>
                      {a.price != null && (
                        <p className="text-sm text-white/85 shrink-0">${a.price}</p>
                      )}
                      <Button variant="outline" size="sm" className="shrink-0" asChild>
                        <a href="/book">Rebook</a>
                      </Button>
                    </div>
                    {a.homework?.trim() && a.id !== latestHomework?.id && (
                      <div className="mt-3 rounded-xl border border-border bg-card p-3.5">
                        <p className="microlabel mb-1.5">Homework from this visit</p>
                        <p className="text-[13.5px] text-white/70 whitespace-pre-wrap leading-relaxed">
                          {a.homework}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Orders */}
          {orders && orders.length > 0 && (
            <div className="mb-12">
              <h2 className="text-xl font-medium text-white mb-2">Your Orders</h2>
              <div className="border-t border-border">
                {orders.map((o) => (
                  <div key={o.id} className="flex items-center gap-4 py-4 border-b border-border">
                    <p className="text-[13px] text-muted-foreground w-28 shrink-0">{fmtShortDate(o.createdAt)}</p>
                    <p className="flex-1 text-[14.5px] font-medium text-white truncate">
                      {o.productName ?? "Product"} ×{o.quantity}
                    </p>
                    <Badge variant="secondary" className="capitalize shrink-0">{o.status}</Badge>
                    <p className="text-sm text-white/85 shrink-0">${(o.amountCents / 100).toFixed(2)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Account settings */}
          {!meError && me?.client && (
            <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 max-w-2xl">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
                <p className="microlabel">Your details</p>
                <a className="text-sm underline underline-offset-4" href="/privacy#account-requests">
                  Privacy and deletion requests
                </a>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="acct-name" className="text-xs text-white/70">Name</Label>
                  <Input
                    id="acct-name"
                    className="mt-1.5"
                    value={profile.name}
                    onChange={(e) => { setProfile({ ...profile, name: e.target.value }); setProfileDirty(true); }}
                  />
                </div>
                <div>
                  <Label htmlFor="acct-phone" className="text-xs text-white/70">Phone</Label>
                  <Input
                    id="acct-phone"
                    type="tel"
                    className="mt-1.5"
                    placeholder="(713) 555-0184"
                    value={profile.phone}
                    onChange={(e) => { setProfile({ ...profile, phone: e.target.value, marketingTexts: false }); setProfileDirty(true); }}
                  />
                </div>
              </div>
              <div className="flex items-start justify-between gap-4 mt-5">
                <div>
                  <p className="text-sm font-medium text-white">Appointment texts</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Confirmations and reminders by SMS. Turning this off also opts you out of marketing texts.{" "}
                    {me.client.emailOnly && "Turning this on adds SMS to your email contact preference."}
                  </p>
                </div>
                <Switch
                  aria-label="Appointment texts"
                  checked={profile.smsConsent}
                  onCheckedChange={(v) => { setProfile({ ...profile, smsConsent: v, marketingTexts: v && profile.marketingTexts }); setProfileDirty(true); }}
                />
              </div>
              <div className="flex items-start justify-between gap-4 mt-5">
                <div>
                  <p className="text-sm font-medium text-white">Marketing texts</p>
                  <p className="text-xs text-white/60 mt-0.5">
                    I agree to receive optional promotional texts from the practice at the number above.
                    Consent is optional for booking. Frequency varies. Message and data rates may apply. Reply STOP to opt out.{" "}
                    {!me.client.marketingAvailable ? "Contact the practice to check your text preferences." :
                      !profile.smsConsent ? "Turn on appointment texts first." : ""}
                  </p>
                </div>
                <Switch aria-label="Marketing texts" checked={profile.marketingTexts}
                  disabled={!profile.marketingTexts && (!me.client.marketingAvailable || !profile.smsConsent || !profile.phone.trim())}
                  onCheckedChange={v => { setProfile({ ...profile, marketingTexts: v }); setProfileDirty(true); }} />
              </div>
              {profileDirty && (
                <div className="flex justify-end mt-4">
                  <Button size="sm" onClick={saveProfile} disabled={updateProfileMutation.isPending}>
                    Save changes
                  </Button>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 mt-5 pt-5 border-t border-border">
                <div>
                  <p className="text-sm font-medium text-white">Card on file</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {me.client.hasCardOnFile
                      ? `${(me.client.cardBrand ?? "Card").replace(/^\w/, (c) => c.toUpperCase())} •••• ${me.client.cardLast4 ?? "????"} — stored securely by Stripe.`
                      : "Save a card for faster checkout. Stored securely by Stripe — we never see the number."}
                  </p>
                </div>
                {me.client.hasCardOnFile ? (
                  <button
                    onClick={() => removeCardMutation.mutate()}
                    disabled={removeCardMutation.isPending}
                    className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-white shrink-0"
                  >
                    Remove
                  </button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => cardSetupMutation.mutate()}
                    disabled={cardSetupMutation.isPending}
                  >
                    {cardSetupMutation.isPending ? "Opening…" : "Save a card"}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      <PublicFooter
        right={
          <>
            <span>Free cancellation up to 24h before</span>
            <span>Houston, TX</span>
          </>
        }
      />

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
                  {cancelTarget.depositStatus === "paid" && (cancelTarget.depositAmountCents ?? 0) > 0
                    ? cancelTargetIsFree
                      ? `If you cancel at least ${CANCELLATION_NOTICE_HOURS} hours before your visit, we’ll attempt an automatic refund of your paid card deposit. Check the result after cancelling.`
                      : `Your visit is less than ${CANCELLATION_NOTICE_HOURS} hours away. An automatic refund is not available for your paid card deposit.`
                    : "No paid card deposit amount is recorded for this appointment. Check the cancellation result for any payment follow-up."}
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

      {/* Reschedule dialog */}
      <Dialog
        open={!!rescheduleTarget}
        onOpenChange={(open) => {
          if (!open) {
            setRescheduleTarget(null);
            setRescheduleDate("");
            setRescheduleSlot(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reschedule your session</DialogTitle>
            <DialogDescription>
              {rescheduleTarget && (
                <>
                  {rescheduleTarget.serviceType} — currently{" "}
                  {fmtDate(rescheduleTarget.startTime, { weekday: "short" })} at{" "}
                  {fmtTime(rescheduleTarget.startTime)}. Pick a new day and time.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div>
              <Label htmlFor="resched-date" className="text-xs text-white/70">New date</Label>
              <Input
                id="resched-date"
                type="date"
                className="mt-1.5"
                min={businessWallInput(new Date()).date}
                value={rescheduleDate}
                onChange={(e) => {
                  setRescheduleDate(e.target.value);
                  setRescheduleSlot(null);
                }}
              />
            </div>
            {rescheduleDate && (
              <div>
                <Label className="text-xs text-white/70 mb-2 block">Available times</Label>
                {rescheduleSlotsFetching ? (
                  <Skeleton className="h-20 bg-white/[0.06]" />
                ) : rescheduleSlotsError ? (
                  <p role="alert" className="text-sm text-red-300">Unable to verify availability. Please try again shortly.</p>
                ) : !alternativeRescheduleSlots.length ? (
                  <p className="text-sm text-muted-foreground py-2">
                    No open times that day — try another date.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {alternativeRescheduleSlots.map((slot: { time: string; display: string }) => (
                      <button
                        key={slot.time}
                        onClick={() => setRescheduleSlot(slot.time)}
                        className={cn(
                          "h-9 rounded-full text-[12.5px] border transition-all",
                          selectedRescheduleChoice?.time === slot.time
                            ? "bg-white text-black border-white"
                            : "border-primary text-white/80 hover:border-primary"
                        )}
                      >
                        {slot.display}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <Button
              className="w-full"
              disabled={!canConfirmReschedule}
              onClick={() => {
                if (canConfirmReschedule && rescheduleTarget && rescheduleSlot) {
                  rescheduleMutation.mutate({
                    appointmentId: rescheduleTarget.id,
                    startTime: rescheduleSlot,
                    expectedStartTime: new Date(rescheduleTarget.startTime).toISOString(),
                    requestId: rescheduleRequests.requestId(rescheduleTarget.id, rescheduleTarget.startTime, rescheduleSlot),
                  });
                }
              }}
            >
              {rescheduleMutation.isPending ? "Moving…" : "Confirm new time"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
