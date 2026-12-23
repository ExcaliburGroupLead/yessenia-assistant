/** Browser/server-neutral practice wall time. Persisted instants stay authoritative. */
import { TZDate } from '@date-fns/tz';
import { BUSINESS_TIMEZONE } from './const';
export function businessDate(value: Date | string | number = new Date()): TZDate {
  return new TZDate(new Date(value).getTime(), BUSINESS_TIMEZONE);
}
export function businessWallInput(value: Date | string | number) {
  const d = businessDate(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
/** Offset discovery is based on instants, never host-local wall constructors. */
function candidates(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('Enter a valid Central date and time.');
  const [y,m,d] = date.split('-').map(Number), [h,min] = time.split(':').map(Number);
  const nominal = Date.UTC(y,m-1,d,h,min), check = new Date(nominal);
  if (check.getUTCFullYear()!==y || check.getUTCMonth()!==m-1 || check.getUTCDate()!==d || h>23 || min>59) throw new Error('Enter a valid Central date and time.');
  const offsets = new Set<number>();
  for (let hours=-36; hours<=36; hours+=6) {
    const instant = nominal+hours*3600000, z=businessDate(instant);
    offsets.add(Date.UTC(z.getFullYear(),z.getMonth(),z.getDate(),z.getHours(),z.getMinutes())-instant);
  }
  const possible = Array.from(offsets).map(offset=>new Date(nominal-offset)).sort((a,b)=>a.getTime()-b.getTime());
  const matches = possible.filter(candidate=>{
    const fields=businessWallInput(candidate); return fields.date===date && fields.time===time;
  });
  return { possible, matches };
}
/** Historical weekly recurrence compatibility: earlier fold, forward gap. Explicit
 * and host-independent; not used to accept ambiguous/nonexistent new form inputs. */
export function compatibleBusinessDateTime(date: string, time: string): Date {
  const {possible,matches}=candidates(date,time);
  return matches[0] ?? possible[possible.length-1];
}
/** Reject gaps and new ambiguous times. Unchanged input preserves either fold and
 * original seconds/ms; no implicit earlier/later occurrence is chosen for a form. */
export function parseBusinessDateTime(date: string, time: string, original?: Date): Date {
  const {matches}=candidates(date,time);
  if (original && Number.isFinite(original.getTime())) {
    const fields=businessWallInput(original);
    if (fields.date===date && fields.time===time) return new Date(original);
  }
  if (!matches.length) throw new Error('That time does not exist in America/Chicago because clocks move forward. Choose another time.');
  if (matches.length>1) throw new Error('That time occurs twice in America/Chicago because clocks move back. Choose an unambiguous time; an unchanged existing appointment keeps its original occurrence.');
  return matches[0];
}

/** Calendar-day distance in the practice zone, independent of DST day length.
 * UTC here is only an ordinal for the extracted civil date, not a booking instant. */
export function businessCalendarDaysUntil(value: Date | string | number, now: Date | string | number = new Date()): number {
  const ordinal = (input: Date | string | number) => {
    const d = businessDate(input);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  return ordinal(value) - ordinal(now);
}
