import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ list: vi.fn(), client: vi.fn(), mark: vi.fn(), current: vi.fn(), notification: vi.fn(), sms: vi.fn(), email: vi.fn(), gmail: vi.fn(), resendReady: vi.fn(), allowed: vi.fn() }));
vi.mock('./db', () => ({
  listAppointments: m.list, getClientById: m.client, markAppointmentReminderSent: m.mark, isAppointmentReminderCurrent: m.current,
  createNotification: m.notification, canSendSmsTo: m.allowed,
  getBusinessSettings: async () => ({ businessName: 'Synthetic Practice', paymentMode: 'zelle', cancellationPolicy: 'Existing policy unchanged.', googleRefreshToken: 'synthetic-not-a-credential' }),
}));
vi.mock('./integrations/twilio', async original => ({ ...await original<typeof import('./integrations/twilio')>(), isTwilioConfigured: () => true, sendSms: m.sms }));
vi.mock('./integrations/resend', () => ({ isResendConfigured: m.resendReady, sendResendEmail: m.email }));
vi.mock('./integrations/gmail', async original => ({ ...await original<typeof import('./integrations/gmail')>(), sendEmail: m.gmail }));
import { sendPendingReminders } from './webhooks';
const visit = (start = '2026-11-30T20:00:00Z') => ({ id: 7, clientId: 9, serviceType: 'Synthetic Massage', startTime: new Date(start), endTime: new Date(Date.parse(start)+3600000), effectRevision: 0, durationMinutes: 60, price: 115, status: 'confirmed', reminderSentAt: null as Date | null });
let row: ReturnType<typeof visit>;
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-30T16:00:00Z'));
  vi.stubEnv('PUBLIC_BASE_URL', 'https://synthetic.invalid');
  row = visit();
  m.list.mockImplementation(async ({from,to}) => row.startTime >= from && row.startTime <= to ? [{...row}] : []);
  m.client.mockResolvedValue({ id: 9, name: 'Synthetic Client', phone: '+17135550199', email: 'client@example.test', channel: 'both' });
  m.current.mockImplementation(async observed => observed.id===row.id && observed.clientId===row.clientId && observed.effectRevision===row.effectRevision && observed.startTime.getTime()===row.startTime.getTime() && observed.endTime.getTime()===row.endTime.getTime() && !['cancelled','no_show'].includes(row.status));
  m.mark.mockImplementation(async (observed, sentAt) => { if (!(await m.current(observed)) || row.reminderSentAt!==null) return false; row.reminderSentAt=sentAt; return true; });
  m.allowed.mockReturnValue(true); m.resendReady.mockReturnValue(true);
  m.sms.mockResolvedValue({success:true,sid:'synthetic-sms'}); m.email.mockResolvedValue({success:true,id:'synthetic-email'}); m.gmail.mockResolvedValue({success:true});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
for (const zone of ['UTC','Asia/Tokyo']) for (const clock of ['2026-11-30T16:00:00Z','2026-11-29T21:00:00Z']) it(`worker at ${clock} in ${zone} describes Monday's actual date on all surfaces`, async () => {
  vi.stubEnv('TZ',zone); vi.setSystemTime(new Date(clock));
  await sendPendingReminders();
  expect(m.list).toHaveBeenCalledWith({from:new Date(Date.parse(clock)+3600000),to:new Date(Date.parse(clock)+26*3600000)});
  expect(m.sms).toHaveBeenCalledTimes(1); expect(m.email).toHaveBeenCalledTimes(1); expect(m.gmail).not.toHaveBeenCalled();
  expect(m.sms.mock.calls[0][0]).toBe('+17135550199');
  const email=m.email.mock.calls[0][0]; expect(email.to).toBe('client@example.test');
  const sms=m.sms.mock.calls[0][1];
  for(const surface of [sms,email.subject,email.text,email.html]) {
    expect(surface).toContain('Monday, November 30'); expect(surface).toContain('2:00 PM');
    expect(surface).not.toMatch(/today|tomorrow|yesterday/i);
  }
  for(const surface of [sms,email.text,email.html]) { expect(surface).toContain('Existing policy unchanged.'); expect(surface).toContain('Zelle at your visit'); expect(surface).toContain('payment details in person'); expect(surface).not.toMatch(/\/pay\b|save the code/i); }
  expect(sms).toContain('https://synthetic.invalid/account'); expect(sms).toContain('https://synthetic.invalid/contact');
  expect(m.mark).toHaveBeenCalledTimes(2);
  for (const [observed,sentAt] of m.mark.mock.calls) { expect(observed).toMatchObject({id:7,clientId:9,startTime:row.startTime,endTime:row.endTime,effectRevision:0}); expect(sentAt).toEqual(new Date(clock)); }
  expect(await m.mark.mock.results[0].value).toBe(true); expect(await m.mark.mock.results[1].value).toBe(false);
  expect(row.status).toBe('confirmed'); expect(row.startTime.toISOString()).toBe('2026-11-30T20:00:00.000Z');
  expect(m.notification.mock.calls.map(c=>[c[0].recipient,c[0].clientId,c[0].appointmentId,c[0].channel,c[0].status])).toEqual([['client',9,7,'sms','sent'],['client',9,7,'email','sent']]);
  await sendPendingReminders(); expect(m.sms).toHaveBeenCalledTimes(1); expect(m.email).toHaveBeenCalledTimes(1);
});
it('Gmail fallback uses actual date in subject/plain/HTML',async()=>{
  m.resendReady.mockReturnValue(false); await sendPendingReminders();
  expect(m.email).not.toHaveBeenCalled(); const email=m.gmail.mock.calls[0][0];
  for(const surface of [email.subject,email.body,email.htmlBody]) {expect(surface).toContain('Monday, November 30');expect(surface).toContain('2:00 PM');expect(surface).not.toMatch(/tomorrow|today/i);}
});
it('Central evening retains Monday when UTC date is Tuesday',async()=>{
  row=visit('2026-12-01T00:00:00Z'); await sendPendingReminders();
  const email=m.email.mock.calls[0][0];
  for(const surface of [m.sms.mock.calls[0][1],email.subject,email.text,email.html]) {expect(surface).toContain('Monday, November 30');expect(surface).toContain('6:00 PM');}
});
it('quiet hours skip the database and sends',async()=>{
  vi.setSystemTime(new Date('2026-11-30T12:00:00Z')); await sendPendingReminders();
  expect(m.list).not.toHaveBeenCalled();expect(m.sms).not.toHaveBeenCalled();expect(m.email).not.toHaveBeenCalled();
});
it('failed providers leave marker unset for the next pass',async()=>{
  m.sms.mockResolvedValue({success:false});m.email.mockResolvedValue({success:false});await sendPendingReminders();
  expect(m.mark).not.toHaveBeenCalled();expect(m.notification).not.toHaveBeenCalled();
  await sendPendingReminders();expect(m.sms).toHaveBeenCalledTimes(2);expect(m.email).toHaveBeenCalledTimes(2);
});
it('SMS opt-out preserves the existing independent email path',async()=>{
  m.allowed.mockReturnValue(false);await sendPendingReminders();expect(m.sms).not.toHaveBeenCalled();expect(m.email).toHaveBeenCalledTimes(1);
});
it.each(['sms','email'])('selected %s channel remains authoritative',async channel=>{
  m.client.mockResolvedValue({id:9,name:'Synthetic Client',phone:'+17135550199',email:'client@example.test',channel});await sendPendingReminders();
  expect(m.sms).toHaveBeenCalledTimes(channel==='sms'?1:0);expect(m.email).toHaveBeenCalledTimes(channel==='email'?1:0);
});
it.each(['cancelled','no_show'])('does not send for %s visits',async status=>{row.status=status;await sendPendingReminders();expect(m.sms).not.toHaveBeenCalled();expect(m.email).not.toHaveBeenCalled();});
