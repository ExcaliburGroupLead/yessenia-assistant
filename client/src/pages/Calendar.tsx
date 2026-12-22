import { ownerTrial, dashboardOnly } from "@/dashboardMode";
import { packageRedemptionIssue } from "@shared/packageEligibility";
import VisitPayment from "@/components/VisitPayment";
import { businessDate, businessWallInput, parseBusinessDateTime } from "@shared/businessTime";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import {
  AlertTriangle,
  BookOpen,
  Calendar as CalendarIcon,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Repeat,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";

const STATUS_COLORS = {
  scheduled: "bg-blue-100 text-blue-700 border-blue-200",
  confirmed: "bg-emerald-100 text-emerald-700 border-emerald-200",
  completed: "bg-slate-100 text-slate-600 border-slate-200",
  cancelled: "bg-red-100 text-red-600 border-red-200",
  no_show: "bg-amber-100 text-amber-700 border-amber-200",
};

const STATUS_ICONS = {
  scheduled: Clock,
  confirmed: CheckCircle2,
  completed: CheckCircle2,
  cancelled: XCircle,
  no_show: AlertTriangle,
};

export default function Calendar() {
  const [currentMonth, setCurrentMonth] = useState(businessDate());
  const [selectedDay, setSelectedDay] = useState<Date | null>(businessDate());
  const [addOpen, setAddOpen] = useState(false);
  const [redemption, setRedemption] = useState<{clientPackageId: number; bookingRequestId: string} | null>(null);
  const [newAppt, setNewAppt] = useState({
    clientId: "",
    serviceType: "",
    durationMinutes: "60",
    price: "",
    startDate: businessWallInput(new Date()).date,
    startTime: "10:00",
    notes: "",
  });
  const [resched, setResched] = useState<{
    id: number;
    durationMinutes: number;
    originalStart: Date;
    originalEnd: Date;
    date: string;
    time: string;
  } | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockForm, setBlockForm] = useState({
    title: "",
    date: businessWallInput(new Date()).date,
    start: "12:00",
    end: "13:00",
    weekly: false,
    until: "",
  });
  const [homework, setHomework] = useState<{ id: number; text: string } | null>(null);

  const utils = trpc.useUtils();

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calStart = startOfWeek(monthStart);
  const calEnd = endOfWeek(monthEnd);
  const calDays = eachDayOfInterval({ start: calStart, end: calEnd });

  const [from] = useState(() => parseBusinessDateTime("2020-01-01", "00:00"));
  const [to] = useState(() => parseBusinessDateTime("2030-12-31", "00:00"));

  const { data: appointments, isLoading, error: appointmentsError, refetch: retryAppointments } = trpc.appointments.list.useQuery(
    { from, to },
    { refetchInterval: 30000 }
  );

  const { data: clients } = trpc.clients.list.useQuery();
  const balances = trpc.packages.forAppointment.useQuery(
    { clientId: Number(newAppt.clientId) },
    { enabled: addOpen && !!newAppt.clientId }
  );
  const eligible = balances.data?.filter(p => !packageRedemptionIssue(p)) ?? [];
  const staleSelection = !!redemption && (balances.isFetching || balances.isError ||
    !eligible.some(p => p.id === redemption.clientPackageId));
  const { data: settings } = trpc.settings.get.useQuery();
  const { data: blocks } = trpc.timeBlocks.list.useQuery({
    from: calStart,
    to: addDays(startOfDay(calEnd), 1),
  });

  const createBlockMutation = trpc.timeBlocks.create.useMutation({
    onSuccess: () => {
      utils.timeBlocks.list.invalidate();
      setBlockOpen(false);
      toast.success("Time blocked off");
    },
    onError: (err) => toast.error(err.message || "Couldn't block that time"),
  });

  const deleteBlockMutation = trpc.timeBlocks.delete.useMutation({
    onSuccess: () => {
      utils.timeBlocks.list.invalidate();
      toast.success("Block removed");
    },
    onError: (err) => toast.error(err.message || "Couldn't remove the block"),
  });

  const services = (settings?.services as any[]) ?? [
    { name: "Swedish Massage", durationMinutes: 60, price: 90 },
    { name: "Deep Tissue Massage", durationMinutes: 60, price: 110 },
    { name: "Hot Stone Massage", durationMinutes: 90, price: 140 },
    { name: "Prenatal Massage", durationMinutes: 60, price: 100 },
    { name: "Sports Massage", durationMinutes: 75, price: 120 },
  ];

  const createMutation = trpc.appointments.create.useMutation({
    onSuccess: () => {
      utils.appointments.list.invalidate();
      utils.packages.forAppointment.invalidate();
      utils.clients.get.invalidate();
      utils.appointments.readiness.invalidate();
      setRedemption(null);
      setAddOpen(false);
      toast.success("Appointment created");
    },
    onError: (err) => toast.error(err.message || "Failed to create appointment"),
  });

  const updateMutation = trpc.appointments.update.useMutation({
    onSuccess: () => {
      utils.appointments.list.invalidate();
      utils.appointments.readiness.invalidate();
      utils.clients.list.invalidate();
      utils.packages.forAppointment.invalidate();
      utils.clients.get.invalidate();
      toast.success("Appointment updated");
    },
    onError: (err) => toast.error(err.message || "Failed to update appointment"),
  });

  const apptsByDay = useMemo(() => {
    const map = new Map<string, typeof appointments>();
    appointments?.forEach((a) => {
      const key = format(businessDate(a.startTime), "yyyy-MM-dd");
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    });
    return map;
  }, [appointments]);

  const blocksByDay = useMemo(() => {
    const map = new Map<string, NonNullable<typeof blocks>>();
    // A block crossing Central midnight belongs to every overlapping day.
    for (const day of calDays) {
      const next = addDays(day, 1);
      const overlapping = blocks?.filter(b => new Date(b.startTime) < next && new Date(b.endTime) > day) ?? [];
      if (overlapping.length) map.set(format(day, "yyyy-MM-dd"), overlapping);
    }
    return map;
  }, [blocks, calStart.getTime(), calEnd.getTime()]);

  const selectedDayAppts = selectedDay
    ? apptsByDay.get(format(selectedDay, "yyyy-MM-dd")) ?? []
    : [];
  const selectedDayBlocks = selectedDay
    ? blocksByDay.get(format(selectedDay, "yyyy-MM-dd")) ?? []
    : [];

  const readinessQuery = trpc.appointments.readiness.useQuery(
    { appointmentIds: selectedDayAppts.map(appointment => appointment.id) },
    { enabled: selectedDayAppts.length > 0, refetchInterval: 30000 },
  );

  const handleCreateAppt = () => {
    const client = clients?.find((c) => c.id === parseInt(newAppt.clientId));
    if (!client || !newAppt.serviceType || staleSelection || createMutation.isPending) return;

    let startTime: Date;
    try { startTime = parseBusinessDateTime(newAppt.startDate, newAppt.startTime); }
    catch (error) { toast.error((error as Error).message); return; }
    const duration = parseInt(newAppt.durationMinutes);
    const endTime = new Date(startTime.getTime() + duration * 60 * 1000);

    createMutation.mutate({
      clientId: parseInt(newAppt.clientId),
      serviceType: newAppt.serviceType,
      durationMinutes: duration,
      price: redemption ? 0 : newAppt.price ? parseFloat(newAppt.price) : undefined,
      ...redemption,
      startTime,
      endTime,
      notes: newAppt.notes || undefined,
    });
  };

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
                Calendar
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {appointments?.filter((a) => {
                  const d = new Date(a.startTime);
                  return d >= new Date() && a.status !== "cancelled";
                }).length ?? 0} upcoming appointments
              </p>
            </div>
            <div className="flex items-center gap-2">
            <Dialog open={blockOpen} onOpenChange={setBlockOpen}>
              <DialogTrigger disabled={dashboardOnly && !ownerTrial} asChild>
                <Button size="sm" variant="outline" className="gap-2">
                  <CalendarOff className="h-4 w-4" />
                  Block Time
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Block Personal Time</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="calendar-block-title">What for? (only you see this)</Label>
                    <Input id="calendar-block-title"
                      placeholder="Lunch, gym, appointment…"
                      value={blockForm.title}
                      onChange={(e) => setBlockForm({ ...blockForm, title: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-block-date">Date</Label>
                      <Input id="calendar-block-date"
                        type="date"
                        value={blockForm.date}
                        onChange={(e) => setBlockForm({ ...blockForm, date: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-block-start">From</Label>
                      <Input id="calendar-block-start"
                        type="time"
                        value={blockForm.start}
                        onChange={(e) => setBlockForm({ ...blockForm, start: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-block-end">To</Label>
                      <Input id="calendar-block-end"
                        type="time"
                        value={blockForm.end}
                        onChange={(e) => setBlockForm({ ...blockForm, end: e.target.value })}
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-input"
                      checked={blockForm.weekly}
                      onChange={(e) => setBlockForm({ ...blockForm, weekly: e.target.checked })}
                    />
                    <span className="text-sm">Repeat every week at this time</span>
                  </label>
                  {blockForm.weekly && (
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-block-until">Until (optional — leave empty to repeat indefinitely)</Label>
                      <Input id="calendar-block-until"
                        type="date"
                        value={blockForm.until}
                        onChange={(e) => setBlockForm({ ...blockForm, until: e.target.value })}
                      />
                    </div>
                  )}
                  <Button
                    className="w-full"
                    disabled={!blockForm.date || !blockForm.start || !blockForm.end || createBlockMutation.isPending}
                    onClick={() => {
                      let startTime: Date, endTime: Date, until: Date | undefined;
                      try {
                        startTime = parseBusinessDateTime(blockForm.date, blockForm.start);
                        endTime = parseBusinessDateTime(blockForm.date, blockForm.end);
                        until = blockForm.weekly && blockForm.until ? parseBusinessDateTime(blockForm.until, "23:59") : undefined;
                        if (endTime <= startTime) throw new Error("End time must be after start time.");
                      } catch (error) { toast.error((error as Error).message); return; }
                      createBlockMutation.mutate({
                        title: blockForm.title || undefined,
                        startTime,
                        endTime,
                        weekly: blockForm.weekly,
                        until,
                      });
                    }}
                  >
                    {createBlockMutation.isPending ? "Blocking..." : "Block This Time"}
                  </Button>
                  {blockForm.weekly && <p className="text-xs text-muted-foreground">
                    Weekly repeats keep Central start time and elapsed duration. At daylight-saving changes, a skipped start time moves forward and a repeated start time uses its first occurrence. The saved first block keeps its exact time.
                  </p>}
                  <p className="text-xs text-muted-foreground">
                    {ownerTrial ? "This blocks time in the studio test schedule only." : <>
                      Clients can't book over it, and it's added to your Google Calendar. The booking
                      page just shows the time as unavailable — no details.
                    </>}
                  </p>
                </div>
              </DialogContent>
            </Dialog>
            <Dialog open={addOpen} onOpenChange={open => {
              if (createMutation.isPending) return;
              if (!open) setRedemption(null);
              setAddOpen(open);
            }}>
              <DialogTrigger disabled={dashboardOnly && !ownerTrial} asChild>
                <Button size="sm" className="gap-2">
                  <Plus className="h-4 w-4" />
                  New Appointment
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[92dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Schedule Appointment</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="calendar-visit-client">Client *</Label>
                    <Select
                      value={newAppt.clientId}
                      onValueChange={(v) => { setRedemption(null); setNewAppt({ ...newAppt, clientId: v }); }}
                    >
                      <SelectTrigger id="calendar-visit-client">
                        <SelectValue placeholder="Select client" />
                      </SelectTrigger>
                      <SelectContent>
                        {clients?.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="calendar-visit-service">Service *</Label>
                    <Select
                      value={newAppt.serviceType}
                      onValueChange={(v) => {
                        const svc = services.find((s: any) => s.name === v);
                        setNewAppt({
                          ...newAppt,
                          serviceType: v,
                          durationMinutes: String(svc?.durationMinutes ?? 60),
                          price: String(svc?.price ?? ""),
                        });
                      }}
                    >
                      <SelectTrigger id="calendar-visit-service">
                        <SelectValue placeholder="Select service" />
                      </SelectTrigger>
                      <SelectContent>
                        {services.map((s: any) => (
                          <SelectItem key={s.name} value={s.name}>
                            {s.name} — {s.durationMinutes}min · ${s.price}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-visit-date">Date *</Label>
                      <Input id="calendar-visit-date"
                        type="date"
                        value={newAppt.startDate}
                        onChange={(e) => setNewAppt({ ...newAppt, startDate: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-visit-time">Time *</Label>
                      <Input id="calendar-visit-time"
                        type="time"
                        value={newAppt.startTime}
                        onChange={(e) => setNewAppt({ ...newAppt, startTime: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-duration">Duration (min)</Label>
                      <Input id="calendar-duration"
                        type="number"
                        value={newAppt.durationMinutes}
                        onChange={(e) => setNewAppt({ ...newAppt, durationMinutes: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-price">Price ($)</Label>
                      <Input id="calendar-price"
                        type="number"
                        disabled={!!redemption}
                        value={redemption ? "0" : newAppt.price}
                        onChange={(e) => setNewAppt({ ...newAppt, price: e.target.value })}
                      />
                    </div>
                  </div>
                  {newAppt.clientId && <div className="space-y-1.5 text-sm">
                    <Label htmlFor="calendar-package">Use a package session</Label>
                    <select id="calendar-package" className="block w-full rounded-lg bg-background border p-2"
                      value={redemption?.clientPackageId ?? ""}
                      disabled={balances.isFetching || createMutation.isPending}
                      onChange={event => setRedemption(event.target.value
                        ? {clientPackageId: Number(event.target.value), bookingRequestId: crypto.randomUUID()}
                        : null)}>
                      <option value="">No package · use the visit price</option>
                      {eligible.map(p => <option key={p.id} value={p.id}>#{p.id} · {p.name} · {p.sessionsTotal-p.sessionsUsed} of {p.sessionsTotal} left</option>)}
                      {redemption && !eligible.some(p=>p.id===redemption.clientPackageId) && <option value={redemption.clientPackageId}>Package unavailable</option>}
                    </select>
                    {balances.isFetching ? <p role="status">Checking packages…</p> :
                      balances.isError ? <p role="alert">Couldn’t check packages. <button className="underline" onClick={()=>void balances.refetch()}>Retry</button></p> :
                      staleSelection ? <p role="alert">Select another package or explicitly choose no package.</p> :
                      redemption ? <p>Scheduling uses one session. No separate payment is due.</p> :
                      !eligible.length ? <p className="text-muted-foreground">No available package sessions.</p> : null}
                  </div>}
                  <div className="space-y-1.5">
                    <Label htmlFor="calendar-notes">Notes</Label>
                    <Textarea id="calendar-notes"
                      value={newAppt.notes}
                      onChange={(e) => setNewAppt({ ...newAppt, notes: e.target.value })}
                      className="resize-none min-h-[60px]"
                      placeholder="Special instructions..."
                    />
                  </div>
                  <Button
                    className="w-full"
                    onClick={handleCreateAppt}
                    disabled={!newAppt.clientId || !newAppt.serviceType || staleSelection || createMutation.isPending}
                  >
                    Schedule Appointment
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            </div>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Calendar Grid */}
          <div className="flex-1 overflow-y-auto p-6">
            <p className="text-xs text-muted-foreground mb-2">All dates and times: America/Chicago (Central)</p>
            {/* Month navigation */}
            <div className="flex items-center justify-between mb-4">
              <Button aria-label="Previous month" variant="ghost" size="icon" onClick={() => setCurrentMonth(businessDate(subMonths(currentMonth, 1)))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h2
                className="text-xl font-semibold"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                {format(currentMonth, "MMMM yyyy")}
              </h2>
              <Button aria-label="Next month" variant="ghost" size="icon" onClick={() => setCurrentMonth(businessDate(addMonths(currentMonth, 1)))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {/* Day headers */}
            <div className="grid grid-cols-7 mb-2">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d} className="text-center text-xs font-medium text-muted-foreground py-2">
                  {d}
                </div>
              ))}
            </div>

            {/* Calendar days */}
            <div className="grid grid-cols-7 gap-1">
              {calDays.map((day) => {
                const key = format(day, "yyyy-MM-dd");
                const dayAppts = apptsByDay.get(key) ?? [];
                const dayBlocks = blocksByDay.get(key) ?? [];
                const isSelected = selectedDay && isSameDay(day, selectedDay);
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const today = isSameDay(day, businessDate());

                return (
                  <button
                    key={key}
                    aria-label={key}
                    onClick={() => setSelectedDay(day)}
                    className={`min-h-[80px] p-1.5 rounded-lg border text-left transition-all ${
                      isSelected
                        ? "border-primary bg-primary/5"
                        : today
                        ? "border-primary/30 bg-primary/5"
                        : "border-transparent hover:border-border hover:bg-muted/30"
                    } ${!isCurrentMonth ? "text-muted-foreground" : ""}`}
                  >
                    <div
                      className={`text-xs font-medium mb-1 h-5 w-5 flex items-center justify-center rounded-full ${
                        today ? "bg-primary text-primary-foreground" : ""
                      }`}
                    >
                      {format(day, "d")}
                    </div>
                    <div className="space-y-0.5">
                      {dayAppts.slice(0, 2).map((a) => (
                        <div
                          key={a.id}
                          className={`text-xs px-1 py-0.5 rounded truncate border ${
                            STATUS_COLORS[a.status] ?? STATUS_COLORS.scheduled
                          }`}
                        >
                          {format(businessDate(a.startTime), "h:mm")}
                        </div>
                      ))}
                      {dayAppts.length > 2 && (
                        <div className="text-xs text-muted-foreground px-1">
                          +{dayAppts.length - 2} more
                        </div>
                      )}
                      {dayBlocks.length > 0 && dayAppts.length <= 2 && (
                        <div className="text-xs px-1 py-0.5 rounded truncate border border-dashed border-slate-300 bg-slate-50 text-slate-500">
                          {format(businessDate(dayBlocks[0].startTime), "h:mm")} blocked
                          {dayBlocks.length > 1 ? ` +${dayBlocks.length - 1}` : ""}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day Detail Panel */}
          <div className="w-80 border-l bg-muted/10 overflow-y-auto p-4 shrink-0">
            <h3
              className="font-semibold mb-4"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              {selectedDay ? format(selectedDay, "EEEE, MMMM d") : "Select a day"}
            </h3>

            {selectedDayBlocks.length > 0 && (
              <div className="space-y-2 mb-4">
                {selectedDayBlocks.map((b) => (
                  <div
                    key={`${b.blockId}-${new Date(b.startTime).getTime()}`}
                    className="flex items-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2.5"
                  >
                    <CalendarOff className="h-4 w-4 text-slate-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-600 truncate">{b.title}</p>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        {format(businessDate(b.startTime), "h:mm a")} — {format(businessDate(b.endTime), "h:mm a")}
                        {b.recurring && (
                          <span className="inline-flex items-center gap-0.5">
                            <Repeat className="h-3 w-3" /> weekly
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      title="Remove block"
                      className="p-1 text-slate-400 hover:text-slate-700 transition-colors"
                      disabled={dashboardOnly && !ownerTrial}
                      onClick={() => {
                        const msg = b.recurring
                          ? `Remove "${b.title}"? This removes it for every week.`
                          : `Remove "${b.title}"?`;
                        if (window.confirm(msg)) deleteBlockMutation.mutate({ id: b.blockId });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 rounded-xl" />
                ))}
              </div>
            ) : selectedDayAppts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 gap-2 text-muted-foreground">
                <CalendarIcon className="h-8 w-8 opacity-30" />
                <p className="text-sm">No appointments</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs mt-2" disabled={dashboardOnly && !ownerTrial}
                  onClick={() => {
                    if (selectedDay) {
                      setNewAppt({ ...newAppt, startDate: format(selectedDay, "yyyy-MM-dd") });
                    }
                    setAddOpen(true);
                  }}
                >
                  <Plus className="h-3 w-3" />
                  Schedule
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDayAppts
                  .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
                  .map((appt) => {
                    const StatusIcon = STATUS_ICONS[appt.status] ?? Clock;
                    const client = clients?.find((c) => c.id === appt.clientId);
                    const readiness = readinessQuery.isError ? undefined : readinessQuery.data?.find(row => row.appointmentId === appt.id);
                    const receipts = readiness?.paidInvoices ?? [];
                    const collectAtVisit = readiness?.paymentLabel === "Zelle at visit" && !receipts.length;
                    return (
                      <Card key={appt.id} className="overflow-hidden" data-testid={`owner-appointment-${appt.id}`}>
                        <div className={`h-1 ${
                          appt.status === "confirmed" ? "bg-emerald-500" :
                          appt.status === "completed" ? "bg-slate-400" :
                          appt.status === "cancelled" ? "bg-red-400" :
                          appt.status === "no_show" ? "bg-amber-400" :
                          "bg-blue-400"
                        }`} />
                        <CardContent className="p-3 space-y-2">
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="font-medium text-sm">{appt.serviceType}</p>
                              <p className="text-xs text-muted-foreground">
                                {format(businessDate(appt.startTime), "h:mm a")} — {format(businessDate(appt.endTime), "h:mm a")}
                              </p>
                              {client && (
                                <a href={`/clients/${client.id}`} className="text-xs text-primary mt-0.5 underline">{client.name} · Client record &amp; forms</a>
                              )}
                            </div>
                            <Badge variant="outline" className={`text-xs px-1.5 py-0 h-5 ${STATUS_COLORS[appt.status]}`}>
                              <StatusIcon className="h-2.5 w-2.5 mr-1" />
                              {appt.status.replace("_", " ")}
                            </Badge>
                          </div>
                          {appt.price != null && !appt.clientPackageId && (
                            <p className="text-xs text-muted-foreground">${appt.price} · {appt.durationMinutes}min</p>
                          )}
                          <div className="text-xs space-y-1" aria-label="Booking requirements">
                            {readiness ? <>
                              {(!receipts.length || readiness.paymentLabel !== "Zelle at visit") && <p>{readiness.paymentLabel}</p>}
                              {receipts.map(receipt => (
                                <a className="block underline" key={receipt.id} href={`/invoices#receipt-${receipt.id}`}>
                                  Paid invoice {receipt.invoiceNumber}
                                </a>
                              ))}
                              {receipts.length > 0 && <p>Check any remaining balance before collecting another payment.</p>}
                              {!dashboardOnly && collectAtVisit && !["cancelled", "no_show"].includes(appt.status) && <VisitPayment />}
                              {!dashboardOnly && collectAtVisit && <p className="text-muted-foreground">
                                <a href="/invoices" className="underline">Record visit payment in Invoices</a>. Choose this client and mark the visit invoice Paid after receiving payment. Invoice payments are tracked separately from this booking.
                              </p>}
                              <p>{readiness.activeForms === 0 ? "No active intake forms" : `${readiness.perAppointmentForms ? "Forms for this visit" : "Forms on file"}: ${readiness.formsOnFile}/${readiness.activeForms}${readiness.intakeRequired ? "" : " (optional)"}`}</p>
                              {readiness.intakeReviewRequired && <p className="text-amber-700">Saved check-in requires full intake; form unavailable. Owner review needed before this visit.</p>}
                              {!readiness.intakeComplete && readiness.intakeRequired && <p className="text-amber-700">Intake forms still needed</p>}
                            </> : <p>{readinessQuery.isError ? "Booking requirements unavailable" : "Loading booking requirements…"}</p>}
                          </div>
                          {appt.notes && (
                            <p className="text-xs text-muted-foreground italic">{appt.notes}</p>
                          )}
                          {(!dashboardOnly || ownerTrial) && <>
                          {appt.status === "scheduled" && (
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 h-7 text-xs"
                                disabled={updateMutation.isPending}
                                onClick={() => updateMutation.mutate({ id: appt.id, status: "confirmed" })}
                              >
                                Confirm manually
                              </Button>
                            </div>
                          )}
                          {appt.status === "scheduled" && <p className="text-xs text-muted-foreground">Manual confirmation does not complete forms or record payment.</p>}
                          {appt.status === "confirmed" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full h-7 text-xs"
                              disabled={updateMutation.isPending}
                              onClick={() => updateMutation.mutate({ id: appt.id, status: "completed" })}
                            >
                              Mark Complete
                            </Button>
                          )}
                          {(appt.status === "scheduled" || appt.status === "confirmed") && <div className="flex gap-1.5">
                            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={updateMutation.isPending}
                              onClick={() => { if (window.confirm("Cancel this appointment?")) updateMutation.mutate({ id: appt.id, status: "cancelled" }); }}>Cancel</Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={updateMutation.isPending}
                              onClick={() => { if (window.confirm("Mark this appointment as a no-show?")) updateMutation.mutate({ id: appt.id, status: "no_show" }); }}>Mark No-show</Button>
                          </div>}
                          {(appt.status === "scheduled" || appt.status === "confirmed") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full h-7 text-xs"
                              disabled={updateMutation.isPending}
                              onClick={() => {
                                const st = new Date(appt.startTime);
                                const mins =
                                  appt.durationMinutes ??
                                  Math.max(15, Math.round((new Date(appt.endTime).getTime() - st.getTime()) / 60000));
                                setResched({
                                  id: appt.id,
                                  durationMinutes: mins,
                                  originalStart: st,
                                  originalEnd: new Date(appt.endTime),
                                  ...businessWallInput(st),
                                });
                              }}
                            >
                              Reschedule
                            </Button>
                          )}
                          {appt.status !== "cancelled" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="w-full h-7 text-xs gap-1.5 text-muted-foreground"
                              onClick={() => setHomework({ id: appt.id, text: appt.homework ?? "" })}
                            >
                              <BookOpen className="h-3 w-3" />
                              {appt.homework ? "Edit homework" : "Add homework"}
                            </Button>
                          )}
                          </>}
                        </CardContent>
                      </Card>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {appointmentsError && <div role="alert" className="text-sm text-red-700">Could not load appointments. <Button variant="outline" onClick={() => retryAppointments()}>Retry schedule</Button></div>}
        {readinessQuery.isError && <div role="alert" className="text-sm text-red-700">Could not load booking requirements. <Button variant="outline" onClick={() => readinessQuery.refetch()}>Retry requirements</Button></div>}
        {updateMutation.error && <p role="alert" className="text-sm text-red-700">{updateMutation.error.message || "The appointment was not updated. Please try again."}</p>}

        {/* Reschedule dialog */}
        <Dialog open={!!resched} onOpenChange={(o) => !o && setResched(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reschedule Appointment</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="calendar-move-date">New date</Label>
                  <Input id="calendar-move-date"
                    type="date"
                    value={resched?.date ?? ""}
                    onChange={(e) => setResched((r) => (r ? { ...r, date: e.target.value } : r))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="calendar-move-time">New time</Label>
                  <Input id="calendar-move-time"
                    type="time"
                    value={resched?.time ?? ""}
                    onChange={(e) => setResched((r) => (r ? { ...r, time: e.target.value } : r))}
                  />
                </div>
              </div>
              <Button
                className="w-full"
                disabled={!resched?.date || !resched?.time || updateMutation.isPending}
                onClick={() => {
                  if (!resched) return;
                  let startTime: Date;
                  try { startTime = parseBusinessDateTime(resched.date, resched.time, resched.originalStart); }
                  catch (error) { toast.error((error as Error).message); return; }
                  const endTime = startTime.getTime() === resched.originalStart.getTime()
                    ? new Date(resched.originalEnd)
                    : new Date(startTime.getTime() + resched.durationMinutes * 60 * 1000);
                  updateMutation.mutate(
                    { id: resched.id, startTime, endTime },
                    { onSuccess: () => setResched(null) }
                  );
                }}
              >
                Move Appointment
              </Button>
              <p className="text-xs text-muted-foreground">
                Overlapping times are rejected. Confirm the new time with the client.
              </p>
            </div>
          </DialogContent>
        </Dialog>

        {/* Homework dialog — post-session instructions the client sees in their portal */}
        <Dialog open={!!homework} onOpenChange={(o) => !o && setHomework(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Session Homework</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              <Textarea aria-label="Homework"
                value={homework?.text ?? ""}
                onChange={(e) => setHomework((h) => (h ? { ...h, text: e.target.value } : h))}
                rows={7}
                placeholder={"e.g.\n• Hip flexor stretch — 2×30s each side, daily\n• Foam roll quads before workouts\n• Ice the right shoulder 10 min tonight"}
              />
              <Button
                className="w-full"
                disabled={updateMutation.isPending}
                onClick={() => {
                  if (!homework) return;
                  updateMutation.mutate(
                    { id: homework.id, homework: homework.text },
                    { onSuccess: () => setHomework(null) }
                  );
                }}
              >
                Save Homework
              </Button>
              <p className="text-xs text-muted-foreground">
                The client sees this under the visit when they sign in to their account.
              </p>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
