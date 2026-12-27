import { and, eq, gte, inArray, like, lt, lte, sql } from "drizzle-orm";
import { appointments, messages, notificationLog } from "../drizzle/schema";
import {
  centralDateKey,
  centralHour,
  centralWallClock,
  centralWeekday,
  formatCentralTime,
} from "./_core/time";
import { notifyOwner } from "./_core/notification";
import { automaticMessagesEnabled } from "./automation";
import { getDb, insertIdOf } from "./db";
import {
  getTwilioPhone,
  isTwilioConfigured,
  sendSms,
} from "./integrations/twilio";
import { normalizePhone } from "./phone";
import { lockSchedule } from "./scheduling";

export function briefWindow(now: Date) {
  const date = centralDateKey(now);
  const [year, month, day] = date.split("-").map(Number);
  // Use local midnights, including 23- and 25-hour days.
  const days = Array.from({ length: 7 }, (_, n) =>
    centralWallClock(year, month, day + 1 + n)
  );
  return {
    date,
    days,
    from: days[0],
    until: centralWallClock(year, month, day + 8),
  };
}

type Visit = { startTime: Date; status: string };
export function formatBrief(
  now: Date,
  visits: Visit[],
  newBookings: number,
  pending: number,
  failed: number,
  changes = 0,
  calendarIssues = 0
) {
  const { days } = briefWindow(now);
  const upcoming = visits
    .filter(v => ["scheduled", "confirmed"].includes(v.status))
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  const week = days.map(d =>
    upcoming.filter(v => centralDateKey(v.startTime) === centralDateKey(d))
  );
  const weekday = (date: Date) => {
    const day = centralWeekday(date);
    return day[0].toUpperCase() + day.slice(1);
  };
  const tomorrow = week[0];
  const times = tomorrow.map(
    v =>
      formatCentralTime(v.startTime) +
      (v.status === "scheduled" ? " pending" : "")
  );
  const total = week.reduce((n, day) => n + day.length, 0);
  return [
    `${newBookings} new booking${newBookings === 1 ? "" : "s"} since the last brief.`,
    `Tomorrow (${weekday(days[0])}, CT) · ${times.join(", ") || "No visits"}`,
    `Next 7 days · ${total} visit${total === 1 ? "" : "s"} · ${week.map((day, i) => weekday(days[i]).slice(0, 3) + " " + day.length).join(", ")}`,
    changes ? `${changes} rescheduled visit${changes === 1 ? "" : "s"}.` : "",
    calendarIssues
      ? `${calendarIssues} calendar update${calendarIssues === 1 ? "" : "s"} to verify in Overview.`
      : "",
    pending
      ? `${pending} message${pending === 1 ? " needs" : "s need"} attention.`
      : "",
    failed
      ? `${failed} failed deliver${failed === 1 ? "y" : "ies"}. Check the dashboard.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const prefix = "Evening brief ";
export async function readBrief(now = new Date()) {
  const db = await getDb();
  if (!db) throw Error("No schedule connection");
  const { from, until } = briefWindow(now);
  const [last] = await db
    .select({
      createdAt: notificationLog.createdAt,
      status: notificationLog.status,
    })
    .from(notificationLog)
    .where(
      and(
        eq(notificationLog.type, "custom"),
        eq(notificationLog.recipient, "yessenia"),
        like(notificationLog.body, prefix + "%")
      )
    )
    .orderBy(sql`${notificationLog.id} DESC`)
    .limit(1);
  const since = last?.createdAt ?? new Date(now.getTime() - 86400000);
  const [visits, [recent], [pending], [failed], calendarIssues] =
    await Promise.all([
      db
        .select({
          startTime: appointments.startTime,
          status: appointments.status,
        })
        .from(appointments)
        .where(
          and(
            gte(appointments.startTime, from),
            lt(appointments.startTime, until)
          )
        ),
      db
        .select({ n: sql<number>`count(*)` })
        .from(appointments)
        .where(
          and(
            gte(appointments.createdAt, since),
            lte(appointments.createdAt, now),
            inArray(appointments.status, [
              "scheduled",
              "confirmed",
              "completed",
            ])
          )
        ),
      db
        .select({ n: sql<number>`count(*)` })
        .from(messages)
        .where(
          and(
            eq(messages.direction, "inbound"),
            eq(messages.status, "pending_review")
          )
        ),
      db
        .select({
          n: sql<number>`count(case when (${notificationLog.status} = 'failed' OR ${notificationLog.deliveryStatus} IN ('failed','undelivered')) AND coalesce(${notificationLog.deliveryStatus},'') <> 'calendar_unverified' then 1 end)`,
          moved: sql<number>`count(case when ${notificationLog.deliveryStatus} = 'brief_only' then 1 end)`,
          calendar: sql<number>`count(case when ${notificationLog.deliveryStatus} = 'calendar_unverified' then 1 end)`,
        })
        .from(notificationLog)
        .where(
          and(
            gte(notificationLog.createdAt, since),
            lte(notificationLog.createdAt, now)
          )
        ),
      db
        .select({ body: notificationLog.body, at: notificationLog.createdAt })
        .from(notificationLog)
        .where(
          and(
            eq(notificationLog.recipient, "yessenia"),
            eq(notificationLog.deliveryStatus, "calendar_unverified"),
            gte(
              notificationLog.createdAt,
              new Date(now.getTime() - 7 * 86400000)
            ),
            lte(notificationLog.createdAt, now)
          )
        )
        .orderBy(sql`${notificationLog.id} DESC`)
        .limit(20),
    ]);
  const summary = formatBrief(
    now,
    visits,
    Number(recent.n),
    Number(pending.n),
    Number(failed.n),
    Number(failed.moved),
    Number(failed.calendar)
  );
  return {
    summary: last
      ? summary
      : summary.replace("since the last brief", "in the past 24 hours"),
    calendarIssues,
    last: last ?? null,
    enabled: automaticMessagesEnabled(),
  };
}

// Take the claim before calling the provider. If a response is lost the
// pending row requires reconciliation instead of a second automatic send.
export async function maybeSendDailyDigest(now = new Date()): Promise<boolean> {
  const hour = centralHour(now);
  if (!automaticMessagesEnabled() || hour < 19 || hour >= 21) return false;
  const db = await getDb();
  if (!db) return false;
  const key = prefix + centralDateKey(now) + "\n";
  const phone = normalizePhone(process.env.OWNER_PHONE);
  const sms =
    /^\+[1-9]\d{7,14}$/.test(phone) &&
    phone !== normalizePhone(getTwilioPhone()) &&
    isTwilioConfigured();
  const { summary } = await readBrief(now);
  const id = await db.transaction(async tx => {
    await lockSchedule(tx);
    const [existing] = await tx
      .select({ id: notificationLog.id })
      .from(notificationLog)
      .where(
        and(
          eq(notificationLog.type, "custom"),
          eq(notificationLog.recipient, "yessenia"),
          like(notificationLog.body, key + "%")
        )
      )
      .limit(1);
    if (existing) return null;
    return insertIdOf(
      await tx.insert(notificationLog).values({
        type: "custom",
        recipient: "yessenia",
        channel: sms ? "sms" : "push",
        body: key + summary,
        status: "pending",
        createdAt: now,
      })
    );
  });
  if (id === null) return false;
  const receipt = sms
    ? await sendSms(phone, key + summary)
    : {
        success: await notifyOwner({
          title: "Evening brief",
          content: summary,
        }),
        sid: null,
      };
  await db
    .update(notificationLog)
    .set({
      status: receipt.success ? "sent" : "failed",
      sentAt: receipt.success ? new Date() : null,
      twilioSid: receipt.sid ?? null,
      deliveryStatus: sms && receipt.success ? "queued" : null,
    })
    .where(eq(notificationLog.id, id));
  return receipt.success;
}
