import DashboardLayout from "@/components/DashboardLayout";
import ImageUploadField from "@/components/ImageUploadField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { format } from "date-fns";
import { Mail, Megaphone, MessageSquare, Plus, Send, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const CHANNEL_ICONS: Record<string, typeof Mail> = {
  sms: MessageSquare,
  email: Mail,
  both: Megaphone,
};

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600",
  scheduled: "bg-blue-50 text-blue-600",
  sending: "bg-amber-50 text-amber-600",
  sent: "bg-emerald-50 text-emerald-600",
  cancelled: "bg-gray-100 text-gray-500",
};

export default function Marketing() {
  const { data: list, isLoading } = trpc.campaigns.list.useQuery();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", channel: "both" as string, subject: "", body: "", imageUrl: null as string | null });

  const createMutation = trpc.campaigns.create.useMutation({
    onSuccess: (res) => { utils.campaigns.list.invalidate(); setOpen(false); toast.success(`Campaign created · ${res.audienceCount} recipients`); },
  });

  const updateMutation = trpc.campaigns.update.useMutation({
    onSuccess: () => { utils.campaigns.list.invalidate(); toast.success("Updated"); },
  });

  const sendMutation = trpc.campaigns.send.useMutation({
    onSuccess: (res) => {
      utils.campaigns.list.invalidate();
      toast.success(`Sent — ${res.smsSent} text${res.smsSent === 1 ? "" : "s"}, ${res.emailSent} email${res.emailSent === 1 ? "" : "s"}${res.skipped ? ` (${res.skipped} skipped without consent/contact info)` : ""}`);
    },
    onError: (err) => toast.error(err.message || "Send failed"),
  });

  return (
    <DashboardLayout>
      <div className="flex flex-col h-full">
        <div className="border-b px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight" style={{ fontFamily: "'Cormorant Garamond', serif" }}>Marketing</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {list ? `${list.length} campaigns` : "Email & SMS campaigns"}
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> New Campaign</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create Campaign</DialogTitle></DialogHeader>
              <div className="space-y-4 pt-2">
                <div><Label className="text-sm">Campaign Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Spring Special Offer" /></div>
                <div><Label className="text-sm">Channel</Label>
                  <Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sms">SMS Only</SelectItem>
                      <SelectItem value="email">Email Only</SelectItem>
                      <SelectItem value="both">SMS + Email</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {(form.channel === "email" || form.channel === "both") && (
                  <div><Label className="text-sm">Email Subject</Label><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Subject line" /></div>
                )}
                <div><Label className="text-sm">Message</Label><Textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={4} placeholder="Write your message..." /></div>
                <div>
                  <Label className="text-sm">Flyer or photo (optional)</Label>
                  <div className="mt-1.5">
                    <ImageUploadField value={form.imageUrl} onChange={(url) => setForm({ ...form, imageUrl: url })} buttonLabel="Attach image" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5">Sent as a picture message on SMS and shown at the top of the email.</p>
                </div>
                <p className="text-xs text-muted-foreground">Campaign will be saved as a draft. You can send it from the list.</p>
                <Button className="w-full" disabled={!form.name || !form.body || createMutation.isPending}
                  onClick={() => createMutation.mutate({ name: form.name, channel: form.channel as any, subject: form.subject || undefined, body: form.body, imageUrl: form.imageUrl ?? undefined })}>
                  {createMutation.isPending ? "Creating..." : "Create Draft"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          ) : !list?.length ? (
            <Card className="border-dashed"><CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Megaphone className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium mb-1">No campaigns yet</p>
              <p className="text-xs text-muted-foreground">Create email and SMS campaigns to stay in touch with clients.</p>
            </CardContent></Card>
          ) : (
            <div className="space-y-3">
              {list.map((campaign) => {
                const Icon = CHANNEL_ICONS[campaign.channel] ?? Megaphone;
                return (
                  <Card key={campaign.id}>
                    <CardContent className="p-4 flex items-center gap-4">
                      {campaign.imageUrl ? (
                        <img src={campaign.imageUrl} alt="" className="h-10 w-10 rounded-lg object-cover shrink-0" />
                      ) : (
                        <div className="h-10 w-10 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                          <Icon className="h-4.5 w-4.5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm">{campaign.name}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-muted-foreground capitalize">{campaign.channel}</span>
                          <span className="text-xs text-muted-foreground">·</span>
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Users className="h-3 w-3" /> {campaign.audienceCount} recipients
                          </span>
                          <span className="text-xs text-muted-foreground">·</span>
                          <span className="text-xs text-muted-foreground">{format(new Date(campaign.createdAt), "MMM d")}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded capitalize ${STATUS_COLORS[campaign.status] ?? ""}`}>
                          {campaign.status}
                        </span>
                        {(campaign.status === "draft" || campaign.status === "scheduled") && (
                          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs"
                            disabled={sendMutation.isPending}
                            onClick={() => {
                              if (window.confirm(`Send "${campaign.name}" to ${campaign.audienceCount} recipients now?`)) {
                                sendMutation.mutate({ id: campaign.id });
                              }
                            }}>
                            <Send className="h-3 w-3" /> {sendMutation.isPending ? "Sending..." : "Send Now"}
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
