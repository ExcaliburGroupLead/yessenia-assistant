import { AuthNavButton, NavLink, PublicFooter, PublicNav } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { BUSINESS_TIMEZONE } from "@shared/const";

function fmtDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  });
}

/** Public blog: the owner's educational posts, newest first. */
export default function Blog() {
  const { data: posts, isLoading } = trpc.blogPublic.list.useQuery();

  return (
    <div className="min-h-screen flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/services">Services</NavLink>
            <NavLink href="/shop">Shop</NavLink>
            <NavLink href="/meet">About</NavLink>
            <AuthNavButton />
            <a href="/book" className="btn-pill-light text-[13px] px-5 py-2">
              Book Session
            </a>
          </>
        }
      />

      <main className="flex-1 max-w-5xl mx-auto w-full px-5 sm:px-8 pt-14 sm:pt-20 pb-24">
        <p className="eyebrow mb-4">The Journal</p>
        <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight max-w-2xl">
          Notes from the table.
        </h1>
        <p className="text-[15px] text-muted-foreground mt-4 max-w-xl leading-relaxed">
          Recovery, mobility, and bodywork — written by Yessenia, for the people she works on.
        </p>

        <a href="/education" className="inline-flex min-h-11 items-center underline underline-offset-4 text-white">
          Free courses and research reading
        </a>

        {isLoading ? (
          <div className="mt-12 grid sm:grid-cols-2 gap-5">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-64 rounded-2xl" />
            ))}
          </div>
        ) : !posts?.length ? (
          <div className="mt-12 rounded-2xl border border-border bg-card p-10 text-center">
            <p className="text-white/70">First posts are on the way.</p>
            <p className="text-sm text-muted-foreground mt-2">
              In the meantime, you can{" "}
              <a href="/book" className="text-primary hover:underline underline-offset-4">
                book a session
              </a>{" "}
              or browse the{" "}
              <a href="/services" className="text-primary hover:underline underline-offset-4">
                menu
              </a>
              .
            </p>
          </div>
        ) : (
          <div className="mt-12 grid sm:grid-cols-2 gap-5">
            {posts.map((p) => (
              <a
                key={p.slug}
                href={`/blog/${p.slug}`}
                className="group rounded-2xl border border-border bg-card backdrop-blur-xl overflow-hidden hover:border-primary transition-colors"
              >
                {p.coverImageUrl && (
                  <img
                    src={p.coverImageUrl}
                    alt=""
                    className="w-full h-44 object-cover"
                  />
                )}
                <div className="p-6">
                  <p className="text-[12px] text-muted-foreground">{fmtDate(p.publishedAt)}</p>
                  <h2 className="text-[19px] font-medium text-white mt-2 leading-snug group-hover:text-primary transition-colors">
                    {p.title}
                  </h2>
                  {p.excerpt && (
                    <p className="text-sm text-muted-foreground mt-2.5 leading-relaxed line-clamp-3">{p.excerpt}</p>
                  )}
                  <p className="text-sm text-primary mt-4">Read →</p>
                </div>
              </a>
            ))}
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
