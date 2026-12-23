import { dashboardOnly, ownerTrial } from "@/dashboardMode";
import RetainedInbox from "@/components/RetainedInbox";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { formatDistanceToNow } from "date-fns";
import { Inbox as InboxIcon, RefreshCw, Search } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

type StatusFilter = "all" | "new" | "pending_review" | "ai_replied" | "sent" | "archived";

const STATUS_CHIP: Record<string, { label: string; variant: "olive" | "amber" | "secondary"; className?: string }> = {
  new: { label: "New", variant: "amber" },
  processing: { label: "Processing", variant: "secondary" },
  ai_replied: { label: "Replied", variant: "olive" },
  pending_review: { label: "Draft ready", variant: "amber" },
  sent: { label: "Replied", variant: "olive" },
  archived: { label: "No reply needed", variant: "olive", className: "opacity-70" },
};

const FILTER_LABELS: Record<StatusFilter, string> = {
  all: "All",
  new: "New",
  pending_review: "Draft ready",
  ai_replied: "AI replied",
  sent: "Sent",
  archived: "Archived",
};

export default function Inbox() {
  return (
    <DashboardLayout>
      {ownerTrial ? <RetainedInbox fallback={<ProfileInbox />} /> : <ProfileInbox />}
    </DashboardLayout>
  );
}

function ProfileInbox() {
  const [, setLocation] = useLocation();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");

  const utils = trpc.useUtils();

  const { data: messages, isLoading, refetch } = trpc.messages.inbox.useQuery(undefined, {
    refetchInterval: 15000,
  });

  const sendReplyMutation = trpc.messages.sendReply.useMutation({
    onSuccess: (res) => {
      utils.messages.inbox.invalidate();
      if (res.delivered) {
        toast.success("Reply sent");
      } else {
        toast.warning(`Saved to thread, but not delivered: ${res.deliveryError ?? "unknown error"}`);
      }
    },
    onError: () => toast.error("Failed to send reply"),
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
      <div className="px-5 sm:px-8 py-8 max-w-5xl">
        {/* Header */}
        <p className="eyebrow mb-3">Inbox</p>
        <h1 className="text-3xl sm:text-[36px] font-medium text-white">All messages</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {ownerTrial
            ? "Review saved messages here. Automatic drafts, replies and forwarding are off."
            : "Every client message in one place. Where a reply is needed, one is drafted for you — nothing sends without your approval."}
        </p>

        {/* Search + refresh */}
        <div className="mt-8 flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input aria-label="Search clients or messages"
              placeholder="Search clients or messages..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 rounded-full bg-white/[0.06] border-border text-white placeholder:text-muted-foreground"
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2 shrink-0">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {/* Filters */}
        <div className="mt-4 flex gap-2 flex-wrap">
          {(["all", "new", "pending_review", "ai_replied", "sent", "archived"] as StatusFilter[]).map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3.5 py-1.5 rounded-full text-xs tracking-wide transition-colors border ${
                filter === s
                  ? "bg-white text-black border-white"
                  : "bg-transparent border-primary text-white/80 hover:border-primary hover:text-white"
              }`}
            >
              {FILTER_LABELS[s]}
              {counts[s] > 0 && (
                <span className={`ml-1.5 ${filter === s ? "text-black/60" : "text-muted-foreground"}`}>
                  {counts[s]}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Message list */}
        <div className="mt-8">
          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-36 w-full rounded-2xl" />
              ))}
            </div>
          ) : filtered?.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card backdrop-blur-xl flex flex-col items-center justify-center gap-3 py-16">
              <InboxIcon className="h-9 w-9 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No messages found</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered?.map((msg) => {
                const chip = STATUS_CHIP[msg.status] ?? STATUS_CHIP.new;
                const hasDraft = !!msg.draftReplyToClient;
                const isActionable =
                  hasDraft && (msg.status === "pending_review" || msg.status === "new");
                const channelLabel = msg.channel === "email" ? "Email" : "SMS";

                return (
                  <div
                    key={msg.id}
                    className="relative rounded-2xl border border-border bg-card backdrop-blur-xl px-6 py-5 cursor-pointer transition-colors hover:border-primary"
                  >
                    {/* Top row: name + status chip, channel · time */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <a href={`/inbox/${msg.clientId}`} className="font-medium text-white truncate after:absolute after:inset-0">
                          {msg.clientName ?? "Unknown"}
                          <span className="sr-only"> conversation</span>
                        </a>
                        <Badge variant={chip.variant} className={chip.className}>
                          {chip.label}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0 mt-1">
                        {channelLabel} · {formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true })}
                      </span>
                    </div>

                    {/* Client message */}
                    <p className="mt-3 text-sm text-white/70 line-clamp-2">
                      &ldquo;{msg.body}&rdquo;
                    </p>

                    {/* Draft / sent reply block */}
                    {hasDraft && (
                      <div className="mt-4 border-l-2 border-border pl-4">
                        <p className="microlabel">
                          {isActionable
                            ? "Drafted reply"
                            : `Your reply · ${formatDistanceToNow(
                                new Date(msg.sentAt ?? msg.updatedAt),
                                { addSuffix: true }
                              )}`}
                        </p>
                        <p className="mt-1.5 text-sm text-white/80">{msg.draftReplyToClient}</p>
                      </div>
                    )}

                    {/* Actions */}
                    {isActionable ? (
                      <div className="relative mt-4 flex items-center gap-5">
                        <Button
                          size="sm"
                          disabled={dashboardOnly || sendReplyMutation.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!msg.draftReplyToClient) return;
                            sendReplyMutation.mutate({
                              clientId: msg.clientId,
                              body: msg.draftReplyToClient,
                              channel: msg.channel,
                              originalMessageId: msg.id,
                            });
                          }}
                        >
                          Approve &amp; Send
                        </Button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setLocation(`/inbox/${msg.clientId}`);
                          }}
                          className="text-sm underline underline-offset-4 text-muted-foreground hover:text-white transition-colors"
                        >
                          Edit First
                        </button>
                      </div>
                    ) : (
                      !hasDraft && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setLocation(`/inbox/${msg.clientId}`);
                          }}
                          className="relative mt-4 text-sm underline underline-offset-4 text-muted-foreground hover:text-white transition-colors"
                        >
                          {ownerTrial ? "View conversation" : "Write a Reply"}
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
  );
}
