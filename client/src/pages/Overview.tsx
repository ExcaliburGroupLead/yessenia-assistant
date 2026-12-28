import { dashboardOnly } from "@/dashboardMode";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { BUSINESS_TIMEZONE } from "@shared/const";
import { useMemo } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

/** Admin Overview per the design brief: greeting digest, today's schedule,
 *  needs-attention rail, inbox preview, and the week's revenue. */

function fmtTime(d: Date | string) {
  return new Date(d).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: BUSINESS_TIMEZONE,
  });
}

function centralHourNow() {
  return Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: BUSINESS_TIMEZONE }).format(new Date())
  );
}

export default function Overview() {
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.overview.useQuery(undefined, { refetchInterval: 60000 });
  const brief = trpc.admin.eveningBrief.useQuery(undefined, { enabled: !dashboardOnly, refetchInterval: 60000 });
  const { data: inbox } = trpc.messages.inbox.useQuery(undefined, { refetchInterval: 30000 });

  const confirmMutation = trpc.appointments.update.useMutation({
    onSuccess: () => {
      utils.admin.overview.invalidate();
      toast.success("Confirmed");
    },
    onError: (e) => toast.error(e.message || "Couldn't confirm"),
  });

  const hour = centralHourNow();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: BUSINESS_TIMEZONE,
  });

  // Largest gap between today's sessions (for the digest + schedule row)
  const gap = useMemo(() => {
    const s = (data?.schedule ?? [])
      .slice()
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    let best: { minutes: number; at: Date } | null = null;
    for (let i = 0; i < s.length - 1; i++) {
      const minutes = Math.round(
        (new Date(s[i + 1].startTime).getTime() - new Date(s[i].endTime).getTime()) / 60000
      );
      if (minutes >= 45 && (!best || minutes > best.minutes)) {
        best = { minutes, at: new Date(s[i].endTime) };
      }
    }
    return best;
  }, [data?.schedule]);

  const pendingConfirm = (data?.schedule ?? []).filter((a) => a.status === "scheduled");
  const draftsWaiting = (inbox ?? []).filter(
    (m) => m.status === "pending_review" || m.status === "new"
  );
  const waiverItems = (data?.attention ?? []).filter((a) => a.kind === "waiver");

  // Narrative digest, composed like the design's example sentence.
  const digest = useMemo(() => {
    if (!data) return "";
    const bits: string[] = [];
    const n = data.schedule.length;
    bits.push(
      n === 0
        ? "Nothing on the table today"
        : `${["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"][n] ?? n} on the table today${gap ? ` with a ${gap.minutes}-minute gap at ${fmtTime(gap.at).replace(":00", "")}` : ""}`
    );
    if (pendingConfirm.length > 0) {
      bits.push(
        `${pendingConfirm[0].clientName.split(" ")[0]}'s ${fmtTime(pendingConfirm[0].startTime).toLowerCase()} slot still needs a confirmation`
      );
    }
    if (draftsWaiting.length > 0) {
      bits.push(`${draftsWaiting.length} message${draftsWaiting.length === 1 ? " is" : "s are"} drafted and waiting on you`);
    }
    if (waiverItems.length > 0) {
      bits.push(waiverItems[0].title.replace(" — ", " hasn't signed the ").replace("unsigned", "yet"));
    }
    return bits.join(", ") + ".";
  }, [data, gap, pendingConfirm, draftsWaiting, waiverItems]);

  const firstTable = data?.schedule[0];

  return (
    <DashboardLayout>
      <div className="px-5 sm:px-8 py-8 max-w-6xl">
        {/* Header */}
        <p className="eyebrow mb-3">{todayLabel}</p>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <h1 className="text-3xl sm:text-4xl font-medium text-white leading-tight">
            {greeting}, Yessenia.
          </h1>
          <p className="microlabel flex gap-5 lg:pt-4 shrink-0">
            <span>{data?.schedule.length ?? "—"} sessions today</span>
            {firstTable && <span>First table time {fmtTime(firstTable.startTime)}</span>}
          </p>
        </div>
        {digest && (
          <p className="text-[15px] text-white/60 mt-3 max-w-2xl leading-relaxed">{digest}</p>
        )}

        {!dashboardOnly && (
          <section className="mt-6 rounded-2xl bg-deep-olive p-5" aria-labelledby="brief-title">
            <h2 id="brief-title" className="text-xl">Tomorrow and the week ahead</h2>
            {brief.isError ? (
              <p role="alert">The brief is unavailable. Check your <a className="underline" href="/calendar">Calendar</a>.</p>
            ) : brief.data ? (
              <>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{brief.data.summary}</p>
                {brief.data.calendarIssues?.length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer">Recent calendar issues · last 7 days</summary>
                    <ul className="mt-2 space-y-1">
                      {brief.data.calendarIssues.map((issue,i) => <li key={i}>{issue.body}</li>)}
                    </ul>
                  </details>
                )}
                <p className="mt-3 text-xs text-white/80">
                  {brief.data.enabled ? "Evening brief scheduled for 7 PM Central." : "Automatic delivery is off."}
                  {brief.data.last && ` Last delivery attempt · ${brief.data.last.status}.`}
                </p>
              </>
            ) : <p role="status">Loading your schedule…</p>}
          </section>
        )}

        {/* Row 1: schedule + needs attention */}
        <div className="grid gap-5 lg:grid-cols-3 mt-8">
          <div className="lg:col-span-2 rounded-2xl border border-border bg-card backdrop-blur-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <p className="microlabel">Today's schedule</p>
              <p className="text-[12.5px] text-muted-foreground">
                {data ? `${data.schedule.length} booked${gap ? " · 1 gap" : ""}` : ""}
              </p>
            </div>
            {isLoading ? (
              <Skeleton className="h-40 bg-white/[0.06]" />
            ) : (data?.schedule.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground py-6">No sessions today.</p>
            ) : (
              <div className="space-y-0">
                {data!.schedule.map((a, i) => (
                  <div key={a.id}>
                    <div className="flex items-center gap-4 py-3.5">
                      <p className="text-[13px] text-muted-foreground w-20 shrink-0">{fmtTime(a.startTime)}</p>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14.5px] font-medium text-white truncate">
                          {a.clientName.split(" ")[0]} {a.clientName.split(" ")[1]?.[0] ?? ""}
                          {a.clientName.split(" ")[1] ? "." : ""} — {a.serviceType.split(" · ")[0]}
                        </p>
                        <p className="text-[12.5px] text-muted-foreground truncate mt-0.5">
                          {a.packageNote ??
                            (a.serviceType.includes(" · ") ? a.serviceType.split(" · ").slice(1).join(" · ") : null) ??
                            a.notes ??
                            ""}
                        </p>
                      </div>
                      {a.status === "confirmed" || a.status === "completed" ? (
                        <Badge variant="olive">{a.status === "completed" ? "Done" : "Confirmed"}</Badge>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <Badge variant="amber">Pending</Badge>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={dashboardOnly || confirmMutation.isPending}
                            onClick={() => confirmMutation.mutate({ id: a.id, status: "confirmed" })}
                          >
                            Confirm
                          </Button>
                        </div>
                      )}
                    </div>
                    {i < data!.schedule.length - 1 && <div className="h-px bg-white/[0.06]" />}
                  </div>
                ))}
                {gap && (
                  <>
                    <div className="h-px bg-white/[0.06]" />
                    <div className="flex items-center gap-4 py-3.5">
                      <p className="text-[13px] text-muted-foreground w-20 shrink-0">{fmtTime(gap.at)}</p>
                      <p className="flex-1 text-[13px] text-muted-foreground border-t border-dashed border-border pt-0.5">
                        {gap.minutes}-min gap — lunch, or one more {gap.minutes >= 75 ? "60" : "30"}
                      </p>
                      <p className="text-[12.5px] text-muted-foreground">Open</p>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Needs attention */}
          <div className="rounded-2xl border border-[#5a4326]/50 bg-card backdrop-blur-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <p className="microlabel">Needs attention</p>
              {(data?.attention.length ?? 0) > 0 && (
                <span className="h-6 min-w-6 px-1.5 rounded-full bg-[#3d2f1a] border border-[#5a4326]/70 text-[#d9b98a] text-[12px] flex items-center justify-center">
                  {data!.attention.length}
                </span>
              )}
            </div>
            {isLoading ? (
              <Skeleton className="h-40 bg-white/[0.06]" />
            ) : (data?.attention.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing needs your attention. Enjoy the calm.</p>
            ) : (
              <div className="space-y-0">
                {data!.attention.map((item, i) => (
                  <div key={i}>
                    <div className="py-3.5">
                      <p className="text-sm font-medium text-white leading-snug">{item.title}</p>
                      <p className="text-[12.5px] text-muted-foreground mt-1 leading-relaxed">{item.detail}</p>
                      <button
                        onClick={() => setLocation(item.href)}
                        className="text-[13px] text-white underline underline-offset-4 hover:text-white/75 mt-1.5"
                      >
                        {item.kind === "waiver"
                          ? "Send Reminder"
                          : item.kind === "invoice"
                            ? "Send Payment Link"
                            : "Suggest Booking"}
                      </button>
                    </div>
                    {i < data!.attention.length - 1 && <div className="h-px bg-white/[0.08]" />}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: inbox preview + this week */}
        <div className="grid gap-5 lg:grid-cols-3 mt-5">
          <div className="lg:col-span-2 rounded-2xl border border-border bg-card backdrop-blur-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <p className="microlabel">Inbox</p>
              {draftsWaiting.length > 0 && <Badge variant="amber">{draftsWaiting.length} waiting</Badge>}
            </div>
            {(inbox ?? []).slice(0, 3).map((m: any, i: number, arr: any[]) => (
              <div key={m.id}>
                <div className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">{m.clientName ?? "Client"}</p>
                    <p className="text-[13px] text-muted-foreground truncate mt-0.5">"{m.body}"</p>
                  </div>
                  <p className="text-[12px] text-muted-foreground shrink-0 pt-0.5">
                    {m.status === "pending_review" || m.status === "new"
                      ? "Draft ready"
                      : m.status === "ai_replied" || m.status === "sent"
                        ? "Replied"
                        : ""}
                  </p>
                </div>
                {i < arr.length - 1 && <div className="h-px bg-white/[0.06]" />}
              </div>
            ))}
            {(inbox ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground py-4">No messages yet.</p>
            )}
            <Button variant="outline" size="sm" className="mt-4" onClick={() => setLocation("/inbox")}>
              Review Drafts
            </Button>
          </div>

          <div className="rounded-2xl border border-border bg-card backdrop-blur-xl p-6 flex flex-col">
            <div className="flex items-center justify-between mb-5">
              <p className="microlabel">This week</p>
              <p className="text-[12.5px] text-muted-foreground">
                {data &&
                  `${new Date(data.week.start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: BUSINESS_TIMEZONE })} – ${new Date(new Date(data.week.start).getTime() + 6 * 86_400_000).toLocaleDateString("en-US", { day: "numeric", timeZone: BUSINESS_TIMEZONE })}`}
              </p>
            </div>
            <p className="text-4xl font-medium text-white">
              ${Math.round(data?.week.revenue ?? 0).toLocaleString()}
            </p>
            <p className="text-[13px] text-muted-foreground mt-1 flex-1">
              {data?.week.sessions ?? 0} sessions
              {data && data.week.delta !== 0 &&
                ` · $${Math.abs(Math.round(data.week.delta)).toLocaleString()} ${data.week.delta > 0 ? "ahead of" : "behind"} last week`}
            </p>
            <Button variant="outline" size="sm" className="mt-5 self-start" onClick={() => setLocation("/insights")}>
              View Insights
            </Button>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
