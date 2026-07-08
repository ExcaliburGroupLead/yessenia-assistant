import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { formatDistanceToNow } from "date-fns";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock,
  Inbox as InboxIcon,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

type StatusFilter = "all" | "new" | "pending_review" | "ai_replied" | "sent" | "archived";

const STATUS_CONFIG: Record<string, { label: string; icon: React.ElementType; className: string }> = {
  new: { label: "New", icon: Clock, className: "bg-blue-500/15 text-blue-300 border-blue-500/25" },
  processing: { label: "Processing", icon: Sparkles, className: "bg-purple-500/15 text-purple-300 border-purple-500/25" },
  ai_replied: { label: "AI Replied", icon: Bot, className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25" },
  pending_review: { label: "Pending Review", icon: AlertCircle, className: "bg-amber-500/15 text-amber-300 border-amber-500/25" },
  sent: { label: "Sent", icon: CheckCircle2, className: "bg-white/10 text-white/60 border-white/15" },
  archived: { label: "Archived", icon: InboxIcon, className: "bg-white/10 text-white/45 border-white/15" },
};

const INTENT_LABELS: Record<string, string> = {
  booking: "Booking",
  reschedule: "Reschedule",
  cancel: "Cancellation",
  inquiry: "Inquiry",
  yessenia_directive: "Directive",
  other: "Other",
};

function ConfidenceBar({ value }: { value: number | null }) {
  if (value === null) return null;
  const pct = Math.round(value * 100);
  const color = pct >= 85 ? "bg-emerald-500" : pct >= 65 ? "bg-amber-400" : "bg-red-400";
  return (
    <div className="flex items-center gap-1.5">
      <div className="h-1.5 w-16 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted-foreground">{pct}%</span>
    </div>
  );
}

export default function Inbox() {
  const [, setLocation] = useLocation();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");

  const { data: messages, isLoading, refetch } = trpc.messages.inbox.useQuery(undefined, {
    refetchInterval: 15000,
  });

  const filtered = messages?.filter((m) => {
    if (filter !== "all" && m.status !== filter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        m.clientName?.toLowerCase().includes(q) ||
        m.body?.toLowerCase().includes(q) ||
        m.clientPhone?.includes(q)
      );
    }
    return true;
  });

  const counts = {
    all: messages?.length ?? 0,
    new: messages?.filter((m) => m.status === "new").length ?? 0,
    pending_review: messages?.filter((m) => m.status === "pending_review").length ?? 0,
    ai_replied: messages?.filter((m) => m.status === "ai_replied").length ?? 0,
    sent: messages?.filter((m) => m.status === "sent").length ?? 0,
    archived: messages?.filter((m) => m.status === "archived").length ?? 0,
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b bg-background">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1
                className="text-2xl font-semibold text-foreground"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Client Inbox
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {counts.pending_review > 0
                  ? `${counts.pending_review} message${counts.pending_review > 1 ? "s" : ""} awaiting your review`
                  : "All messages up to date"}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>

          {/* Search */}
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search clients or messages..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-muted/40 border-0 focus-visible:ring-1"
            />
          </div>

          {/* Filters */}
          <div className="flex gap-1.5 flex-wrap">
            {(["all", "new", "pending_review", "ai_replied", "sent", "archived"] as StatusFilter[]).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors border ${
                  filter === s
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                }`}
              >
                {s === "all" ? "All" : STATUS_CONFIG[s]?.label ?? s}
                {counts[s] > 0 && (
                  <span className={`ml-1.5 ${filter === s ? "opacity-80" : "opacity-60"}`}>
                    {counts[s]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
          ) : filtered?.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3 text-muted-foreground">
              <InboxIcon className="h-10 w-10 opacity-30" />
              <p className="text-sm">No messages found</p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {filtered?.map((msg) => {
                const statusCfg = STATUS_CONFIG[msg.status] ?? STATUS_CONFIG.new;
                const StatusIcon = statusCfg.icon;
                const isUrgent = msg.status === "pending_review";
                const isNew = msg.status === "new";

                return (
                  <button
                    key={msg.id}
                    onClick={() => setLocation(`/inbox/${msg.clientId}`)}
                    className={`w-full text-left px-6 py-4 hover:bg-muted/40 transition-colors group ${
                      isUrgent ? "border-l-2 border-l-amber-400" : isNew ? "border-l-2 border-l-blue-400" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Avatar */}
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                        <span className="text-sm font-semibold text-primary">
                          {msg.clientName?.charAt(0).toUpperCase() ?? "?"}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium text-sm text-foreground truncate">
                              {msg.clientName ?? "Unknown"}
                            </span>
                            {msg.channel === "email" ? (
                              <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
                            ) : (
                              <MessageSquare className="h-3 w-3 text-muted-foreground shrink-0" />
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true })}
                          </span>
                        </div>

                        <p className="text-sm text-muted-foreground truncate mb-2">{msg.body}</p>

                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className={`text-xs px-2 py-0 h-5 ${statusCfg.className}`}>
                            <StatusIcon className="h-3 w-3 mr-1" />
                            {statusCfg.label}
                          </Badge>
                          {msg.intent && msg.intent !== "other" && (
                            <Badge variant="outline" className="text-xs px-2 py-0 h-5 bg-secondary text-secondary-foreground border-border">
                              {INTENT_LABELS[msg.intent] ?? msg.intent}
                            </Badge>
                          )}
                          {msg.confidence !== null && (
                            <ConfidenceBar value={msg.confidence} />
                          )}
                          {isUrgent && (
                            <span className="text-xs text-amber-300 font-medium">Review needed</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
