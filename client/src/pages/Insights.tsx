import DashboardLayout from "@/components/DashboardLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BUSINESS_TIMEZONE } from "@shared/const";
import { useState } from "react";

/** Insights per the design brief: revenue + daily bars, service mix, and the
 *  six stat tiles (sessions, table hours, avg ticket, new clients, rebook
 *  rate, shop sales). */

const RANGES = [
  { key: "thisWeek", label: "This Week" },
  { key: "lastWeek", label: "Last Week" },
  { key: "fourWeek", label: "4-Week Avg" },
  { key: "custom", label: "Custom" },
] as const;

function localDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: React.ReactNode;
  detail?: string | null;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6">
      <p className="microlabel mb-3">{label}</p>
      <p className="text-[30px] font-medium text-white leading-none">{value}</p>
      {detail && <p className="text-[13px] text-muted-foreground mt-2.5 leading-relaxed">{detail}</p>}
    </div>
  );
}

export default function Insights() {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("thisWeek");
  const now = new Date();
  const [customFrom, setCustomFrom] = useState(localDateStr(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [customTo, setCustomTo] = useState(localDateStr(now));
  const customValid = Boolean(customFrom && customTo && customFrom <= customTo);
  const { data, isLoading } = trpc.admin.insights.useQuery(
    range === "custom" ? { range, from: customFrom, to: customTo } : { range },
    { enabled: range !== "custom" || customValid }
  );

  const weeks =
    range === "fourWeek"
      ? 4
      : range === "custom" && data
        ? Math.max(1, Math.round((new Date(data.end).getTime() - new Date(data.start).getTime()) / (7 * 86_400_000)))
        : 1;
  const maxDay = Math.max(1, ...(data?.days ?? []).map((d) => d.completed + d.booked));

  const rangeLabel = data
    ? `${new Date(data.start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: BUSINESS_TIMEZONE })} – ${new Date(new Date(data.end).getTime() - 86_400_000).toLocaleDateString("en-US", { day: "numeric", month: range === "fourWeek" || range === "custom" ? "short" : undefined, timeZone: BUSINESS_TIMEZONE } as Intl.DateTimeFormatOptions)}`
    : "";

  return (
    <DashboardLayout>
      <div className="px-5 sm:px-8 py-8 max-w-6xl">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div>
            <p className="eyebrow mb-3">Insights</p>
            <h1 className="text-3xl sm:text-[36px] font-medium text-white">
              {range === "thisWeek"
                ? "This week at a glance"
                : range === "lastWeek"
                  ? "Last week at a glance"
                  : range === "fourWeek"
                    ? "Four weeks at a glance"
                    : "Your dates at a glance"}
            </h1>
          </div>
          <div className="flex flex-col items-start lg:items-end gap-2.5 lg:pt-2">
            <div className="flex gap-2 flex-wrap">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setRange(r.key)}
                  className={cn(
                    "h-9 px-4 rounded-full text-[13px] border transition-colors",
                    range === r.key
                      ? "bg-white text-black border-white"
                      : "border-primary text-white/70 hover:border-primary hover:text-white"
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {range === "custom" && (
              <div className="flex items-center gap-2">
                <input aria-label="Start date"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-9 px-3 rounded-full text-[13px] border border-primary bg-transparent text-white/85 [color-scheme:dark]"
                />
                <span className="text-muted-foreground text-sm">to</span>
                <input aria-label="End date"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-9 px-3 rounded-full text-[13px] border border-primary bg-transparent text-white/85 [color-scheme:dark]"
                />
              </div>
            )}
            {range === "custom" && !customValid && (
              <p className="text-[12.5px] text-amber-300/80">Pick a start date on or before the end date.</p>
            )}
          </div>
        </div>

        {isLoading || !data ? (
          <div className="grid gap-5 lg:grid-cols-3 mt-8">
            <Skeleton className="lg:col-span-2 h-72 rounded-2xl bg-white/[0.06]" />
            <Skeleton className="h-72 rounded-2xl bg-white/[0.06]" />
          </div>
        ) : (
          <>
            {/* Revenue + service mix */}
            <div className="grid gap-5 lg:grid-cols-3 mt-8">
              <div className="lg:col-span-2 rounded-2xl border border-border bg-card backdrop-blur-xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <p className="microlabel">Revenue</p>
                  <p className="text-[12.5px] text-muted-foreground">{rangeLabel}</p>
                </div>
                <p className="text-[38px] font-medium text-white leading-none">
                  ${Math.round(data.revenue).toLocaleString()}
                </p>
                <p className="text-[13px] text-muted-foreground mt-2">
                  {data.revenueDelta === 0
                    ? "Even with the prior period"
                    : `$${Math.abs(Math.round(data.revenueDelta)).toLocaleString()} ${data.revenueDelta > 0 ? "ahead of" : "behind"} the prior ${weeks === 1 ? "week" : "period"}`}
                </p>

                {/* Daily bars: solid = completed, faint = booked */}
                <div className="flex items-end gap-2.5 h-36 mt-7">
                  {data.days.map((d, i) => {
                    const total = d.completed + d.booked;
                    const hPct = (total / maxDay) * 100;
                    const completedShare = total > 0 ? d.completed / total : 0;
                    return (
                      <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                        {total > 0 && (
                          <div
                            className="w-full rounded-md overflow-hidden flex flex-col justify-end"
                            style={{ height: `${Math.max(6, hPct)}%` }}
                          >
                            <div className="w-full bg-white/[0.22]" style={{ flexGrow: 1 - completedShare }} />
                            <div className="w-full bg-white/90" style={{ flexGrow: completedShare || 0.0001 }} />
                          </div>
                        )}
                        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                          {DAY_LETTERS[i]}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[12px] text-muted-foreground mt-3">Faint bars are booked, not yet completed.</p>
              </div>

              <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col">
                <p className="microlabel mb-5">Service mix</p>
                <div className="space-y-5 flex-1">
                  {data.serviceMix.length === 0 && (
                    <p className="text-sm text-muted-foreground">No sessions in this range.</p>
                  )}
                  {data.serviceMix.map((m) => (
                    <div key={m.name}>
                      <div className="flex items-baseline justify-between mb-1.5">
                        <p className="text-[13.5px] text-white/85">{m.name}</p>
                        <p className="text-[13.5px] text-white/60">{m.pct}%</p>
                      </div>
                      <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full rounded-full bg-white/85" style={{ width: `${m.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[12px] text-muted-foreground mt-4">Share of session revenue</p>
              </div>
            </div>

            {/* Stat tiles */}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 mt-5">
              <StatCard
                label="Sessions"
                value={data.sessions}
                detail={`Completed + booked · ${data.sessionsDelta >= 0 ? "+" : ""}${data.sessionsDelta} vs prior ${weeks === 1 ? "week" : "period"}`}
              />
              <StatCard
                label="Table hours"
                value={`${data.tableHours} hrs`}
                detail={
                  data.bookableHours > 0
                    ? `${Math.round((data.tableHours / data.bookableHours) * 100)}% of ${data.bookableHours} bookable hours`
                    : null
                }
              />
              <StatCard
                label="Avg ticket"
                value={`$${data.avgTicket}`}
                detail="Per session, incl. enhancements"
              />
              <StatCard
                label="New clients"
                value={data.newClients.length}
                detail={data.newClients.slice(0, 3).join(" · ") || "No new clients in this range"}
              />
              <StatCard
                label="Rebook rate"
                value={data.rebookRate != null ? `${data.rebookRate}%` : "—"}
                detail={data.rebookDetail ?? "No completed sessions in this range yet"}
              />
              <StatCard
                label="Shop sales"
                value={`$${Math.round(data.shopSales).toLocaleString()}`}
                detail={
                  data.shopOrders > 0
                    ? `${data.shopOrders} shop order${data.shopOrders === 1 ? "" : "s"}`
                    : "No orders in this range"
                }
              />
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
