import { useEffect, useState } from "react";
import {
  AuthNavButton,
  NavLink,
  PublicFooter,
  PublicNav,
  formatUsPhone,
} from "@/components/PublicShell";
import { trpc } from "@/lib/trpc";
import { areaLimit, displayService } from "@shared/bodywork";
import { BUSINESS_TIMEZONE } from "@shared/const";

function Navigation({ account = false }: { account?: boolean }) {
  return (
    <PublicNav
      right={
        <>
          <NavLink href="/services">Services</NavLink>
          <NavLink href="/education">Journal &amp; Education</NavLink>
          {account ? (
            <a href="/api/auth/logout">Sign out</a>
          ) : (
            <AuthNavButton />
          )}
        </>
      }
    />
  );
}

export function StudioContact() {
  const { data, isError, refetch } = trpc.booking.info.useQuery();
  const line = data?.smsTextLine;
  const path = location.pathname;
  const booking = path === "/book";
  const shop = path === "/shop";
  const form = path.startsWith("/intake/");
  const service = booking ? data?.groups.find(
    item => item.name === new URLSearchParams(location.search).get("service")
  ) : undefined;
  return (
    <div className="min-h-dvh flex flex-col">
      <Navigation />
      <main className="flex-1 mx-auto w-full max-w-4xl px-5 py-12 sm:py-20">
        <p className="eyebrow mb-4">Yessie's Bodywork · Houston, TX</p>
        <h1 className="text-4xl sm:text-5xl font-medium tracking-tight">
          {booking
            ? "Request a session"
            : shop
              ? "Studio shop"
              : form
                ? "Intake forms"
                : "Contact the studio"}
        </h1>
        <div className="mt-8 rounded-2xl bg-card border border-border overflow-hidden">
          {service && (
            <section className="bg-deep-olive px-6 py-5">
              <h2 className="text-xl">{displayService(service.name)}</h2>
              {service.variants.some(v => areaLimit(service.name, v.minutes)) && (
                <p className="mt-2 text-sm">This session focuses on selected areas and excludes full-body massage.</p>
              )}
              <ul className="flex flex-wrap gap-x-6 gap-y-2 mt-2 text-white/90">
                {service.variants.map(v => (
                  <li key={v.minutes}>
                    {v.minutes} min · ${v.price}
                    {areaLimit(service.name, v.minutes) && (
                      <span className="block text-sm">Up to {areaLimit(service.name, v.minutes)} areas</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="p-6 sm:p-8">
            <p className="max-w-xl text-lg leading-relaxed">
              {booking
                ? "Email your service, session length, date and preferred time in Houston. Your visit is booked once the studio confirms it."
                : shop
                  ? "Email the studio to check availability and arrange pickup before paying for a product."
                  : form
                    ? "Please contact the studio for help completing your forms before your visit."
                    : "Email the studio about a visit, a package or a workshop. To change or cancel a visit, include the date and time and wait for confirmation."}
            </p>
            {booking && (
              <p className="mt-3 text-sm text-muted-foreground">
                Keep the subject “Session request”. For example, write “Book {service ? displayService(service.name) : "Sports Massage"} {service?.variants[0]?.minutes ?? 60} min tomorrow at 2 PM CT”.
              </p>
            )}
            <a
              className="btn-pill-light mt-6 px-5 py-3"
              href={booking
                ? "mailto:yessiesbodywork@gmail.com?subject=Session%20request"
                : "mailto:yessiesbodywork@gmail.com?subject=Studio%20inquiry"}
            >
              {booking ? "Draft a session request" : "Email the studio"}
            </a>
            <p className="mt-3 text-sm [overflow-wrap:anywhere] select-all">yessiesbodywork@gmail.com</p>
            <p className="mt-3 max-w-md text-sm text-muted-foreground">
              Send your draft from your email app. Please leave health and payment details out of emails and texts.
            </p>
            {line ? (
              <a className="inline-flex min-h-11 items-center mt-2 underline underline-offset-4" href={`sms:${line}`}>
                Text {formatUsPhone(line)}
              </a>
            ) : isError ? (
              <button className="underline mt-6" onClick={() => void refetch()}>
                Reload the studio number
              </button>
            ) : (
              <p role="status">Loading the studio number…</p>
            )}
          </section>
        </div>
        <div className="flex flex-wrap gap-6 mt-8 underline underline-offset-4">
          <a href="/services">Services and prices</a>
          <a href="/account">View my visits</a>
          {booking && <a href="/contact">Change an existing visit</a>}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

type Visit = {
  serviceType: string;
  startTime: string;
  status: string;
  client?: string;
};
type Details = {
  linked?: boolean;
  visits: Visit[];
  past?: Visit[];
  packages?: { name: string; sessionsTotal: number; sessionsUsed: number }[];
  invoices?: { invoiceNumber: string; total: number; status: string }[];
};
const time = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: BUSINESS_TIMEZONE,
});
function Visits({ visits }: { visits: Visit[] }) {
  return (
    <ul className="divide-y divide-border">
      {visits.map((v, i) => (
        <li className="py-4 space-y-1" key={i}>
          <p className="font-medium">{v.client && v.client + " · "}{v.serviceType}</p>
          <p className="text-white/80">
            {time.format(new Date(v.startTime))} CT ·{" "}
            {v.status === "scheduled"
              ? "Pending confirmation"
              : v.status.replaceAll("_", " ")}
          </p>
        </li>
      ))}
    </ul>
  );
}
export function StudioAccount() {
  const schedule = location.pathname === "/calendar";
  const [info, setInfo] = useState<Details | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(schedule ? "/api/studio/schedule" : "/api/studio/visits", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async res => {
        if (res.status === 401) {
          location.replace("/login");
          return;
        }
        if (!res.ok) throw Error();
        setInfo(await res.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [schedule]);
  return (
    <div className="flex flex-col min-h-dvh">
      <Navigation account />
      <main className="flex-1 mx-auto w-full max-w-3xl px-5 py-12">
        <p className="eyebrow">Yessie's Bodywork</p>
        <h1 className="text-4xl font-medium mt-3 mb-6">{schedule ? "Studio schedule" : "My visits"}</h1>
        {schedule && <a className="underline inline-block mb-6" href="/settings">Back to Settings</a>}
        {failed ? (
          <p role="alert">
            Unable to load your records.{" "}
            <a className="underline" href={location.pathname}>
              Try again
            </a>{" "}
            or contact the studio.
          </p>
        ) : !info ? (
          <p role="status">Loading visits…</p>
        ) : info.linked === false ? (
          <p>
            This Google account is not linked to a client profile. Contact the
            studio to check your appointments or package balance.
          </p>
        ) : (
          <>
            <h2 className="text-xl">Upcoming visits</h2>
            {info.visits.length ? (
              <Visits visits={info.visits} />
            ) : (
              <p className="mt-4 text-white/80">No upcoming visits.</p>
            )}
            {schedule && info.visits.length === 50 && <p>Showing the next 50 visits.</p>}
            {info.packages && (
              <section className="mt-8 rounded-xl bg-deep-olive p-5">
                <h2 className="text-xl mb-3">Active packages</h2>
                {info.packages.length ? (
                  info.packages.map((p, i) => (
                    <p key={i}>
                      {p.name} · {p.sessionsTotal - p.sessionsUsed} of{" "}
                      {p.sessionsTotal} sessions remaining
                    </p>
                  ))
                ) : (
                  <p>No active packages with sessions remaining.</p>
                )}
              </section>
            )}
            {!!info.past?.length && (
              <>
                <h2 className="text-xl mt-8">Recent visits</h2>
                <Visits visits={info.past} />
              </>
            )}
            {!!info.invoices?.length && (
              <>
                <h2 className="text-xl mt-8 mb-3">Recent invoices</h2>
                {info.invoices.map(i => (
                  <p key={i.invoiceNumber}>
                    {i.invoiceNumber} · ${Number(i.total).toFixed(2)} ·{" "}
                    {i.status}
                  </p>
                ))}
              </>
            )}
          </>
        )}
        {schedule ? (
          <p className="text-muted-foreground mt-6">Schedule access is read-only. Continue managing visits through your existing booking process.</p>
        ) : (
          <div className="mt-6 flex flex-wrap items-center gap-5">
            <a className="btn-pill-light px-6 py-3" href="/contact">Contact the studio about a visit</a>
            <a className="underline underline-offset-4" href="/privacy#account-requests">
              Request account deletion
            </a>
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
