import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";
import { ArrowRight, Clock, Phone } from "lucide-react";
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

  const businessName = info?.businessName ?? "Yessie's Bodywork";

  const fmtTime = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return m === 0 ? `${h12} ${ampm}` : `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Announcement bar */}
      <div className="bg-black/40 border-b border-white/[0.06]">
        <p className="text-center text-xs tracking-[0.08em] text-white/75 py-2 px-4">
          Now accepting online bookings
        </p>
      </div>

      {/* Nav */}
      <header className="frost border-b border-white/[0.08] sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <span className="text-[17px] font-medium tracking-[0.01em] text-white">
            {businessName}
          </span>
          <div className="flex items-center gap-2 sm:gap-6">
            <a
              href="/shop"
              className="text-sm text-white/85 hover:text-white transition-colors hidden sm:block"
            >
              Shop
            </a>
            <a
              href="/login"
              className="text-sm text-white/85 hover:text-white transition-colors hidden sm:block"
            >
              Sign in
            </a>
            <Button size="sm" asChild>
              <a href="/book">Book a Session</a>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="pt-20 sm:pt-28 pb-16 sm:pb-24 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <p className="eyebrow mb-5">Massage &amp; Bodywork — Houston, TX</p>
          <h1 className="text-4xl sm:text-[52px] font-medium text-white leading-[1.1] max-w-2xl">
            Relax. Restore. Renew.
          </h1>
          <p className="text-[15px] sm:text-base text-white/55 mt-5 max-w-md leading-relaxed">
            Professional massage therapy tailored to your body's needs. Book your appointment in
            seconds.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mt-9">
            <Button size="lg" className="gap-2" asChild>
              <a href="/book">
                Book an Appointment
                <ArrowRight className="h-4 w-4" />
              </a>
            </Button>
            {info?.phone && (
              <Button variant="outline" size="lg" className="gap-2" asChild>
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
        <section className="py-16 sm:py-20 px-4 sm:px-6 border-t border-white/[0.08]">
          <div className="max-w-6xl mx-auto">
            <div className="mb-10">
              <p className="eyebrow mb-4">Services</p>
              <h2 className="text-2xl sm:text-3xl font-medium text-white">
                Every session, tailored.
              </h2>
              <p className="text-[15px] text-white/55 mt-3 max-w-md leading-relaxed">
                Every session is customized to your unique needs.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {info.services.map((s: any) => (
                <div
                  key={s.name}
                  className="rounded-2xl border border-white/12 bg-[rgb(28_26_23/0.66)] backdrop-blur-xl p-6 flex flex-col hover:border-white/25 transition-colors"
                >
                  <p className="microlabel mb-3 flex items-center gap-1.5">
                    <Clock className="h-3 w-3" />
                    {s.durationMinutes} minutes
                  </p>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[15.5px] font-medium text-white leading-snug">{s.name}</h3>
                    <span className="text-[15.5px] font-medium text-white whitespace-nowrap">
                      ${s.price}
                    </span>
                  </div>
                  <p className="text-[13px] text-white/55 mt-2 leading-relaxed flex-1">
                    {s.description}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-10">
              <Button variant="outline" className="gap-2" asChild>
                <a href="/book">
                  View availability &amp; book
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Hours */}
      {info?.businessHours && (
        <section className="py-16 sm:py-20 px-4 sm:px-6 border-t border-white/[0.08]">
          <div className="max-w-6xl mx-auto grid gap-10 lg:grid-cols-[1fr_minmax(0,480px)] lg:items-start">
            <div>
              <p className="eyebrow mb-4">Hours</p>
              <h2 className="text-2xl sm:text-3xl font-medium text-white">Studio hours</h2>
              <p className="text-[15px] text-white/55 mt-3 max-w-sm leading-relaxed">
                Appointments only — book online any time and pick the slot that fits.
              </p>
            </div>
            <div className="rounded-2xl border border-white/12 bg-[rgb(28_26_23/0.66)] backdrop-blur-xl px-6 py-3">
              {Object.entries(
                info.businessHours as Record<string, { open: string; close: string; enabled: boolean }>
              ).map(([day, config]) => (
                <div
                  key={day}
                  className="flex items-center justify-between py-3 border-b border-white/[0.08] last:border-b-0 text-sm"
                >
                  <span className="capitalize text-white/85">{day}</span>
                  {config.enabled ? (
                    <span className="text-white/55">
                      {fmtTime(config.open)} – {fmtTime(config.close)}
                    </span>
                  ) : (
                    <span className="text-white/30 text-xs uppercase tracking-[0.1em]">Closed</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="py-20 sm:py-24 px-4 sm:px-6 border-t border-white/[0.08]">
        <div className="max-w-xl mx-auto text-center">
          <p className="eyebrow mb-4">Ready when you are</p>
          <h2 className="text-2xl sm:text-3xl font-medium text-white">Ready to feel your best?</h2>
          <p className="text-[15px] text-white/55 mt-4 leading-relaxed">
            Book online in under a minute. No account required — just pick your service, choose a
            time, and you're set.
          </p>
          <Button size="lg" className="gap-2 mt-8" asChild>
            <a href="/book">
              Book Your Session
              <ArrowRight className="h-4 w-4" />
            </a>
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row gap-2 items-center justify-between text-xs text-white/40">
          <p>© {new Date().getFullYear()} {businessName}</p>
          <div className="flex items-center gap-6">
            <a href="/shop" className="hover:text-white/70 transition-colors">
              The Studio Shop
            </a>
            {info?.phone && (
              <a href={`tel:${info.phone}`} className="hover:text-white/70 transition-colors">
                {info.phone}
              </a>
            )}
            {info?.email && (
              <a href={`mailto:${info.email}`} className="hover:text-white/70 transition-colors">
                {info.email}
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
