import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(), listTimeBlocksForRange: vi.fn(), isCalendarConfigured: vi.fn(), getCalendarBusyTimes: vi.fn(),
  queryOpenSlots: vi.fn(), getBusinessSettings: vi.fn(), getClientById: vi.fn(), listWaitingForDate: vi.fn(), updateWaitlistEntry: vi.fn(),
  isTwilioConfigured: vi.fn(), sendSms: vi.fn(), isResendConfigured: vi.fn(), sendResendEmail: vi.fn(),
}));
vi.mock("./db", async importOriginal => ({ ...await importOriginal<typeof import("./db")>(),
  getDb: mocks.getDb, listTimeBlocksForRange: mocks.listTimeBlocksForRange,
  getBusinessSettings: mocks.getBusinessSettings, getClientById: mocks.getClientById,
  listWaitingForDate: mocks.listWaitingForDate, updateWaitlistEntry: mocks.updateWaitlistEntry,
}));
vi.mock("./integrations/twilio", async importOriginal => ({ ...await importOriginal<typeof import("./integrations/twilio")>(),
  isTwilioConfigured: mocks.isTwilioConfigured, sendSms: mocks.sendSms,
}));
vi.mock("./integrations/resend", async importOriginal => ({ ...await importOriginal<typeof import("./integrations/resend")>(),
  isResendConfigured: mocks.isResendConfigured, sendResendEmail: mocks.sendResendEmail,
}));
vi.mock("./integrations/googleCalendar", async importOriginal => ({ ...await importOriginal<typeof import("./integrations/googleCalendar")>(),
  isCalendarConfigured: mocks.isCalendarConfigured, getCalendarBusyTimes: mocks.getCalendarBusyTimes,
}));
vi.mock("./availabilityService", () => ({ queryOpenSlots: mocks.queryOpenSlots }));
import { notifyWaitlistForFreedSlot, notifyWaitlistForDate } from "./waitlist";
import { appRouter } from "./routers";

type Entry = { id: number; clientId: number | null; name: string; phone: string; email: string; serviceName: string; durationMinutes: number; preferredDate: string | null; status: string; notifiedAt: Date | null };
const opening = { startTime: new Date("2026-12-10T18:00:00Z") };
const caller = (role: "admin" | "user" | null) => appRouter.createCaller({
  user: role ? { id: 1, openId: "synthetic-owner", role } : null, req: { headers: {} }, res: {},
} as TrpcContext);
let entries: Entry[];
function entry(id = 1): Entry {
  return { id, clientId: id, name: "Synthetic waitlist", phone: "+15555550101", email: "waitlist@example.com",
    serviceName: "Synthetic session", durationMinutes: 60, preferredDate: "2026-12-10", status: "waiting", notifiedAt: null };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T18:00:00Z"));
  entries = [entry()];
  mocks.queryOpenSlots.mockResolvedValue([{ time: opening.startTime.toISOString(), display: "12:00 PM" }]);
  // Stateful query mock reproduces waiting-only selection; this is not a SQL integration test.
  mocks.listWaitingForDate.mockImplementation(async date => entries.filter(e => e.status === "waiting" && (!e.preferredDate || e.preferredDate === date)));
  mocks.updateWaitlistEntry.mockImplementation(async (id, patch) => { Object.assign(entries.find(e => e.id === id)!, patch); });
  mocks.getBusinessSettings.mockResolvedValue({ businessName: "Synthetic practice" });
  mocks.getClientById.mockResolvedValue({ status: "active", smsOptOutAt: null });
  mocks.isTwilioConfigured.mockReturnValue(false);
  mocks.isResendConfigured.mockReturnValue(false);
  mocks.sendSms.mockResolvedValue({ success: true });
  mocks.sendResendEmail.mockResolvedValue({ success: true });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function stillWaiting() {
  expect(entries[0]).toMatchObject({ status: "waiting", notifiedAt: null });
  expect(mocks.updateWaitlistEntry).not.toHaveBeenCalled();
}
describe("waitlist provider acceptance accounting", () => {
  it("disabled providers report zero through the actual owner route and preserve waiting", async () => {
    await expect(caller("admin").waitlist.notifyDate({ date: "2026-12-10" })).resolves.toEqual({ success: true, notified: 0 });
    stillWaiting();
    expect(mocks.sendSms).not.toHaveBeenCalled();
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });
  it.each(["blocked", "opted-out"])("linked %s SMS with email disabled stays waiting", async kind => {
    mocks.isTwilioConfigured.mockReturnValue(true);
    mocks.getClientById.mockResolvedValue({ status: kind === "blocked" ? "blocked" : "active", smsOptOutAt: kind === "opted-out" ? new Date() : null });
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    stillWaiting();
    expect(mocks.sendSms).not.toHaveBeenCalled();
  });
  it.each(["returned failure", "rejection"])("both providers' %s leaves entry eligible for a later opening", async outcome => {
    mocks.isTwilioConfigured.mockReturnValue(true);
    mocks.isResendConfigured.mockReturnValue(true);
    for (const send of [mocks.sendSms, mocks.sendResendEmail]) {
      if (outcome === "rejection") send.mockRejectedValueOnce(new Error("Synthetic provider rejection"));
      else send.mockResolvedValueOnce({ success: false, error: "Synthetic failure" });
    }
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    stillWaiting();
    expect(mocks.sendSms).toHaveBeenCalledTimes(1);
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(1);
    expect(entries[0].status).toBe("notified");
    expect(mocks.updateWaitlistEntry).toHaveBeenCalledTimes(1);
  });
  it.each(["sms", "email", "both"])("%s success counts one entry and notified entries are not retried", async channel => {
    mocks.isTwilioConfigured.mockReturnValue(true);
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.sendSms.mockResolvedValue({ success: channel !== "email" });
    mocks.sendResendEmail.mockResolvedValue({ success: channel !== "sms" });
    await expect(caller("admin").waitlist.notifyDate({ date: "2026-12-10" })).resolves.toEqual({ success: true, notified: 1 });
    expect(mocks.updateWaitlistEntry).toHaveBeenCalledTimes(1);
    expect(mocks.updateWaitlistEntry).toHaveBeenCalledWith(1, { status: "notified", notifiedAt: new Date() });
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    expect(mocks.sendSms).toHaveBeenCalledTimes(1);
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
  });
  it.each(["sms", "email"])("a %s rejection does not erase the other channel's success", async rejected => {
    mocks.isTwilioConfigured.mockReturnValue(true);
    mocks.isResendConfigured.mockReturnValue(true);
    (rejected === "sms" ? mocks.sendSms : mocks.sendResendEmail).mockRejectedValue(new Error("Synthetic provider rejection"));
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(1);
    expect(mocks.sendSms).toHaveBeenCalledTimes(1);
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
    expect(entries[0].status).toBe("notified");
  });
  it("blocked linked SMS does not change existing eligible email behavior", async () => {
    mocks.isTwilioConfigured.mockReturnValue(true);
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.getClientById.mockResolvedValue({ status: "blocked", smsOptOutAt: new Date() });
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(1);
    expect(mocks.sendSms).not.toHaveBeenCalled();
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
    expect(entries[0].status).toBe("notified");
  });
  it("past dates do not query or send; one opening processes at most fifteen entries", async () => {
    expect(await notifyWaitlistForFreedSlot({ startTime: new Date("2026-11-30T18:00:00Z") })).toBe(0);
    expect(mocks.listWaitingForDate).not.toHaveBeenCalled();
    entries = Array.from({ length: 16 }, (_, i) => entry(i + 1));
    mocks.isResendConfigured.mockReturnValue(true);
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(15);
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(15);
    expect(entries[15].status).toBe("waiting");
  });
  it.each(["user", null] as const)("rejects non-owner role %s before accessing waitlist", async role => {
    await expect(caller(role).waitlist.notifyDate({ date: "2026-12-10" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.listWaitingForDate).not.toHaveBeenCalled();
    expect(mocks.sendSms).not.toHaveBeenCalled();
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });
});


describe("waitlist bookable availability gate", () => {
  it("invalid civil date and invalid freed instant do not query or send", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.isResendConfigured.mockReturnValue(true);
    expect(await notifyWaitlistForDate("2027-02-29")).toBe(0);
    await expect(caller("admin").waitlist.notifyDate({ date: "2027-02-29" })).resolves.toEqual({ success: true, notified: 0 });
    expect(await notifyWaitlistForFreedSlot({ startTime: new Date("invalid") })).toBe(0);
    expect(mocks.listWaitingForDate).not.toHaveBeenCalled();
    expect(mocks.queryOpenSlots).not.toHaveBeenCalled();
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
    expect(mocks.sendSms).not.toHaveBeenCalled();
    stillWaiting();
  });
  it("no fitting slot leaves waiting even with available providers", async () => {
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.queryOpenSlots.mockResolvedValue([]);
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    expect(mocks.queryOpenSlots).toHaveBeenCalledWith({ date: "2026-12-10", durationMinutes: 60, strictCalendar: true });
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
    stillWaiting();
  });
  it("unconfirmed strict calendar availability sends nothing and preserves waiting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.queryOpenSlots.mockRejectedValue(new Error("Synthetic configured calendar unavailable"));
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    expect(mocks.queryOpenSlots).toHaveBeenCalledWith(expect.objectContaining({ strictCalendar: true }));
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
    stillWaiting();
  });
  it("cancellation requires exact freed start while manual date accepts another available time", async () => {
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.queryOpenSlots.mockResolvedValue([{ time: "2026-12-10T21:00:00.000Z", display: "3:00 PM" }]);
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    stillWaiting();
    await expect(caller("admin").waitlist.notifyDate({ date: "2026-12-10" })).resolves.toEqual({ success: true, notified: 1 });
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
  });
  it("uses each stored duration including enhancement time", async () => {
    entries = [30, 45, 60, 90].map((durationMinutes, i) => ({ ...entry(i + 1), durationMinutes }));
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.queryOpenSlots.mockImplementation(async ({ durationMinutes }) => durationMinutes === 30 ? [{ time: opening.startTime.toISOString(), display: "12:00 PM" }] : []);
    expect(await notifyWaitlistForDate("2026-12-10")).toBe(1);
    expect(entries.map(e => e.status)).toEqual(["notified", "waiting", "waiting", "waiting"]);
    for (const durationMinutes of [30, 45, 60, 90]) expect(mocks.queryOpenSlots).toHaveBeenCalledWith({ date: "2026-12-10", durationMinutes, strictCalendar: true });
  });
  it("freshly occupied slot on a later opening is not offered from an earlier result", async () => {
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.sendResendEmail.mockResolvedValueOnce({ success: false });
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    mocks.queryOpenSlots.mockResolvedValue([]);
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
    stillWaiting();
  });
});


describe("real availability service strict calendar boundary", () => {
  it.each(["stale credentials", "incomplete response"])("%s fails closed before waitlist send", async failure => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const realService = await vi.importActual<typeof import("./availabilityService")>("./availabilityService");
    mocks.queryOpenSlots.mockImplementation(realService.queryOpenSlots);
    mocks.getDb.mockResolvedValue({ select: () => ({ from: () => ({ where: async () => [] }) }) });
    mocks.listTimeBlocksForRange.mockResolvedValue([]);
    mocks.getBusinessSettings.mockResolvedValue({ businessName: "Synthetic practice", bookingBufferMinutes: 15, googleRefreshToken: "synthetic-stale-token", googleCalendarId: "synthetic-calendar" });
    mocks.isCalendarConfigured.mockReturnValue(true);
    mocks.isResendConfigured.mockReturnValue(true);
    if (failure === "stale credentials") mocks.getCalendarBusyTimes.mockRejectedValue(new Error("Synthetic stale credentials"));
    else mocks.getCalendarBusyTimes.mockResolvedValue(undefined);
    expect(await notifyWaitlistForFreedSlot(opening)).toBe(0);
    expect(mocks.getCalendarBusyTimes).toHaveBeenCalledWith("synthetic-stale-token", "synthetic-calendar", expect.any(Date), expect.any(Date), { strict: true, excludeEventId: undefined });
    expect(mocks.sendResendEmail).not.toHaveBeenCalled();
    stillWaiting();
  });
});

describe('waitlist cap counts eligible attempted people',()=>{
  function candidate(id:number,durationMinutes=30):Entry{return {...entry(id),durationMinutes,phone:`+1555555${String(id).padStart(4,'0')}`,email:`waitlist${id}@example.test`};}
  async function run(path:'freed helper'|'owner route'){
    if(path==='freed helper')return notifyWaitlistForFreedSlot(opening);
    const result=await caller('admin').waitlist.notifyDate({date:'2026-12-10'});
    expect(result.success).toBe(true);return result.notified;
  }
  it.each(['freed helper','owner route'] as const)('%s reaches a fitting short request after fifteen incompatible old rows',async path=>{
    entries=[...Array.from({length:15},(_,i)=>candidate(i+1,90)),candidate(16,30)];
    mocks.isResendConfigured.mockReturnValue(true);
    mocks.queryOpenSlots.mockImplementation(async({durationMinutes})=>durationMinutes===30?[{time:opening.startTime.toISOString(),display:'12:00 PM'}]:[]);
    expect(await run(path)).toBe(1);
    expect(mocks.queryOpenSlots).toHaveBeenCalledTimes(16);
    expect(mocks.queryOpenSlots.mock.calls.map(([input])=>input.durationMinutes)).toEqual([...Array(15).fill(90),30]);
    expect(mocks.queryOpenSlots.mock.calls.every(([input])=>input.strictCalendar===true)).toBe(true);
    expect(mocks.sendResendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendResendEmail.mock.calls[0][0].to).toBe('waitlist16@example.test');
    expect(entries.slice(0,15).every(e=>e.status==='waiting'&&e.notifiedAt===null)).toBe(true);
    expect(entries[15].status).toBe('notified');
  });
  it.each(['freed helper','owner route'] as const)('%s caps sixteen fitting people at fifteen even when both channels accept',async path=>{
    entries=Array.from({length:16},(_,i)=>candidate(i+1));
    mocks.isTwilioConfigured.mockReturnValue(true);mocks.isResendConfigured.mockReturnValue(true);
    expect(await run(path)).toBe(15);
    expect(mocks.sendSms).toHaveBeenCalledTimes(15);expect(mocks.sendResendEmail).toHaveBeenCalledTimes(15);
    expect(mocks.updateWaitlistEntry).toHaveBeenCalledTimes(15);expect(mocks.queryOpenSlots).toHaveBeenCalledTimes(15);
    expect(mocks.sendResendEmail.mock.calls.map(([message])=>message.to)).toEqual(entries.slice(0,15).map(e=>e.email));
    expect(entries[15]).toMatchObject({status:'waiting',notifiedAt:null});
  });
  it.each(['returned failure','rejection','synchronous throw'])('%s consumes one attempt per person and does not reach the sixteenth',async outcome=>{
    entries=Array.from({length:16},(_,i)=>candidate(i+1));
    mocks.isTwilioConfigured.mockReturnValue(true);mocks.isResendConfigured.mockReturnValue(true);
    for(const send of [mocks.sendSms,mocks.sendResendEmail]){
      if(outcome==='returned failure')send.mockResolvedValue({success:false});
      else if(outcome==='rejection')send.mockRejectedValue(new Error('Synthetic provider failure'));
      else send.mockImplementation(()=>{throw new Error('Synthetic synchronous provider failure');});
    }
    expect(await run('freed helper')).toBe(0);
    expect(mocks.sendSms).toHaveBeenCalledTimes(15);expect(mocks.sendResendEmail).toHaveBeenCalledTimes(15);
    expect(mocks.queryOpenSlots).toHaveBeenCalledTimes(15);expect(mocks.updateWaitlistEntry).not.toHaveBeenCalled();
    expect(mocks.sendSms.mock.calls.map(([phone])=>phone)).toEqual(entries.slice(0,15).map(e=>e.phone));
    expect(mocks.sendResendEmail.mock.calls.map(([message])=>message.to)).toEqual(entries.slice(0,15).map(e=>e.email));
    expect(entries.every(e=>e.status==='waiting'&&e.notifiedAt===null)).toBe(true);
  });
  it.each(['freed helper','owner route'] as const)('%s skips invalid/no-channel/blocked/opted-out/incompatible rows without spending attempts',async path=>{
    entries=[
      ...[0,-1,1.5,NaN,Infinity].map((duration,i)=>candidate(i+1,duration)),
      {...candidate(6),phone:'',email:''},
      {...candidate(7),email:''}, // linked SMS blocked
      {...candidate(8),email:''}, // linked SMS opted out
      candidate(9,90), // eligible channel, but incompatible duration
      ...Array.from({length:16},(_,i)=>candidate(i+10)),
    ];
    mocks.isTwilioConfigured.mockReturnValue(true);mocks.isResendConfigured.mockReturnValue(true);
    mocks.getClientById.mockImplementation(async id=>({status:id===7?'blocked':'active',smsOptOutAt:id===8?new Date():null}));
    mocks.queryOpenSlots.mockImplementation(async({durationMinutes})=>durationMinutes===30?[{time:opening.startTime.toISOString(),display:'12:00 PM'}]:[]);
    expect(await run(path)).toBe(15);
    // Linked SMS permissions are read after availability for freshness; these
    // two probes still spend no outreach positions. Invalid/no-contact rows skip probes.
    expect(mocks.queryOpenSlots.mock.calls.map(([input])=>input)).toEqual([
      {date:'2026-12-10',durationMinutes:30,strictCalendar:true},
      {date:'2026-12-10',durationMinutes:30,strictCalendar:true},
      {date:'2026-12-10',durationMinutes:90,strictCalendar:true},
      ...Array.from({length:15},()=>({date:'2026-12-10',durationMinutes:30,strictCalendar:true})),
    ]);
    expect(mocks.sendSms.mock.calls.map(([phone])=>phone)).toEqual(entries.slice(9,24).map(e=>e.phone));
    expect(mocks.sendResendEmail.mock.calls.map(([message])=>message.to)).toEqual(entries.slice(9,24).map(e=>e.email));
    expect(entries.slice(0,9).every(e=>e.status==='waiting'&&e.notifiedAt===null)).toBe(true);
    expect(entries[24]).toMatchObject({status:'waiting',notifiedAt:null});
  });
  it('does not probe availability when neither provider is configured',async()=>{
    entries=Array.from({length:16},(_,i)=>candidate(i+1));
    expect(await run('freed helper')).toBe(0);
    expect(mocks.queryOpenSlots).not.toHaveBeenCalled();expect(mocks.sendSms).not.toHaveBeenCalled();expect(mocks.sendResendEmail).not.toHaveBeenCalled();
  });
  it('rechecks identical durations for each entry as availability changes during a single pass',async()=>{
    entries=[candidate(1),candidate(2),candidate(3)];mocks.isResendConfigured.mockReturnValue(true);
    const slots=[{time:opening.startTime.toISOString(),display:'12:00 PM'}];
    mocks.queryOpenSlots.mockResolvedValueOnce(slots).mockResolvedValueOnce([]).mockResolvedValueOnce(slots);
    expect(await run('freed helper')).toBe(2);
    expect(mocks.queryOpenSlots).toHaveBeenCalledTimes(3);
    expect(mocks.queryOpenSlots.mock.calls.every(([input])=>input.durationMinutes===30&&input.strictCalendar===true)).toBe(true);
    expect(mocks.sendResendEmail.mock.calls.map(([message])=>message.to)).toEqual(['waitlist1@example.test','waitlist3@example.test']);
    expect(entries.map(e=>e.status)).toEqual(['notified','waiting','notified']);
  });
  it('checks linked SMS permission after the availability probe before spending an attempt',async()=>{
    entries=[{...candidate(1),email:''}];mocks.isTwilioConfigured.mockReturnValue(true);
    mocks.queryOpenSlots.mockImplementation(async()=>{
      mocks.getClientById.mockResolvedValue({status:'active',smsOptOutAt:new Date()});
      return [{time:opening.startTime.toISOString(),display:'12:00 PM'}];
    });
    expect(await run('freed helper')).toBe(0);
    expect(mocks.getClientById).toHaveBeenCalledWith(1);
    expect(mocks.sendSms).not.toHaveBeenCalled();expect(mocks.updateWaitlistEntry).not.toHaveBeenCalled();
    expect(entries[0]).toMatchObject({status:'waiting',notifiedAt:null});
  });
});
