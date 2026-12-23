import { dashboardOnly } from "@/dashboardMode";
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
  const [draftGoal, setDraftGoal] = useState<"booking_invitation" | "service_introduction" | "seasonal_greeting">("booking_invitation");
  const [draftTone, setDraftTone] = useState<"warm" | "concise" | "professional">("warm");
  const [suggestion, setSuggestion] = useState("");
  const draftMutation = trpc.campaigns.draftText.useMutation({
    onSuccess: (result) => setSuggestion(result.text),
  });
  const [form, setForm] = useState({ name: "", channel: "both" as string, subject: "", body: "", imageUrl: null as string | null });

  const createMutation = trpc.campaigns.create.useMutation({
    onSuccess: (res) => { utils.campaigns.list.invalidate(); setOpen(false); toast.success(`Campaign created · estimated audience ${res.audienceCount}`); },
  });

  const sendMutation = trpc.campaigns.send.useMutation({
    onSuccess: (res) => {
      utils.campaigns.list.invalidate();
      if (!res.smsSent && !res.emailSent) {
        toast.warning("No messages accepted. Check permissions and provider configuration.");
        return;
      }
      toast.success(`Provider accepted — ${res.smsSent} text${res.smsSent === 1 ? "" : "s"}, ${res.emailSent} email${res.emailSent === 1 ? "" : "s"}${res.skipped ? ` (${res.skipped} not accepted or skipped)` : ""}`);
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
            <DialogTrigger disabled={dashboardOnly} asChild><Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> New Campaign</Button></DialogTrigger>
            <DialogContent className="max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle>Create Campaign</DialogTitle></DialogHeader>
              <div className="space-y-4 pt-2">
                <div><Label htmlFor="marketing-name" className="text-sm">Campaign Name</Label><Input id="marketing-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g., Spring Special Offer" /></div>
                <div><Label htmlFor="marketing-channel" className="text-sm">Channel</Label>
                  <Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v })}>
                    <SelectTrigger id="marketing-channel"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sms">SMS Only</SelectItem>
                      <SelectItem value="email">Email Only</SelectItem>
                      <SelectItem value="both">SMS + Email</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {(form.channel === "email" || form.channel === "both") && (
                  <div><Label htmlFor="marketing-subject" className="text-sm">Email Subject</Label><Input id="marketing-subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Subject line" /></div>
                )}
                <div><Label htmlFor="campaign-message" className="text-sm">Message</Label><Textarea id="campaign-message" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={4} placeholder="Write your message..." /></div>
                <section aria-label="AI writing assistant" className="space-y-3 rounded-lg border p-3">
                  <p className="text-sm font-medium">AI writing assistant</p>
                  <p className="text-xs text-muted-foreground">Draft a short promotional text. Only the goal and tone below go to AI; customer records and your message are not included. Check every claim before using it. SMS sending adds the business signature and STOP instruction.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label htmlFor="draft-goal">Goal</Label>
                      <select id="draft-goal" className="w-full rounded border p-2 text-sm" value={draftGoal} onChange={e => setDraftGoal(e.target.value as typeof draftGoal)}>
                        <option value="booking_invitation">Invite bookings</option><option value="service_introduction">Introduce the practice</option><option value="seasonal_greeting">Seasonal greeting</option>
                      </select>
                    </div>
                    <div><Label htmlFor="draft-tone">Tone</Label>
                      <select id="draft-tone" className="w-full rounded border p-2 text-sm" value={draftTone} onChange={e => setDraftTone(e.target.value as typeof draftTone)}>
                        <option value="warm">Warm</option><option value="concise">Concise</option><option value="professional">Professional</option>
                      </select>
                    </div>
                  </div>
                  <Button type="button" variant="outline" disabled={draftMutation.isPending} onClick={() => { setSuggestion(""); draftMutation.mutate({ goal: draftGoal, tone: draftTone }); }}>
                    {draftMutation.isPending ? "Drafting…" : "Suggest promotional text"}
                  </Button>
                  {draftMutation.error && <p role="alert" className="text-sm text-danger">{draftMutation.error.message}</p>}
                  {suggestion && <div className="space-y-2">
                    <Label htmlFor="ai-suggestion">Editable suggestion</Label>
                    <Textarea id="ai-suggestion" value={suggestion} maxLength={480} rows={4} onChange={e => setSuggestion(e.target.value)} />
                    <p className="text-xs text-muted-foreground">This replaces the Message field only. Nothing is saved or sent.</p>
                    <Button type="button" variant="outline" onClick={() => { setForm(current => ({ ...current, body: suggestion })); setSuggestion(""); }}>Use this text</Button>
                    <Button type="button" variant="ghost" onClick={() => setSuggestion("")}>Discard suggestion</Button>
                  </div>}
                </section>
                <div>
                  <Label className="text-sm">Flyer or photo (optional)</Label>
                  <div className="mt-1.5">
                    <ImageUploadField value={form.imageUrl} onChange={(url) => setForm({ ...form, imageUrl: url })} buttonLabel="Attach image" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5">Sent as a picture message on SMS and shown at the top of the email.</p>
                </div>
                <p className="text-xs text-muted-foreground">Campaign will be saved as a draft. SMS marketing requires separate marketing opt-in and SMS consent. Audience counts are estimates; eligibility is checked when sending. You can send from the list.</p>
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
                            <Users className="h-3 w-3" /> {campaign.audienceCount} estimated recipients
                          </span>
                          <span className="text-xs text-muted-foreground">·</span>
                          <span className="text-xs text-muted-foreground">{format(new Date(campaign.createdAt), "MMM d")}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded capitalize ${STATUS_COLORS[campaign.status] ?? ""}`}>
                          {campaign.status === "sent" ? (campaign.sentCount ? `${campaign.sentCount} accepted` : "None accepted") : campaign.status}
                        </span>
                        {(campaign.status === "draft" || campaign.status === "scheduled") && (
                          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs"
                            disabled={dashboardOnly || sendMutation.isPending}
                            onClick={() => {
                              if (window.confirm(`Send "${campaign.name}" to ${campaign.audienceCount} estimated recipients now?`)) {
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
