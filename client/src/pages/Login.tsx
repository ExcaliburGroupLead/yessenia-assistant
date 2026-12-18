import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { getLoginUrl } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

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
  const [magicEmail, setMagicEmail] = useState("");
  const [magicSent, setMagicSent] = useState(false);
  const [magicSending, setMagicSending] = useState(false);
  const [magicError, setMagicError] = useState<string | null>(null);
  const [, setLocation] = useLocation();
  const { user, loading } = useAuth();

  // If already logged in, land by role: admin → dashboard, customer → account
  useEffect(() => {
    if (!loading && user) {
      setLocation(user.role === "admin" ? "/overview" : "/account");
    }
  }, [loading, user, setLocation]);

  // Check for auth errors from callback
  const urlParams = new URLSearchParams(window.location.search);
  const authError = urlParams.get("error");

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-primary border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-sm">
          {/* Branding */}
          <div className="flex flex-col items-center mb-10 text-center">
            <p className="eyebrow mb-4">Yessie's Bodywork</p>
            <h1 className="text-3xl font-medium text-white">Welcome back</h1>
            <p className="text-sm text-muted-foreground mt-3 max-w-xs leading-relaxed">
              Sign in to manage your appointments — or run the studio.
            </p>
          </div>

          {/* Login Card */}
          <div className="bg-card backdrop-blur-xl rounded-2xl border border-border p-6">
            {authError && (
              <div role="alert" className="mb-4 p-3 rounded-xl bg-destructive/15 border border-destructive/30 text-destructive-foreground text-sm text-center">
                {authError === "link_expired"
                  ? "This sign-in link is invalid or has expired. Request a new link below, or contact the practice."
                  : authError === "google_unavailable"
                    ? "Google sign-in is unavailable. Please contact the practice for help."
                    : "Sign in failed. Please try again."}
              </div>
            )}

            <Button
              onClick={() => { window.location.href = getLoginUrl(); }}
              size="lg"
              className="w-full h-12 text-sm font-medium gap-3"
            >
              <GoogleIcon className="h-5 w-5" />
              Sign in with Google
            </Button>

            <p className="text-xs text-muted-foreground text-center mt-4 leading-relaxed">
              For studio access, choose your authorized Google account.
            </p>

            {/* Passwordless email sign-in (kept from the original live site) */}
            <div className="flex items-center gap-3 my-5">
              <div className="h-px flex-1 bg-white/12" />
              <span className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">or</span>
              <div className="h-px flex-1 bg-white/12" />
            </div>

            {magicSent ? (
              <p className="text-sm text-white/70 text-center leading-relaxed">
                Check your inbox — we emailed a sign-in link to{" "}
                <span className="text-white font-medium">{magicEmail}</span>. It expires in 15
                minutes.
              </p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!magicEmail.includes("@") || magicSending) return;
                  setMagicSending(true);
                  setMagicError(null);
                  try {
                    const res = await fetch("/api/auth/magic/request", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ email: magicEmail.trim() }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data.ok) setMagicSent(true);
                    else setMagicError(data.error || "Couldn't send the link. Please try again.");
                  } catch {
                    setMagicError("Couldn't send the link. Please try again.");
                  } finally {
                    setMagicSending(false);
                  }
                }}
                className="space-y-3"
              >
                <label htmlFor="sign-in-email" className="block text-sm text-white/70">Email address</label>
                <p id="booking-email-hint" className="text-xs text-muted-foreground">Use the email address you used when booking.</p>
                <Input
                  id="sign-in-email"
                  aria-describedby="booking-email-hint"
                  type="email"
                  required
                  value={magicEmail}
                  onChange={(e) => setMagicEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="h-11 bg-white/[0.06] border-border text-white placeholder:text-muted-foreground"
                />
                {magicError && (
                  <p role="alert" className="text-xs text-destructive-foreground text-center">{magicError}</p>
                )}
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={magicSending || !magicEmail.includes("@")}
                  className="w-full h-11 text-sm font-medium"
                >
                  {magicSending ? "Sending…" : "Email me a sign-in link"}
                </Button>
              </form>
            )}
          </div>

          {/* Dev login hint */}
          {window.location.hostname === "localhost" && (
            <div className="mt-4 text-center">
              <a
                href="/api/dev-login"
                className="text-xs text-muted-foreground hover:text-white/60 transition-colors"
              >
                Dev login (skip Google)
              </a>
            </div>
          )}

          <div className="mt-5 text-center">
            <a href="/contact" className="inline-flex min-h-11 items-center text-sm text-white underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
              Contact the practice
            </a>
          </div>

          {/* Booking link */}
          <div className="mt-6 text-center">
            <p className="text-sm text-muted-foreground">
              Looking to book an appointment?{" "}
              <a
                href="/book"
                className="text-white font-medium hover:underline underline-offset-4"
              >
                Book online →
              </a>
            </p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-border py-6">
        <p className="text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} Yessie's Bodywork
        </p>
      </footer>
    </div>
  );
}
