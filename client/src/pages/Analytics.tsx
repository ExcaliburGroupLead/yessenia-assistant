import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  AlertCircle,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  MessageSquare,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";

const COLORS = ["#3d6b5e", "#c4a35a", "#4a9b8a", "#e8c47a", "#6b8e82", "#a0c4b8"];

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div
            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
              accent ? "bg-accent/20" : "bg-primary/10"
            }`}
          >
            <Icon className={`h-5 w-5 ${accent ? "text-accent-foreground" : "text-primary"}`} />
          </div>
        </div>
        <div className="mt-3">
          <p className="text-2xl font-semibold">{value}</p>
          <p className="text-sm text-muted-foreground mt-0.5">{label}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function Analytics() {
  const { data: metrics, isLoading } = trpc.analytics.metrics.useQuery();

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-64 rounded-xl" />
            ))}
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const m = metrics ?? {
    totalClients: 0,
    totalMessages: 0,
    totalAppointments: 0,
    pendingReview: 0,
    autoReplied: 0,
    handedOff: 0,
    avgConfidence: null,
    upcomingAppointments: 0,
    intentBreakdown: [],
    dailyVolume: [],
    apptStatus: [],
  };

  const autoReplyPct =
    m.totalMessages > 0 ? Math.round((m.autoReplied / m.totalMessages) * 100) : 0;
  const avgConf = m.avgConfidence !== null ? Math.round(m.avgConfidence * 100) : null;
  const completedAppts =
    m.apptStatus?.find((s: any) => s.status === "completed")?.count ?? 0;

  // Build confidence distribution from available data
  const confDistribution = [
    { range: "0-64%", count: m.handedOff },
    { range: "65-84%", count: Math.max(0, m.totalMessages - m.autoReplied - m.handedOff - m.pendingReview) },
    { range: "85-100%", count: m.autoReplied },
  ];

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen-dynamic overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b bg-background shrink-0">
          <h1
            className="text-2xl font-semibold"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Analytics
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Business performance and AI insights
          </p>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard icon={Users} label="Total Clients" value={m.totalClients} />
            <StatCard
              icon={MessageSquare}
              label="Total Messages"
              value={m.totalMessages}
              sub={`${m.pendingReview} pending review`}
            />
            <StatCard
              icon={Calendar}
              label="Appointments"
              value={m.totalAppointments}
              sub={`${m.upcomingAppointments} upcoming`}
            />
            <StatCard
              icon={CheckCircle2}
              label="Completed"
              value={completedAppts}
              sub="Appointments completed"
            />
            <StatCard
              icon={Bot}
              label="AI Auto-Replied"
              value={`${autoReplyPct}%`}
              sub={`${m.autoReplied} messages`}
              accent
            />
            <StatCard
              icon={Zap}
              label="Avg AI Confidence"
              value={avgConf !== null ? `${avgConf}%` : "—"}
              sub="Across processed messages"
              accent
            />
            <StatCard
              icon={AlertCircle}
              label="Handed Off"
              value={m.handedOff}
              sub="Required manual review"
            />
            <StatCard
              icon={TrendingUp}
              label="Pending Review"
              value={m.pendingReview}
              sub="Awaiting your attention"
            />
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Daily Message Volume */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Message Volume (Last 14 Days)</CardTitle>
              </CardHeader>
              <CardContent>
                {m.dailyVolume?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={200}>
                    <LineChart data={m.dailyVolume}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10 }}
                        tickLine={false}
                        tickFormatter={(v) => {
                          const d = new Date(v);
                          return `${d.getMonth() + 1}/${d.getDate()}`;
                        }}
                      />
                      <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          background: "var(--card)",
                          border: "1px solid var(--border)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="count"
                        stroke="var(--primary)"
                        strokeWidth={2}
                        dot={false}
                        name="Messages"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
                    No data yet
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Appointment Status */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Appointment Status Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                {m.apptStatus?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie
                        data={m.apptStatus}
                        dataKey="count"
                        nameKey="status"
                        cx="50%"
                        cy="50%"
                        outerRadius={70}
                        label={({ name, percent }) =>
                          `${name} ${(percent * 100).toFixed(0)}%`
                        }
                        labelLine={false}
                      >
                        {m.apptStatus.map((_: any, i: number) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          background: "var(--card)",
                          border: "1px solid var(--border)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
                    No data yet
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* AI Confidence Distribution */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">AI Confidence Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={confDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} name="Messages">
                      {confDistribution.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={
                            entry.range === "85-100%"
                              ? "#10b981"
                              : entry.range === "65-84%"
                              ? "#f59e0b"
                              : "#ef4444"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Intent Breakdown */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Message Intent Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                {m.intentBreakdown?.length > 0 ? (
                  <div className="space-y-2.5 mt-2">
                    {m.intentBreakdown
                      .filter((item: any) => item.intent)
                      .map((item: any) => (
                        <div key={item.intent} className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground w-28 capitalize shrink-0">
                            {item.intent?.replace("_", " ")}
                          </span>
                          <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full transition-all"
                              style={{
                                width: `${Math.round(
                                  (Number(item.count) / (m.totalMessages || 1)) * 100
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium w-8 text-right">
                            {Number(item.count)}
                          </span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
                    No data yet
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
