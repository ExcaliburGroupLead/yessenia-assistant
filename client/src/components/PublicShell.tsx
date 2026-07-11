import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";

/**
 * Shared chrome for the public marketing/booking pages, per the design brief:
 * frosted top nav with the wordmark left and page links right, and a slim
 * footer ("© · Licensed & Insured · Houston, TX").
 */

export function PublicNav({
  right,
  className,
}: {
  right: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("frost border-b border-white/[0.08] sticky top-0 z-40", className)}>
      <div className="max-w-[1400px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
        <a href="/" className="text-[17px] font-medium tracking-[0.01em] text-white whitespace-nowrap">
          Yessie's Bodywork
        </a>
        <nav className="flex items-center gap-3 sm:gap-7">{right}</nav>
      </div>
    </header>
  );
}

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="text-sm text-white/80 hover:text-white transition-colors hidden sm:block"
    >
      {children}
    </a>
  );
}

export function PublicFooter({
  right,
  admin,
}: {
  right?: React.ReactNode;
  admin?: boolean;
}) {
  return (
    <footer className="border-t border-white/[0.08] mt-auto">
      <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row gap-2 items-center justify-between text-xs text-white/40">
        <p>
          © {new Date().getFullYear()} Yessie's Bodywork{admin ? " — Admin" : ""}
        </p>
        <div className="flex items-center gap-6">
          {right ?? (
            <>
              <span>Licensed &amp; Insured</span>
              <span>Houston, TX</span>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}

/** Sign In (or My Account / Studio Console when signed in) — shown in every
 *  public nav next to the booking action. */
export function AuthNavButton() {
  const { user } = useAuth();
  const href = user ? (user.role === "admin" ? "/overview" : "/account") : "/login";
  const label = user ? (user.role === "admin" ? "Studio Console" : "My Account") : "Sign In";
  return (
    <a
      href={href}
      className="text-sm text-white/85 hover:text-white transition-colors whitespace-nowrap"
    >
      {label}
    </a>
  );
}
