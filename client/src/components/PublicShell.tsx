import { dashboardOnly, ownerTrial, setupOnly } from "@/dashboardMode";
import { signedInHome } from "@shared/pages";
import { Children, isValidElement } from "react";
import { Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

/**
 * Shared chrome for the public marketing/booking pages, per the design brief:
 * frosted top nav with the wordmark left and page links right, and a slim
 * footer ("© · Licensed & Insured · Houston, TX").
 */

export function formatUsPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10) return e164;
  return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
}

/** Opening the visitor's SMS app never sends anything on their behalf. */
function StudioLine() {
  const { data: info } = trpc.booking.info.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
  });
  const line = info?.smsTextLine;
  if (ownerTrial) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-x-5 bg-deep-olive border-b border-muted-olive/60 text-sm text-white">
        <a className="py-2.5 underline underline-offset-4" href="/contact">Email the studio</a>
        {line && (
          <a className="py-2.5 whitespace-nowrap tabular-nums" href={`sms:${line}`}>
            Text {formatUsPhone(line)}
          </a>
        )}
      </div>
    );
  }
  if (!line) return null;
  return (
    <a
      href={`sms:${line}`}
      className="block bg-deep-olive border-b border-muted-olive/60 text-center px-4 py-2 text-sm text-white hover:bg-olive focus-visible:outline focus-visible:outline-2 focus-visible:outline-muted-olive"
    >
      {dashboardOnly ? "Text to book" : "Text the studio"} <span className="ml-1 font-semibold whitespace-nowrap tabular-nums">{formatUsPhone(line)}</span>
    </a>
  );
}

export function PublicNav({
  right,
  className,
}: {
  right: React.ReactNode;
  className?: string;
}) {
  const links = Children.toArray(isValidElement<{children?: React.ReactNode}>(right) ? right.props.children : right)
    .filter(child => isValidElement(child) && child.type === NavLink);
  return (
    <header className={cn("frost border-b border-border sticky top-0 z-40", className)}>
      <StudioLine />
      <div className="max-w-[1400px] mx-auto px-4 sm:px-8 min-h-16 py-3 flex flex-wrap gap-y-2 gap-x-3 items-center justify-between">
        <a href="/" className="text-[15px] sm:text-[17px] font-medium tracking-[0.01em] text-white whitespace-nowrap">
          Yessie's Bodywork
        </a>
        <nav className="flex items-center ml-auto gap-2 sm:gap-3 lg:gap-7">
          {right}
          {links.length > 0 && (
            <details className="relative md:hidden">
              <summary className="cursor-pointer list-none p-1 [&::-webkit-details-marker]:hidden">
                <Menu aria-hidden="true" className="size-5" />
                <span className="sr-only">Menu</span>
              </summary>
              <div className="absolute right-0 mt-2 min-w-40 rounded-xl border border-primary bg-secondary p-2 shadow-xl [&>a]:block [&>a]:p-3">
                {links}
              </div>
            </details>
          )}
        </nav>
      </div>
    </header>
  );
}

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="text-sm text-white/80 hover:text-white transition-colors hidden md:block"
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
    <footer className="border-t border-border mt-auto">
      <div className="max-w-[1400px] mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row gap-2 items-center justify-between text-xs text-muted-foreground">
        <p>
          © {new Date().getFullYear()} Yessie's Bodywork{admin ? " — Admin" : ""}
        </p>
        <div className="flex items-center justify-center flex-wrap gap-4 sm:gap-6">
          {!admin && (setupOnly || ownerTrial) && <>
            <a href="/contact">Contact</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </>}
          {!admin && !setupOnly && <a href="/education" className="text-white/70 hover:text-white">Education</a>}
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
  const href = user ? signedInHome(user.role) : "/login";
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
