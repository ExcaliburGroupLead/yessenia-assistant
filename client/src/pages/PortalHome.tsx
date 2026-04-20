import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  Calendar,
  Check,
  Clock,
  Gift,
  Leaf,
  LogOut,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  User,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { motion } from "framer-motion";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

export default function PortalHome() {
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();

  const { data: me, isLoading } = trpc.portal.me.useQuery();
  const { data: appts } = trpc.portal.appointments.useQuery(undefined, { enabled: !!me });
  const { data: myPkgs } = trpc.portal.myPackages.useQuery(undefined, { enabled: !!me });
  const { data: availablePkgs } = trpc.portal.availablePackages.useQuery(undefined, { enabled: !!me });

  const logout = trpc.portal.logout.useMutation({
    onSuccess: () => setLocation("/portal/login"),
  });
  const purchase = trpc.portal.purchasePackage.useMutation({
    onSuccess: () => {
      toast.success("Package added to your account.");
      utils.portal.myPackages.invalidate();
    },
    onError: (e) => toast.error(e.message || "Purchase failed."),
  });
  const updateProfile = trpc.portal.updateProfile.useMutation({
    onSuccess: () => {
      toast.success("Profile updated.");
      utils.portal.me.invalidate();
    },
  });

  // Bounce to login if not authed (after load completes)
  useEffect(() => {
    if (!isLoading && !me) setLocation("/portal/login");
  }, [isLoading, me, setLocation]);

  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  useEffect(() => {
    if (me) {
      setProfileName(me.name ?? "");
      setProfilePhone(me.phone ?? "");
    }
  }, [me]);

  if (isLoading || !me) {
    return (
      <PortalShell>
        <div className="space-y-4 max-w-3xl mx-auto">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </PortalShell>
    );
  }

  const firstName = (me.name ?? "").split(" ")[0] || "there";
  const nextAppt = appts?.upcoming?.[0];

  return (
    <PortalShell
      right={
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground hidden sm:block">{me.email}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="gap-1.5"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </Button>
        </div>
      }
    >
      {/* Greeting */}
      <div className="max-w-3xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-10"
        >
          <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-2">
            Welcome back
          </p>
          <h1 className="text-4xl sm:text-5xl font-medium tracking-tight" style={serif}>
            Hi, {firstName}.
          </h1>

          {nextAppt ? (
            <div className="mt-6 p-5 rounded-2xl border bg-gradient-to-br from-primary/5 to-accent/10 border-primary/15">
              <p className="text-xs uppercase tracking-[0.18em] text-primary font-medium mb-2">
                Next session
              </p>
              <p className="text-lg font-medium" style={serif}>
                {nextAppt.serviceType}
              </p>
              <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                {new Date(nextAppt.startTime).toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}{" "}
                at{" "}
                {new Date(nextAppt.startTime).toLocaleTimeString("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
            </div>
          ) : (
            <div className="mt-6 p-5 rounded-2xl border bg-card flex items-center justify-between">
              <div>
                <p className="font-medium text-sm">No upcoming sessions.</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Ready for your next visit?
                </p>
              </div>
              <Button asChild size="sm" className="gap-1.5">
                <a href="/book">
                  <Plus className="h-3.5 w-3.5" />
                  Book now
                </a>
              </Button>
            </div>
          )}
        </motion.div>

        <Tabs defaultValue="appointments">
          <TabsList className="mb-6">
            <TabsTrigger value="appointments" className="gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              Appointments
            </TabsTrigger>
            <TabsTrigger value="packages" className="gap-1.5">
              <Package className="h-3.5 w-3.5" />
              Packages
            </TabsTrigger>
            <TabsTrigger value="profile" className="gap-1.5">
              <User className="h-3.5 w-3.5" />
              Profile
            </TabsTrigger>
          </TabsList>

          {/* Appointments */}
          <TabsContent value="appointments" className="space-y-6">
            <Section title="Upcoming">
              {appts?.upcoming && appts.upcoming.length > 0 ? (
                <div className="space-y-2">
                  {appts.upcoming.map((a) => (
                    <ApptRow key={a.id} appt={a} future />
                  ))}
                </div>
              ) : (
                <EmptyRow message="Nothing scheduled." cta="Book a session" href="/book" />
              )}
            </Section>

            <Section title="Past sessions">
              {appts?.past && appts.past.length > 0 ? (
                <div className="space-y-2">
                  {appts.past.slice(0, 20).map((a) => (
                    <ApptRow key={a.id} appt={a} />
                  ))}
                </div>
              ) : (
                <EmptyRow message="No past sessions yet." />
              )}
            </Section>
          </TabsContent>

          {/* Packages */}
          <TabsContent value="packages" className="space-y-6">
            <Section title="My packages">
              {myPkgs && myPkgs.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {myPkgs.map((p) => {
                    const pct = p.sessionsTotal > 0 ? (p.sessionsRemaining / p.sessionsTotal) * 100 : 0;
                    return (
                      <div
                        key={p.id}
                        className={cn(
                          "rounded-xl border p-4 bg-card",
                          p.status !== "active" && "opacity-60",
                        )}
                      >
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <h3 className="font-medium text-sm leading-snug" style={serif}>
                            {p.packageName}
                          </h3>
                          <span className="text-xs uppercase tracking-wider text-muted-foreground">
                            {p.status}
                          </span>
                        </div>
                        <div className="flex items-end justify-between mb-2">
                          <span className="text-3xl font-medium tabular-nums" style={serif}>
                            {p.sessionsRemaining}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            of {p.sessionsTotal} left
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-primary to-accent"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {p.expiresAt && (
                          <p className="text-[11px] text-muted-foreground mt-3">
                            Expires {new Date(p.expiresAt).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyRow message="You haven't purchased a package yet." />
              )}
            </Section>

            <Section title="Available packages" icon={ShoppingBag}>
              {availablePkgs && availablePkgs.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {availablePkgs.map((pkg) => (
                    <div key={pkg.id} className="rounded-xl border bg-card p-4 flex flex-col">
                      <h3 className="font-medium text-base leading-snug" style={serif}>
                        {pkg.name}
                      </h3>
                      {pkg.description && (
                        <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                          {pkg.description}
                        </p>
                      )}
                      <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Gift className="h-3 w-3" />
                          {pkg.sessionCount} sessions
                        </span>
                        {pkg.expiresAfterDays && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            expires in {pkg.expiresAfterDays} days
                          </span>
                        )}
                      </div>
                      <div className="mt-4 pt-4 border-t border-border/60 flex items-center justify-between">
                        <span className="text-lg font-semibold tabular-nums text-primary">
                          ${pkg.price}
                        </span>
                        <Button
                          size="sm"
                          onClick={() => purchase.mutate({ packageId: pkg.id })}
                          disabled={purchase.isPending}
                          className="gap-1.5"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Purchase
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyRow message="No packages available right now." />
              )}
            </Section>
          </TabsContent>

          {/* Profile */}
          <TabsContent value="profile" className="space-y-4">
            <Section title="Your info">
              <div className="space-y-4 max-w-md">
                <div>
                  <Label className="text-sm font-medium mb-1.5">Name</Label>
                  <Input value={profileName} onChange={(e) => setProfileName(e.target.value)} />
                </div>
                <div>
                  <Label className="text-sm font-medium mb-1.5">Phone</Label>
                  <Input
                    type="tel"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="(555) 123-4567"
                  />
                </div>
                <div>
                  <Label className="text-sm font-medium mb-1.5">Email</Label>
                  <Input value={me.email ?? ""} disabled />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Email is used for sign-in and can't be changed here. Contact us to update.
                  </p>
                </div>
                <Button
                  onClick={() =>
                    updateProfile.mutate({ name: profileName, phone: profilePhone })
                  }
                  disabled={updateProfile.isPending}
                  className="gap-1.5"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save changes
                </Button>
              </div>
            </Section>
          </TabsContent>
        </Tabs>
      </div>
    </PortalShell>
  );
}

// ─── UI atoms ──────────────────────────────────────────────────────────────

function Section({
  title,
  icon: Icon = Sparkles,
  children,
}: {
  title: string;
  icon?: typeof Calendar;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <Icon className="h-3.5 w-3.5 text-primary" />
        <h2 className="text-xs uppercase tracking-[0.18em] text-muted-foreground font-medium">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function ApptRow({ appt, future }: { appt: any; future?: boolean }) {
  const d = new Date(appt.startTime);
  return (
    <div className="flex items-center gap-4 p-4 rounded-xl border bg-card">
      <div
        className={cn(
          "h-11 w-11 rounded-lg flex items-center justify-center shrink-0",
          future ? "bg-gradient-to-br from-primary/10 to-accent/15 ring-1 ring-primary/10" : "bg-muted",
        )}
      >
        <Calendar className={cn("h-4 w-4", future ? "text-primary" : "text-muted-foreground")} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm truncate">{appt.serviceType}</p>
        <p className="text-xs text-muted-foreground">
          {d.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
          {" · "}
          {d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
          {" · "}
          {appt.durationMinutes} min
        </p>
      </div>
      <span className="text-xs text-muted-foreground uppercase tracking-wider shrink-0">
        {appt.status}
      </span>
    </div>
  );
}

function EmptyRow({ message, cta, href }: { message: string; cta?: string; href?: string }) {
  return (
    <div className="rounded-xl border border-dashed bg-muted/20 p-8 text-center">
      <p className="text-sm text-muted-foreground">{message}</p>
      {cta && href && (
        <Button asChild variant="outline" size="sm" className="mt-4">
          <a href={href}>{cta}</a>
        </Button>
      )}
    </div>
  );
}

function PortalShell({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />
      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/portal" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm" style={serif}>
              Yessenia's Bodywork
            </span>
          </a>
          {right}
        </div>
      </header>
      <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-14">
        {children}
      </main>
      <footer className="border-t py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Your client portal
          </span>
          <div className="flex items-center gap-4">
            <a href="/book" className="hover:text-foreground transition-colors">Book</a>
            <a href="/contact" className="hover:text-foreground transition-colors">Contact</a>
            <a href="/privacy" className="hover:text-foreground transition-colors">Privacy</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
