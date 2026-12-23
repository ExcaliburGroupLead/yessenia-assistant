import { dashboardOnly } from "@/dashboardMode";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { CalendarClock, Mail, Phone, Send, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STATUS_STYLES: Record<string, string> = {
  waiting: "bg-primary/10 text-primary",
  notified: "bg-amber-50 text-amber-700",
  booked: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
};

function fmtDate(d: string | null) {
  if (!d) return "Any date";
  return new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function WaitlistAdmin() {
  const [showAll, setShowAll] = useState(false);
  const [notifyDateValue, setNotifyDateValue] = useState("");

  const utils = trpc.useUtils();
  const { data: entries, isLoading } = trpc.waitlist.list.useQuery({ activeOnly: !showAll });

  const removeMutation = trpc.waitlist.remove.useMutation({
    onSuccess: () => {
      utils.waitlist.list.invalidate();
      toast.success("Removed from waitlist");
    },
    onError: () => toast.error("Failed to remove"),
  });

  const notifyMutation = trpc.waitlist.notifyDate.useMutation({
    onSuccess: (res) => {
      utils.waitlist.list.invalidate();
      toast.success(
        res.notified > 0
          ? `Provider accepted notifications for ${res.notified} ${res.notified === 1 ? "person" : "people"}. Delivery is not confirmed.`
          : "No notifications were accepted by a provider. Entries without an accepted notification remain waiting."
      );
    },
    onError: () => toast.error("Failed to notify"),
  });

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen-dynamic overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b bg-background shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <h1
                className="text-2xl font-semibold"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Waitlist
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Clients waiting for a spot. Cancellations attempt notifications through eligible channels. Provider acceptance does not confirm delivery.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show active only" : "Show all"}
            </Button>
          </div>

          {/* Manual notify for a date */}
          <div className="flex items-end gap-2 mt-4">
            <div>
              <label htmlFor="waitlistadmin-offer-date" className="text-xs text-muted-foreground flex items-center gap-1 mb-1">
                <CalendarClock className="h-3 w-3" />
                Offer a specific date to everyone waiting
              </label>
              <Input id="waitlistadmin-offer-date"
                type="date"
                value={notifyDateValue}
                onChange={(e) => setNotifyDateValue(e.target.value)}
                className="h-9 w-44"
              />
            </div>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={dashboardOnly || !notifyDateValue || notifyMutation.isPending}
              onClick={() => notifyMutation.mutate({ date: notifyDateValue })}
            >
              <Send className="h-3.5 w-3.5" />
              Notify
            </Button>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 rounded-xl" />
              <Skeleton className="h-20 rounded-xl" />
            </div>
          ) : !entries || entries.length === 0 ? (
            <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
              No one on the waitlist right now.
            </div>
          ) : (
            <div className="space-y-3">
              {entries.map((e) => (
                <div key={e.id} className="rounded-xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">{e.name}</p>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full capitalize ${
                            STATUS_STYLES[e.status] ?? "bg-muted text-muted-foreground"
                          }`}
                        >
                          {e.status}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {e.serviceName} · wants {fmtDate(e.preferredDate)}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-muted-foreground">
                        {e.phone && (
                          <span className="flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {e.phone}
                          </span>
                        )}
                        {e.email && (
                          <span className="flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {e.email}
                          </span>
                        )}
                      </div>
                      {e.notes && (
                        <p className="text-xs text-muted-foreground mt-1 italic">"{e.notes}"</p>
                      )}
                    </div>
                    {(e.status === "waiting" || e.status === "notified") && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-danger hover:text-danger shrink-0"
                        disabled={dashboardOnly} onClick={() => removeMutation.mutate({ id: e.id })}
                        title="Remove from waitlist"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
