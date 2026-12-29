/** Elapsed hours, including across Central daylight-saving transitions. */
export const CANCELLATION_NOTICE_HOURS = 24;

export function cancellationDeadline(start: Date) {
  return start.getTime() - CANCELLATION_NOTICE_HOURS * 3_600_000;
}

export function hasCancellationNotice(start: Date, cancelledAt = new Date()) {
  return cancelledAt.getTime() <= cancellationDeadline(start);
}
