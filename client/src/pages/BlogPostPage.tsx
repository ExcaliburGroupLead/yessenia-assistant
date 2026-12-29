import { PublicFooter, PublicNav } from "@/components/PublicShell";
import { ArrowUpRight, ArrowLeft } from "lucide-react";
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
  const {
    data: post,
    isLoading,
    isError,
    refetch,
  } = trpc.blogPublic.bySlug.useQuery({ slug }, { enabled: !!slug });

  return (
    <div className="yb-site studio-page">
      <PublicNav />
      <main className="sp-main sp-reader">
        <a href="/blog" className="sp-link">
          <ArrowLeft /> Journal
        </a>
        {isLoading ? (
          <div className="space-y-6 mt-8" role="status" aria-label="Loading article">
            <Skeleton className="h-20 w-3/4 rounded-none" />
            <Skeleton className="h-64 rounded-none" />
          </div>
        ) : isError ? (
          <div className="sp-message" role="alert">
            <p>We couldn’t load this article.</p>
            <button className="sp-link" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        ) : !post ? (
          <p className="sp-message">This article is no longer available.</p>
        ) : (
          <article>
            <p className="sp-label">{fmtDate(post.publishedAt)}</p>
            <h1 className="sp-title">{post.title}</h1>
            {post.coverImageUrl && <img src={post.coverImageUrl} alt="" />}
            <div className="sp-body">
              {post.content
                .split(/\n\s*\n/)
                .filter((p) => p.trim())
                .map((para, i) => (
                  <p key={i} className="whitespace-pre-line">
                    {para.trim()}
                  </p>
                ))}
            </div>
            <div className="sp-message">
              <p>Want to talk through your training with Yessie?</p>
              <a href="/book" className="sp-cta">
                Book a session <ArrowUpRight />
              </a>
            </div>
          </article>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
