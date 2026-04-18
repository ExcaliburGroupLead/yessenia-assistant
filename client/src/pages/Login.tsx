import { Button } from "@/components/ui/button";
import { getLoginUrl } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { ArrowLeft, Leaf, ShieldCheck, Sparkles, Star } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

export default function Login() {
  const [, setLocation] = useLocation();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      setLocation("/inbox");
    }
  }, [loading, user, setLocation]);

  const urlParams = new URLSearchParams(window.location.search);
  const authError = urlParams.get("error");

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Top accent bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      <div className="grid min-h-[calc(100vh-0.25rem)] lg:grid-cols-2">
        {/* ─── Brand pane (desktop only) ─── */}
        <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-sidebar text-sidebar-foreground p-12">
          {/* Decorative gradients */}
          <div className="absolute inset-0 -z-0">
            <div className="absolute -top-32 -left-24 h-[28rem] w-[28rem] rounded-full bg-accent/20 blur-3xl" />
            <div className="absolute -bottom-40 -right-20 h-96 w-96 rounded-full bg-primary/30 blur-3xl" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(255,255,255,0.05),_transparent_50%)]" />
          </div>

          <motion.a
            href="/"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="relative z-10 inline-flex items-center gap-3 group w-fit"
          >
            <div className="h-10 w-10 rounded-xl bg-accent/20 ring-1 ring-accent/30 flex items-center justify-center backdrop-blur-sm group-hover:ring-accent/50 transition">
              <Leaf className="h-5 w-5 text-accent" />
            </div>
            <span className="font-semibold tracking-tight text-lg" style={serif}>
              Yessenia's Bodywork
            </span>
          </motion.a>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 max-w-md"
          >
            <div className="flex gap-0.5 mb-5">
              {[...Array(5)].map((_, i) => (
                <Star key={i} className="h-4 w-4 fill-accent text-accent" />
              ))}
            </div>
            <blockquote
              className="text-3xl leading-snug text-sidebar-foreground"
              style={serif}
            >
              <span className="text-accent text-5xl leading-none align-top mr-1">"</span>
              The calmest part of my week, every week. Yessenia's studio feels
              like a little sanctuary.
            </blockquote>
            <figcaption className="mt-6 flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-accent/20 ring-1 ring-accent/30 flex items-center justify-center text-sm font-semibold text-accent">
                D
              </div>
              <div>
                <div className="text-sm font-medium">Daniela V.</div>
                <div className="text-xs text-sidebar-foreground/60">Monthly regular</div>
              </div>
            </figcaption>
          </motion.div>

          <div className="relative z-10 flex items-center gap-4 text-xs text-sidebar-foreground/60">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              Licensed therapist
            </div>
            <span className="h-3 w-px bg-sidebar-foreground/20" />
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Est. in Houston
            </div>
          </div>
        </div>

        {/* ─── Form pane ─── */}
        <div className="flex items-center justify-center px-6 py-12 sm:py-16">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-sm"
          >
            {/* Mobile brand */}
            <div className="lg:hidden flex flex-col items-center mb-10">
              <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center mb-4">
                <Leaf className="h-7 w-7 text-primary" />
              </div>
              <h1 className="text-3xl font-medium tracking-tight" style={serif}>
                Yessenia's Bodywork
              </h1>
            </div>

            <div className="hidden lg:block mb-8">
              <a
                href="/"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="h-3 w-3" />
                Back to site
              </a>
            </div>

            <div className="mb-8">
              <p className="text-xs uppercase tracking-[0.2em] text-primary font-medium mb-3">
                Sign in
              </p>
              <h2 className="text-4xl font-medium tracking-tight leading-tight" style={serif}>
                Welcome back.
              </h2>
              <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
                Access your dashboard to review AI-drafted replies, manage
                your calendar, and take care of your clients.
              </p>
            </div>

            {authError && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-5 p-3 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive text-sm text-center"
              >
                Sign in failed. Please try again.
              </motion.div>
            )}

            <Button
              onClick={() => { window.location.href = getLoginUrl(); }}
              size="lg"
              className="w-full h-12 text-sm font-medium gap-3 bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 shadow-sm"
              variant="outline"
            >
              <GoogleIcon className="h-5 w-5" />
              Sign in with Google
            </Button>

            <div className="flex items-center gap-3 my-6">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                Secure & encrypted
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <p className="text-xs text-muted-foreground text-center leading-relaxed">
              Only team members with an invited Google account can sign in.
              <br />
              By continuing you agree to our privacy & data practices.
            </p>

            {/* Dev login hint */}
            {window.location.hostname === "localhost" && (
              <div className="mt-5 text-center">
                <a
                  href="/api/dev-login"
                  className="text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors"
                >
                  Dev login (skip Google) →
                </a>
              </div>
            )}

            {/* Booking link */}
            <div className="mt-10 pt-6 border-t">
              <p className="text-sm text-muted-foreground text-center">
                Looking to book an appointment?{" "}
                <a
                  href="/book"
                  className="text-primary font-medium hover:underline underline-offset-4"
                >
                  Book online
                </a>
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
