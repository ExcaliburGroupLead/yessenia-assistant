import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ sms: vi.fn(), update: vi.fn(), checkout: vi.fn(), mark: vi.fn(), current: vi.fn(), notification: vi.fn(), appointment: vi.fn(), allowed: vi.fn(), templates: vi.fn(), token: vi.fn() }));
vi.mock('./db', () => ({
  getAppointmentById: mocks.appointment,
  listAppointments: async () => [await mocks.appointment()],
  getClientById: async () => ({ id: 1, name: 'Synthetic Client', phone: '+17135550199', channel: 'sms' }),
  getBusinessSettings: async () => ({ businessName: 'Synthetic Practice', paymentMode: 'zelle', cancellationPolicy: 'Existing policy unchanged.', services: [] }),
  listIntakeTemplates: mocks.templates,
  hasClientCompletedTemplate: async () => false,
  hasCompletedIntakeForAppointment: vi.fn(async (...args) => { expect(args).toEqual([1, 7, 1]); return false; }),
  createIntakeToken: mocks.token,
  canSendSmsTo: mocks.allowed,
  updateAppointment: mocks.update,
  markAppointmentReminderSent: mocks.mark, isAppointmentReminderCurrent: mocks.current,
  createNotification: mocks.notification,
}));
vi.mock('./integrations/twilio', async original => ({
  ...await original<typeof import('./integrations/twilio')>(),
  isTwilioConfigured: () => true, sendSms: mocks.sms,
}));
vi.mock('./integrations/stripe', () => ({ isStripeConfigured: () => false, createDepositCheckoutSession: mocks.checkout }));
import { sendAppointmentConfirmation, sendPendingReminders } from './webhooks';
import { buildConfirmationSms, buildReminderSms } from './integrations/twilio';
const start = new Date('2026-12-05T16:00:00Z');
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-04T16:00:00Z'));
  vi.stubEnv('PUBLIC_BASE_URL', 'https://synthetic.invalid/');
  vi.stubEnv('RAILWAY_PUBLIC_DOMAIN', '');
  mocks.allowed.mockReturnValue(true);
  mocks.mark.mockResolvedValue(true); mocks.current.mockResolvedValue(true);
  mocks.templates.mockResolvedValue([]);
  mocks.sms.mockResolvedValue({ success: true, sid: 'synthetic' });
  mocks.appointment.mockResolvedValue({ id: 1, clientId: 1, status: 'scheduled', serviceType: 'Synthetic Massage', startTime: start, endTime: new Date(start.getTime()+3600000), effectRevision: 0, durationMinutes: 60, price: 115, depositStatus: 'none' });
});
afterEach(() => { expect(mocks.checkout).not.toHaveBeenCalled(); vi.useRealTimers(); vi.unstubAllEnvs(); });
function guidance(text: string, base = 'https://synthetic.invalid') {
  expect(text).not.toMatch(/reply\s+CANCEL/i);
  expect(text).toContain(`Account: ${base}/account`);
  expect(text).toContain(`If you cannot access the visit, use Contact: ${base}/contact`);
  expect(text).toContain('Existing policy unchanged.');
}
it.each(['scheduled', 'confirmed'])('%s acknowledgement uses Account/Contact while preserving status/payment wording', async status => {
  mocks.appointment.mockResolvedValue({ ...(await mocks.appointment()), status });
  await sendAppointmentConfirmation(1);
  expect(mocks.sms).toHaveBeenCalledTimes(1);
  const text = mocks.sms.mock.calls[0][1]; guidance(text);
  expect(text).toContain(status === 'confirmed' ? 'is confirmed' : 'is booked');
  if (status === 'scheduled') expect(text).toContain('remaining forms or payment steps');
  expect(text).toContain('Zelle at your visit');
  expect(mocks.update).toHaveBeenCalledWith(1, { confirmationSentAt: expect.any(Date) });
  expect(mocks.notification.mock.calls[0][0].body).toBe(text);
});
it('scheduled reminder call path uses the same action and preserves policy/payment', async () => {
  await sendPendingReminders();
  const text = mocks.sms.mock.calls[0][1]; guidance(text);
  expect(text).toContain('Saturday, December 5 at 10:00 AM'); expect(text).toContain('Zelle at your visit');
  expect(mocks.mark).toHaveBeenCalledWith(expect.objectContaining({id:1,clientId:1,startTime:start,endTime:new Date(start.getTime()+3600000),effectRevision:0}), expect.any(Date));
});
it('uses the existing Railway canonical fallback for both outbound paths', async () => {
  vi.stubEnv('PUBLIC_BASE_URL', ''); vi.stubEnv('RAILWAY_PUBLIC_DOMAIN', 'synthetic.up.railway.app');
  await sendAppointmentConfirmation(1); await sendPendingReminders();
  for (const call of mocks.sms.mock.calls) guidance(call[1], 'https://synthetic.up.railway.app');
});
it('without a canonical base gives website navigation, never an invented or relative SMS URL', async () => {
  vi.stubEnv('PUBLIC_BASE_URL', '');
  await sendAppointmentConfirmation(1); await sendPendingReminders();
  expect(mocks.sms).toHaveBeenCalledTimes(2);
  for (const call of mocks.sms.mock.calls) {
    expect(call[1]).toContain('sign in to your Account on our website');
    expect(call[1]).toContain('If you cannot access the visit, use Contact on our website');
    expect(call[1]).not.toMatch(/reply\s+CANCEL|https?:|undefined|null/i);
  }
});
it('existing SMS guard still suppresses both paths', async () => {
  mocks.allowed.mockReturnValue(false);
  await sendAppointmentConfirmation(1); await sendPendingReminders();
  expect(mocks.sms).not.toHaveBeenCalled(); expect(mocks.update).not.toHaveBeenCalled();
});
it('direct templates retain the existing default policy and use navigation fallback', () => {
  for (const text of [buildConfirmationSms('Synthetic','Massage',start,'Practice'), buildReminderSms('Synthetic','Massage',start,'Practice')]) {
    expect(text).toContain('24hr cancellation notice required.');
    expect(text).toContain('Account on our website'); expect(text).toContain('Contact on our website');
    expect(text).not.toMatch(/reply\s+CANCEL/i);
  }
});

it('Account cancellation guidance leaves an outstanding intake link intact', async () => {
  mocks.templates.mockResolvedValue([{ id: 7 }]);
  await sendAppointmentConfirmation(1);
  const text = mocks.sms.mock.calls[0][1]; guidance(text);
  const token = mocks.token.mock.calls[0][0];
  expect(token).toMatchObject({ clientId: 1, appointmentId: 1 });
  expect(text).toContain(`Please complete your intake & consent forms before your visit: https://synthetic.invalid/intake/${token.token}`);
  expect(text).toContain('remaining forms or payment steps');
});
