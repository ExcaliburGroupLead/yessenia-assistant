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
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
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
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(new Date());
  const [addOpen, setAddOpen] = useState(false);
  const [newAppt, setNewAppt] = useState({
    clientId: "",
    serviceType: "",
    durationMinutes: "60",
    price: "",
    startDate: format(new Date(), "yyyy-MM-dd"),
    startTime: "10:00",
    notes: "",
  });
  const [resched, setResched] = useState<{
    id: number;
    durationMinutes: number;
    date: string;
    time: string;
  } | null>(null);

  const utils = trpc.useUtils();

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calStart = startOfWeek(monthStart);
  const calEnd = endOfWeek(monthEnd);
  const calDays = eachDayOfInterval({ start: calStart, end: calEnd });

  const [from] = useState(() => new Date(2020, 0, 1));
  const [to] = useState(() => new Date(2030, 11, 31));

  const { data: appointments, isLoading } = trpc.appointments.list.useQuery(
    { from, to },
    { refetchInterval: 30000 }
  );

  const { data: clients } = trpc.clients.list.useQuery();
  const { data: settings } = trpc.settings.get.useQuery();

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
      setAddOpen(false);
      toast.success("Appointment created");
    },
    onError: (err) => toast.error(err.message || "Failed to create appointment"),
  });

  const updateMutation = trpc.appointments.update.useMutation({
    onSuccess: () => {
      utils.appointments.list.invalidate();
      toast.success("Appointment updated");
    },
    onError: (err) => toast.error(err.message || "Failed to update appointment"),
  });

  const apptsByDay = useMemo(() => {
    const map = new Map<string, typeof appointments>();
    appointments?.forEach((a) => {
      const key = format(new Date(a.startTime), "yyyy-MM-dd");
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    });
    return map;
  }, [appointments]);

  const selectedDayAppts = selectedDay
    ? apptsByDay.get(format(selectedDay, "yyyy-MM-dd")) ?? []
    : [];

  const handleCreateAppt = () => {
    const client = clients?.find((c) => c.id === parseInt(newAppt.clientId));
    if (!client || !newAppt.serviceType) return;

    const startTime = new Date(`${newAppt.startDate}T${newAppt.startTime}`);
    const duration = parseInt(newAppt.durationMinutes);
    const endTime = new Date(startTime.getTime() + duration * 60 * 1000);

    createMutation.mutate({
      clientId: parseInt(newAppt.clientId),
      serviceType: newAppt.serviceType,
      durationMinutes: duration,
      price: newAppt.price ? parseFloat(newAppt.price) : undefined,
      startTime,
      endTime,
      notes: newAppt.notes || undefined,
    });
  };

  return (
    <DashboardLayout>
      <div className="flex flex-col h-screen overflow-hidden">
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
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="gap-2">
                  <Plus className="h-4 w-4" />
                  New Appointment
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Schedule Appointment</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <Label>Client *</Label>
                    <Select
                      value={newAppt.clientId}
                      onValueChange={(v) => setNewAppt({ ...newAppt, clientId: v })}
                    >
                      <SelectTrigger>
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
                    <Label>Service *</Label>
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
                      <SelectTrigger>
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
                      <Label>Date *</Label>
                      <Input
                        type="date"
                        value={newAppt.startDate}
                        onChange={(e) => setNewAppt({ ...newAppt, startDate: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Time *</Label>
                      <Input
                        type="time"
                        value={newAppt.startTime}
                        onChange={(e) => setNewAppt({ ...newAppt, startTime: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Duration (min)</Label>
                      <Input
                        type="number"
                        value={newAppt.durationMinutes}
                        onChange={(e) => setNewAppt({ ...newAppt, durationMinutes: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Price ($)</Label>
                      <Input
                        type="number"
                        value={newAppt.price}
                        onChange={(e) => setNewAppt({ ...newAppt, price: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Notes</Label>
                    <Textarea
                      value={newAppt.notes}
                      onChange={(e) => setNewAppt({ ...newAppt, notes: e.target.value })}
                      className="resize-none min-h-[60px]"
                      placeholder="Special instructions..."
                    />
                  </div>
                  <Button
                    className="w-full"
                    onClick={handleCreateAppt}
                    disabled={!newAppt.clientId || !newAppt.serviceType || createMutation.isPending}
                  >
                    Schedule Appointment
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Calendar Grid */}
          <div className="flex-1 overflow-y-auto p-6">
            {/* Month navigation */}
            <div className="flex items-center justify-between mb-4">
              <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h2
                className="text-xl font-semibold"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                {format(currentMonth, "MMMM yyyy")}
              </h2>
              <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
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
                const isSelected = selectedDay && isSameDay(day, selectedDay);
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const today = isToday(day);

                return (
                  <button
                    key={key}
                    onClick={() => setSelectedDay(day)}
                    className={`min-h-[80px] p-1.5 rounded-lg border text-left transition-all ${
                      isSelected
                        ? "border-primary bg-primary/5"
                        : today
                        ? "border-primary/30 bg-primary/5"
                        : "border-transparent hover:border-border hover:bg-muted/30"
                    } ${!isCurrentMonth ? "opacity-40" : ""}`}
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
                          {format(new Date(a.startTime), "h:mm")}
                        </div>
                      ))}
                      {dayAppts.length > 2 && (
                        <div className="text-xs text-muted-foreground px-1">
                          +{dayAppts.length - 2} more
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
                  className="gap-1.5 text-xs mt-2"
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
                    return (
                      <Card key={appt.id} className="overflow-hidden">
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
                                {format(new Date(appt.startTime), "h:mm a")} — {format(new Date(appt.endTime), "h:mm a")}
                              </p>
                              {client && (
                                <p className="text-xs text-primary mt-0.5">{client.name}</p>
                              )}
                            </div>
                            <Badge variant="outline" className={`text-xs px-1.5 py-0 h-5 ${STATUS_COLORS[appt.status]}`}>
                              <StatusIcon className="h-2.5 w-2.5 mr-1" />
                              {appt.status.replace("_", " ")}
                            </Badge>
                          </div>
                          {appt.price && (
                            <p className="text-xs text-muted-foreground">${appt.price} · {appt.durationMinutes}min</p>
                          )}
                          {appt.notes && (
                            <p className="text-xs text-muted-foreground italic">{appt.notes}</p>
                          )}
                          {appt.status === "scheduled" && (
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 h-7 text-xs"
                                onClick={() => updateMutation.mutate({ id: appt.id, status: "confirmed" })}
                              >
                                Confirm
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs text-destructive hover:text-destructive"
                                onClick={() => updateMutation.mutate({ id: appt.id, status: "cancelled" })}
                              >
                                Cancel
                              </Button>
                            </div>
                          )}
                          {appt.status === "confirmed" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full h-7 text-xs"
                              onClick={() => updateMutation.mutate({ id: appt.id, status: "completed" })}
                            >
                              Mark Complete
                            </Button>
                          )}
                          {(appt.status === "scheduled" || appt.status === "confirmed") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full h-7 text-xs"
                              onClick={() => {
                                const st = new Date(appt.startTime);
                                const mins =
                                  appt.durationMinutes ??
                                  Math.max(15, Math.round((new Date(appt.endTime).getTime() - st.getTime()) / 60000));
                                setResched({
                                  id: appt.id,
                                  durationMinutes: mins,
                                  date: format(st, "yyyy-MM-dd"),
                                  time: format(st, "HH:mm"),
                                });
                              }}
                            >
                              Reschedule
                            </Button>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {/* Reschedule dialog */}
        <Dialog open={!!resched} onOpenChange={(o) => !o && setResched(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reschedule Appointment</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>New date</Label>
                  <Input
                    type="date"
                    value={resched?.date ?? ""}
                    onChange={(e) => setResched((r) => (r ? { ...r, date: e.target.value } : r))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>New time</Label>
                  <Input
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
                  const startTime = new Date(`${resched.date}T${resched.time}`);
                  const endTime = new Date(startTime.getTime() + resched.durationMinutes * 60 * 1000);
                  updateMutation.mutate(
                    { id: resched.id, startTime, endTime },
                    { onSuccess: () => setResched(null) }
                  );
                }}
              >
                Move Appointment
              </Button>
              <p className="text-xs text-muted-foreground">
                The client is texted the new time automatically. Overlapping times are rejected.
              </p>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
