/**
 * Personal time block-outs: owner-reserved windows (lunch, appointments, gym)
 * that remove public availability with no client-facing detail.
 *
 * Weekly recurrence repeats at the same *Central wall-clock* time each week —
 * a noon lunch stays at noon across DST changes — so instances are derived
 * from the first occurrence's Central components, not by adding 7×24h to a
 * UTC timestamp.
 */
import type { TimeBlock } from "../drizzle/schema";
import { compatibleBusinessDateTime } from "../shared/businessTime";

export type BlockInstance = {
  blockId: number;
  title: string;
  startTime: Date;
  endTime: Date;
  recurring: boolean;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function centralParts(d: Date): { y: number; m: number; d: number; h: number; min: number; sec: number; ms: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour") % 24, min: get("minute"), sec: get("second"), ms: d.getUTCMilliseconds() };
}

/** Concrete block instances overlapping [from, to). */
export function expandTimeBlocks(blocks: TimeBlock[], from: Date, to: Date): BlockInstance[] {
  const out: BlockInstance[] = [];
  for (const b of blocks) {
    const durMs = b.endTime.getTime() - b.startTime.getTime();
    if (durMs <= 0) continue;

    if (b.recurrence !== "weekly") {
      if (b.endTime.getTime() > from.getTime() && b.startTime.getTime() < to.getTime()) {
        out.push({ blockId: b.id, title: b.title, startTime: b.startTime, endTime: b.endTime, recurring: false });
      }
      continue;
    }

    const p = centralParts(b.startTime);
    // Skip ahead to just before the window instead of walking week by week
    // from the first occurrence.
    let k = Math.floor((from.getTime() - b.startTime.getTime()) / WEEK_MS) - 1;
    if (k < 0) k = 0;
    for (let guard = 0; guard < 500; guard++, k++) {
      // UTC-noon anchor makes the +7k-days date math immune to DST rollovers.
      const anchor = new Date(Date.UTC(p.y, p.m - 1, p.d + 7 * k, 12));
      // Preserve occurrence zero exactly. Future repeats use the established
      // UTC-server behavior deterministically: spring gaps shift forward and
      // fall folds select the earlier instant, regardless of the host timezone.
      const date = anchor.toISOString().slice(0, 10);
      const time = `${String(p.h).padStart(2, "0")}:${String(p.min).padStart(2, "0")}`;
      const start = k === 0 ? new Date(b.startTime.getTime()) : new Date(
        compatibleBusinessDateTime(date, time).getTime() + p.sec * 1000 + p.ms,
      );
      const end = new Date(start.getTime() + durMs);
      if (start.getTime() >= to.getTime()) break;
      if (b.recurrenceUntil && start.getTime() > b.recurrenceUntil.getTime()) break;
      if (end.getTime() > from.getTime()) {
        out.push({ blockId: b.id, title: b.title, startTime: start, endTime: end, recurring: true });
      }
    }
  }
  return out.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
}
