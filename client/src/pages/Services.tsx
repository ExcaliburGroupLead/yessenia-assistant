import { dashboardOnly } from "@/dashboardMode";
import { areaLimit, displayService, groupBodywork } from "@shared/bodywork";
import { PackageCatalog } from "./Packages";
import { AuthNavButton, NavLink, PublicFooter, PublicNav } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";

type Group = {
  name: string;
  description: string;
  variants: Array<{ minutes: number; price: number }>;
};
type Enhancement = { name: string; description: string; price: number; minutes: number };

/** Detailed services menu — descriptions, durations, and pricing — so the
 *  nav's "Services" link is a real page instead of an alias for /book. */
export default function Services() {
  const { data: info, isLoading, isError, refetch } = trpc.booking.info.useQuery();
  const groups: Group[] = (info as any)?.groups ?? [];
  const enhancements: Enhancement[] = (info as any)?.enhancements ?? [];

  return (
    <div className="min-h-screen flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/shop">Shop</NavLink>
            <NavLink href="/blog">Journal</NavLink>
            <NavLink href="/meet">About</NavLink>
            <AuthNavButton />
            <a href="/book" className="btn-pill-light text-[13px] px-5 py-2">
              Book Session
            </a>
          </>
        }
      />

      <main className="flex-1 max-w-5xl mx-auto w-full px-5 sm:px-8 pt-14 sm:pt-20 pb-24">
        <p className="eyebrow mb-4">Performance &amp; Recovery</p>
        <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight max-w-2xl">
          Release. Recover. Perform.
        </h1>
        <p className="text-[15px] text-muted-foreground mt-4 max-w-xl leading-relaxed">
          {dashboardOnly ? "Choose a service and session length, then contact the studio to find a time." : "Choose a service and session length. You can add enhancements when you book."}
        </p>

        <a className="inline-flex min-h-11 items-center text-sm text-white underline underline-offset-4" href="#packages">
          {dashboardOnly ? "Ask about service packages" : "Explore service packages"}
        </a>

        {isLoading ? (
          <div className="mt-12 space-y-6">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-40 rounded-2xl" />
            ))}
          </div>
        ) : isError || !groups.length ? (
          <section className="mt-10 rounded-2xl bg-card p-6">
            <p role="alert">The service menu is unavailable. Please try again or contact the studio for prices and availability.</p>
            <div className="mt-4 flex flex-wrap items-center gap-5">
              <button className="btn-pill-light px-5 py-3" onClick={() => void refetch()}>Reload services</button>
              <a className="underline underline-offset-4" href="/contact">Contact the studio</a>
            </div>
          </section>
        ) : (
          <>
            <div className="mt-12 space-y-6">
              {groupBodywork(groups).map(({ title, summary, items }) => (
                <section className="space-y-4 pt-3" key={title}>
                  <h2 className="rounded-lg px-4 py-3 bg-olive text-white uppercase tracking-[0.16em] text-base">{title}</h2>
                  {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
                  {items.map((g) => (
                    <section
                      key={g.name}
                      className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 sm:p-8"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-6">
                        <div className="max-w-xl">
                          <h3 className="text-[22px] font-medium text-white">{displayService(g.name)}</h3>
                          <p className="text-sm text-muted-foreground mt-2.5 leading-relaxed">{g.description}</p>
                        </div>
                        <div className="shrink-0 sm:text-right">
                          <p className="microlabel mb-2.5">Length &amp; pricing</p>
                          <ul className="space-y-1.5">
                            {g.variants.map((v) => (
                              <li key={v.minutes} className="text-[15px] text-white/85 tabular-nums">
                                {v.minutes} min
                                <span className="text-muted-foreground mx-2">·</span>
                                <span className="text-white font-medium">${v.price}</span>
                                {areaLimit(g.name, v.minutes) && <span className="ml-2 text-sm text-muted-foreground">Up to {areaLimit(g.name, v.minutes)} areas</span>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                      <a
                        href={`/book?service=${encodeURIComponent(g.name)}`}
                        className="btn-pill-light mt-6 text-sm px-5 py-2"
                      >
                        Book {displayService(g.name)} →
                      </a>
                    </section>
                  ))}
                </section>
              ))}
            </div>

            {enhancements.length > 0 && (
              <section className="mt-14">
                <p className="eyebrow mb-3">Enhancements</p>
                <h2 className="text-2xl font-medium text-white">Add to any session</h2>
                <div className="mt-6 grid sm:grid-cols-3 gap-4">
                  {enhancements.map((e) => (
                    <div key={e.name} className="rounded-2xl border border-border bg-card p-5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[15px] font-medium text-white leading-snug">{e.name}</p>
                        <p className="text-[15px] font-medium text-white shrink-0">+${e.price}</p>
                      </div>
                      <p className="text-[13px] text-muted-foreground mt-2 leading-relaxed">{e.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {info?.cancellationPolicy && (
              <section className="mt-14 rounded-2xl border border-border bg-secondary p-6">
                <p className="microlabel mb-2">Cancellation policy</p>
                <p className="text-sm text-white/60 leading-relaxed max-w-2xl">
                  {info.cancellationPolicy}
                </p>
              </section>
            )}

            <div className="mt-14 text-center">
              <a href="/book" className="btn-pill-light inline-block text-[14px] px-8 py-3.5">
                Book your session
              </a>
            </div>
          </>
        )}
        {dashboardOnly ? (<section id="packages" className="mt-14 scroll-mt-36 rounded-2xl bg-deep-olive p-6 sm:p-8">
          <h2 className="text-2xl font-medium">Service packages</h2>
          <p className="mt-3 text-white/80">Ask the studio about a series of sessions or using a package you already have.</p>
          <div className="flex flex-wrap gap-6 mt-5">
            <a className="underline underline-offset-4" href="/contact">Ask about a package</a>
            <a className="underline underline-offset-4" href="/account">Check remaining sessions</a>
          </div>
        </section>) : <PackageCatalog embedded />}
      </main>

      <PublicFooter />
    </div>
  );
}
