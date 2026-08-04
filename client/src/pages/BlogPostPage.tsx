import { AuthNavButton, NavLink, PublicFooter, PublicNav } from "@/components/PublicShell";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { BUSINESS_TIMEZONE } from "@shared/const";
import { useRoute } from "wouter";

function fmtDate(d: Date | string) {
  return new Date(d).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  });
}

/** One published post; plain-text content rendered as paragraphs. */
export default function BlogPostPage() {
  const [, params] = useRoute("/blog/:slug");
  const slug = params?.slug ?? "";
  const { data: post, isLoading } = trpc.blogPublic.bySlug.useQuery({ slug }, { enabled: !!slug });

  return (
    <div className="min-h-screen flex flex-col">
      <PublicNav
        right={
          <>
            <NavLink href="/blog">Journal</NavLink>
            <NavLink href="/services">Services</NavLink>
            <AuthNavButton />
            <a href="/book" className="btn-pill-light text-[13px] px-5 py-2">
              Book Session
            </a>
          </>
        }
      />

      <main className="flex-1 max-w-3xl mx-auto w-full px-5 sm:px-8 pt-14 sm:pt-20 pb-24">
        {isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-10 w-3/4 rounded-xl" />
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        ) : !post ? (
          <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-10 text-center mt-8">
            <p className="text-white/70">That post isn't here anymore.</p>
            <a href="/blog" className="text-primary hover:underline underline-offset-4 text-sm mt-3 inline-block">
              ← Back to the journal
            </a>
          </div>
        ) : (
          <article>
            <a href="/blog" className="text-sm text-white/45 hover:text-white transition-colors">
              ← The Journal
            </a>
            <p className="eyebrow mt-8 mb-3">{fmtDate(post.publishedAt)}</p>
            <h1 className="text-4xl sm:text-[44px] font-medium text-white leading-tight">{post.title}</h1>
            {post.coverImageUrl && (
              <img
                src={post.coverImageUrl}
                alt=""
                className="w-full max-h-[420px] object-cover rounded-2xl mt-8"
              />
            )}
            <div className="mt-8 space-y-5">
              {post.content
                .split(/\n\s*\n/)
                .filter((p) => p.trim())
                .map((para, i) => (
                  <p key={i} className="text-[16px] text-white/80 leading-[1.75] whitespace-pre-line">
                    {para.trim()}
                  </p>
                ))}
            </div>
            <div className="mt-14 rounded-2xl border border-white/12 bg-white/[0.04] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <p className="text-[15px] font-medium text-white">Feel like your body needs this?</p>
                <p className="text-sm text-white/50 mt-1">Sessions are one-on-one and tailored on the table.</p>
              </div>
              <a href="/book" className="btn-pill-light text-[14px] px-6 py-2.5 shrink-0">
                Book a session
              </a>
            </div>
          </article>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
