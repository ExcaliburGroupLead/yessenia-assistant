import { AuthNavButton } from "@/components/PublicShell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { businessDate, businessWallInput, parseBusinessDateTime } from "@shared/businessTime";
import { areaLimit, displayService, groupBodywork } from "@shared/bodywork";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

// ─── Types ──────────────────────────────────────────────────────────────────
type ServiceGroup = {
  name: string;
  description: string;
  variants: Array<{ minutes: number; price: number }>;
};

type Enhancement = { name: string; description: string; price: number; minutes: number };

type TimeSlot = { time: string; display: string };

type BookingStep = "service" | "datetime" | "details" | "review" | "success";

const STEP_ORDER: BookingStep[] = ["service", "datetime", "details", "review", "success"];
const STEP_LABELS: Array<{ key: BookingStep; label: string }> = [
  { key: "service", label: "Service" },
  { key: "datetime", label: "Date & Time" },
  { key: "details", label: "Details" },
  { key: "review", label: "Review" },
];
const STEP_WORDS = ["one", "two", "three", "four"];

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const fadeSlide = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.3, ease: EASE },
};

// ─── Calendar helpers ────────────────────────────────────────────────────────
function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}
function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}
function formatDate(date: Date) {
  // Build from local date parts — toISOString() shifts to UTC, which rolls
  // the date back a day for any visitor east of UTC (they'd book the wrong
  // day, or see "no slots" for a day that's actually open).
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Keep an uncertain booking tied to the same attempt across reloads.
// The URL fallback also works when browser storage is unavailable.
function durableBookingRequestId(packageId: number | undefined, startNew = false): string {
  const url = new URL(window.location.href);
  const key = packageId ? `yessie-package-booking:${packageId}` : "yessie-public-booking";
  let candidate = startNew ? null : url.searchParams.get("attempt");
  if (!candidate && !startNew) {
    try { candidate = sessionStorage.getItem(key); } catch { /* URL remains durable. */ }
  }
  const requestId = candidate && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)
    ? candidate : crypto.randomUUID();
  try { sessionStorage.setItem(key, requestId); } catch { /* URL remains durable. */ }
  url.searchParams.set("attempt", requestId);
  window.history.replaceState(window.history.state, "", url);
  return requestId;
}

// ─── Main component ──────────────────────────────────────────────────────────
export default function BookingPage() {
  const dateLinkApplied = useRef(false);
  const [step, setStep] = useState<BookingStep>("service");
  const [selectedGroup, setSelectedGroup] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has("pkg") ? null : params.get("service");
  });
  const [variantByGroup, setVariantByGroup] = useState<Record<string, number>>({});
  const [selectedEnhancements, setSelectedEnhancements] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [contactInfo, setContactInfo] = useState({ name: "", phone: "", email: "", notes: "" });
  const [smsConsent, setSmsConsent] = useState(false);
  const [calMonth, setCalMonth] = useState(() => {
    const now = businessDate();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const { data: info, isLoading: infoLoading, refetch: reloadInfo } = trpc.booking.info.useQuery();

  const groups: ServiceGroup[] = (info as any)?.groups ?? [];
  const enhancements: Enhancement[] = (info as any)?.enhancements ?? [];

  // Composed selection
  const selection = useMemo(() => {
    const group = groups.find((g) => g.name === selectedGroup);
    if (!group) return null;
    const minutes = variantByGroup[group.name] ?? group.variants[0]?.minutes;
    const variant = group.variants.find((v) => v.minutes === minutes) ?? group.variants[0];
    if (!variant) return null;
    const extras = enhancements.filter((e) => selectedEnhancements.includes(e.name));
    const totalMinutes = variant.minutes + extras.reduce((n, e) => n + e.minutes, 0);
    const totalPrice = variant.price + extras.reduce((n, e) => n + e.price, 0);
    const serviceName =
      `${group.name} — ${variant.minutes} Min` +
      (extras.length ? ` · + ${extras.map((e) => e.name).join(" + ")}` : "");
    return { group, variant, extras, totalMinutes, totalPrice, serviceName };
  }, [groups, enhancements, selectedGroup, variantByGroup, selectedEnhancements]);

  const { data: availability, isLoading: slotsLoading, error: availabilityError, refetch: reloadAvailability } = trpc.booking.availability.useQuery(
    { date: selectedDate, durationMinutes: selection?.totalMinutes ?? 60 },
    { enabled: !!selectedDate && !!selection }
  );

  const [paymentRecoveryRequired, setPaymentRecoveryRequired] = useState(false);
  const [checkoutReturn, setCheckoutReturn] = useState(false);
  const [intakePath, setIntakePath] = useState<string | null>(null);
  const bookMutation = trpc.booking.create.useMutation({
    onSuccess: (data) => {
      if (bookingRequestId) {
        // Acknowledged success ends persistence for future visits. Keep this
        // mounted page's ID so another click still refers to the same booking.
        const key = urlContext.clientPackageId ? `yessie-package-booking:${urlContext.clientPackageId}` : "yessie-public-booking";
        try {
          if (sessionStorage.getItem(key) === bookingRequestId) sessionStorage.removeItem(key);
        } catch { /* The URL fallback is cleared below. */ }
        const url = new URL(window.location.href);
        if (url.searchParams.get("attempt") === bookingRequestId) {
          url.searchParams.delete("attempt");
          window.history.replaceState(window.history.state, "", url);
        }
      }
      const d = data as { checkoutUrl?: string; intakePath?: string | null; paymentRecoveryRequired?: boolean } | undefined;
      setPaymentRecoveryRequired(Boolean(d?.paymentRecoveryRequired));
      setCheckoutReturn(false);
      setIntakePath(d?.intakePath ?? null);
      if (d?.checkoutUrl) {
        window.location.href = d.checkoutUrl;
        return;
      }
      setStep("success");
    },
    onError: (e) => {
      toast.error(e.message || "We couldn't confirm the result. Retry or check your appointments before booking again.");
    },
  });

  // Returning from Stripe Checkout after paying the deposit.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deposit") === "success") {
      // A redirect query is not proof that the payment webhook succeeded.
      setCheckoutReturn(true);
      setStep("success");
    }
  }, []);

  // Share-link referral code and package draw-down context from the URL.
  const [urlContext] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const pkg = Number(params.get("pkg"));
    return {
      ref: params.get("ref") ?? undefined,
      date: params.get("date"),
      clientPackageId: Number.isFinite(pkg) && pkg > 0 ? pkg : undefined,
    };
  });
  const [bookingRequestId, setBookingRequestId] = useState(() =>
    durableBookingRequestId(urlContext.clientPackageId),
  );

  const startNewBooking = () => {
    if (bookMutation.isPending) return;
    setBookingRequestId(durableBookingRequestId(urlContext.clientPackageId, true));
    bookMutation.reset();
    setIntakePath(null);
    setPaymentRecoveryRequired(false);
    setCheckoutReturn(false);
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("deposit");
    window.history.replaceState(window.history.state, "", cleanUrl);
    setSelectedGroup(null);
    setSelectedEnhancements([]);
    setSelectedDate("");
    setSelectedSlot(null);
    setSmsConsent(false);
    const now = businessDate();
    setCalMonth({ year: now.getFullYear(), month: now.getMonth() });
    setStep("service");
  };

  // Waitlist (offered when a chosen date has no open times)
  const [showWaitlist, setShowWaitlist] = useState(false);
  const [waitlistJoined, setWaitlistJoined] = useState(false);
  const waitlistMutation = trpc.waitlist.join.useMutation({
    onSuccess: () => {
      setShowWaitlist(false);
      setWaitlistJoined(true);
      toast.success("You're on the waitlist — we'll text or email you if a spot opens.");
    },
    onError: () => toast.error("Couldn't join the waitlist. Please try again."),
  });

  useEffect(() => {
    setWaitlistJoined(false);
  }, [selectedDate]);

  const submitWaitlist = () => {
    if (!selection || !selectedDate) return;
    if (!contactInfo.name.trim() || !contactInfo.phone.trim() || !contactInfo.email.includes("@")) {
      toast.error("Please enter your name, phone, and email");
      return;
    }
    if (!smsConsent) {
      toast.error("Please agree to receive texts so we can notify you");
      return;
    }
    waitlistMutation.mutate({
      name: contactInfo.name,
      phone: contactInfo.phone,
      email: contactInfo.email,
      serviceName: selection.serviceName,
      durationMinutes: selection.totalMinutes,
      price: selection.totalPrice,
      preferredDate: selectedDate,
      notes: contactInfo.notes || undefined,
      smsConsent,
    });
  };

  const stepIndex = STEP_ORDER.indexOf(step);

  const canProceed = useCallback(() => {
    switch (step) {
      case "service": return !!selection;
      case "datetime": return !!selectedDate && !!selectedSlot;
      case "details": return contactInfo.name.trim() !== "" && contactInfo.phone.trim() !== "" && contactInfo.email.includes("@");
      case "review": return true;
      default: return true;
    }
  }, [step, selection, selectedDate, selectedSlot, contactInfo]);

  const goNext = () => {
    if (step === "review") {
      if (!selection || !selectedSlot) return;
      bookMutation.mutate({
        name: contactInfo.name,
        phone: contactInfo.phone,
        email: contactInfo.email,
        serviceName: selection.serviceName,
        durationMinutes: selection.totalMinutes,
        price: selection.totalPrice,
        startTime: selectedSlot.time,
        notes: contactInfo.notes || undefined,
        smsConsent,
        ref: urlContext.ref,
        clientPackageId: urlContext.clientPackageId,
        bookingRequestId,
      });
      return;
    }
    const nextIdx = stepIndex + 1;
    if (nextIdx < STEP_ORDER.length) setStep(STEP_ORDER[nextIdx]);
  };

  const goBack = () => {
    const prevIdx = stepIndex - 1;
    if (prevIdx >= 0) setStep(STEP_ORDER[prevIdx]);
  };

  // ─── Business hours for calendar ───────────────────────────────────────────
  const enabledDays = useMemo(() => {
    if (!info?.businessHours) return new Set<string>();
    const enabled = new Set<string>();
    for (const [day, config] of Object.entries(info.businessHours)) {
      if ((config as any).enabled) enabled.add(day);
    }
    return enabled;
  }, [info]);

  const isDayEnabled = useCallback(
    (year: number, month: number, day: number) => {
      // The selected civil date is a calendar key, not an appointment instant.
      const date = new Date(Date.UTC(year, month, day));
      if (date.toISOString().slice(0, 10) < businessWallInput(new Date()).date) return false;
      const dayName = date.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }).toLowerCase();
      return enabledDays.has(dayName);
    },
    [enabledDays]
  );

  // A waitlist link suggests a Central civil day, never a reserved slot or
  // service. Apply once after hours load so later user choices are authoritative.
  useEffect(() => {
    if (!info || dateLinkApplied.current) return;
    dateLinkApplied.current = true;
    if (!urlContext.date) return;
    try {
      const day = businessDate(parseBusinessDateTime(urlContext.date, "12:00"));
      const year = day.getFullYear(), month = day.getMonth(), date = day.getDate();
      if (!isDayEnabled(year, month, date)) return;
      setCalMonth({ year, month });
      setSelectedDate(urlContext.date);
    } catch {
      // Malformed/nonexistent civil dates leave the normal booking flow intact.
    }
  }, [info, isDayEnabled, urlContext.date]);

  if (infoLoading) return <BookingSkeleton />;

  if (!info) {
    return (
      <BookingShell>
        <div className="flex flex-col items-center justify-center py-24 text-center gap-4">
          <p role="alert" className="text-muted-foreground">We couldn't load online booking. Please try again or contact the practice.</p>
          <Button onClick={() => void reloadInfo()}>Try again</Button>
          <a href="/contact" className="text-sm text-white/70 underline">Contact the practice</a>
        </div>
      </BookingShell>
    );
  }

  const firstName = contactInfo.name.trim().split(" ")[0];

  return (
    <BookingShell>
      {/* Step breadcrumb */}
      {step !== "success" ? (
        <div className="flex items-center gap-3 sm:gap-4 mb-10 flex-wrap">
          {STEP_LABELS.map((s, i) => {
            const active = s.key === step;
            const past = STEP_ORDER.indexOf(s.key) < stepIndex;
            return (
              <div key={s.key} className="flex items-center gap-3 sm:gap-4">
                {i > 0 && <span className="text-muted-foreground text-sm">/</span>}
                <button
                  onClick={() => past && setStep(s.key)}
                  disabled={!past}
                  className={cn(
                    "text-[12px] uppercase tracking-[0.2em] pb-1.5 border-b transition-colors",
                    active
                      ? "text-white border-white"
                      : past
                        ? "text-white/60 border-transparent hover:text-white cursor-pointer"
                        : "text-muted-foreground border-transparent cursor-default"
                  )}
                >
                  {s.label}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mb-10" />
      )}

      <AnimatePresence mode="wait">
        {/* ─── Step 1: Service ─────────────────────────────────────────── */}
        {step === "service" && (
          <motion.div key="service" {...fadeSlide}>
            <p className="eyebrow mb-3">Step one</p>
            <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">
              Choose your service
            </h1>
            <p className="text-[15px] text-muted-foreground mt-3 max-w-lg leading-relaxed">
              Every session is tailored — pick the starting point and we'll shape the rest
              together.
            </p>

            {groupBodywork(groups).map(({ title, summary, items }) => (
              <section key={title} className="mt-9 space-y-4">
                <h2 className="bg-olive text-white px-4 py-3 rounded-lg uppercase tracking-[0.16em] text-base">{title}</h2>
                {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
                <div className="grid gap-5 md:grid-cols-2">
                  {items.map((group) => {
                    const active = selectedGroup === group.name;
                    const minutes = variantByGroup[group.name] ?? group.variants[0]?.minutes;
                    return (
                      <div
                        key={group.name}
                        className={cn(
                          "relative rounded-2xl border p-6 transition-all flex flex-col",
                          active
                            ? "border-primary bg-secondary"
                            : "border-border bg-card hover:border-primary"
                        )}
                      >
                        <p aria-hidden="true" className="microlabel mb-3">{active ? "✓ Selected" : "Select service"}</p>
                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="text-[17px] font-medium text-white leading-snug">
                            <button type="button" aria-pressed={active} onClick={() => setSelectedGroup(group.name)}
                              className="text-left after:absolute after:inset-0 after:rounded-2xl">
                              {displayService(group.name)}
                            </button>
                          </h3>
                          <span className="text-[17px] font-medium text-white whitespace-nowrap">
                            ${group.variants.find((v) => v.minutes === minutes)?.price ?? group.variants[0]?.price}
                          </span>
                        </div>
                        <p className="text-[13.5px] text-muted-foreground mt-2 leading-relaxed flex-1">
                          {group.description}
                        </p>
                        <p className="microlabel mt-5 mb-2">Session length</p>
                        <Select
                          value={String(minutes)}
                          onValueChange={(v) => {
                            setVariantByGroup((prev) => ({ ...prev, [group.name]: Number(v) }));
                            setSelectedGroup(group.name);
                          }}
                        >
                          <SelectTrigger aria-label={`Session length for ${displayService(group.name)}`} className="relative w-full rounded-xl bg-black/30 border-primary h-11">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {group.variants.map((v) => (
                              <SelectItem key={v.minutes} value={String(v.minutes)}>
                                {v.minutes} Min — ${v.price}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {areaLimit(group.name, minutes) && (
                          <p className="mt-3 text-sm text-white">Up to {areaLimit(group.name, minutes)} areas in {minutes} minutes</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {/* Enhancements */}
            {enhancements.length > 0 && (
              <div className="mt-12">
                <div className="flex items-baseline gap-3 mb-5">
                  <h2 className="text-xl font-medium text-white">Enhancements</h2>
                  <span className="text-[13px] text-muted-foreground">Optional — add to any session</span>
                </div>
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {enhancements.map((e) => {
                    const active = selectedEnhancements.includes(e.name);
                    return (
                      <button
                        key={e.name}
                        onClick={() =>
                          setSelectedEnhancements((prev) =>
                            active ? prev.filter((n) => n !== e.name) : [...prev, e.name]
                          )
                        }
                        className={cn(
                          "rounded-2xl border p-5 text-left backdrop-blur-xl transition-all",
                          active
                            ? "border-white bg-white/[0.08]"
                            : "border-border bg-card hover:border-primary"
                        )}
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="text-[15px] font-medium text-white">{e.name}</h3>
                          <span className="text-[15px] font-medium text-white whitespace-nowrap">
                            +${e.price}
                          </span>
                        </div>
                        <p className="text-[13px] text-muted-foreground mt-1.5 leading-relaxed">{e.description}</p>
                        <p className="text-[12px] text-muted-foreground mt-2">+{e.minutes} min</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* ─── Step 2: Date & time ─────────────────────────────────────── */}
        {step === "datetime" && selection && (
          <motion.div key="datetime" {...fadeSlide}>
            <p className="eyebrow mb-3">Step two</p>
            <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">
              Pick a date &amp; time
            </h1>
            <p className="text-[15px] text-muted-foreground mt-3">
              {displayService(selection.group.name)} · {selection.totalMinutes} minutes · ${selection.totalPrice}
            </p>

            <div className="mt-9 max-w-2xl">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-medium text-white">
                  {MONTH_NAMES[calMonth.month]} {calMonth.year}
                </h2>
                <div className="flex gap-2.5">
                  <button
                    onClick={() => {
                      const prev = calMonth.month === 0
                        ? { year: calMonth.year - 1, month: 11 }
                        : { year: calMonth.year, month: calMonth.month - 1 };
                      setCalMonth(prev);
                    }}
                    className="h-10 w-10 rounded-full border border-primary flex items-center justify-center text-white/70 hover:text-white hover:border-primary transition-colors"
                    aria-label="Previous month"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      const next = calMonth.month === 11
                        ? { year: calMonth.year + 1, month: 0 }
                        : { year: calMonth.year, month: calMonth.month + 1 };
                      setCalMonth(next);
                    }}
                    className="h-10 w-10 rounded-full border border-primary flex items-center justify-center text-white/70 hover:text-white hover:border-primary transition-colors"
                    aria-label="Next month"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {DAY_HEADERS.map((d) => (
                  <div key={d} className="text-center text-[11px] uppercase tracking-[0.15em] text-muted-foreground py-2">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: getFirstDayOfWeek(calMonth.year, calMonth.month) }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}
                {Array.from({ length: getDaysInMonth(calMonth.year, calMonth.month) }).map((_, i) => {
                  const day = i + 1;
                  const dateStr = formatDate(new Date(calMonth.year, calMonth.month, day));
                  const enabled = isDayEnabled(calMonth.year, calMonth.month, day);
                  const isSelected = selectedDate === dateStr;
                  return (
                    <button
                      key={day}
                      disabled={!enabled}
                      onClick={() => {
                        setSelectedDate(dateStr);
                        setSelectedSlot(null);
                      }}
                      className={cn(
                        "h-11 rounded-xl text-sm transition-all duration-150",
                        enabled
                          ? "border border-border text-white/85 hover:border-primary active:scale-95"
                          : "text-muted-foreground cursor-not-allowed",
                        isSelected && "bg-white text-black border-white hover:border-white"
                      )}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>

              {/* Time slots */}
              {selectedDate && (
                <motion.div {...fadeSlide} className="mt-8">
                  <h3 className="text-lg font-medium text-white mb-4">
                    Available times for{" "}
                    {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </h3>
                  {slotsLoading ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <Skeleton key={i} className="h-11 rounded-full bg-white/[0.06]" />
                      ))}
                    </div>
                  ) : availabilityError ? (
                    <div role="alert" className="text-sm text-white/70">
                      <p>We couldn't check available times. Please try again.</p>
                      <Button variant="outline" className="mt-3" onClick={() => void reloadAvailability()}>Retry available times</Button>
                    </div>
                  ) : !availability?.slots.length ? (
                    <div className="text-center py-8 px-4 bg-card border border-border rounded-2xl">
                      <p className="text-sm text-muted-foreground">No open times on this date.</p>
                      {!waitlistJoined ? (
                        <button
                          type="button"
                          onClick={() => setShowWaitlist(true)}
                          className="mt-2 text-sm font-medium text-white hover:underline underline-offset-4"
                        >
                          Join the waitlist — we'll text you if a spot opens →
                        </button>
                      ) : (
                        <p className="mt-2 text-sm text-white font-medium">
                          ✓ You're on the waitlist for this date. We'll be in touch!
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {availability.slots.map((slot: TimeSlot) => (
                        <button
                          key={slot.time}
                          onClick={() => setSelectedSlot(slot)}
                          className={cn(
                            "h-11 rounded-full text-[13.5px] border transition-all duration-150 active:scale-95",
                            selectedSlot?.time === slot.time
                              ? "bg-white text-black border-white"
                              : "border-primary bg-card text-white/80 hover:border-primary hover:text-white"
                          )}
                        >
                          {slot.display}
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </div>
          </motion.div>
        )}

        {/* ─── Step 3: Details ─────────────────────────────────────────── */}
        {step === "details" && (
          <motion.div key="details" {...fadeSlide}>
            <p className="eyebrow mb-3">Step three</p>
            <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">
              Your information
            </h1>
            <p className="text-[15px] text-muted-foreground mt-3">We'll send your confirmation here.</p>

            <div className="space-y-6 max-w-xl mt-9">
              <div>
                <Label htmlFor="name" className="text-sm text-white/80 mb-2 block">Full Name</Label>
                <Input
                  id="name"
                  className="h-12 rounded-xl"
                  value={contactInfo.name}
                  onChange={(e) => setContactInfo({ ...contactInfo, name: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="phone" className="text-sm text-white/80 mb-2 block">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  className="h-12 rounded-xl"
                  placeholder="(713) 555-0184"
                  value={contactInfo.phone}
                  onChange={(e) => setContactInfo({ ...contactInfo, phone: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="email" className="text-sm text-white/80 mb-2 block">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  className="h-12 rounded-xl"
                  placeholder="you@example.com"
                  value={contactInfo.email}
                  onChange={(e) => setContactInfo({ ...contactInfo, email: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="notes" className="text-sm text-white/80 mb-2 block">
                  Special Requests <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Textarea
                  id="notes"
                  className="rounded-xl"
                  placeholder="Right shoulder focus, please."
                  value={contactInfo.notes}
                  onChange={(e) => setContactInfo({ ...contactInfo, notes: e.target.value })}
                  rows={4}
                />
              </div>
            </div>
          </motion.div>
        )}

        {/* ─── Step 4: Review ──────────────────────────────────────────── */}
        {step === "review" && selection && selectedSlot && (
          <motion.div key="review" {...fadeSlide}>
            <p className="eyebrow mb-3">Step four</p>
            <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">
              Review &amp; confirm
            </h1>
            <p className="text-[15px] text-muted-foreground mt-3">Review your appointment details before booking.</p>

            <div className="max-w-xl mt-9">
              <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[16px] font-medium text-white">{displayService(selection.group.name)}</p>
                    <p className="text-[13px] text-muted-foreground mt-1">
                      {selection.variant.minutes} minutes
                      {areaLimit(selection.group.name, selection.variant.minutes) && ` · Up to ${areaLimit(selection.group.name, selection.variant.minutes)} areas`}
                      {selection.extras.length > 0 &&
                        ` · + ${selection.extras.map((e) => e.name).join(" + ")}`}
                    </p>
                  </div>
                  <span className="text-[16px] font-medium text-white">{urlContext.clientPackageId ? "Package session" : `$${selection.totalPrice}`}</span>
                </div>
                <div className="h-px bg-white/[0.08]" />
                <div>
                  <p className="text-[15px] text-white/90">
                    {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}{" "}
                    at {selectedSlot.display}
                  </p>
                  <p className="text-[13px] text-muted-foreground mt-1">
                    {contactInfo.name} · {contactInfo.phone} · {contactInfo.email}
                  </p>
                </div>
                <div className="h-px bg-white/[0.08]" />
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-medium text-white">{urlContext.clientPackageId ? "Package use" : "Total"}</span>
                  <span className="text-[18px] font-medium text-white">{urlContext.clientPackageId ? "One package session" : `$${selection.totalPrice}`}</span>
                </div>
              </div>

              {/* Optional appointment-text consent; email booking does not require SMS. */}
              <label className="flex items-start gap-2.5 mt-6 cursor-pointer text-left">
                <input
                  type="checkbox"
                  checked={smsConsent}
                  onChange={(e) => setSmsConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-white"
                />
                <span className="text-xs text-muted-foreground leading-relaxed">
                  Optional: I agree to receive appointment texts (confirmations &amp; reminders) from{" "}
                  {info.businessName}. Msg &amp; data rates may apply. Reply STOP to opt out.
                </span>
              </label>

              {info.depositEnabled && selection && !urlContext.clientPackageId && (
                <p className="text-xs text-muted-foreground mt-4 leading-relaxed">
                  The full session total — ${selection.totalPrice} — is due now to confirm your
                  booking; you'll be taken to a secure checkout next. It's fully refundable if you
                  cancel at least 48 hours before your appointment.
                </p>
              )}
              {(info as { paymentMode?: string }).paymentMode === "zelle" &&
                selection &&
                !urlContext.clientPackageId && (
                  <p className="text-xs text-muted-foreground mt-4 leading-relaxed">
                    Total ${selection.totalPrice} — payment is by Zelle at your visit. Nothing is
                    charged online; we'll show you the Zelle code after you confirm.
                  </p>
                )}
              {urlContext.clientPackageId && (
                <p className="text-xs text-primary mt-4 leading-relaxed">
                  This session will be drawn from your package — no payment needed today.
                </p>
              )}
              {info.cancellationPolicy && (
                <p className="text-xs text-muted-foreground mt-3 leading-relaxed">{info.cancellationPolicy}</p>
              )}
            </div>
          </motion.div>
        )}

        {/* ─── Success ─────────────────────────────────────────────────── */}
        {step === "success" && (
          <motion.div
            key="success"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE }}
            className="text-center py-10"
          >
            <p className="eyebrow mb-5">{checkoutReturn ? "Payment status unverified" : paymentRecoveryRequired ? "Payment pending" : "Booking saved"}</p>
            <h1 className="text-4xl sm:text-5xl font-medium text-white leading-tight">
              {checkoutReturn ? "Check your appointment status." : "Your booking is saved."}
            </h1>
            {intakePath && (
              <div className="max-w-xl mx-auto mt-8 rounded-2xl border border-primary/40 bg-primary/10 p-5 text-left">
                <p className="text-[15px] font-medium text-white">One more step — your intake forms</p>
                <p className="text-sm text-white/60 mt-1 leading-relaxed">
                  Please complete your required intake and consent forms. Your appointment may
                  remain pending until its requirements are complete. You can also find your
                  forms and appointment status in your account.
                </p>
                <a
                  href={intakePath}
                  className="btn-pill-light inline-block text-[13px] px-5 py-2.5 mt-4"
                >
                  Fill out my forms now
                </a>
              </div>
            )}
            {checkoutReturn && <p className="max-w-xl mx-auto mt-5 text-white/70">Returning from checkout does not verify payment. Check your account for the recorded payment and appointment status. If anything is unclear, contact us before booking again.</p>}
            {paymentRecoveryRequired && <p className="max-w-xl mx-auto mt-5 text-white/70">Payment still needs to be completed. Contact us to check the payment and finish this booking. Please do not book the same appointment again.</p>}
            {!paymentRecoveryRequired && selection && selectedSlot && (
              <p className="text-[17px] text-white/70 mt-4">
                See you{" "}
                {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}{" "}
                at {selectedSlot.display}.
              </p>
            )}

            {selection && (
              <div className="max-w-xl mx-auto mt-9 rounded-2xl border border-border bg-card backdrop-blur-xl p-5 flex items-center justify-between gap-4 text-left">
                <div>
                  <p className="text-[15px] font-medium text-white">{displayService(selection.group.name)}</p>
                  <p className="text-[13px] text-muted-foreground mt-0.5">
                    {selection.totalMinutes} minutes · {urlContext.clientPackageId ? "Covered by your package" : `$${selection.totalPrice}`}
                  </p>
                </div>
                {!urlContext.clientPackageId && (info as { paymentMode?: string }).paymentMode === "zelle" && (
                  <p className="text-[13px] text-white/60 shrink-0">Zelle at your visit</p>
                )}
              </div>
            )}

            <div className="max-w-xl mx-auto mt-9 text-left">
              <p className="eyebrow mb-4">What happens next</p>
              <div className="space-y-2.5 text-[14.5px] text-white/70">
                <p>Check your account for your appointment status and any remaining forms.</p>
                <p>Your account remains available even if an email or text has not arrived.</p>
                <p>Please arrive 5 minutes early.</p>
              </div>
            </div>

            {/* Zelle payment card — payment is at the visit; give them the
                code now so it's saved on their phone. */}
            {!urlContext.clientPackageId && !checkoutReturn && (info as { paymentMode?: string }).paymentMode === "zelle" &&
              selection &&
              (() => {
                const zelle = (info as unknown as { zelle?: { name: string; phone: string; qrUrl: string } }).zelle;
                if (!zelle) return null;
                return (
                  <div className="max-w-xl mx-auto mt-9 rounded-2xl border border-primary/40 bg-primary/10 p-6 text-left">
                    <p className="microlabel mb-2">How you'll pay</p>
                    <p className="text-[15px] text-white/85 leading-relaxed">
                      We take Zelle — <span className="font-medium text-white">${selection.totalPrice}</span>,
                      due at your visit. Screenshot or scan the code so it's ready.
                    </p>
                    <div className="mt-4 flex items-center gap-5 flex-wrap">
                      <div className="rounded-xl bg-white p-3 shrink-0">
                        <img src={zelle.qrUrl} alt="Zelle QR code" className="w-36 h-36" />
                      </div>
                      <div>
                        <p className="text-[14.5px] font-medium text-white">{zelle.name}</p>
                        <p className="text-[13.5px] text-white/60 mt-0.5">{zelle.phone}</p>
                        <p className="text-[12.5px] text-muted-foreground mt-2 leading-relaxed">
                          In your bank app: Zelle → scan code,
                          <br />
                          or send to the number above.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

            {!checkoutReturn && urlContext.clientPackageId && <p className="max-w-xl mx-auto mt-6 text-white/75">This session is covered by your package. No separate session payment is requested.</p>}
            <div className="flex items-center justify-center gap-3 mt-10 flex-wrap">
              <Button asChild><a href="/account">Manage my appointment</a></Button>
              <Button
                onClick={startNewBooking}
              >
                Book Another Session
              </Button>
              <Button variant="outline" asChild>
                <a href="/">Return Home</a>
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {(bookMutation.isError || step === "success") && (
        <div className="mt-8 text-center text-sm text-white/65 space-y-3">
          <p>Booking another session? Check <a href="/account" className="underline">My appointments</a> first. Existing appointments stay unchanged.</p>
          <Button variant="outline" onClick={startNewBooking} disabled={bookMutation.isPending}>
            {urlContext.clientPackageId ? "Start a new package booking" : "Start a new booking"}
          </Button>
        </div>
      )}

      {/* ─── Navigation: floating action bar ───────────────────────────────
           Fixed to the viewport bottom so Back/Continue stay on screen at
           every scroll position — the wizard steps run several screens tall
           on phones. The spacer keeps the last content clear of the bar. */}
      {step !== "success" && (
        <>
          <div className="h-28" aria-hidden="true" />
          <div className="fixed inset-x-0 bottom-0 z-30 px-5 sm:px-8 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] bg-secondary backdrop-blur-xl border-t border-border">
            <div className="max-w-5xl mx-auto">
              {bookMutation.isError && (
                <p role="alert" className="text-danger text-sm text-center mb-2.5">
                  {bookMutation.error.message || "We couldn't confirm the result. Retry or check your appointments."}
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                {stepIndex > 0 ? (
                  <Button variant="outline" onClick={goBack}>
                    Back
                  </Button>
                ) : (
                  <div />
                )}
                <Button
                  onClick={goNext}
                  disabled={!canProceed() || bookMutation.isPending}
                  className="min-w-[130px] flex-1 sm:flex-none sm:min-w-[170px]"
                >
                  {bookMutation.isPending ? (
                    <span className="flex items-center gap-2">
                      <span className="h-3.5 w-3.5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                      Booking...
                    </span>
                  ) : step === "review" ? (
                    info.depositEnabled ? "Continue to Payment" : "Confirm Booking"
                  ) : (
                    "Continue"
                  )}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Waitlist join dialog */}
      <Dialog open={showWaitlist} onOpenChange={setShowWaitlist}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join the waitlist</DialogTitle>
            <DialogDescription>
              {selection && displayService(selection.group.name)}
              {selectedDate &&
                ` · ${new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}`}
              . If a spot opens that day, we'll text and email you a booking link — first come,
              first served.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-1">
            <div>
              <Label htmlFor="wl-name" className="text-xs">Full name</Label>
              <Input
                id="wl-name"
                className="mt-1"
                value={contactInfo.name}
                onChange={(e) => setContactInfo({ ...contactInfo, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="wl-phone" className="text-xs">Phone</Label>
                <Input
                  id="wl-phone"
                  type="tel"
                  className="mt-1"
                  value={contactInfo.phone}
                  onChange={(e) => setContactInfo({ ...contactInfo, phone: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="wl-email" className="text-xs">Email</Label>
                <Input
                  id="wl-email"
                  type="email"
                  className="mt-1"
                  value={contactInfo.email}
                  onChange={(e) => setContactInfo({ ...contactInfo, email: e.target.value })}
                />
              </div>
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={smsConsent}
                onChange={(e) => setSmsConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-white"
              />
              <span className="text-xs text-muted-foreground leading-relaxed">
                Text me if a spot opens. Msg &amp; data rates may apply; reply STOP to opt out.
              </span>
            </label>
            <Button className="w-full" onClick={submitWaitlist} disabled={waitlistMutation.isPending}>
              {waitlistMutation.isPending ? "Joining…" : "Join waitlist"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </BookingShell>
  );
}

// ─── Shell ───────────────────────────────────────────────────────────────────
function BookingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="frost border-b border-border sticky top-0 z-40">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <a href="/" className="text-[17px] font-medium tracking-[0.01em] text-white">
            Yessie's Bodywork
          </a>
          <div className="flex items-center gap-5">
            <AuthNavButton />
            <a href="/" className="text-sm text-white/80 hover:text-white transition-colors">
              Back to Site
            </a>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto w-full px-5 sm:px-8 py-10 sm:py-14 flex-1">{children}</div>

      <footer className="border-t border-border mt-auto">
        <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row gap-2 items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessie's Bodywork</p>
          <div className="flex items-center gap-6">
            <span>Licensed &amp; Insured</span>
            <span>Free cancellation up to 24h before</span>
            <span>Secure booking</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

// ─── Loading skeleton ────────────────────────────────────────────────────────
function BookingSkeleton() {
  return (
    <BookingShell>
      <div className="space-y-8">
        <Skeleton className="h-6 w-64 bg-white/[0.06]" />
        <Skeleton className="h-12 w-96 bg-white/[0.06]" />
        <div className="grid gap-5 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-2xl bg-white/[0.06]" />
          ))}
        </div>
      </div>
    </BookingShell>
  );
}
