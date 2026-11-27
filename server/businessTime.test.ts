import { afterEach, expect, it, vi } from 'vitest';
import { addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import { businessDate, businessWallInput, parseBusinessDateTime } from '../shared/businessTime';
afterEach(()=>vi.unstubAllEnvs());
it.each(['UTC','America/Chicago','America/Los_Angeles','Asia/Tokyo'])('Central owner dates and inputs are independent of %s',zone=>{
  vi.stubEnv('TZ',zone);
  expect(parseBusinessDateTime('2026-12-04','18:00').toISOString()).toBe('2026-12-05T00:00:00.000Z');
  expect(parseBusinessDateTime('2026-07-04','18:00').toISOString()).toBe('2026-07-04T23:00:00.000Z');
  expect(businessWallInput('2026-12-05T00:00:00Z')).toEqual({date:'2026-12-04',time:'18:00'});
  expect(format(businessDate('2026-12-05T00:00:00Z'),'yyyy-MM-dd h:mm a')).toBe('2026-12-04 6:00 PM');
  const month=businessDate('2026-03-15T12:00:00Z');
  const from=startOfWeek(startOfMonth(month)),to=addDays(startOfDay(endOfWeek(endOfMonth(month))),1);
  expect(new Date(from.getTime()).toISOString()).toBe('2026-03-01T06:00:00.000Z');
  expect(to.getTimezoneOffset()).toBe(300);
  const days=eachDayOfInterval({start:from,end:businessDate('2026-03-10T05:00:00Z')});
  expect(days.map(d=>format(d,'HH:mm')).every(t=>t==='00:00')).toBe(true);
  expect(new Date(days.find(d=>format(d,'yyyy-MM-dd')==='2026-03-09')!.getTime()).toISOString()).toBe('2026-03-09T05:00:00.000Z');
});
it('rejects nonexistent and ambiguous new input, without normalizing dates',()=>{
  expect(()=>parseBusinessDateTime('2026-03-08','02:30')).toThrow('does not exist');
  expect(()=>parseBusinessDateTime('2026-11-01','01:30')).toThrow('occurs twice');
  expect(()=>parseBusinessDateTime('2026-02-30','10:00')).toThrow('valid');
  expect(()=>parseBusinessDateTime('2026-12-04','24:00')).toThrow('valid');
});
it.each(['2026-11-01T06:30:12.345Z','2026-11-01T07:30:12.345Z'])('unchanged repeated hour keeps %s exactly',instant=>{
  expect(parseBusinessDateTime('2026-11-01','01:30',new Date(instant)).toISOString()).toBe(instant);
  expect(()=>parseBusinessDateTime('2026-11-01','01:45',new Date(instant))).toThrow('occurs twice');
});
