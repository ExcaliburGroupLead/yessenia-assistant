import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BUSINESS_TIMEZONE } from "@shared/const";
import {
  ArrowRight,
  CalendarDays,
  Clock,
  Leaf,
  LayoutDashboard,
  LogOut,
  Phone,
  Sparkles,
} from "lucide-react";
import { useLocation } from "wouter";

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

function AppointmentCard({ appt, emphasized }: { appt: CustomerAppointment; emphasized?: boolean }) {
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
      {appt.price != null && (
        <p className="text-xs text-muted-foreground mt-3">${appt.price.toFixed(2)}</p>
      )}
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
  const { data: info } = trpc.booking.info.useQuery();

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
                  <AppointmentCard key={a.id} appt={a as CustomerAppointment} emphasized={i === 0} />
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
    </div>
  );
}
