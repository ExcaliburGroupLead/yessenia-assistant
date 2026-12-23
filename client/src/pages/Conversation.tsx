import { dashboardOnly, ownerTrial } from "@/dashboardMode";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCheck,
  ChevronRight,
  Edit3,
  Mail,
  MessageSquare,
  Send,
  Sparkles,
  User,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";

export default function Conversation() {
  const { clientId } = useParams<{ clientId: string }>();
  const [, setLocation] = useLocation();
  const id = parseInt(clientId ?? "0");

  const utils = trpc.useUtils();

  const { data, isLoading } = trpc.clients.get.useQuery({ id }, { enabled: !!id });
  const { data: thread, isLoading: threadLoading } = trpc.messages.thread.useQuery(
    { clientId: id },
    { enabled: !!id, refetchInterval: 10000 }
  );

  const [replyBody, setReplyBody] = useState("");
  const [editingDraft, setEditingDraft] = useState<{ messageId: number; draft: string } | null>(null);

  const sendReplyMutation = trpc.messages.sendReply.useMutation({
    onSuccess: (res) => {
      setReplyBody("");
      utils.messages.thread.invalidate({ clientId: id });
      utils.messages.inbox.invalidate();
      if (res.delivered) {
        toast.success("Reply sent");
      } else {
        toast.warning(`Saved to thread, but not delivered: ${res.deliveryError ?? "unknown error"}`);
      }
    },
    onError: () => toast.error("Failed to send reply"),
  });

  const updateStatusMutation = trpc.messages.updateStatus.useMutation({
    onSuccess: () => {
      utils.messages.thread.invalidate({ clientId: id });
      utils.messages.inbox.invalidate();
    },
  });

  const ingestMutation = trpc.messages.ingest.useMutation({
    onSuccess: () => {
      utils.messages.thread.invalidate({ clientId: id });
      utils.messages.inbox.invalidate();
      toast.success("Message processed by AI");
    },
    onError: () => toast.error("Failed to process message"),
  });

  const handleSendReply = (body: string, originalMessageId?: number) => {
    if (!body.trim() || sendReplyMutation.isPending) return;
    sendReplyMutation.mutate({
      clientId: id,
      body: body.trim(),
      channel: data?.client.channel === "email" ? "email" : "sms",
      originalMessageId,
    });
  };

  const handleApproveDraft = (msg: any) => {
    if (!msg.draftReplyToClient) return;
    handleSendReply(msg.draftReplyToClient, msg.id);
  };

  const pendingMessages = thread?.filter((m) => m.status === "pending_review") ?? [];
  const client = data?.client;

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen-dynamic overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b bg-background flex items-center gap-3 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/inbox")} className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          {isLoading ? (
            <Skeleton className="h-8 w-48" />
          ) : (
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-sm font-semibold text-primary">
                  {client?.name?.charAt(0).toUpperCase()}
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-sm truncate">{client?.name}</h2>
                  {client?.status === "vip" && (
                    <Badge className="text-xs px-1.5 py-0 h-4 bg-amber-100 text-amber-700 border-amber-200">VIP</Badge>
                  )}
                  {client?.isFlagged && (
                    <Badge variant="destructive" className="text-xs px-1.5 py-0 h-4">Flagged</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {client?.channel === "email" ? client.email : client?.phone}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => setLocation(`/clients/${id}`)}
                >
                  View Profile
                  <ChevronRight className="h-3 w-3" />
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Thread */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {threadLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className={`h-16 ${i % 2 === 0 ? "w-3/4" : "w-3/4 ml-auto"}`} />
                ))
              ) : thread?.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-40 text-muted-foreground gap-2">
                  <MessageSquare className="h-8 w-8 opacity-30" />
                  <p className="text-sm">No messages yet</p>
                </div>
              ) : (
                thread?.map((msg) => {
                  const isOutbound = msg.direction === "outbound";
                  const isAI = msg.senderType === "ai";
                  return (
                    <div key={msg.id} className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[75%] ${isOutbound ? "items-end" : "items-start"} flex flex-col gap-1`}>
                        {/* Sender label */}
                        <div className={`flex items-center gap-1.5 text-xs text-muted-foreground ${isOutbound ? "flex-row-reverse" : ""}`}>
                          {isAI ? (
                            <><Bot className="h-3 w-3 text-emerald-600" /><span className="text-emerald-600">AI</span></>
                          ) : isOutbound ? (
                            <><User className="h-3 w-3" /><span>You</span></>
                          ) : (
                            <><User className="h-3 w-3" /><span>{client?.name}</span></>
                          )}
                          <span>·</span>
                          <span>{format(new Date(msg.createdAt), "h:mm a")}</span>
                        </div>

                        {/* Bubble */}
                        <div
                          className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            isOutbound
                              ? isAI
                                ? "bg-emerald-600 text-white rounded-br-sm"
                                : "bg-primary text-primary-foreground rounded-br-sm"
                              : "bg-card border border-border text-foreground rounded-bl-sm shadow-sm"
                          }`}
                        >
                          {msg.body}
                        </div>

                        {/* Status */}
                        {isOutbound && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <CheckCheck className="h-3 w-3" />
                            <span>{msg.status === "sent" ? "Sent" : msg.status}</span>
                          </div>
                        )}

                        {/* Pending review panel */}
                        {!isOutbound && msg.status === "pending_review" && msg.draftReplyToClient && (
                          <Card className="mt-2 border-amber-200 bg-amber-50/50 w-full max-w-sm">
                            <CardHeader className="pb-2 pt-3 px-3">
                              <CardTitle className="text-xs flex items-center gap-1.5 text-amber-700">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                AI Draft — Review Required
                              </CardTitle>
                            </CardHeader>
                            <CardContent className="px-3 pb-3 space-y-2">
                              {editingDraft?.messageId === msg.id ? (
                                <Textarea disabled={dashboardOnly} aria-label="Edit draft reply"
                                  value={editingDraft.draft}
                                  onChange={(e) => setEditingDraft({ messageId: msg.id, draft: e.target.value })}
                                  className="text-xs min-h-[80px] resize-none"
                                />
                              ) : (
                                <p className="text-xs text-amber-900 bg-amber-50 rounded-lg p-2 border border-amber-200">
                                  {msg.draftReplyToClient}
                                </p>
                              )}
                              {msg.reasoning && (
                                <p className="text-xs text-muted-foreground italic">
                                  AI reasoning: {msg.reasoning}
                                </p>
                              )}
                              <div className="flex gap-2">
                                {editingDraft?.messageId === msg.id ? (
                                  <>
                                    <Button
                                      size="sm"
                                      className="flex-1 h-7 text-xs gap-1"
                                      onClick={() => {
                                        handleSendReply(editingDraft.draft, msg.id);
                                        setEditingDraft(null);
                                      }}
                                    >
                                      <Send className="h-3 w-3" />
                                      Send
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      onClick={() => setEditingDraft(null)}
                                    >
                                      Cancel
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      size="sm"
                                      className="flex-1 h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700"
                                      onClick={() => handleApproveDraft(msg)}
                                      disabled={dashboardOnly || sendReplyMutation.isPending}
                                    >
                                      <Zap className="h-3 w-3" />
                                      Approve & Send
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs gap-1"
                                      onClick={() => setEditingDraft({ messageId: msg.id, draft: msg.draftReplyToClient! })}
                                    >
                                      <Edit3 className="h-3 w-3" />
                                      Edit
                                    </Button>
                                  </>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Reply Box */}
            <div className="px-6 py-4 border-t bg-background shrink-0">
              <div className="flex gap-2 items-end">
                <Textarea disabled={dashboardOnly} aria-label="Reply to client"
                  placeholder={`Reply to ${client?.name ?? "client"} via ${client?.channel === "email" ? "email" : "SMS"}...`}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  className="resize-none min-h-[80px] text-sm"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      handleSendReply(replyBody);
                    }
                  }}
                />
                <div className="flex flex-col gap-2">
                  <Button
                    size="icon"
                    aria-label="Send reply"
                    title="Send reply"
                    onClick={() => handleSendReply(replyBody)}
                    disabled={dashboardOnly || !replyBody.trim() || sendReplyMutation.isPending}
                    className="h-10 w-10"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => {
                      if (!replyBody.trim()) return;
                      ingestMutation.mutate({
                        clientId: id,
                        body: replyBody,
                        channel: client?.channel === "email" ? "email" : "sms",
                        senderType: "client",
                      });
                      setReplyBody("");
                    }}
                    disabled={dashboardOnly || !replyBody.trim() || ingestMutation.isPending}
                    title="Process with AI"
                    className="h-10 w-10"
                  >
                    <Sparkles className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">
                {ownerTrial
                  ? "Read only. This trial can’t send replies or process messages with AI."
                  : <>Press Ctrl+Enter or ⌘+Enter to send · Click <Sparkles className="h-3 w-3 inline" /> to process as an incoming client message</>}
              </p>
            </div>
          </div>

          {/* Right panel: AI context */}
          {pendingMessages.length > 0 && (
            <div className="w-72 border-l bg-muted/20 overflow-y-auto p-4 shrink-0 hidden lg:block">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                AI Insights
              </h3>
              {pendingMessages.map((msg) => (
                <Card key={msg.id} className="mb-3 border-amber-200">
                  <CardContent className="p-3 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Bot className="h-3.5 w-3.5 text-primary" />
                      <span className="text-xs font-medium">Intent: {msg.intent}</span>
                    </div>
                    {msg.confidence !== null && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Confidence:</span>
                        <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              (msg.confidence ?? 0) >= 0.85
                                ? "bg-emerald-500"
                                : (msg.confidence ?? 0) >= 0.65
                                ? "bg-amber-400"
                                : "bg-red-400"
                            }`}
                            style={{ width: `${Math.round((msg.confidence ?? 0) * 100)}%` }}
                          />
                        </div>
                        <span className="text-xs">{Math.round((msg.confidence ?? 0) * 100)}%</span>
                      </div>
                    )}
                    {msg.draftReplyToYessenia && (
                      <p className="text-xs text-muted-foreground bg-background rounded p-2 border">
                        {msg.draftReplyToYessenia}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
