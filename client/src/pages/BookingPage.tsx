import "./booking-studio.css";
import { PublicNav } from "@/components/PublicShell";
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
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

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
const STEP_TITLES: Record<BookingStep, string> = {
  service: "Choose your service",
  datetime: "Pick a date & time",
  details: "Your information",
  review: "Review & confirm",
  success: "You're all set",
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

// ─── Main component ──────────────────────────────────────────────────────────
export default function BookingPage() {
  const reduceMotion = useReducedMotion();
  const fadeSlide = {
    initial: { opacity: 0, y: reduceMotion ? 0 : 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0.12 : 0.26, ease: [0.32, 0.72, 0, 1] as const },
  };
  const [step, setStep] = useState<BookingStep>("service");
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [variantByGroup, setVariantByGroup] = useState<Record<string, number>>({});
  const [selectedEnhancements, setSelectedEnhancements] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [contactInfo, setContactInfo] = useState({ name: "", phone: "", email: "", notes: "" });
  const [smsConsent, setSmsConsent] = useState(false);
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const { data: info, isLoading: infoLoading, refetch: reloadInfo } = trpc.booking.info.useQuery();

  const groups: ServiceGroup[] = (info as any)?.groups ?? [];
  const enhancements: Enhancement[] = (info as any)?.enhancements ?? [];

  // Apply the service link once, only after the current catalog can validate
  // both pieces. Never take a price from the URL or reapply on refetch.
  const checkedLink = useRef(false);
  useEffect(() => {
    if (checkedLink.current || !info) return;
    checkedLink.current = true;
    const query = new URLSearchParams(window.location.search);
    if (query.get("deposit") === "success") return;
    const group = groups.find((g) => g.name === query.get("service"));
    if (!group) return;
    const duration = query.get("minutes");
    const option = duration === null ? group.variants[0] :
      group.variants.find((v) => String(v.minutes) === duration);
    if (!option) return;
    setSelectedGroup(group.name);
    setVariantByGroup({ [group.name]: option.minutes });
  }, [info, groups]);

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

  const { data: availability, isLoading: slotsLoading, isError: slotsFailed, refetch: reloadSlots } = trpc.booking.availability.useQuery(
    { date: selectedDate, durationMinutes: selection?.totalMinutes ?? 60 },
    { enabled: !!selectedDate && !!selection }
  );

  const [intakePath, setIntakePath] = useState<string | null>(null);
  const bookMutation = trpc.booking.create.useMutation({
    onSuccess: (data) => {
      const d = data as { checkoutUrl?: string; intakePath?: string | null } | undefined;
      if (d?.intakePath) setIntakePath(d.intakePath);
      if (d?.checkoutUrl) {
        window.location.href = d.checkoutUrl;
        return;
      }
      setStep("success");
    },
    onError: (e) => {
      toast.error(e.message || "Something went wrong — nothing was booked. Please try again.");
    },
  });

  // Returning from Stripe Checkout after paying the deposit.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deposit") === "success") {
      setStep("success");
    }
  }, []);

  // Share-link referral code and package draw-down context from the URL.
  const [urlContext] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const pkg = Number(params.get("pkg"));
    return {
      ref: params.get("ref") ?? undefined,
      clientPackageId: Number.isFinite(pkg) && pkg > 0 ? pkg : undefined,
    };
  });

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
      case "review": return smsConsent;
      default: return true;
    }
  }, [step, selection, selectedDate, selectedSlot, contactInfo, smsConsent]);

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
      const date = new Date(year, month, day);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (date < today) return false;
      const dayName = date.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
      return enabledDays.has(dayName);
    },
    [enabledDays]
  );

  if (infoLoading) return <BookingSkeleton />;

  if (!info || (step === "service" && !groups.some(g => g.variants.length))) {
    return (
      <BookingShell>
        <div className="flex flex-col items-center justify-center py-24 text-center gap-4">
          <p role="status">Online booking is unavailable right now.</p>
          <Button onClick={() => void reloadInfo()}>Try again</Button>
          <a href="/contact" className="underline underline-offset-4">Contact the studio</a>
        </div>
      </BookingShell>
    );
  }

  const firstName = contactInfo.name.trim().split(" ")[0];

  return (
    <BookingShell step={step} firstName={firstName}>
      {step !== "success" && (
        <nav className="bk-steps" aria-label="Booking progress">
          {STEP_LABELS.map((s, i) => (
            <button
              key={s.key}
              aria-current={s.key === step ? "step" : undefined}
              disabled={i >= stepIndex || bookMutation.isPending}
              onClick={() => setStep(s.key)}
            >
              <span aria-hidden="true">{i < stepIndex ? <Check size={14} /> : `0${i + 1}`}</span>
              {s.label}
            </button>
          ))}
        </nav>
      )}

      {step === "service" && (
        <motion.div key="service" {...fadeSlide}>
          <p className="bk-intro">Choose a service, then pick the length of your session.</p>
          {groups.map((group) => {
            if (!group.variants.length) return null;
            const active = selectedGroup === group.name;
            const from = Math.min(...group.variants.map((v) => v.price));
            return (
              <section className="bk-group" key={group.name}>
                <h2>
                  <button
                    className="bk-select"
                    aria-expanded={active}
                    onClick={() => {
                      setSelectedGroup(active ? null : group.name);
                      setSelectedSlot(null);
                    }}
                  >
                    <span>{group.name}</span>
                    <small aria-hidden="true">
                      {active ? `$${selection?.variant.price}` :
                        `${group.variants.length > 1 ? "From " : ""}$${from}`}
                    </small>
                    <span className="bk-check" aria-hidden="true">{active && <Check size={16} />}</span>
                  </button>
                </h2>
                {active && (
                  <motion.div {...fadeSlide} className="bk-options">
                    <p>{group.description}</p>
                    <div role="group" aria-label="Session length">
                      {group.variants.map((v) => (
                        <button
                          key={v.minutes}
                          aria-pressed={selection?.variant.minutes === v.minutes}
                          onClick={() => {
                            if (selection?.variant.minutes === v.minutes) return;
                            setVariantByGroup((prev) => ({ ...prev, [group.name]: v.minutes }));
                            setSelectedSlot(null);
                          }}
                        >
                          {v.minutes} min <span>·</span> ${v.price}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </section>
            );
          })}

          {enhancements.length > 0 && (
            <section className="bk-extras">
              <h2>Enhancements <small>Optional</small></h2>
              {enhancements.map((e) => {
                const active = selectedEnhancements.includes(e.name);
                return (
                  <button
                    key={e.name}
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedSlot(null);
                      setSelectedEnhancements((prev) =>
                        active ? prev.filter((n) => n !== e.name) : [...prev, e.name]
                      );
                    }}
                  >
                    <span>
                      {e.name}
                      <small>{e.description}</small>
                    </span>
                    <span className="bk-cost">+${e.price}<small>+{e.minutes} min</small></span>
                    <span className="bk-check" aria-hidden="true">
                      {active ? <Check size={16} /> : <Plus size={16} />}
                    </span>
                  </button>
                );
              })}
            </section>
          )}
        </motion.div>
      )}

      {/* ─── Step 2: Date & time ─────────────────────────────────────── */}
      {step === "datetime" && selection && (
        <motion.div key="datetime" {...fadeSlide}>
          <p className="text-[15px] text-white/70 mt-3">
            {selection.group.name} · {selection.totalMinutes} minutes · ${selection.totalPrice} · Houston time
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
                  className="h-11 w-11 rounded-full border border-white/20 flex items-center justify-center text-white/70 hover:text-white hover:border-white/40 transition-colors"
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
                  className="h-11 w-11 rounded-full border border-white/20 flex items-center justify-center text-white/70 hover:text-white hover:border-white/40 transition-colors"
                  aria-label="Next month"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-y-1.5 sm:gap-1.5 mb-1.5">
              {DAY_HEADERS.map((d) => (
                <div key={d} className="text-center text-xs uppercase tracking-[0.15em] text-white/65 py-2">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1.5 sm:gap-1.5">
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
                    aria-pressed={isSelected}
                    disabled={!enabled}
                    onClick={() => {
                      setSelectedDate(dateStr);
                      setSelectedSlot(null);
                    }}
                    className={cn(
                      "bk-time h-11 rounded-full text-sm transition-all duration-150",
                      enabled
                        ? "border border-white/15 text-white/85 hover:border-white/40 active:scale-95"
                        : "text-white/20 cursor-not-allowed",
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
                ) : slotsFailed ? (
                  <div role="alert">
                    <p>We couldn’t load times for this date.</p>
                    <Button className="mt-3" onClick={() => void reloadSlots()}>Try again</Button>
                  </div>
                ) : !availability?.slots.length ? (
                  <div className="text-center py-8 px-4 bg-white/[0.04] border border-white/10 rounded-2xl">
                    <p className="text-sm text-white/70">No open times on this date.</p>
                    {!waitlistJoined ? (
                      <button
                        type="button"
                        onClick={() => setShowWaitlist(true)}
                        className="mt-2 text-sm font-medium text-white hover:underline underline-offset-4"
                      >
                        Join the waitlist and we'll text you if a spot opens →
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
                        aria-pressed={selectedSlot?.time === slot.time}
                        onClick={() => setSelectedSlot(slot)}
                        className={cn(
                          "bk-time h-11 rounded-full text-[13.5px] border transition-all duration-150 active:scale-95",
                          selectedSlot?.time === slot.time
                            ? "bg-white text-black border-white"
                            : "border-white/[0.18] bg-[rgb(28_26_23/0.5)] text-white/80 hover:border-white/35 hover:text-white"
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
          <p className="text-[15px] text-white/70 mt-3">We'll send your confirmation here.</p>

          <div className="space-y-6 max-w-xl mt-9">
            <div>
              <Label htmlFor="name" className="text-sm text-white/80 mb-2 block">Full Name</Label>
              <Input
                id="name"
                autoComplete="name"
                className="h-12 rounded-xl"
                value={contactInfo.name}
                onChange={(e) => setContactInfo({ ...contactInfo, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="phone" className="text-sm text-white/80 mb-2 block">Phone Number</Label>
              <Input
                id="phone"
                autoComplete="tel"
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
                autoComplete="email"
                type="email"
                className="h-12 rounded-xl"
                placeholder="you@example.com"
                value={contactInfo.email}
                onChange={(e) => setContactInfo({ ...contactInfo, email: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="notes" className="text-sm text-white/80 mb-2 block">
                Special Requests <span className="text-white/65 font-normal">(optional)</span>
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
          <p className="text-[15px] text-white/70 mt-3">Check your session details before confirming.</p>

          <div className="max-w-xl mt-9">
            <div className="bk-review space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[16px] font-medium text-white">{selection.group.name}</p>
                  <p className="text-[13px] text-white/70 mt-1">
                    {selection.variant.minutes} minutes
                    {selection.extras.length > 0 &&
                      ` · + ${selection.extras.map((e) => e.name).join(" + ")}`}
                  </p>
                </div>
                <span className="text-[16px] font-medium text-white">${selection.totalPrice}</span>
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
                <p className="text-[13px] text-white/70 mt-1">
                  {contactInfo.name} · {contactInfo.phone} · {contactInfo.email}
                </p>
              </div>
              <div className="h-px bg-white/[0.08]" />
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-medium text-white">Total</span>
                <span className="text-lg font-medium text-white">${selection.totalPrice}</span>
              </div>
            </div>

            {/* SMS consent (required to book) */}
            <label className="flex items-start gap-2.5 mt-6 cursor-pointer text-left">
              <input
                type="checkbox"
                checked={smsConsent}
                onChange={(e) => setSmsConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-white"
              />
              <span className="text-xs text-white/70 leading-relaxed">
                I agree to receive appointment texts (confirmations &amp; reminders) from{" "}
                {info.businessName}. Msg &amp; data rates may apply. Reply STOP to opt out.
              </span>
            </label>

            {info.depositEnabled && selection && (
              <p className="text-xs text-white/70 mt-4 leading-relaxed">
                You’ll pay ${selection.totalPrice} at checkout to confirm your booking. You’ll
                receive a full refund if you cancel at least 48 hours before your appointment.
              </p>
            )}
            {(info as { paymentMode?: string }).paymentMode === "zelle" &&
              selection &&
              !urlContext.clientPackageId && (
                <p className="text-xs text-white/70 mt-4 leading-relaxed">
                  Pay ${selection.totalPrice} by Zelle at your visit. Your confirmation will include
                  the payment code.
                </p>
              )}
            {urlContext.clientPackageId && (
              <p className="text-xs text-[var(--bk-signal)] mt-4 leading-relaxed">
                This session will be drawn from your package — no payment needed today.
              </p>
            )}
            {info.cancellationPolicy && (
              <p className="text-xs text-white/65 mt-3 leading-relaxed">{info.cancellationPolicy}</p>
            )}
          </div>
        </motion.div>
      )}

      {/* ─── Success ─────────────────────────────────────────────────── */}
      {step === "success" && (
        <motion.div
          key="success"
          {...fadeSlide}
          className="bk-success"
        >
          {intakePath && (
            <div className="max-w-xl mx-auto mt-8 rounded-2xl border border-primary/40 bg-primary/10 p-5 text-left">
              <p className="text-[15px] font-medium text-white">One more step — your intake forms</p>
              <p className="text-sm text-white/60 mt-1 leading-relaxed">
                Before your first session we need your medical history and signed liability
                waiver. It takes about three minutes — you can also do it later from the link
                in your confirmation.
              </p>
              <a
                href={intakePath}
                className="bk-intake"
              >
                Fill out my forms now
              </a>
            </div>
          )}
          {selection && selectedSlot && (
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
            <div className="max-w-xl mx-auto mt-9 bk-review flex flex-wrap items-center justify-between gap-4 text-left">
              <div>
                <p className="text-[15px] font-medium text-white">{selection.group.name}</p>
                <p className="text-[13px] text-white/70 mt-0.5">
                  {selection.totalMinutes} minutes · ${selection.totalPrice}
                </p>
              </div>
              {(info as { paymentMode?: string }).paymentMode === "zelle" && (
                <p className="text-[13px] text-white/60 shrink-0">Zelle at your visit</p>
              )}
            </div>
          )}

          <div className="max-w-xl mx-auto mt-9 text-left">
            <p className="eyebrow mb-4">What happens next</p>
            <div className="space-y-2.5 text-[14.5px] text-white/70">
              <p>Confirmation sent to {contactInfo.email || "your email"}</p>
              <p>Text reminder 24 hours before your session</p>
              <p>Please arrive 5 minutes early.</p>
            </div>
          </div>

          {/* Zelle payment card — payment is at the visit; give them the
              code now so it's saved on their phone. */}
          {(info as { paymentMode?: string }).paymentMode === "zelle" &&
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
                      <p className="text-[12.5px] text-white/70 mt-2 leading-relaxed">
                        Open Zelle in your bank app and scan the code, or send to the number above.
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

          <div className="flex flex-wrap items-center justify-start gap-3 mt-10">
            <Button
              onClick={() => {
                setStep("service");
                setIntakePath(null);
                setSelectedGroup(null);
                setSelectedEnhancements([]);
                setSelectedDate("");
                setSelectedSlot(null);
                setContactInfo({ name: "", phone: "", email: "", notes: "" });
                setSmsConsent(false);
              }}
            >
              Book Another Session
            </Button>
            <Button variant="outline" asChild>
              <a href="/">Return Home</a>
            </Button>
          </div>
        </motion.div>
      )}

      {step !== "success" && (
        <div className="bk-dock">
          {bookMutation.isError && (
            <p className="mb-2 text-sm text-[var(--bk-signal)]" role="alert">
              Booking failed. Please check your details and try again.
            </p>
          )}
          <div className="bk-actions">
            {stepIndex > 0 && (
              <button className="bk-back" onClick={goBack} disabled={bookMutation.isPending}>
                <ArrowLeft size={17} aria-hidden="true" />
                Back
              </button>
            )}
            <div className="bk-summary" aria-live="polite" aria-atomic="true">
              {selection ? (
                <>
                  <small>{selection.group.name}</small>
                  <span>{selection.totalMinutes} min · ${selection.totalPrice}</span>
                </>
              ) : (
                <span>Select a service</span>
              )}
            </div>
            <Button onClick={goNext} disabled={!canProceed() || bookMutation.isPending}>
              {bookMutation.isPending ? "Booking…" : step === "review" ?
                (info.depositEnabled ? "Continue to Payment" : "Confirm Booking") : "Continue"}
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Waitlist join dialog */}
      <Dialog open={showWaitlist} onOpenChange={setShowWaitlist}>
        <DialogContent className="bk-dialog">
          <DialogHeader>
            <DialogTitle>Join the waitlist</DialogTitle>
            <DialogDescription>
              {selection?.group.name}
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
                autoComplete="name"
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
                  autoComplete="tel"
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
                  autoComplete="email"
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
              <span className="text-xs text-white/70 leading-relaxed">
                Text me if a spot opens. Msg &amp; data rates may apply. Reply STOP to opt out.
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
function BookingShell({
  children,
  step = "service",
  firstName,
}: {
  children: React.ReactNode;
  step?: BookingStep;
  firstName?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  return (
    <div className="yb-site bk-page">
      <PublicNav />
      <main className="bk-layout" data-step={step}>
        <div className="bk-photo">
          <img src="/motion/touch.webp" alt="" />
          <div>
            <p>{step === "success" ? "Booking confirmed" : "Book a session"}</p>
            <h1 ref={heading} tabIndex={-1}>
              {STEP_TITLES[step]}{step === "success" ? `${firstName ? `, ${firstName}` : ""}.` : ""}
            </h1>
          </div>
        </div>
        <div className="bk-form">{children}</div>
      </main>
    </div>
  );
}

function BookingSkeleton() {
  return (
    <BookingShell>
      <div role="status" aria-label="Loading services">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-5 w-2/3 my-8" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-14 mt-5 w-full" />
        ))}
      </div>
    </BookingShell>
  );
}
