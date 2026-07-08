import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Check, Leaf, Sparkles, Star, AlertCircle } from "lucide-react";
import { useState } from "react";
import { useParams } from "wouter";
import { motion } from "framer-motion";

export default function ReviewPage() {
  const params = useParams<{ token: string }>();
  const token = params.token ?? "";

  const { data, isLoading, error } = trpc.reviewPublic.load.useQuery(
    { token },
    { enabled: !!token, retry: false }
  );

  const [rating, setRating] = useState(0);
  const [hoveredStar, setHoveredStar] = useState(0);
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const { data: googleLink } = trpc.reviews.googleReviewLink.useQuery();

  const submitMutation = trpc.reviewPublic.submit.useMutation({
    onSuccess: () => setSubmitted(true),
  });

  if (isLoading) {
    return (
      <Shell>
        <div className="flex items-center justify-center py-24">
          <div className="h-8 w-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
        </div>
      </Shell>
    );
  }

  if (error || !data) {
    const msg = error?.message || "This review link is invalid or has already been used.";
    return (
      <Shell>
        <div className="flex flex-col items-center justify-center py-16 text-center gap-4">
          <div className="h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center">
            <AlertCircle className="h-7 w-7 text-destructive" />
          </div>
          <h2 className="text-xl font-semibold serif-heading">
            {msg.includes("already") ? "Already Reviewed" : "Link Unavailable"}
          </h2>
          <p className="text-sm text-muted-foreground max-w-sm">{msg}</p>
        </div>
      </Shell>
    );
  }

  if (submitted) {
    return (
      <Shell>
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center py-12"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200, damping: 15 }}
            className="mx-auto h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mb-6"
          >
            <Check className="h-8 w-8 text-primary" />
          </motion.div>
          <h2 className="text-2xl font-semibold serif-heading mb-3">Thank You!</h2>
          <p className="text-muted-foreground text-sm max-w-sm mx-auto mb-2">
            Your feedback means the world to us. We truly appreciate you taking the time to share your experience.
          </p>
          <div className="flex justify-center gap-1 mt-4">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                className={cn("h-6 w-6", s <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/20")}
              />
            ))}
          </div>
          {googleLink?.url && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="mt-8 pt-6 border-t"
            >
              <p className="text-sm text-muted-foreground mb-3">
                Would you also leave us a review on Google? It helps others find us!
              </p>
              <a
                href={googleLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-border hover:border-primary/40 hover:bg-primary/5 transition-all text-sm font-medium"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                Leave a Google Review
              </a>
            </motion.div>
          )}
        </motion.div>
      </Shell>
    );
  }

  const starLabels = ["", "Poor", "Fair", "Good", "Great", "Amazing"];

  return (
    <Shell>
      <div className="text-center mb-8">
        <h2 className="text-2xl sm:text-3xl font-semibold serif-heading mb-2">
          How Was Your Visit?
        </h2>
        <p className="text-muted-foreground text-sm">
          {data.serviceName
            ? `Tell us about your ${data.serviceName}`
            : `We'd love to hear about your experience, ${data.clientName}`}
        </p>
      </div>

      {/* Star Rating */}
      <div className="flex flex-col items-center gap-3 mb-8">
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((s) => (
            <button
              key={s}
              onMouseEnter={() => setHoveredStar(s)}
              onMouseLeave={() => setHoveredStar(0)}
              onClick={() => setRating(s)}
              className="transition-transform hover:scale-110 active:scale-95"
            >
              <Star
                className={cn(
                  "h-10 w-10 transition-colors",
                  s <= (hoveredStar || rating)
                    ? "fill-amber-400 text-amber-400"
                    : "text-muted-foreground/25 hover:text-amber-300"
                )}
              />
            </button>
          ))}
        </div>
        {(hoveredStar || rating) > 0 && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm font-medium text-amber-600"
          >
            {starLabels[hoveredStar || rating]}
          </motion.p>
        )}
      </div>

      {/* Comment */}
      {rating > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md mx-auto"
        >
          <Textarea
            placeholder="Tell us more about your experience (optional)..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={4}
            className="mb-6"
          />

          <Button
            onClick={() => submitMutation.mutate({ token, rating, comment: comment || undefined })}
            disabled={submitMutation.isPending}
            className="w-full h-11 gap-2"
          >
            {submitMutation.isPending ? (
              <>
                <span className="h-4 w-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                Submitting...
              </>
            ) : (
              <>
                <Star className="h-4 w-4" />
                Submit Review
              </>
            )}
          </Button>

          {submitMutation.isError && (
            <p className="text-destructive text-sm text-center mt-3">
              Something went wrong. Please try again.
            </p>
          )}
        </motion.div>
      )}

      <style>{`.serif-heading { font-family: 'Cormorant Garamond', Georgia, serif; }`}</style>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="max-w-lg mx-auto px-4 sm:px-6 h-14 flex items-center">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
              Yessenia's Massage Therapy
            </span>
          </div>
        </div>
      </header>
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-16">{children}</div>
      <footer className="border-t mt-auto">
        <div className="max-w-lg mx-auto px-4 sm:px-6 py-6 flex items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessenia's Massage Therapy</p>
          <p className="flex items-center gap-1.5"><Sparkles className="h-3 w-3" /> Powered by Yessenia AI</p>
        </div>
      </footer>
    </div>
  );
}
