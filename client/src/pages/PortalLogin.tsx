import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Leaf, Mail, Send, Sparkles } from "lucide-react";
import { useState } from "react";
import { motion } from "framer-motion";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

export default function PortalLogin() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  const request = trpc.portal.requestLink.useMutation({
    onSuccess: () => setSent(true),
  });

  const canSubmit = email.includes("@") && !request.isPending;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      <header className="border-b bg-card/70 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm" style={serif}>
              Yessenia's Bodywork
            </span>
          </a>
          <a
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to site
          </a>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md"
        >
          <div className="text-center mb-8">
            <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center mx-auto mb-5">
              <Mail className="h-6 w-6 text-primary" />
            </div>
            <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-3">
              Client portal
            </p>
            <h1 className="text-4xl font-medium tracking-tight" style={serif}>
              Sign in.
            </h1>
            <p className="text-sm text-muted-foreground mt-3 leading-relaxed max-w-sm mx-auto">
              We'll email you a one-time link — no password required.
            </p>
          </div>

          {sent ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="rounded-2xl border border-primary/20 bg-primary/5 p-6 text-center"
            >
              <h2 className="font-medium mb-1" style={serif}>Check your inbox</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                If <span className="text-foreground font-medium">{email}</span> is on file, a sign-in link is on its way. It expires in 15 minutes.
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-5"
                onClick={() => {
                  setSent(false);
                  setEmail("");
                }}
              >
                Use a different email
              </Button>
            </motion.div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (canSubmit) request.mutate({ email: email.trim() });
              }}
              className="rounded-2xl border bg-card p-6 space-y-4 shadow-sm"
            >
              <div>
                <Label htmlFor="email" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                  Email address
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11"
                />
              </div>
              <Button
                type="submit"
                size="lg"
                className="w-full gap-2 h-12 shadow-lg shadow-primary/20"
                disabled={!canSubmit}
              >
                {request.isPending ? (
                  <>
                    <span className="h-4 w-4 border-2 border-primary-foreground/40 border-t-primary-foreground rounded-full animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send sign-in link
                  </>
                )}
              </Button>
              <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                New here? <a href="/book" className="text-primary hover:underline">Book a session</a> first — your portal account is created automatically.
              </p>
            </form>
          )}
        </motion.div>
      </main>

      <footer className="border-t py-6">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="h-3 w-3" />
          Secure passwordless sign-in
        </div>
      </footer>
    </div>
  );
}
