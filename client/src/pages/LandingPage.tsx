import { Button } from "@/components/ui/button";
import { NavLink, PublicNav } from "@/components/PublicShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { useEffect } from "react";
import { useLocation } from "wouter";

/**
 * Landing page per the design brief: a single-viewport, three-panel hero with
 * giant vertical display text — Recover / Restore / Perform — each panel
 * linking deeper into the site. Panels show moody warm washes by default and
 * automatically pick up real photography if images are dropped at
 * client/public/landing/{recover,restore,perform}.jpg.
 */

const PANELS = [
  {
    word: "Recover",
    href: "/book",
    cta: "Book a Session",
    image: "/landing/recover.jpg",
    wash: "radial-gradient(ellipse 120% 80% at 30% 40%, rgb(38 122 84 / 0.45), transparent 70%)",
  },
  {
    word: "Restore",
    href: "/shop",
    cta: "The Studio Shop",
    image: "/landing/restore.jpg",
    wash: "radial-gradient(ellipse 120% 80% at 50% 60%, rgb(30 104 72 / 0.5), transparent 70%)",
  },
  {
    word: "Perform",
    href: "/meet",
    cta: "Meet Yessenia",
    image: "/landing/perform.jpg",
    wash: "radial-gradient(ellipse 120% 80% at 70% 35%, rgb(44 130 92 / 0.45), transparent 70%)",
  },
];

export default function LandingPage() {
  const [, setLocation] = useLocation();
  const { user, loading } = useAuth();

  // Signed-in users land on their own page: admin → console, customer → account
  useEffect(() => {
    if (!loading && user) {
      setLocation(user.role === "admin" ? "/overview" : "/account");
    }
  }, [loading, user, setLocation]);

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <PublicNav
        right={
          <>
            <NavLink href="/book">Services</NavLink>
            <NavLink href="/shop">Shop</NavLink>
            <Button size="sm" asChild>
              <a href="/login">Sign In</a>
            </Button>
          </>
        }
      />

      {/* Three-panel hero */}
      <main className="flex-1 grid grid-cols-1 md:grid-cols-3 min-h-0">
        {PANELS.map((panel) => (
          <a
            key={panel.word}
            href={panel.href}
            className="group relative overflow-hidden border-r border-white/[0.06] last:border-r-0 border-b md:border-b-0 min-h-0"
          >
            {/* Warm wash base; real photo takes over when present */}
            <div className="absolute inset-0" style={{ background: panel.wash }} />
            <img
              src={panel.image}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-90 transition-transform duration-700 group-hover:scale-[1.03]"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
            {/* Legibility vignette */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/25" />

            {/* Giant vertical word */}
            {/* Stacked mobile panels are short — run the word horizontally there;
                on md+ it goes vertical, capped by BOTH width and height so the
                last letter never clips in tall-narrow windows. */}
            <span className="md:hidden absolute left-5 bottom-14 select-none text-white font-medium leading-none tracking-tight text-[clamp(2.5rem,13vw,6rem)]">
              {panel.word}
            </span>
            <span
              className="hidden md:block absolute left-2 top-1/2 select-none text-white font-medium leading-none tracking-tight text-[min(7.5vw,11vh)]"
              style={{ writingMode: "vertical-rl", transform: "translateY(-50%) rotate(180deg)" }}
            >
              {panel.word}
            </span>

            {/* Hover CTA */}
            <span className="absolute bottom-8 right-8 inline-flex items-center rounded-full border border-white/30 bg-black/40 backdrop-blur-md px-5 py-2.5 text-sm text-white opacity-0 translate-y-2 transition-all duration-300 group-hover:opacity-100 group-hover:translate-y-0">
              {panel.cta} →
            </span>
          </a>
        ))}
      </main>
    </div>
  );
}
