import { Button } from "@/components/ui/button";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Heart,
  Leaf,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { motion } from "framer-motion";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

const TESTIMONIALS = [
  {
    quote:
      "I've been dealing with sciatica pain and rotator cuff injuries limiting my mobility. A few sessions with Yessenia made a huge difference with the pain and mobility. I highly recommend her services.",
    author: "Thomas",
    role: "5 stars",
  },
  {
    quote:
      "Very professional and knowledgeable. Really helped my problem areas and can't wait to go back and get more work done. Thank you Yessenia.",
    author: "Nam",
    role: "5 stars",
  },
  {
    quote:
      "Very knowledgeable and experienced. Clean office and very professional. Offers practical advice to help with therapy at home. Provided great relief as I was dealing with sciatica and numbness. I highly recommend if dealing with pain.",
    author: "Thomas",
    role: "5 stars",
  },
  {
    quote: "Great experience. Good stretching and very relaxing.",
    author: "Charles",
    role: "5 stars",
  },
  {
    quote: "Excelente servicio.",
    author: "Edith Rivera",
    role: "5 stars",
  },
];

const FEATURES = [
  {
    icon: Heart,
    title: "Tailored to your body",
    copy: "Every session starts with a conversation. Pressure, pace, and focus areas adjust to how you arrive.",
  },
  {
    icon: ShieldCheck,
    title: "Licensed & insured",
    copy: "Board-certified massage therapist with years of clinical and performance recovery experience.",
  },
  {
    icon: Sparkles,
    title: "Calm by design",
    copy: "Warm towels, quiet music, amber light. Your hour away from everything starts the moment you arrive.",
  },
];

export default function LandingPage() {
  const [, setLocation] = useLocation();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      setLocation("/inbox");
    }
  }, [loading, user, setLocation]);

  const { data: info } = trpc.booking.info.useQuery();
  const businessName = info?.businessName ?? "Yessenia's Bodywork";

  return (
    <div className="min-h-screen bg-background flex flex-col text-foreground">
      {/* Top accent bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Nav */}
      <header className="border-b bg-card/70 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary/15 to-accent/20 flex items-center justify-center ring-1 ring-primary/10 group-hover:ring-primary/30 transition">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold tracking-tight text-base" style={serif}>
              {businessName}
            </span>
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm text-muted-foreground">
            <a href="#services" className="hover:text-foreground transition-colors">Services</a>
            <a href="#experience" className="hover:text-foreground transition-colors">Experience</a>
            <a href="#testimonials" className="hover:text-foreground transition-colors">Reviews</a>
            <a href="#visit" className="hover:text-foreground transition-colors">Visit</a>
            <a href="/contact" className="hover:text-foreground transition-colors">Contact</a>
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <a href="/login">Sign in</a>
            </Button>
            <Button size="sm" className="gap-1.5 shadow-sm" asChild>
              <a href="/book">
                <Calendar className="h-3.5 w-3.5" />
                Book now
              </a>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        {/* Decorative gradient blobs */}
        <div className="absolute inset-0 -z-10">
          <div className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute top-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-accent/20 blur-3xl" />
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-20 pb-24 sm:pt-28 sm:pb-32">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="text-center max-w-3xl mx-auto"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-primary/20 bg-primary/5 text-primary text-xs font-medium mb-7">
              <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
              Now accepting online bookings
            </div>

            <h1
              className="text-5xl sm:text-6xl md:text-7xl font-medium tracking-tight leading-[1.05]"
              style={serif}
            >
              A pause for the body.
              <br />
              <span className="italic text-primary">A reset for the mind.</span>
            </h1>

            <p className="text-muted-foreground mt-7 text-base sm:text-lg leading-relaxed max-w-xl mx-auto">
              Therapeutic massage crafted around your body, your week, and how
              you need to feel when you walk out the door. Book in under a minute.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-10">
              <Button size="lg" className="gap-2 h-12 px-8 text-sm shadow-lg shadow-primary/20" asChild>
                <a href="/book">
                  Book an Appointment
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
              {info?.phone && (
                <Button variant="outline" size="lg" className="gap-2 h-12 border-primary/20" asChild>
                  <a href={`tel:${info.phone}`}>
                    <Phone className="h-4 w-4" />
                    {info.phone}
                  </a>
                </Button>
              )}
            </div>

            {/* Trust row */}
            <div className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <div className="flex -space-x-0.5">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-accent text-accent" />
                  ))}
                </div>
                <span>Rated 5.0 by clients</span>
              </div>
              <span className="hidden sm:block h-3 w-px bg-border" />
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                Licensed therapist
              </div>
              <span className="hidden sm:block h-3 w-px bg-border" />
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" />
                60 & 90 minute sessions
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Experience / Features */}
      <section id="experience" className="py-20 border-t bg-card/40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <p className="text-xs uppercase tracking-[0.2em] text-primary font-medium mb-3">The experience</p>
            <h2 className="text-3xl sm:text-4xl font-medium tracking-tight" style={serif}>
              More than a massage.
            </h2>
            <p className="text-muted-foreground mt-4 text-sm sm:text-base leading-relaxed">
              A quiet studio, focused hands, and a practice built around the idea
              that real recovery is earned — not rushed.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.5, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="relative p-6 rounded-2xl border bg-background overflow-hidden group"
              >
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-primary/10 to-accent/15 flex items-center justify-center mb-4 ring-1 ring-primary/10">
                  <f.icon className="h-5 w-5 text-primary" />
                </div>
                <h3 className="font-medium text-lg mb-1.5" style={serif}>{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.copy}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Services */}
      {info?.services && info.services.length > 0 && (
        <section id="services" className="py-20 border-t">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-10">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-primary font-medium mb-3">Menu</p>
                <h2 className="text-3xl sm:text-4xl font-medium tracking-tight" style={serif}>
                  Services
                </h2>
                <p className="text-muted-foreground mt-3 text-sm max-w-md">
                  Each session is customized — tell us what your body is asking for.
                </p>
              </div>
              <Button variant="ghost" className="gap-1.5 self-start sm:self-end text-primary hover:text-primary" asChild>
                <a href="/book">
                  See full availability
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {info.services.map((s: any, i: number) => (
                <motion.a
                  key={s.name}
                  href="/book"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.45, delay: i * 0.05 }}
                  className="group relative p-6 rounded-2xl border bg-card hover:border-primary/40 hover:shadow-xl hover:shadow-primary/5 transition-all duration-300 flex flex-col"
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <h3 className="font-medium text-base leading-snug" style={serif}>{s.name}</h3>
                    <span className="font-semibold text-primary text-sm whitespace-nowrap">${s.price}</span>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed mb-5 flex-1">
                    {s.description}
                  </p>
                  <div className="flex items-center justify-between pt-4 border-t border-border/60">
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {s.durationMinutes} minutes
                    </span>
                    <span className="text-xs font-medium text-primary opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                      Book <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </motion.a>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Testimonials */}
      <section id="testimonials" className="py-20 border-t bg-card/40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-xs uppercase tracking-[0.2em] text-primary font-medium mb-3">Kind words</p>
            <h2 className="text-3xl sm:text-4xl font-medium tracking-tight" style={serif}>
              What clients are saying
            </h2>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((t, i) => (
              <motion.figure
                key={t.author}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.5, delay: i * 0.08 }}
                className="relative p-6 rounded-2xl border bg-background"
              >
                <div className="flex gap-0.5 mb-3">
                  {[...Array(5)].map((_, k) => (
                    <Star key={k} className="h-3.5 w-3.5 fill-accent text-accent" />
                  ))}
                </div>
                <blockquote className="text-[15px] leading-relaxed text-foreground/90" style={serif}>
                  <span className="text-accent text-2xl leading-none align-top mr-0.5">"</span>
                  {t.quote}
                </blockquote>
                <figcaption className="mt-5 pt-4 border-t border-border/60">
                  <div className="text-sm font-medium">{t.author}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{t.role}</div>
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
      </section>

      {/* Hours + Visit */}
      {info?.businessHours && (
        <section id="visit" className="py-20 border-t">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 grid gap-10 md:grid-cols-2 items-start">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-primary font-medium mb-3">Visit</p>
              <h2 className="text-3xl sm:text-4xl font-medium tracking-tight mb-5" style={serif}>
                Plan your session
              </h2>
              <p className="text-muted-foreground text-sm leading-relaxed mb-6">
                Appointments recommended. Walk-ins welcome when there's availability.
                We'll send a confirmation by text and email the moment you book.
              </p>
              <div className="space-y-3">
                {info.phone && (
                  <a href={`tel:${info.phone}`} className="flex items-center gap-3 text-sm hover:text-primary transition-colors group">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/15 transition">
                      <Phone className="h-4 w-4 text-primary" />
                    </div>
                    {info.phone}
                  </a>
                )}
                {info.email && (
                  <a href={`mailto:${info.email}`} className="flex items-center gap-3 text-sm hover:text-primary transition-colors group">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/15 transition">
                      <MessageSquare className="h-4 w-4 text-primary" />
                    </div>
                    {info.email}
                  </a>
                )}
                {(info as any).address && (
                  <div className="flex items-center gap-3 text-sm">
                    <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                      <MapPin className="h-4 w-4 text-primary" />
                    </div>
                    {(info as any).address}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-card rounded-2xl border p-6 sm:p-7">
              <div className="flex items-center gap-2 mb-5">
                <Clock className="h-4 w-4 text-primary" />
                <h3 className="font-medium text-base" style={serif}>Business hours</h3>
              </div>
              <dl className="divide-y divide-border/60">
                {Object.entries(
                  info.businessHours as Record<string, { open: string; close: string; enabled: boolean }>,
                ).map(([day, config]) => (
                  <div key={day} className="flex items-center justify-between py-2.5 text-sm">
                    <dt className="capitalize font-medium">{day}</dt>
                    <dd>
                      {config.enabled ? (
                        <span className="text-muted-foreground tabular-nums">
                          {formatHours(config.open, config.close)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/50 text-xs uppercase tracking-wider">Closed</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      )}

      {/* Final CTA */}
      <section className="relative overflow-hidden border-t">
        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-primary/5 via-background to-accent/10" />
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-24 text-center">
          <Leaf className="h-8 w-8 text-primary mx-auto mb-6" />
          <h2 className="text-4xl sm:text-5xl font-medium tracking-tight leading-[1.1]" style={serif}>
            Your hour is waiting.
          </h2>
          <p className="text-muted-foreground mt-5 text-base leading-relaxed max-w-lg mx-auto">
            Pick a service, choose a time, and we'll take care of the rest.
            No account required.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-9">
            <Button size="lg" className="gap-2 h-12 px-8 shadow-lg shadow-primary/20" asChild>
              <a href="/book">
                Book Your Session
                <ArrowRight className="h-4 w-4" />
              </a>
            </Button>
            <Button variant="ghost" size="lg" className="gap-2 h-12" asChild>
              <a href="/login">
                Returning client? Sign in
              </a>
            </Button>
          </div>
          <div className="mt-10 inline-flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
            Free cancellation up to 24 hours before your appointment
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-5 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Leaf className="h-3.5 w-3.5 text-primary" />
            <span>© {new Date().getFullYear()} {businessName} · Crafted with care</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="/contact" className="hover:text-foreground transition-colors">
              Contact
            </a>
            <a href="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </a>
            <a href="/terms" className="hover:text-foreground transition-colors">
              Terms
            </a>
            {info?.phone && (
              <a href={`tel:${info.phone}`} className="hover:text-foreground transition-colors flex items-center gap-1.5">
                <Phone className="h-3 w-3" />
                {info.phone}
              </a>
            )}
            {info?.email && (
              <a href={`mailto:${info.email}`} className="hover:text-foreground transition-colors flex items-center gap-1.5">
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

function formatHours(open: string, close: string) {
  const fmt = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return m === 0 ? `${h12} ${ampm}` : `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
  };
  return `${fmt(open)} – ${fmt(close)}`;
}
