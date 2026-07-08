import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  Leaf,
  Mail,
  MapPin,
  Phone,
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

// ─── Animation Variants ─────────────────────────────────────────────────────
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const fadeSlide = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.3, ease: EASE },
};

const stagger = {
  animate: { transition: { staggerChildren: 0.06 } },
};

const itemFade = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: EASE },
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
  const [smsConsent, setSmsConsent] = useState(false);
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
    onSuccess: (data) => {
      // When a deposit is required, the server returns a Stripe Checkout URL —
      // redirect there; the success screen shows after payment returns.
      const url = (data as { checkoutUrl?: string } | undefined)?.checkoutUrl;
      if (url) {
        window.location.href = url;
        return;
      }
      setStep("success");
    },
  });

  // Returning from Stripe Checkout after paying the deposit.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deposit") === "success") {
      setStep("success");
    }
  }, []);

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

  // A new date selection clears any prior "joined" state.
  useEffect(() => {
    setWaitlistJoined(false);
  }, [selectedDate]);

  const submitWaitlist = () => {
    if (!selectedService || !selectedDate) return;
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
      serviceName: selectedService.name,
      durationMinutes: selectedService.durationMinutes,
      price: selectedService.price,
      preferredDate: selectedDate,
      notes: contactInfo.notes || undefined,
      smsConsent,
    });
  };

  const stepIndex = STEP_ORDER.indexOf(step);

  const canProceed = useCallback(() => {
    switch (step) {
      case "service": return !!selectedService;
      case "datetime": return !!selectedDate && !!selectedSlot;
      case "contact": return contactInfo.name.trim() !== "" && contactInfo.phone.trim() !== "" && contactInfo.email.includes("@");
      case "confirm": return smsConsent;
      default: return true;
    }
  }, [step, selectedService, selectedDate, selectedSlot, contactInfo, smsConsent]);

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
        smsConsent,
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
        <div className="flex items-center justify-center gap-2 mb-8">
          {STEP_ORDER.slice(0, 4).map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <div
                className={cn(
                  "h-2 rounded-full transition-all duration-500",
                  i <= stepIndex ? "bg-primary" : "bg-border",
                  i === stepIndex ? "w-8" : "w-2"
                )}
              />
            </div>
          ))}
        </div>
      )}

      <AnimatePresence mode="wait">
        {/* ─── Step 1: Service Selection ──────────────────────────────── */}
        {step === "service" && (
          <motion.div key="service" {...fadeSlide}>
            <div className="text-center mb-8">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight serif-heading">
                Choose Your Service
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                Select the massage that's right for you
              </p>
            </div>

            <motion.div
              className="grid gap-3 sm:grid-cols-2"
              variants={stagger}
              initial="initial"
              animate="animate"
            >
              {info.services.map((service: Service) => (
                <motion.div key={service.name} variants={itemFade}>
                  <button
                    onClick={() => {
                      setSelectedService(service);
                      // Auto-advance after brief delay
                      setTimeout(() => setStep("datetime"), 300);
                    }}
                    className={cn(
                      "w-full text-left p-4 rounded-xl border-2 transition-all duration-200",
                      "hover:border-primary/40 hover:shadow-md hover:shadow-primary/5",
                      "active:scale-[0.98]",
                      selectedService?.name === service.name
                        ? "border-primary bg-primary/5 shadow-md shadow-primary/10"
                        : "border-border bg-card"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-2xl mt-0.5">{getServiceIcon(service.name)}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-medium text-sm leading-tight">{service.name}</h3>
                          <span className="font-semibold text-primary text-sm whitespace-nowrap">
                            ${service.price}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2">
                          {service.description}
                        </p>
                        <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          <span>{service.durationMinutes} min</span>
                        </div>
                      </div>
                    </div>
                  </button>
                </motion.div>
              ))}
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
                  <div className="text-center py-8 px-4 bg-muted/30 rounded-xl">
                    <p className="text-sm text-muted-foreground">
                      No open times on this date.
                    </p>
                    {!waitlistJoined ? (
                      <button
                        type="button"
                        onClick={() => setShowWaitlist(true)}
                        className="mt-2 text-sm font-medium text-primary hover:underline underline-offset-2"
                      >
                        Join the waitlist — we'll text you if a spot opens →
                      </button>
                    ) : (
                      <p className="mt-2 text-sm text-primary font-medium">
                        ✓ You're on the waitlist for this date. We'll be in touch!
                      </p>
                    )}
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

              {/* SMS consent (required to book) */}
              <label className="flex items-start gap-2.5 mt-5 px-1 cursor-pointer text-left">
                <input
                  type="checkbox"
                  checked={smsConsent}
                  onChange={(e) => setSmsConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary"
                />
                <span className="text-xs text-muted-foreground leading-relaxed">
                  I agree to receive appointment texts (confirmations &amp; reminders) from{" "}
                  {info.businessName}. Msg &amp; data rates may apply. Reply STOP to opt out.
                </span>
              </label>

              {/* Deposit + refund policy (only when deposits are enabled) */}
              {info.depositEnabled && info.depositAmountCents != null && (
                <p className="text-xs text-muted-foreground text-center mt-3 px-4 leading-relaxed">
                  A ${(info.depositAmountCents / 100).toFixed(2)} deposit is required to confirm your
                  booking — you'll be taken to a secure checkout next. It's refundable if you cancel at
                  least 48 hours before your appointment.
                </p>
              )}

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
        {step === "success" && (
          <motion.div
            key="success"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE }}
          >
            <div className="text-center py-8">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.2, type: "spring", stiffness: 200, damping: 15 }}
                className="mx-auto h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mb-6"
              >
                <Check className="h-8 w-8 text-primary" />
              </motion.div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight serif-heading mb-3">
                You're All Set!
              </h2>
              <p className="text-muted-foreground text-sm max-w-sm mx-auto mb-2">
                Your {selectedService?.name} has been booked
                {selectedSlot && (
                  <>
                    {" "}for{" "}
                    <span className="font-medium text-foreground">
                      {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      })}
                    </span>{" "}
                    at{" "}
                    <span className="font-medium text-foreground">{selectedSlot.display}</span>
                  </>
                )}
                .
              </p>
              <p className="text-xs text-muted-foreground mb-8">
                A confirmation has been sent to {contactInfo.email}
              </p>
              <Button
                onClick={() => {
                  setStep("service");
                  setSelectedService(null);
                  setSelectedDate("");
                  setSelectedSlot(null);
                  setContactInfo({ name: "", phone: "", email: "", notes: "" });
                  setSmsConsent(false);
                }}
                variant="outline"
                size="lg"
              >
                Book Another Appointment
              </Button>
            </div>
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
                  {info.depositEnabled ? "Continue to Payment" : "Confirm Booking"}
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

      {/* Waitlist join dialog */}
      <Dialog open={showWaitlist} onOpenChange={setShowWaitlist}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join the waitlist</DialogTitle>
            <DialogDescription>
              {selectedService?.name}
              {selectedDate &&
                ` · ${new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}`}
              . If a spot opens that day, we'll text and email you a booking link — first come, first served.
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
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-input accent-primary"
              />
              <span className="text-xs text-muted-foreground leading-relaxed">
                Text me if a spot opens. Msg &amp; data rates may apply; reply STOP to opt out.
              </span>
            </label>
            <Button
              className="w-full"
              onClick={submitWaitlist}
              disabled={waitlistMutation.isPending}
            >
              {waitlistMutation.isPending ? "Joining…" : "Join waitlist"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </BookingShell>
  );
}

// ─── Shell Layout ───────────────────────────────────────────────────────────
function BookingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      {/* Decorative top bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center transition-colors group-hover:bg-primary/20">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm serif-heading">
              Yessenia's Massage Therapy
            </span>
          </a>
          <a
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Back to site
          </a>
        </div>
      </header>

      {/* Content */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {children}
      </div>

      {/* Footer */}
      <footer className="border-t mt-auto">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessenia's Massage Therapy</p>
          <p className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Powered by Yessenia AI
          </p>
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
