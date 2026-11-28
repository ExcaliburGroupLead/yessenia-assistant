/** Disposable local MySQL + real availability/waitlist/router; synthetic messaging only. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { parseBusinessDateTime } from "../shared/businessTime";
import type { TrpcContext } from "../server/_core/context";

async function main() {
  assert.notEqual(process.env.NODE_ENV, "production");
  const target = new URL(process.env.WAITLIST_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
  assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
  process.env.TZ = "UTC";
  await import("../server/testEnv");
  process.env.MESSAGING_MOCK = "on";
  const RealDate = Date, realFetch = globalThis.fetch, realLog = console.log;
  let fetches = 0, mockMessages = 0;
  globalThis.fetch = async () => { fetches++; throw new Error("Provider network forbidden"); };
  console.log = (...args) => {
    if (typeof args[0] === "string" && /\[MOCK (SMS|EMAIL)\]/.test(args[0])) { mockMessages++; return; }
    realLog(...args);
  };
  const admin = await mysql.createConnection(target.toString());
  const name = `yessenia_waitlist_slots_${Date.now()}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  target.pathname = `/${name}`;
  process.env.DATABASE_URL = target.toString();
  const conn = await mysql.createConnection(target.toString());
  const db = await import("../server/db");
  try {
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    const fixedNow = new RealDate("2027-01-01T18:00:00Z");
    globalThis.Date = new Proxy(RealDate, {
      construct(target, args, newTarget) { return Reflect.construct(target, args.length ? args : [+fixedNow], newTarget); },
      get(target, property) { return property === "now" ? () => +fixedNow : Reflect.get(target, property); },
    });
    const { isMessagingMocked } = await import("../server/integrations/mock");
    const { isCalendarConfigured } = await import("../server/integrations/googleCalendar");
    const { queryOpenSlots } = await import("../server/availabilityService");
    const { notifyWaitlistForFreedSlot } = await import("../server/waitlist");
    const { appRouter } = await import("../server/routers");
    assert.equal(isMessagingMocked(), true);
    assert.equal(isCalendarConfigured(null), false);
    const owner = appRouter.createCaller({ user: { id: 1, openId: "synthetic-owner", role: "admin" }, req: { headers: {} }, res: {} } as TrpcContext);
    await conn.query("INSERT INTO clients (name,email) VALUES ('Synthetic waitlist client','waitlist@example.com')");
    const hours = { monday: { open: "09:00", close: "17:00", enabled: true }, tuesday: { open: "09:00", close: "17:00", enabled: false } };
    await conn.query("INSERT INTO business_settings (businessHours,bookingBufferMinutes) VALUES (?,15)", [JSON.stringify(hours)]);
    const at = (time: string, day = "2027-01-04") => parseBusinessDateTime(day, time);
    async function booked(from: string, to: string) {
      await db.createAppointment({ clientId: 1, serviceType: "Synthetic occupied slot", status: "confirmed", startTime: at(from), endTime: at(to), durationMinutes: (+at(to) - +at(from)) / 60000 });
    }
    await booked("09:00", "14:45");
    await booked("15:45", "17:00");
    for (const duration of [30, 45, 60, 90]) {
      await conn.execute("INSERT INTO waitlist_entries (clientId,name,email,serviceName,durationMinutes,preferredDate) VALUES (1,?,?,?,?,?)", ["Synthetic waitlist", `duration${duration}@example.com`, duration === 45 ? "30 minute session plus 15 minute enhancement" : "Synthetic session", duration, "2027-01-04"]);
      const slots = await queryOpenSlots({ date: "2027-01-04", durationMinutes: duration, strictCalendar: true });
      assert.deepEqual(slots.map(slot => slot.time), duration === 30 ? [at("15:00").toISOString()] : []);
    }
    const rows = async () => (await conn.query<mysql.RowDataPacket[]>("SELECT durationMinutes,status,notifiedAt FROM waitlist_entries ORDER BY id"))[0];
    assert.equal(await notifyWaitlistForFreedSlot({ startTime: at("12:00") }), 0);
    assert((await rows()).every(r => r.status === "waiting" && r.notifiedAt === null));
    assert.equal(mockMessages, 0);
    console.log("PASS real availability: only 30 minutes fits 15:00 with 15-minute buffers; 45/60/90 cannot fit; cancelled noon does not advertise unrelated opening");

    assert.deepEqual(await owner.waitlist.notifyDate({ date: "2027-01-04" }), { success: true, notified: 1 });
    const notified = await rows();
    assert.deepEqual(notified.map(r => r.status), ["notified", "waiting", "waiting", "waiting"]);
    assert.notEqual(notified[0].notifiedAt, null);
    assert(notified.slice(1).every(r => r.notifiedAt === null));
    assert.equal(mockMessages, 1);
    assert.deepEqual(await owner.waitlist.notifyDate({ date: "2027-01-04" }), { success: true, notified: 0 });
    assert.equal(mockMessages, 1);
    console.log("PASS actual owner date route marks only fitting row; stored enhancement total45 excluded; already notified row not retried");

    await conn.execute("INSERT INTO waitlist_entries (clientId,name,email,serviceName,durationMinutes,preferredDate) VALUES (1,'Synthetic next opening','next@example.com','Synthetic session',30,'2027-01-04')");
    assert.equal(await notifyWaitlistForFreedSlot({ startTime: at("15:00") }), 1);
    assert.equal(mockMessages, 2);
    await conn.execute("INSERT INTO waitlist_entries (clientId,name,email,serviceName,durationMinutes,preferredDate) VALUES (1,'Synthetic stale opening','stale@example.com','Synthetic session',30,'2027-01-04')");
    await booked("15:00", "15:30");
    assert.equal(await notifyWaitlistForFreedSlot({ startTime: at("15:00") }), 0);
    assert.equal((await rows()).at(-1)!.status, "waiting");
    assert.equal(mockMessages, 2);
    console.log("PASS actual exact-start cancellation offer succeeds; newly occupied former opening is rechecked and stays waiting");

    await conn.execute("INSERT INTO waitlist_entries (clientId,name,email,serviceName,durationMinutes,preferredDate) VALUES (1,'Synthetic disabled day','disabled@example.com','Synthetic session',30,'2027-01-05')");
    assert.deepEqual(await queryOpenSlots({ date: "2027-01-05", durationMinutes: 30, strictCalendar: true }), []);
    assert.deepEqual(await owner.waitlist.notifyDate({ date: "2027-01-05" }), { success: true, notified: 0 });
    assert.equal((await rows()).at(-1)!.status, "waiting");
    assert.equal(mockMessages, 2);
    assert.equal(fetches, 0);
    console.log("PASS disabled day sends nothing; exactly two synthetic email acceptances and zero fetch attempts");
    // All rows belong to this disposable database. Retire prior fixtures and
    // reopen only the synthetic gap occupied by the preceding stale-slot test.
    await conn.execute("UPDATE appointments SET status='cancelled' WHERE startTime=?", [at("15:00")]);
    async function seedOutreachCase(durations: number[]) {
      await conn.query("UPDATE waitlist_entries SET status='cancelled' WHERE status='waiting'");
      const ids: number[] = [];
      for (const [index, duration] of durations.entries()) {
        const [result] = await conn.execute<mysql.ResultSetHeader>(
          "INSERT INTO waitlist_entries (clientId,name,email,serviceName,durationMinutes,preferredDate,createdAt) VALUES (1,?,?,?,?,?,?)",
          ["Synthetic cap candidate", `cap${index}@example.com`, "Synthetic session", duration, "2027-01-04", new RealDate(+fixedNow - 60_000 + index * 1000)]);
        ids.push(result.insertId);
      }
      return ids;
    }
    const caseRows = async (ids: number[]) => (await conn.query<mysql.RowDataPacket[]>(
      `SELECT id,status,notifiedAt FROM waitlist_entries WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY createdAt`, ids))[0];
    const misses: string[] = [];
    for (const source of ["exact freed slot", "owner date"] as const) {
      const ids = await seedOutreachCase([...Array(15).fill(90), 30]);
      const queued = await db.listWaitingForDate("2027-01-04");
      assert.deepEqual(queued.map(entry => entry.id), ids, "actual SQL places fitting request sixteenth");
      const sendsBefore = mockMessages;
      const count = source === "exact freed slot"
        ? await notifyWaitlistForFreedSlot({ startTime: at("15:00") })
        : (await owner.waitlist.notifyDate({ date: "2027-01-04" })).notified;
      const states = await caseRows(ids);
      if (count !== 1 || states[15].status !== "notified" || mockMessages - sendsBefore !== 1) {
        misses.push(`${source}: notified=${count}, position16=${states[15].status}, mock submissions=${mockMessages - sendsBefore}`);
      } else {
        assert(states.slice(0, 15).every(row => row.status === "waiting" && row.notifiedAt === null));
        assert.notEqual(states[15].notifiedAt, null);
        console.log(`PASS ${source}: fifteen older 90-minute requests remain waiting; eligible 30-minute position16 receives one mock email`);
      }
    }
    assert.deepEqual(misses, [], "ineligible older requests must not consume outreach cap");
    for (const source of ["exact freed slot", "owner date"] as const) {
      const ids = await seedOutreachCase(Array(16).fill(30));
      const sendsBefore = mockMessages;
      const count = source === "exact freed slot"
        ? await notifyWaitlistForFreedSlot({ startTime: at("15:00") })
        : (await owner.waitlist.notifyDate({ date: "2027-01-04" })).notified;
      const states = await caseRows(ids);
      assert.equal(count, 15);
      assert.equal(mockMessages - sendsBefore, 15);
      assert(states.slice(0, 15).every(row => row.status === "notified" && row.notifiedAt !== null));
      assert.equal(states[15].status, "waiting");
      assert.equal(states[15].notifiedAt, null);
      console.log(`PASS ${source}: sixteen fitting requests produce fifteen mock submissions; newest remains waiting`);
    }
    assert.equal(fetches, 0);
    console.log(`Synthetic database retained: ${name}`);
  } finally {
    globalThis.Date = RealDate;
    globalThis.fetch = realFetch;
    console.log = realLog;
    await (await db.getDb() as any)?.$client?.end();
    await conn.end(); await admin.end();
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Synthetic waitlist test failed"); process.exitCode = 1; });
