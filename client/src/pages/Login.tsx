import { Input } from "@/components/ui/input";
import { PublicNav, PublicFooter } from "@/components/PublicShell";
import { ArrowUpRight } from "lucide-react";
import { getLoginUrl } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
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

  return (
    <div className="yb-site studio-page">
      <PublicNav
        right={
          <a className="sp-link" href="/book">
            Book online <ArrowUpRight />
          </a>
        }
      />
      <main className="sp-login">
        <figure>
          <img src="/motion/sprint.webp" alt="" />
        </figure>
        <div>
          <div className="sp-access">
            <h1 className="sp-title">Welcome back</h1>
            <p className="sp-copy">Sign in to manage your appointments or run the studio.</p>
            {authError && (
              <p role="alert" className="sp-error">
                Sign in failed. Please try again.
              </p>
            )}
            {loading || user ? (
              <p className="sp-label" role="status">
                Checking your account…
              </p>
            ) : (
              <>
                <button
                  className="sp-cta"
                  onClick={() => {
                    window.location.href = getLoginUrl();
                  }}
                >
                  <GoogleIcon className="h-5 w-5" />
                  Sign in with Google
                </button>
                <p className="sp-divider">or</p>
                {magicSent ? (
                  <div role="status">
                    <p>
                      Check your inbox. We emailed a sign-in link to{" "}
                      <strong>{magicEmail.trim()}</strong>. It expires in 15 minutes.
                    </p>
                    <button className="sp-link" onClick={() => setMagicSent(false)}>
                      Use a different email
                    </button>
                  </div>
                ) : (
                  <form
                    className="sp-fields"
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
                        else
                          setMagicError(data.error || "Couldn't send the link. Please try again.");
                      } catch {
                        setMagicError("Couldn't send the link. Please try again.");
                      } finally {
                        setMagicSending(false);
                      }
                    }}
                  >
                    <div>
                      <label htmlFor="magic-email">Email address</label>
                      <Input
                        id="magic-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={magicEmail}
                        disabled={magicSending}
                        aria-describedby={magicError ? "magic-error" : undefined}
                        onChange={(e) => {
                          setMagicEmail(e.target.value);
                          setMagicError(null);
                        }}
                        placeholder="you@email.com"
                      />
                      {magicError && (
                        <p role="alert" id="magic-error" className="sp-error">
                          {magicError}
                        </p>
                      )}
                    </div>
                    <button type="submit" disabled={magicSending} className="sp-cta sp-outline">
                      {magicSending ? "Sending…" : "Email me a sign-in link"}
                    </button>
                  </form>
                )}
                {window.location.hostname === "localhost" && (
                  <a className="sp-link" href="/api/dev-login">
                    Dev login (skip Google)
                  </a>
                )}
              </>
            )}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
