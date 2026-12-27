import { dashboardOnly, setupOnly } from "@/dashboardMode";
import { Button } from "@/components/ui/button";
import { AuthNavButton, NavLink, PublicNav, PublicFooter } from "@/components/PublicShell";

/**
 * Landing page per the design brief: a single-viewport, three-panel hero with
 * giant vertical display text — Recover / Restore / Perform — each panel
 * linking deeper into the site. See public/landing/README.md when replacing
 * originals and their responsive encodings.
 */

const PANELS = [
  {
    word: "Recover",
    href: "/book",
    cta: "Book a Session",
    image: "/landing/recover.jpg",
    webp: "/landing/recover-900.webp 900w, /landing/recover.webp 1536w",
    wash: "radial-gradient(ellipse 120% 80% at 30% 40%, var(--color-olive), transparent 70%)",
  },
  {
    word: "Restore",
    href: dashboardOnly ? "/services" : "/shop",
    cta: dashboardOnly ? "Explore Services" : "The Studio Shop",
    image: "/landing/restore.jpg",
    webp: "/landing/restore-900.webp 900w, /landing/restore.webp 1448w",
    wash: "radial-gradient(ellipse 120% 80% at 50% 60%, var(--color-olive), transparent 70%)",
  },
  {
    word: "Perform",
    href: "/meet",
    cta: "Meet Yessenia",
    image: "/landing/perform.jpg",
    webp: "/landing/perform-900.webp 900w, /landing/perform.webp 1448w",
    wash: "radial-gradient(ellipse 120% 80% at 70% 35%, var(--color-olive), transparent 70%)",
  },
];

export default function LandingPage() {
  return (
    <>
    <div className="min-h-dvh flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/services">Services</NavLink>
            {dashboardOnly ? <NavLink href="/contact">Contact</NavLink> : <NavLink href="/shop">Shop</NavLink>}
            {!dashboardOnly && <NavLink href="/blog">Journal</NavLink>}
            <NavLink href="/education">{setupOnly ? "Journal & Education" : "Education"}</NavLink>
            <AuthNavButton />
            <Button size="sm" asChild>
              <a href="/book">Book Session</a>
            </Button>
          </>
        }
      />

      {/* Three-panel hero */}
      <main className="flex-1 grid grid-cols-1 md:grid-cols-3 min-h-[34rem] md:min-h-[26rem]">
        <h1 className="sr-only">Yessie's Bodywork · Massage and assisted stretching in Houston</h1>
        {PANELS.map((panel) => (
          <a
            key={panel.word}
            href={panel.href}
            className="group relative overflow-hidden border-r border-border last:border-r-0 border-b md:border-b-0 min-h-0"
          >
            {/* Olive wash base; real photo takes over when present */}
            <div className="absolute inset-0" style={{ background: panel.wash }} />
            <picture>
              {/* Cover needs up to 1.5 times the panel height in source width.
                  Stacked panels share the height on phones. Tall columns do not. */}
              <source
                type="image/webp"
                srcSet={panel.webp}
                sizes="(min-width: 48rem) max(33.34vw, 150vh), max(100vw, 50vh)"
              />
              <img
                src={panel.image}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-85 transition-transform duration-700 motion-safe:group-hover:scale-[1.03]"
                onError={e => {
                  const img = e.currentTarget;
                  const source = img.parentElement?.querySelector("source[srcset]");
                  if (source) source.removeAttribute("srcset");
                  else img.style.display = "none";
                }}
              />
            </picture>
            {/* Legibility vignette */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-deep-olive/45" />

            {/* Giant vertical word */}
            {/* Stacked mobile panels are short — run the word horizontally there;
                on md+ it goes vertical, capped by BOTH width and height so the
                last letter never clips in tall-narrow windows. */}
            <span className="md:hidden absolute left-5 bottom-16 select-none text-white font-medium leading-none tracking-tight text-[clamp(2.5rem,13vw,6rem)]">
              {panel.word}
            </span>
            <span
              className="hidden md:block absolute left-2 top-1/2 select-none text-white font-medium leading-none tracking-tight text-[min(7.5vw,11vh)]"
              style={{ writingMode: "vertical-rl", transform: "translateY(-50%) rotate(180deg)" }}
            >
              {panel.word}
            </span>

            {/* CTA: always visible on touch screens, hover-reveal on desktop */}
            <span className="absolute bottom-3 right-5 md:bottom-8 md:right-8 btn-pill-light px-5 py-2.5 text-sm text-white transition-all duration-300 opacity-100 translate-y-0 md:opacity-0 md:translate-y-2 md:group-hover:opacity-100 md:group-hover:translate-y-0 md:group-focus-visible:opacity-100 md:group-focus-visible:translate-y-0">
              {panel.cta} →
            </span>
          </a>
        ))}
      </main>
    </div>
    <PublicFooter />
    </>
  );
}
