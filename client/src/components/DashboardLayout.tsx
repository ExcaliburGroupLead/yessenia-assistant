import { ownerTrial, dashboardOnly, setupOnly } from "@/dashboardMode";
import { signedInHome } from "@shared/pages";
import { Button } from "@/components/ui/button";
import { getLoginUrl } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";

/**
 * Admin console shell per the design brief (07_Admin_Console): top bar with
 * wordmark + ADMIN chip, "{dashboardOnly ? "View website" : "View as Client"}" and Sign Out on the right; a plain
 * text sidebar with the six primary sections and a "More" group carrying the
 * rest of the toolkit; slim admin footer.
 */

const PRIMARY_NAV = setupOnly ? [
  { label: "Settings", path: "/settings", badge: false },
  { label: "Studio schedule", path: "/calendar", badge: false },
] : [
  { label: "Overview", path: "/overview" },
  { label: "Insights", path: "/insights" },
  { label: "Inbox", path: "/inbox", badge: true },
  { label: "Clients", path: "/clients" },
  { label: "Forms & Waivers", path: "/forms" },
  { label: "Settings", path: "/settings" },
];

const MORE_NAV = [
  { label: "Calendar", path: "/calendar" },
  { label: "Waitlist", path: "/waitlist" },
  { label: "Reviews", path: "/reviews" },
  { label: "Referrals", path: "/referrals" },
  { label: "Expenses", path: "/expenses" },
  { label: "Invoices", path: "/invoices" },
  { label: "Shop", path: "/products" },
  { label: "Marketing", path: "/marketing" },
  { label: "Blog", path: "/blog-admin" },
  { label: "Analytics", path: "/analytics" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { loading, user } = useAuth();

  // Customers never see the admin shell — the API already rejects them
  // (adminProcedure), this just routes them to their own page.
  useEffect(() => {
    if (!loading && user && user.role !== "admin") {
      window.location.replace("/account");
    }
  }, [loading, user]);

  if (loading) return <DashboardLayoutSkeleton />;
  if (user && user.role !== "admin") return <DashboardLayoutSkeleton />;

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="flex flex-col items-center gap-8 p-8 max-w-md w-full text-center">
          <div className="flex flex-col items-center gap-4">
            <p className="eyebrow">Yessie's Bodywork</p>
            <h1 className="text-3xl font-medium text-white">Yessenia AI Assistant</h1>
            <p className="text-sm text-muted-foreground max-w-sm">
              Your intelligent executive assistant for managing client relationships,
              appointments, and communications.
            </p>
          </div>
          <Button onClick={() => { window.location.href = getLoginUrl(); }} size="lg" className="w-full">
            Sign in to continue
          </Button>
        </div>
      </div>
    );
  }

  return <AdminShell>{children}</AdminShell>;
}

function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Pending review count for the Inbox badge
  const { data: inboxData } = trpc.messages.inbox.useQuery(undefined, {
    enabled: !setupOnly,
    refetchInterval: 30000,
  });
  const pendingCount =
    inboxData?.filter((m) => m.status === "pending_review" || m.status === "new").length ?? 0;

  const initial = (user?.name ?? "Y").charAt(0).toUpperCase();

  const NavItems = (
    <>
      <nav className="space-y-1">
        {PRIMARY_NAV.map((item) => {
          const active = location.startsWith(item.path);
          return (
            <button
              key={item.path}
              onClick={() => {
                setLocation(item.path);
                setMobileOpen(false);
              }}
              className={cn(
                "w-full flex items-center justify-between rounded-xl px-4 py-2.5 text-[14px] transition-colors text-left",
                active
                  ? "bg-white/[0.08] text-white border border-border"
                  : "text-white/60 hover:text-white hover:bg-card border border-transparent"
              )}
            >
              {item.label}
              {item.badge && pendingCount > 0 && (
                <span className="ml-2 h-5 min-w-5 px-1.5 rounded-full bg-[#3d2f1a] border border-[#5a4326]/70 text-[#d9b98a] text-[11px] flex items-center justify-center">
                  {pendingCount > 99 ? "99+" : pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {!setupOnly && <>
      <p className="microlabel px-4 mt-7 mb-2">More</p>
      <nav className="space-y-0.5">
        {MORE_NAV.map((item) => {
          const active = location.startsWith(item.path);
          return (
            <button
              key={item.path}
              onClick={() => {
                setLocation(item.path);
                setMobileOpen(false);
              }}
              className={cn(
                "w-full rounded-lg px-4 py-1.5 text-[13px] transition-colors text-left",
                active ? "text-white bg-white/[0.06]" : "text-muted-foreground hover:text-white/80"
              )}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
      </>}
    </>
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top bar */}
      <header className="frost border-b border-border sticky top-0 z-40">
        <div className="px-4 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              className="lg:hidden h-9 w-9 rounded-lg flex items-center justify-center text-white/70 hover:bg-white/10"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
            </button>
            <a href={signedInHome("admin")} className="text-[17px] font-medium tracking-[0.01em] text-white">
              Yessie's Bodywork
            </a>
            <span className="rounded-full border border-[#5a4326]/70 bg-[#3d2f1a]/60 text-[#d9b98a] text-[10.5px] uppercase tracking-[0.12em] px-2.5 py-0.5">
              Admin
            </span>
          </div>
          <div className="flex items-center gap-3 sm:gap-5">
            <a
              href={dashboardOnly ? "/" : "/account"}
              className="text-sm text-white/70 hover:text-white transition-colors hidden sm:block"
            >
              {dashboardOnly ? "View website" : "View as Client"}
            </a>
            <span className="h-8 w-8 rounded-full bg-white/10 border border-border flex items-center justify-center text-xs text-white">
              {initial}
            </span>
            <button
              onClick={() => logout()}
              className="text-sm text-muted-foreground hover:text-white transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <aside className="hidden lg:block w-60 shrink-0 border-r border-border px-4 py-8">
          {NavItems}
        </aside>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-x-0 top-16 bottom-0 z-30 frost border-t border-border px-4 py-6 overflow-y-auto">
            {NavItems}
          </div>
        )}

        {/* Content */}
        <main className="flex-1 min-w-0 overflow-x-hidden">{dashboardOnly && <p className="bg-deep-olive px-5 sm:px-8 py-3 text-sm text-white">{ownerTrial
          ? "Studio testing · Use sample clients only. Sales and visits save here. No real charges, outgoing messages or changes to Google Calendar."
          : "Studio setup · Public bookings are by text. Online scheduling, payments, outgoing messages and calendar sync are off."}</p>}{children}</main>
      </div>

      {/* Footer */}
      <footer className="border-t border-border">
        <div className="px-4 sm:px-8 py-4 flex items-center justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} Yessie's Bodywork — Admin</p>
          <p>Houston, TX</p>
        </div>
      </footer>
    </div>
  );
}
