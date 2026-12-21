import { dashboardOnly } from "@/dashboardMode";
import { Button } from "@/components/ui/button";
import { NavLink, PublicFooter, PublicNav , AuthNavButton } from "@/components/PublicShell";
import { Star } from "lucide-react";

/**
 * About page per the design brief ("Meet Yessie"). Photo slots pick up real
 * images dropped at client/public/meet/{portrait,training,studio}.jpg and show
 * a warm wash until then.
 */

function PhotoSlot({ src, className, wash }: { src: string; className?: string; wash: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-border ${className ?? ""}`}>
      <div className="absolute inset-0" style={{ background: wash }} />
      <img
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
    </div>
  );
}

const HOW_I_WORK = [
  {
    title: "Assessment First",
    body: "Every session starts with where your body actually is that day — not where the booking form says it should be.",
  },
  {
    title: "Pressure With Purpose",
    body: "Deep work targeted at what your training demands — never pain for pain's sake.",
  },
  {
    title: "Recovery Is Training",
    body: "You leave with homework — stretches and tools to carry the results between sessions.",
  },
];

const TESTIMONIALS = [
  {
    quote:
      "Yessenia found the shoulder issue two other therapists missed. First pain-free training camp I've had in two years.",
    name: "Danny M.",
    role: "Amateur boxer",
  },
  {
    quote:
      "Deep tissue that actually goes deep. She works around my squat cycle instead of telling me to stop lifting.",
    name: "Renee C.",
    role: "Powerlifter",
  },
  {
    quote:
      "Booked a taper-week session before the Houston Half — legs felt brand new on race day.",
    name: "Alicia G.",
    role: "Distance runner",
  },
];

export default function MeetYessie() {
  return (
    <div className="min-h-screen flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/shop">Shop</NavLink>
            <NavLink href="/blog">Journal</NavLink>
            <Button size="sm" asChild>
              <a href="/book">Book a Session</a>
            </Button>
            <AuthNavButton />
          </>
        }
      />

      <main className="flex-1">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-14 sm:py-20 w-full space-y-20">
          {/* Hero */}
          <section className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <PhotoSlot
              src={dashboardOnly ? "/landing/recover.jpg" : "/meet/portrait.jpg"}
              className="aspect-[4/3] lg:order-1"
              wash="radial-gradient(ellipse 120% 90% at 40% 30%, var(--color-olive), var(--secondary) 75%)"
            />
            <div className="lg:order-2">
              <p className="eyebrow mb-4">The Therapist</p>
              <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">
                Hi, I'm Yessie.
              </h1>
              <p className="text-[15px] text-white/70 mt-5 leading-relaxed">
                Licensed massage therapist and the hands behind every session at Yessie's
                Bodywork. I work with athletes and active bodies across Houston — runners,
                lifters, fighters, weekend warriors — helping them recover faster, move better,
                and stay in the game.
              </p>
              <p className="text-[15px] text-white/70 mt-4 leading-relaxed">
                My work blends deep tissue, sports massage, and assisted stretching — shaped
                around your training, not a fixed routine.
              </p>
              <p className="microlabel mt-6">
                Licensed &amp; Insured &nbsp;·&nbsp; Houston, TX &nbsp;·&nbsp; By Appointment
              </p>
              <div className="flex flex-wrap gap-3 mt-7">
                <Button asChild>
                  <a href="/book">Book a Session</a>
                </Button>
                <Button variant="outline" asChild>
                  <a href="/shop">Shop Recovery</a>
                </Button>
              </div>
            </div>
          </section>

          {/* My journey */}
          <section className="grid gap-10 lg:grid-cols-2 lg:items-start">
            <div>
              <p className="eyebrow mb-4">My Journey</p>
              <h2 className="text-2xl sm:text-3xl font-medium text-white leading-snug">
                I don't just treat athletes. I am one.
              </h2>
              <p className="text-[15px] text-white/70 mt-4 leading-relaxed">
                Boxing and heavy lifting are my home base — and there's always something else in
                the rotation. I know what bag work does to a neck, what a squat cycle does to
                hips, and what it feels like when your body stops cooperating mid-season.
              </p>
              <p className="text-[15px] text-white/70 mt-4 leading-relaxed">
                Everything I do on the table comes from working through it myself first — the
                flare-ups, the plateaus, the knots that outlast the foam roller. When you
                describe what's going on, you won't have to translate.
              </p>
              <p className="microlabel mt-6">Boxer &nbsp;·&nbsp; Weightlifter &nbsp;·&nbsp; Always in Training</p>
              <div className="border-l-2 border-border pl-5 mt-6 space-y-1.5">
                <p className="microlabel mb-2">Sound familiar?</p>
                {[
                  "Shoulders wrecked from bag work",
                  "Hips locked up mid–squat cycle",
                  "The week you can't check your blind spot",
                ].map((line) => (
                  <p key={line} className="text-sm text-white/70">{line}</p>
                ))}
              </div>
            </div>
            <PhotoSlot
              src={dashboardOnly ? "/landing/perform.jpg" : "/meet/training.jpg"}
              className="aspect-[4/3] lg:mt-10"
              wash="radial-gradient(ellipse 110% 90% at 60% 55%, var(--color-olive), var(--secondary) 75%)"
            />
          </section>

          {/* How I work */}
          <section>
            <p className="eyebrow mb-6">How I Work</p>
            <div className="grid gap-5 md:grid-cols-3">
              {HOW_I_WORK.map((card) => (
                <div
                  key={card.title}
                  className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6"
                >
                  <h3 className="text-[15.5px] font-medium text-white">{card.title}</h3>
                  <p className="text-[13.5px] text-white/60 mt-2.5 leading-relaxed">{card.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Testimonials */}
          {!dashboardOnly && <section>
            <p className="eyebrow mb-6">From the Table</p>
            <div className="grid gap-5 md:grid-cols-3">
              {TESTIMONIALS.map((t) => (
                <div
                  key={t.name}
                  className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col"
                >
                  <div className="flex gap-1 mb-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className="h-3.5 w-3.5 fill-amber-500/90 text-amber-500/90" />
                    ))}
                  </div>
                  <p className="text-[13.5px] text-white/75 leading-relaxed flex-1">"{t.quote}"</p>
                  <p className="text-sm font-medium text-white mt-4">{t.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t.role}</p>
                </div>
              ))}
            </div>
          </section>}

          {/* The studio */}
          <section className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <PhotoSlot
              src={dashboardOnly ? "/landing/restore.jpg" : "/meet/studio.jpg"}
              className="aspect-[16/10]"
              wash="radial-gradient(ellipse 120% 90% at 45% 45%, var(--color-olive), var(--secondary) 78%)"
            />
            <div>
              <p className="eyebrow mb-4">The Studio</p>
              <h2 className="text-2xl sm:text-3xl font-medium text-white leading-snug">
                One room. One client at a time.
              </h2>
              <p className="text-[15px] text-white/70 mt-4 leading-relaxed">
                A private studio — no spa soundtrack, no rush, full attention on the table from
                the minute you walk in.
              </p>
              <p className="text-[13px] text-muted-foreground mt-4">
                Houston, TX — exact address shared with your booking confirmation.
              </p>
            </div>
          </section>

          {/* CTA */}
          <section className="text-center pt-4">
            <h2 className="text-2xl sm:text-3xl font-medium text-white">
              Ready to get on the table?
            </h2>
            <Button className="mt-7" asChild>
              <a href="/book">Book a Session</a>
            </Button>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
