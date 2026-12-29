import { ArrowUpRight, Menu, MessageCircle, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

const links = [
  ["/services", "Services"],
  ["/meet", "Meet Yessie"],
  ["/shop", "Shop"],
  ["/blog", "Journal"],
  ["/contact", "Contact"],
] as const;

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <a className="yb-logo" href={href} aria-label="Yessie's Bodywork home">
      <svg width="51" height="42" viewBox="0 0 51 42" aria-hidden="true" fill="currentColor">
        <path d="M0 3h10l5.8 12.2-6.2 7.6zM13.6 3h9.7l1.5 3.1-6.4 7.8zM32.4 3H43L12.5 40H2zM46.3 3H51L20.7 40H16z" />
      </svg>
      <span>
        Yessie’s<small>BODYWORK</small>
      </span>
    </a>
  );
}

export function TextBooking({ compact = false }: { compact?: boolean }) {
  const { data } = trpc.booking.info.useQuery(undefined, { staleTime: 300000 });
  const line = data?.smsTextLine;
  if (!line) return null;
  const phone = line.replace(/^\+?1?(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
  return (
    <a href={`sms:${line}`} className="yb-sms">
      <MessageCircle size={17} />
      Text to book{!compact && `  ${phone}`}
    </a>
  );
}

export function AuthNavButton() {
  const { user } = useAuth();
  const admin = user?.role === "admin";
  return (
    <a className="yb-auth" href={user ? (admin ? "/overview" : "/account") : "/login"}>
      {user ? (admin ? "Studio Console" : "My Account") : "Sign In"}
    </a>
  );
}

function SiteLinks() {
  const [location] = useLocation();
  return links.map(([path, label]) => (
    <a href={path} key={path} aria-current={location === path ? "page" : undefined}>
      {label}
    </a>
  ));
}

export function PublicNav({
  right,
  className = "",
  overlay = false,
}: {
  right?: ReactNode;
  className?: string;
  overlay?: boolean;
}) {
  const [location] = useLocation();
  const [solid, setSolid] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!overlay) return;
    const update = () => setSolid(window.scrollY > 32);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [overlay]);
  useEffect(() => {
    dialog.current?.close();
  }, [location]);
  return (
    <header
      className={`yb-bar ${overlay ? "yb-overlay" : ""} ${solid ? "yb-solid" : ""} ${className}`}
    >
      <Wordmark />
      <nav aria-label="Primary" className="yb-links">
        <SiteLinks />
      </nav>
      <div className="yb-actions">
        {right ?? (
          <>
            <AuthNavButton />
            {location !== "/book" ? (
              <a href="/book" className="yb-pill">
                Book a session <ArrowUpRight />
              </a>
            ) : (
              <TextBooking compact />
            )}
          </>
        )}
        <button
          type="button"
          aria-label="Open menu"
          className="yb-toggle"
          aria-haspopup="dialog"
          onClick={() => dialog.current?.showModal()}
        >
          <Menu />
        </button>
      </div>
      <dialog
        ref={dialog}
        className="yb-menu"
        aria-label="Site navigation"
        onClick={(e) => {
          if ((e.target as Element).closest("a")) dialog.current?.close();
        }}
      >
        <div>
          <Wordmark />
          <button
            type="button"
            className="yb-toggle"
            onClick={() => dialog.current?.close()}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>
        <nav aria-label="Menu">
          <SiteLinks />
          <a href="/packages">Packages</a>
        </nav>
        <TextBooking />
        <div>
          <AuthNavButton />
          <a href="/book" className="yb-pill">
            Book a session <ArrowUpRight />
          </a>
        </div>
      </dialog>
    </header>
  );
}

export function PublicFooter({ right, admin }: { right?: ReactNode; admin?: boolean }) {
  return (
    <footer className="yb-foot">
      <div>
        <Wordmark />
        <nav aria-label="Footer">
          <SiteLinks />
          <a href="/packages">Packages</a>
        </nav>
        <TextBooking />
      </div>
      <div>
        <p>
          © {new Date().getFullYear()} Yessie’s Bodywork{admin && " · Admin"}
        </p>
        {right ?? <span>Licensed &amp; insured · Houston, TX</span>}
        <nav aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
      </div>
    </footer>
  );
}
