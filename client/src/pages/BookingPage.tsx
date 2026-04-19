import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  Leaf,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

// ─── Types ──────────────────────────────────────────────────────────────────
type Service = {
  name: string;
  durationMinutes: number;
  price: number;
  description: string;
};

type TimeSlot = {
  time: string;
  display: string;
};

type BookingStep = "service" | "datetime" | "contact" | "confirm" | "success";

const STEP_ORDER: BookingStep[] = ["service", "datetime", "contact", "confirm", "success"];

const STEP_LABELS: Record<BookingStep, string> = {
  service: "Service",
  datetime: "Date & Time",
  contact: "Details",
  confirm: "Review",
  success: "Booked",
};

// ─── Animation Variants ─────────────────────────────────────────────────────
const fadeSlide = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
};

const stagger = {
  animate: { transition: { staggerChildren: 0.06 } },
};

const itemFade = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
};

// ─── Service Icons ──────────────────────────────────────────────────────────
function getServiceIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes("deep tissue")) return "💪";
  if (n.includes("hot stone")) return "🪨";
  if (n.includes("prenatal")) return "🤱";
  if (n.includes("sports")) return "🏃";
  if (n.includes("aromatherapy")) return "🌿";
  if (n.includes("swedish")) return "🧘";
  return "✨";
}

// ─── Calendar Helpers ───────────────────────────────────────────────────────
function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

function formatDate(date: Date) {
  return date.toISOString().split("T")[0];
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ─── Main Component ─────────────────────────────────────────────────────────
export default function BookingPage() {
  const [step, setStep] = useState<BookingStep>("service");
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [contactInfo, setContactInfo] = useState({ name: "", phone: "", email: "", notes: "" });
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const { data: info, isLoading: infoLoading } = trpc.booking.info.useQuery();

  const { data: availability, isLoading: slotsLoading } = trpc.booking.availability.useQuery(
    { date: selectedDate, durationMinutes: selectedService?.durationMinutes ?? 60 },
    { enabled: !!selectedDate && !!selectedService }
  );

  const bookMutation = trpc.booking.create.useMutation({
    onSuccess: () => setStep("success"),
  });

  const stepIndex = STEP_ORDER.indexOf(step);

  const canProceed = useCallback(() => {
    switch (step) {
      case "service": return !!selectedService;
      case "datetime": return !!selectedDate && !!selectedSlot;
      case "contact": return contactInfo.name.trim() !== "" && contactInfo.phone.trim() !== "" && contactInfo.email.includes("@");
      default: return true;
    }
  }, [step, selectedService, selectedDate, selectedSlot, contactInfo]);

  const goNext = () => {
    if (step === "confirm") {
      if (!selectedService || !selectedSlot) return;
      bookMutation.mutate({
        name: contactInfo.name,
        phone: contactInfo.phone,
        email: contactInfo.email,
        serviceName: selectedService.name,
        durationMinutes: selectedService.durationMinutes,
        price: selectedService.price,
        startTime: selectedSlot.time,
        notes: contactInfo.notes || undefined,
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

  // ─── Business Hours for Calendar ────────────────────────────────────────
  const enabledDays = useMemo(() => {
    if (!info?.businessHours) return new Set<string>();
    const enabled = new Set<string>();
    for (const [day, config] of Object.entries(info.businessHours)) {
      if (config.enabled) enabled.add(day);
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

  if (infoLoading) {
    return <BookingSkeleton />;
  }

  if (!info) {
    return (
      <BookingShell>
        <div className="flex flex-col items-center justify-center py-24 text-center gap-4">
          <Leaf className="h-12 w-12 text-muted-foreground/40" />
          <p className="text-muted-foreground">Online booking is not available at this time.</p>
        </div>
      </BookingShell>
    );
  }

  return (
    <BookingShell>
      {/* Progress */}
      {step !== "success" && (
        <div className="mb-10">
          <div className="flex items-center justify-between mb-3">
            {STEP_ORDER.slice(0, 4).map((s, i) => (
              <div
                key={s}
                className={cn(
                  "text-[10px] uppercase tracking-[0.18em] font-medium transition-colors duration-300",
                  i <= stepIndex ? "text-primary" : "text-muted-foreground/60",
                )}
              >
                {STEP_LABELS[s]}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {STEP_ORDER.slice(0, 4).map((s, i) => (
              <div
                key={s}
                className={cn(
                  "h-1 flex-1 rounded-full transition-all duration-500",
                  i < stepIndex
                    ? "bg-primary"
                    : i === stepIndex
                      ? "bg-gradient-to-r from-primary to-accent"
                      : "bg-border",
                )}
              />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {/* ─── Step 1: Service Selection ──────────────────────────────── */}
        {step === "service" && (
          <motion.div key="service" {...fadeSlide}>
            <div className="text-center mb-10">
              <p className="text-[10px] uppercase tracking-[0.22em] text-primary font-medium mb-3">Step one</p>
              <h2 className="text-3xl sm:text-4xl font-medium tracking-tight serif-heading">
                Choose your service
              </h2>
              <p className="text-muted-foreground mt-3 text-sm max-w-sm mx-auto leading-relaxed">
                Every session is tailored — pick the starting point and we'll shape the rest together.
              </p>
            </div>

            <motion.div
              className="grid gap-4 sm:grid-cols-2"
              variants={stagger}
              initial="initial"
              animate="animate"
            >
              {info.services.map((service: Service) => {
                const isSelected = selectedService?.name === service.name;
                return (
                  <motion.div key={service.name} variants={itemFade}>
                    <button
                      onClick={() => {
                        setSelectedService(service);
                        setTimeout(() => setStep("datetime"), 300);
                      }}
                      className={cn(
                        "group relative w-full text-left p-5 rounded-2xl border transition-all duration-300 overflow-hidden",
                        "hover:border-primary/40 hover:shadow-xl hover:shadow-primary/5 hover:-translate-y-0.5",
                        "active:scale-[0.99] active:translate-y-0",
                        isSelected
                          ? "border-primary bg-primary/5 shadow-lg shadow-primary/10 ring-1 ring-primary/20"
                          : "border-border bg-card",
                      )}
                    >
                      {/* Top gradient accent on hover */}
                      <div
                        className={cn(
                          "absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent transition-opacity",
                          isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                        )}
                      />

                      <div className="flex items-start gap-4">
                        <div
                          className={cn(
                            "h-12 w-12 rounded-xl flex items-center justify-center text-2xl shrink-0 transition-colors",
                            isSelected
                              ? "bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/15"
                              : "bg-secondary group-hover:bg-primary/5",
                          )}
                        >
                          {getServiceIcon(service.name)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-medium text-base leading-tight serif-heading">{service.name}</h3>
                            <span className="font-semibold text-primary text-sm whitespace-nowrap tabular-nums">
                              ${service.price}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-2 leading-relaxed line-clamp-2">
                            {service.description}
                          </p>
                          <div className="flex items-center gap-3 mt-3 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {service.durationMinutes} min
                            </span>
                            <span
                              className={cn(
                                "ml-auto inline-flex items-center gap-1 font-medium transition-all",
                                isSelected
                                  ? "text-primary opacity-100"
                                  : "text-primary opacity-0 group-hover:opacity-100 translate-x-[-4px] group-hover:translate-x-0",
                              )}
                            >
                              Select
                              <ArrowRight className="h-3 w-3" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  </motion.div>
                );
              })}
            </motion.div>
          </motion.div>
        )}

        {/* ─── Step 2: Date & Time ────────────────────────────────────── */}
        {step === "datetime" && (
          <motion.div key="datetime" {...fadeSlide}>
            <div className="text-center mb-6">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight serif-heading">
                Pick a Date & Time
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                {selectedService?.name} · {selectedService?.durationMinutes} min · ${selectedService?.price}
              </p>
            </div>

            {/* Calendar */}
            <div className="bg-card rounded-xl border p-4 sm:p-5 mb-5">
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={() => {
                    const prev = calMonth.month === 0
                      ? { year: calMonth.year - 1, month: 11 }
                      : { year: calMonth.year, month: calMonth.month - 1 };
                    setCalMonth(prev);
                  }}
                  className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="font-medium text-sm serif-heading">
                  {MONTH_NAMES[calMonth.month]} {calMonth.year}
                </h3>
                <button
                  onClick={() => {
                    const next = calMonth.month === 11
                      ? { year: calMonth.year + 1, month: 0 }
                      : { year: calMonth.year, month: calMonth.month + 1 };
                    setCalMonth(next);
                  }}
                  className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Day headers */}
              <div className="grid grid-cols-7 gap-1 mb-1">
                {DAY_HEADERS.map((d) => (
                  <div key={d} className="text-center text-xs font-medium text-muted-foreground py-1.5">
                    {d}
                  </div>
                ))}
              </div>

              {/* Calendar grid */}
              <div className="grid grid-cols-7 gap-1">
                {/* Empty cells for first week offset */}
                {Array.from({ length: getFirstDayOfWeek(calMonth.year, calMonth.month) }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}
                {/* Day cells */}
                {Array.from({ length: getDaysInMonth(calMonth.year, calMonth.month) }).map((_, i) => {
                  const day = i + 1;
                  const dateStr = formatDate(new Date(calMonth.year, calMonth.month, day));
                  const enabled = isDayEnabled(calMonth.year, calMonth.month, day);
                  const isSelected = selectedDate === dateStr;
                  const isToday = dateStr === formatDate(new Date());

                  return (
                    <button
                      key={day}
                      disabled={!enabled}
                      onClick={() => {
                        setSelectedDate(dateStr);
                        setSelectedSlot(null);
                      }}
                      className={cn(
                        "h-9 sm:h-10 rounded-lg text-sm font-medium transition-all duration-150",
                        enabled
                          ? "hover:bg-primary/10 active:scale-95"
                          : "text-muted-foreground/30 cursor-not-allowed",
                        isSelected && "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
                        !isSelected && isToday && "ring-1 ring-primary/40 text-primary font-semibold"
                      )}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time Slots */}
            {selectedDate && (
              <motion.div {...fadeSlide}>
                <h4 className="font-medium text-sm mb-3 text-muted-foreground flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5" />
                  Available times for{" "}
                  {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </h4>

                {slotsLoading ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <Skeleton key={i} className="h-10 rounded-lg" />
                    ))}
                  </div>
                ) : !availability?.slots.length ? (
                  <div className="text-center py-8 text-sm text-muted-foreground bg-muted/30 rounded-xl">
                    No available slots on this date. Please try another day.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {availability.slots.map((slot: TimeSlot) => (
                      <button
                        key={slot.time}
                        onClick={() => setSelectedSlot(slot)}
                        className={cn(
                          "h-10 rounded-lg text-sm font-medium border transition-all duration-150",
                          "hover:border-primary/40 active:scale-95",
                          selectedSlot?.time === slot.time
                            ? "bg-primary text-primary-foreground border-primary shadow-sm"
                            : "border-border hover:bg-primary/5"
                        )}
                      >
                        {slot.display}
                      </button>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </motion.div>
        )}

        {/* ─── Step 3: Contact Info ───────────────────────────────────── */}
        {step === "contact" && (
          <motion.div key="contact" {...fadeSlide}>
            <div className="text-center mb-6">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight serif-heading">
                Your Information
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                We'll send your confirmation here
              </p>
            </div>

            <div className="space-y-4 max-w-md mx-auto">
              <div>
                <Label htmlFor="name" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  Full Name
                </Label>
                <Input
                  id="name"
                  placeholder="Your name"
                  value={contactInfo.name}
                  onChange={(e) => setContactInfo({ ...contactInfo, name: e.target.value })}
                  className="h-11"
                />
              </div>
              <div>
                <Label htmlFor="phone" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                  Phone Number
                </Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="(555) 123-4567"
                  value={contactInfo.phone}
                  onChange={(e) => setContactInfo({ ...contactInfo, phone: e.target.value })}
                  className="h-11"
                />
              </div>
              <div>
                <Label htmlFor="email" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                  Email Address
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={contactInfo.email}
                  onChange={(e) => setContactInfo({ ...contactInfo, email: e.target.value })}
                  className="h-11"
                />
              </div>
              <div>
                <Label htmlFor="notes" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                  Special Requests
                  <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Textarea
                  id="notes"
                  placeholder="Any allergies, preferences, or areas of focus..."
                  value={contactInfo.notes}
                  onChange={(e) => setContactInfo({ ...contactInfo, notes: e.target.value })}
                  rows={3}
                />
              </div>
            </div>
          </motion.div>
        )}

        {/* ─── Step 4: Confirmation ──────────────────────────────────── */}
        {step === "confirm" && selectedService && selectedSlot && (
          <motion.div key="confirm" {...fadeSlide}>
            <div className="text-center mb-6">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight serif-heading">
                Confirm Your Booking
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                Please review your appointment details
              </p>
            </div>

            <div className="max-w-md mx-auto">
              <div className="bg-card rounded-xl border p-5 space-y-4">
                {/* Service */}
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-lg">
                    {getServiceIcon(selectedService.name)}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{selectedService.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {selectedService.durationMinutes} minutes
                    </p>
                  </div>
                  <span className="ml-auto font-semibold text-primary">${selectedService.price}</span>
                </div>

                <div className="h-px bg-border" />

                {/* Date & Time */}
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-accent/20 flex items-center justify-center shrink-0">
                    <Calendar className="h-4 w-4 text-accent-foreground" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">
                      {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{selectedSlot.display}</p>
                  </div>
                </div>

                <div className="h-px bg-border" />

                {/* Contact */}
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                    <User className="h-4 w-4 text-secondary-foreground" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">{contactInfo.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {contactInfo.phone} · {contactInfo.email}
                    </p>
                  </div>
                </div>

                {contactInfo.notes && (
                  <>
                    <div className="h-px bg-border" />
                    <div className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Notes:</span> {contactInfo.notes}
                    </div>
                  </>
                )}
              </div>

              {/* Cancellation Policy */}
              {info.cancellationPolicy && (
                <p className="text-xs text-muted-foreground text-center mt-4 px-4 leading-relaxed">
                  {info.cancellationPolicy}
                </p>
              )}
            </div>
          </motion.div>
        )}

        {/* ─── Step 5: Success ───────────────────────────────────────── */}
        {step === "success" && selectedService && selectedSlot && (
          <motion.div
            key="success"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="text-center pt-4 pb-2">
              <motion.div
                initial={{ scale: 0, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ delay: 0.15, type: "spring", stiffness: 180, damping: 14 }}
                className="relative mx-auto h-20 w-20 mb-7"
              >
                <div className="absolute inset-0 rounded-full bg-primary/10 animate-ping" />
                <div className="relative h-20 w-20 rounded-full bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center shadow-lg shadow-primary/30">
                  <Check className="h-10 w-10 text-primary-foreground" strokeWidth={3} />
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
              >
                <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-3">Confirmed</p>
                <h2 className="text-3xl sm:text-4xl font-medium tracking-tight serif-heading mb-4">
                  You're all set, {contactInfo.name.split(" ")[0] || "friend"}.
                </h2>
                <p className="text-muted-foreground text-sm sm:text-base max-w-sm mx-auto leading-relaxed">
                  See you{" "}
                  <span className="text-foreground font-medium">
                    {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>{" "}
                  at{" "}
                  <span className="text-foreground font-medium">{selectedSlot.display}</span>.
                </p>
              </motion.div>
            </div>

            {/* Details card */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45 }}
              className="max-w-md mx-auto mt-8 rounded-2xl border bg-card p-5 sm:p-6 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-primary/10 to-accent/15 flex items-center justify-center text-xl shrink-0 ring-1 ring-primary/10">
                  {getServiceIcon(selectedService.name)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm">{selectedService.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selectedService.durationMinutes} min · ${selectedService.price}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 shrink-0"
                  asChild
                >
                  <a
                    href={buildIcsDataUrl({
                      title: `${selectedService.name} · ${info?.businessName ?? "Yessenia's Bodywork"}`,
                      startISO: selectedSlot.time,
                      durationMinutes: selectedService.durationMinutes,
                      description: `Booked via ${info?.businessName ?? "Yessenia's Bodywork"}.${contactInfo.notes ? ` Notes: ${contactInfo.notes}` : ""}`,
                      location: (info as any)?.address ?? undefined,
                    })}
                    download="appointment.ics"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Add to calendar
                  </a>
                </Button>
              </div>
            </motion.div>

            {/* What happens next */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.55 }}
              className="max-w-md mx-auto mt-5 rounded-2xl border border-primary/15 bg-primary/5 p-5"
            >
              <p className="text-xs uppercase tracking-[0.18em] text-primary font-medium mb-3">
                What happens next
              </p>
              <ul className="space-y-2.5 text-sm text-foreground/90">
                <li className="flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  Confirmation sent to <span className="font-medium">{contactInfo.email}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  Text reminder 24 hours before your session
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  Arrive 5 minutes early — tea is on us
                </li>
              </ul>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.75 }}
              className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-8"
            >
              <Button
                onClick={() => {
                  setStep("service");
                  setSelectedService(null);
                  setSelectedDate("");
                  setSelectedSlot(null);
                  setContactInfo({ name: "", phone: "", email: "", notes: "" });
                }}
                variant="outline"
                size="lg"
                className="gap-1.5"
              >
                Book another session
              </Button>
              <Button variant="ghost" size="lg" asChild>
                <a href="/">Return home</a>
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Navigation Bar ─────────────────────────────────────────────── */}
      {step !== "success" && (
        <div className="flex items-center justify-between mt-8 pt-6 border-t">
          {stepIndex > 0 ? (
            <Button variant="ghost" onClick={goBack} size="sm" className="gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Button>
          ) : (
            <div />
          )}

          {step !== "service" && (
            <Button
              onClick={goNext}
              disabled={!canProceed() || bookMutation.isPending}
              size="sm"
              className="gap-1.5 min-w-[120px]"
            >
              {bookMutation.isPending ? (
                <span className="flex items-center gap-2">
                  <span className="h-3.5 w-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                  Booking...
                </span>
              ) : step === "confirm" ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Confirm Booking
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          )}
        </div>
      )}

      {bookMutation.isError && (
        <motion.p
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-destructive text-sm text-center mt-4"
        >
          Something went wrong. Please try again.
        </motion.p>
      )}
    </BookingShell>
  );
}

// ─── Shell Layout ───────────────────────────────────────────────────────────
function BookingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen bg-background overflow-hidden">
      {/* Decorative background gradients */}
      <div className="absolute inset-0 -z-10 pointer-events-none">
        <div className="absolute -top-40 -right-32 h-[30rem] w-[30rem] rounded-full bg-accent/10 blur-3xl" />
        <div className="absolute top-1/3 -left-40 h-96 w-96 rounded-full bg-primary/5 blur-3xl" />
      </div>

      {/* Decorative top bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Header */}
      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center transition-all group-hover:ring-primary/30">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm serif-heading">
              Yessenia's Bodywork
            </span>
          </a>
          <a
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to site
          </a>
        </div>
      </header>

      {/* Content */}
      <div className="relative max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {children}

        {/* Trust strip */}
        <div className="mt-12 pt-6 border-t border-border/60 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3 text-primary" />
            Licensed & insured
          </span>
          <span className="h-2.5 w-px bg-border" />
          <span className="inline-flex items-center gap-1.5">
            <Check className="h-3 w-3 text-primary" />
            Free cancellation up to 24h before
          </span>
          <span className="hidden sm:block h-2.5 w-px bg-border" />
          <span className="hidden sm:inline-flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-primary" />
            Secure booking
          </span>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t mt-auto">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessenia's Bodywork</p>
          <div className="flex items-center gap-4">
            <a href="/privacy" className="hover:text-foreground transition-colors">Privacy</a>
            <a href="/terms" className="hover:text-foreground transition-colors">Terms</a>
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3 w-3" />
              Powered by Yessenia AI
            </span>
          </div>
        </div>
      </footer>

      <style>{`
        .serif-heading {
          font-family: 'Cormorant Garamond', Georgia, serif;
        }
      `}</style>
    </div>
  );
}

// ─── ICS Calendar File Builder ──────────────────────────────────────────────
function buildIcsDataUrl(opts: {
  title: string;
  startISO: string;
  durationMinutes: number;
  description?: string;
  location?: string;
}) {
  const start = new Date(opts.startISO);
  const end = new Date(start.getTime() + opts.durationMinutes * 60_000);
  const toIcs = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/[\\,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Yessenia Bodywork//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${Date.now()}-yessenia@booking`,
    `DTSTAMP:${toIcs(new Date())}`,
    `DTSTART:${toIcs(start)}`,
    `DTEND:${toIcs(end)}`,
    `SUMMARY:${esc(opts.title)}`,
    opts.description ? `DESCRIPTION:${esc(opts.description)}` : "",
    opts.location ? `LOCATION:${esc(opts.location)}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}

// ─── Loading Skeleton ───────────────────────────────────────────────────────
function BookingSkeleton() {
  return (
    <BookingShell>
      <div className="space-y-6">
        <div className="text-center">
          <Skeleton className="h-8 w-48 mx-auto mb-3" />
          <Skeleton className="h-4 w-64 mx-auto" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      </div>
    </BookingShell>
  );
}
