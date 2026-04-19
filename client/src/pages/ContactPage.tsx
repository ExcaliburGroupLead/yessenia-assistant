import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  ArrowLeft,
  Calendar,
  Check,
  Leaf,
  Mail,
  MessageSquare,
  Phone,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import { useState } from "react";
import { motion } from "framer-motion";

const serif = { fontFamily: "'Cormorant Garamond', Georgia, serif" } as const;

export default function ContactPage() {
  const { data: info } = trpc.booking.info.useQuery();
  const [form, setForm] = useState({ name: "", email: "", phone: "", subject: "", message: "" });
  const [sent, setSent] = useState(false);

  const submit = trpc.contact.submit.useMutation({
    onSuccess: () => setSent(true),
  });

  const canSubmit =
    form.name.trim().length > 0 &&
    form.email.includes("@") &&
    form.message.trim().length > 0 &&
    !submit.isPending;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top accent bar */}
      <div className="h-1 bg-gradient-to-r from-primary via-accent to-primary" />

      {/* Decorative gradient */}
      <div className="absolute inset-0 -z-10 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -right-32 h-[28rem] w-[28rem] rounded-full bg-accent/10 blur-3xl" />
        <div className="absolute top-1/3 -left-40 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
      </div>

      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary/15 to-accent/20 ring-1 ring-primary/10 flex items-center justify-center">
              <Leaf className="h-4 w-4 text-primary" />
            </div>
            <span className="font-semibold text-sm" style={serif}>
              {info?.businessName ?? "Yessenia's Bodywork"}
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

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid md:grid-cols-5 gap-10 items-start">
        {/* Left column — message */}
        <div className="md:col-span-2 md:sticky md:top-24">
          <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-3">
            Get in touch
          </p>
          <h1 className="text-4xl sm:text-5xl font-medium tracking-tight leading-[1.1]" style={serif}>
            Ask anything.
          </h1>
          <p className="text-sm text-muted-foreground mt-5 leading-relaxed max-w-sm">
            Questions about services, pricing, or booking? Send a note here —
            you'll usually hear back within a few hours.
          </p>

          <div className="mt-8 space-y-3">
            {info?.phone && (
              <a
                href={`tel:${info.phone}`}
                className="flex items-center gap-3 text-sm hover:text-primary transition-colors group"
              >
                <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/15 transition">
                  <Phone className="h-4 w-4 text-primary" />
                </div>
                {info.phone}
              </a>
            )}
            {info?.email && (
              <a
                href={`mailto:${info.email}`}
                className="flex items-center gap-3 text-sm hover:text-primary transition-colors group"
              >
                <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/15 transition">
                  <MessageSquare className="h-4 w-4 text-primary" />
                </div>
                {info.email}
              </a>
            )}
            <a
              href="/book"
              className="flex items-center gap-3 text-sm hover:text-primary transition-colors group"
            >
              <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/15 transition">
                <Calendar className="h-4 w-4 text-primary" />
              </div>
              Book online
            </a>
          </div>
        </div>

        {/* Right column — form */}
        <div className="md:col-span-3">
          {sent ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-2xl border bg-card p-10 text-center"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.15, type: "spring", stiffness: 180, damping: 14 }}
                className="h-16 w-16 rounded-full bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center mx-auto mb-6 shadow-lg shadow-primary/30"
              >
                <Check className="h-8 w-8 text-primary-foreground" strokeWidth={3} />
              </motion.div>
              <p className="text-xs uppercase tracking-[0.22em] text-primary font-medium mb-2">
                Sent
              </p>
              <h2 className="text-2xl font-medium mb-3" style={serif}>
                Message received.
              </h2>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto leading-relaxed">
                Thanks for reaching out, {form.name.split(" ")[0] || "friend"}. A reply
                will land in your inbox shortly.
              </p>
              <Button
                variant="ghost"
                className="mt-6"
                onClick={() => {
                  setSent(false);
                  setForm({ name: "", email: "", phone: "", subject: "", message: "" });
                }}
              >
                Send another
              </Button>
            </motion.div>
          ) : (
            <motion.form
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (canSubmit) submit.mutate(form);
              }}
              className="rounded-2xl border bg-card p-6 sm:p-8 space-y-5 shadow-sm"
            >
              <div>
                <Label htmlFor="name" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  Your name
                </Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="First and last"
                  className="h-11"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="email" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.com"
                    className="h-11"
                  />
                </div>
                <div>
                  <Label htmlFor="phone" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                    Phone <span className="text-muted-foreground font-normal">(optional)</span>
                  </Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="(555) 123-4567"
                    className="h-11"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="subject" className="text-sm font-medium mb-1.5">
                  Subject <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Input
                  id="subject"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="What's this about?"
                  className="h-11"
                />
              </div>

              <div>
                <Label htmlFor="message" className="text-sm font-medium mb-1.5 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                  Message
                </Label>
                <Textarea
                  id="message"
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder="Tell us what you're looking for…"
                  rows={6}
                />
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full gap-2 h-12 shadow-lg shadow-primary/20"
                disabled={!canSubmit}
              >
                {submit.isPending ? (
                  <>
                    <span className="h-4 w-4 border-2 border-primary-foreground/40 border-t-primary-foreground rounded-full animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send message
                  </>
                )}
              </Button>

              {submit.isError && (
                <p className="text-destructive text-sm text-center">
                  Something went wrong. Please try again or email us directly.
                </p>
              )}

              <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
                By sending, you agree to our{" "}
                <a href="/privacy" className="text-primary hover:underline">Privacy Policy</a>.
                We'll never share your info.
              </p>
            </motion.form>
          )}
        </div>
      </main>

      <footer className="border-t py-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Powered by Yessenia AI
          </span>
          <div className="flex items-center gap-4">
            <a href="/privacy" className="hover:text-foreground transition-colors">Privacy</a>
            <a href="/terms" className="hover:text-foreground transition-colors">Terms</a>
            <a href="/book" className="hover:text-foreground transition-colors">Book</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
