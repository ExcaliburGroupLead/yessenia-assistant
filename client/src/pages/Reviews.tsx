import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Link,
  MessageSquare,
  Send,
  Star,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function Reviews() {
  const { data: reviewList, isLoading } = trpc.reviews.list.useQuery();
  const { data: stats } = trpc.reviews.stats.useQuery();
  const utils = trpc.useUtils();

  const [respondingTo, setRespondingTo] = useState<number | null>(null);
  const [responseText, setResponseText] = useState("");

  const respondMutation = trpc.reviews.respond.useMutation({
    onSuccess: () => {
      utils.reviews.list.invalidate();
      setRespondingTo(null);
      setResponseText("");
      toast.success("Response saved");
    },
  });

  const statusMutation = trpc.reviews.updateStatus.useMutation({
    onSuccess: () => {
      utils.reviews.list.invalidate();
      utils.reviews.stats.invalidate();
      toast.success("Status updated");
    },
  });

  const generateMutation = trpc.reviews.generateRequest.useMutation({
    onSuccess: (result) => {
      const url = `${window.location.origin}${result.url}`;
      navigator.clipboard.writeText(url);
      toast.success("Review link copied to clipboard!");
    },
  });

  return (
    <DashboardLayout>
      <div className="flex flex-col h-full">
        <div className="border-b px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1
                className="text-xl font-semibold tracking-tight"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Reviews
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {stats ? `${stats.total} reviews · ${stats.avg} avg rating` : "Client feedback & reputation"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Stats Cards */}
          {stats && stats.total > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard
                label="Average Rating"
                value={`${stats.avg}`}
                icon={<Star className="h-4 w-4 fill-amber-400 text-amber-400" />}
              />
              <StatCard
                label="Total Reviews"
                value={`${stats.total}`}
                icon={<MessageSquare className="h-4 w-4 text-primary" />}
              />
              <StatCard
                label="5-Star Reviews"
                value={`${stats.distribution[5]}`}
                icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
              />
              <StatCard
                label="Response Rate"
                value={
                  reviewList
                    ? `${Math.round((reviewList.filter((r) => r.response).length / Math.max(reviewList.length, 1)) * 100)}%`
                    : "—"
                }
                icon={<Send className="h-4 w-4 text-blue-600" />}
              />
            </div>
          )}

          {/* Rating Distribution */}
          {stats && stats.total > 0 && (
            <Card>
              <CardContent className="pt-4 pb-3">
                <div className="space-y-1.5">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = stats.distribution[star] ?? 0;
                    const pct = stats.total > 0 ? (count / stats.total) * 100 : 0;
                    return (
                      <div key={star} className="flex items-center gap-3 text-sm">
                        <span className="w-4 text-right text-muted-foreground">{star}</span>
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-full transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-8 text-right text-xs text-muted-foreground">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Reviews List */}
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-28 rounded-xl" />
              ))}
            </div>
          ) : !reviewList?.length ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <Star className="h-10 w-10 text-muted-foreground/30 mb-3" />
                <p className="text-sm font-medium mb-1">No reviews yet</p>
                <p className="text-xs text-muted-foreground max-w-xs">
                  Generate review request links from client profiles to start collecting feedback.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {reviewList
                .filter((r) => r.rating > 0)
                .map((review) => (
                  <Card key={review.id}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary">
                            {(review as any).clientName?.[0] ?? "?"}
                          </div>
                          <div>
                            <p className="font-medium text-sm">{(review as any).clientName ?? "Client"}</p>
                            <p className="text-xs text-muted-foreground">
                              {format(new Date(review.createdAt), "MMM d, yyyy")}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={cn(
                                  "h-3.5 w-3.5",
                                  s <= review.rating
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-muted-foreground/20"
                                )}
                              />
                            ))}
                          </div>
                          <Badge
                            variant={review.status === "published" ? "default" : "secondary"}
                            className="text-xs"
                          >
                            {review.status}
                          </Badge>
                        </div>
                      </div>

                      {review.comment && (
                        <p className="text-sm text-foreground mb-3 leading-relaxed">
                          "{review.comment}"
                        </p>
                      )}

                      {/* Owner response */}
                      {review.response && (
                        <div className="bg-secondary/50 rounded-lg p-3 mb-3 border border-border">
                          <p className="text-xs font-medium text-muted-foreground mb-1">Your response</p>
                          <p className="text-sm">{review.response}</p>
                        </div>
                      )}

                      {/* Response input */}
                      {respondingTo === review.id && (
                        <div className="space-y-2 mb-3">
                          <Textarea aria-label="Response to review"
                            placeholder="Write your response..."
                            value={responseText}
                            onChange={(e) => setResponseText(e.target.value)}
                            rows={2}
                            className="text-sm"
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              className="gap-1.5"
                              disabled={!responseText.trim() || respondMutation.isPending}
                              onClick={() =>
                                respondMutation.mutate({ id: review.id, response: responseText })
                              }
                            >
                              <Send className="h-3 w-3" />
                              {respondMutation.isPending ? "Saving..." : "Save Response"}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setRespondingTo(null);
                                setResponseText("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="flex gap-2 pt-1">
                        {!review.response && respondingTo !== review.id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 text-xs h-7"
                            onClick={() => {
                              setRespondingTo(review.id);
                              setResponseText("");
                            }}
                          >
                            <MessageSquare className="h-3 w-3" />
                            Respond
                          </Button>
                        )}
                        {review.status === "published" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 text-xs h-7"
                            onClick={() => statusMutation.mutate({ id: review.id, status: "hidden" })}
                          >
                            <EyeOff className="h-3 w-3" />
                            Hide
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 text-xs h-7"
                            onClick={() =>
                              statusMutation.mutate({ id: review.id, status: "published" })
                            }
                          >
                            <Eye className="h-3 w-3" />
                            Publish
                          </Button>
                        )}
                      </div>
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

function StatCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <div className="flex items-center gap-1.5 mb-1">
        {icon}
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className="text-xl font-semibold">{value}</p>
    </div>
  );
}
