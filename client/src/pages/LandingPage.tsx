import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  ArrowRight,
  Calendar,
  Clock,
  Leaf,
  MapPin,
  MessageSquare,
  Phone,
  Sparkles,
  Star,
} from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";

export default function LandingPage() {
  const [, setLocation] = useLocation();
  const { user, loading } = useAuth();

  // If logged in, go straight to dashboard
  useEffect(() => {
    if (!loading && user) {
      setLocation("/inbox");
    }
  }, [loading, user, setLocation]);

  // Pull public business info
  const { data: info } = trpc.booking.info.useQuery();

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top accent bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Nav */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span
              className="font-semibold text-sm"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1rem" }}
            >
              {info?.businessName ?? "Yessenia's Massage Therapy"}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" asChild>
              <a href="/login">Sign in</a>
            </Button>
            <Button size="sm" className="gap-1.5" asChild>
              <a href="/book">
                <Calendar className="h-3.5 w-3.5" />
                Book now
              </a>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="py-20 sm:py-28 px-4">
        <div className="max-w-2xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-medium mb-6">
            <Sparkles className="h-3 w-3" />
            Now accepting online bookings
          </div>
          <h1
            className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.15]"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Relax. Restore.{" "}
            <span className="text-primary">Renew.</span>
          </h1>
          <p className="text-muted-foreground mt-5 text-base sm:text-lg leading-relaxed max-w-lg mx-auto">
            Professional massage therapy tailored to your body's needs. 
            Book your appointment in seconds.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-8">
            <Button size="lg" className="gap-2 h-12 px-8" asChild>
              <a href="/book">
                Book an Appointment
                <ArrowRight className="h-4 w-4" />
              </a>
            </Button>
            {info?.phone && (
              <Button variant="outline" size="lg" className="gap-2 h-12" asChild>
                <a href={`tel:${info.phone}`}>
                  <Phone className="h-4 w-4" />
                  {info.phone}
                </a>
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Services */}
      {info?.services && info.services.length > 0 && (
        <section className="py-16 px-4 bg-card border-y">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-10">
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-tight"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Our Services
              </h2>
              <p className="text-muted-foreground mt-2 text-sm">
                Every session is customized to your unique needs
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {info.services.map((s: any) => (
                <div key={s.name} className="p-5 rounded-xl border bg-background hover:shadow-md hover:shadow-primary/5 transition-shadow">
                  <div className="flex items-start justify-between mb-3">
                    <h3 className="font-medium text-sm">{s.name}</h3>
                    <span className="font-semibold text-primary text-sm">${s.price}</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                    {s.description}
                  </p>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {s.durationMinutes} minutes
                  </div>
                </div>
              ))}
            </div>
            <div className="text-center mt-8">
              <Button variant="outline" className="gap-2" asChild>
                <a href="/book">
                  View availability & book
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Hours */}
      {info?.businessHours && (
        <section className="py-16 px-4">
          <div className="max-w-md mx-auto">
            <div className="text-center mb-8">
              <h2
                className="text-2xl font-semibold tracking-tight"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Business Hours
              </h2>
            </div>
            <div className="bg-card rounded-xl border p-5">
              {Object.entries(info.businessHours as Record<string, { open: string; close: string; enabled: boolean }>).map(
                ([day, config]) => (
                  <div
                    key={day}
                    className="flex items-center justify-between py-2.5 border-b last:border-b-0 text-sm"
                  >
                    <span className="capitalize font-medium">{day}</span>
                    {config.enabled ? (
                      <span className="text-muted-foreground">
                        {(() => {
                          const fmt = (t: string) => {
                            const [h, m] = t.split(":").map(Number);
                            const ampm = h >= 12 ? "PM" : "AM";
                            const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
                            return m === 0 ? `${h12} ${ampm}` : `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
                          };
                          return `${fmt(config.open)} – ${fmt(config.close)}`;
                        })()}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/50 text-xs">Closed</span>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="py-16 px-4 bg-primary/5 border-t">
        <div className="max-w-lg mx-auto text-center">
          <h2
            className="text-2xl font-semibold tracking-tight"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Ready to feel your best?
          </h2>
          <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
            Book online in under a minute. No account required — just pick your 
            service, choose a time, and you're set.
          </p>
          <Button size="lg" className="gap-2 mt-6" asChild>
            <a href="/book">
              Book Your Session
              <ArrowRight className="h-4 w-4" />
            </a>
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-8 px-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Leaf className="h-3.5 w-3.5 text-primary" />
            <span>© {new Date().getFullYear()} {info?.businessName ?? "Yessenia's Massage Therapy"}</span>
          </div>
          <div className="flex items-center gap-4">
            {info?.phone && (
              <a href={`tel:${info.phone}`} className="hover:text-foreground transition-colors flex items-center gap-1">
                <Phone className="h-3 w-3" />
                {info.phone}
              </a>
            )}
            {info?.email && (
              <a href={`mailto:${info.email}`} className="hover:text-foreground transition-colors flex items-center gap-1">
                <MessageSquare className="h-3 w-3" />
                {info.email}
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
