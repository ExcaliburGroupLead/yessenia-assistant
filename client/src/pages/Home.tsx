import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getLoginUrl } from "@/const";
import { Button } from "@/components/ui/button";
import { Calendar, Leaf, LogIn, Sparkles } from "lucide-react";

export default function Home() {
  const [, setLocation] = useLocation();
  const { user, loading } = useAuth();

  // Auto-seed on first load
  const seedMutation = trpc.seed.run.useMutation();

  useEffect(() => {
    if (!loading && user) {
      seedMutation.mutate();
      setLocation("/inbox");
    }
  }, [loading, user]);

  // While checking auth, show spinner
  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  // If authenticated, the useEffect above redirects
  if (user) return null;

  // ─── Unauthenticated Landing Page ──────────────────────────────────────
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Decorative top bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span
              className="font-semibold text-sm"
              style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "1rem" }}
            >
              Yessenia's Massage Therapy
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-sm"
            onClick={() => { window.location.href = getLoginUrl(); }}
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign in
          </Button>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 flex items-center justify-center px-4">
        <div className="max-w-lg w-full text-center py-16 sm:py-24">
          <div className="mx-auto h-20 w-20 rounded-2xl bg-primary/10 flex items-center justify-center mb-8">
            <Sparkles className="h-10 w-10 text-primary" />
          </div>

          <h1
            className="text-4xl sm:text-5xl font-semibold tracking-tight mb-4"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Yessenia AI Assistant
          </h1>

          <p className="text-muted-foreground text-base sm:text-lg max-w-md mx-auto mb-10 leading-relaxed">
            Intelligent client management, appointment scheduling, and AI-powered communications for your massage therapy practice.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button
              size="lg"
              className="w-full sm:w-auto gap-2 min-w-[200px]"
              onClick={() => { window.location.href = getLoginUrl(); }}
            >
              <LogIn className="h-4 w-4" />
              Sign in to Dashboard
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full sm:w-auto gap-2 min-w-[200px]"
              onClick={() => setLocation("/book")}
            >
              <Calendar className="h-4 w-4" />
              Book an Appointment
            </Button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessenia's Massage Therapy</p>
          <p className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Powered by Yessenia AI
          </p>
        </div>
      </footer>
    </div>
  );
}
