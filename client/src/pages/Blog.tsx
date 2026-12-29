import { PublicFooter, PublicNav } from "@/components/PublicShell";
import { ArrowUpRight } from "lucide-react";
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
  const { data: posts, isLoading, isError, refetch } = trpc.blogPublic.list.useQuery();

  return (
    <div className="yb-site studio-page">
      <PublicNav />
      <main className="sp-main">
        <section className="sp-feature">
          <div>
            <p className="sp-label">Yessie’s journal</p>
            <h1 className="sp-title">
              Notes from <br />
              the table
            </h1>
          </div>
          <figure>
            <img src="/motion/touch.webp" alt="" />
          </figure>
        </section>

        {isLoading ? (
          <div className="space-y-4" role="status" aria-label="Loading articles">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-36 rounded-none" />
            ))}
          </div>
        ) : isError ? (
          <div className="sp-message" role="alert">
            <p>We couldn’t load the journal.</p>
            <button className="sp-link" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        ) : !posts?.length ? (
          <div className="sp-message">
            <p>Yessie’s first notes on recovery and mobility are on the way.</p>
            <a className="sp-link" href="/services">
              Explore services <ArrowUpRight />
            </a>
          </div>
        ) : (
          <div>
            {posts.map((post) => (
              <a key={post.slug} href={`/blog/${post.slug}`} className="sp-article">
                <time className="sp-label">{fmtDate(post.publishedAt)}</time>
                <div>
                  <h2>{post.title}</h2>
                  {post.excerpt && <p className="sp-copy line-clamp-3">{post.excerpt}</p>}
                </div>
                {post.coverImageUrl && <img src={post.coverImageUrl} alt="" loading="lazy" />}
                <ArrowUpRight aria-hidden />
              </a>
            ))}
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
