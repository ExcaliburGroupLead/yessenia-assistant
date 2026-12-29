import { PublicNav, PublicFooter } from "@/components/PublicShell";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { ArrowUpRight, Check } from "lucide-react";
import { useState } from "react";

export default function ContactPage() {
  const { data: info } = trpc.booking.info.useQuery();
  const [form, setForm] = useState({ name: "", email: "", phone: "", subject: "", message: "" });
  const [sent, setSent] = useState(false);

  const submit = trpc.contact.submit.useMutation({
    onSuccess: () => setSent(true),
  });

  return (
    <div className="yb-site studio-page">
      <PublicNav />
      <main className="sp-main sp-contact">
        <div>
          <p className="sp-label">Contact the studio</p>
          <h1 className="sp-title">
            Get in <br />
            touch
          </h1>
          <p className="sp-copy">
            Not sure which session to book? Tell Yessie what you’re training for and where you’re
            feeling it.
          </p>
          <div className="sp-contact-links">
            {info?.phone && (
              <a className="sp-link" href={`tel:${info.phone}`}>
                {info.phone} <ArrowUpRight />
              </a>
            )}
            {info?.email && (
              <a className="sp-link" href={`mailto:${info.email}`}>
                {info.email} <ArrowUpRight />
              </a>
            )}
            <a href="/book" className="sp-link">
              Book online <ArrowUpRight />
            </a>
          </div>
        </div>
        {sent ? (
          <div className="sp-success" role="status">
            <Check size={40} aria-hidden />
            <h2>Message received.</h2>
            <p className="sp-copy">
              Thanks, {form.name.trim().split(" ")[0]}. Look for a reply at {form.email}.
            </p>
            <button
              className="sp-link"
              onClick={() => {
                setSent(false);
                setForm({ name: "", email: "", phone: "", subject: "", message: "" });
              }}
            >
              Send another <ArrowUpRight />
            </button>
          </div>
        ) : (
          <form
            className="sp-fields"
            onSubmit={(e) => {
              e.preventDefault();
              if (!submit.isPending) submit.mutate(form);
            }}
          >
            <div>
              <label htmlFor="name">Your name</label>
              <Input
                id="name"
                autoComplete="name"
                required
                pattern=".*\S.*"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="First and last name"
              />
            </div>
            <div className="sp-pair">
              <div>
                <label htmlFor="email">Email</label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <label htmlFor="phone">
                  Phone <span>(optional)</span>
                </label>
                <Input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="(555) 123-4567"
                />
              </div>
            </div>
            <div>
              <label htmlFor="subject">
                Subject <span>(optional)</span>
              </label>
              <Input
                id="subject"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="What’s this about?"
              />
            </div>
            <div>
              <label htmlFor="message">Message</label>
              <Textarea
                id="message"
                required
                rows={4}
                value={form.message}
                onChange={(e) => {
                  const message = e.target.value;
                  e.target.setCustomValidity(
                    message && !message.trim() ? "Please enter a message." : "",
                  );
                  setForm({ ...form, message });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="How can we help?"
              />
            </div>

            {submit.isError && (
              <p role="alert" className="sp-error">
                We couldn’t send your message. Please try again.
              </p>
            )}
            <div className="sp-send">
              <button type="submit" className="sp-cta" disabled={submit.isPending}>
                {submit.isPending ? "Sending…" : "Send message"} <ArrowUpRight />
              </button>
              <p>
                By sending, you agree to our <a href="/privacy">Privacy Policy</a>.
              </p>
            </div>
          </form>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
