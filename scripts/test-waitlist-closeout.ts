/** Real public booking + waitlist routes on disposable localhost MySQL. */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as pathJoin } from "node:path";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { parseBusinessDateTime } from "../shared/businessTime";
import type { TrpcContext } from "../server/_core/context";

async function main() {
  assert.notEqual(process.env.NODE_ENV, "production");
  const target = new URL(process.env.WAITLIST_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
  assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname));
  process.env.TZ = "UTC";
  await import("../server/testEnv");
  process.env.MESSAGING_MOCK = "on";
  const RealDate = Date, realFetch = globalThis.fetch, realLog = console.log;
  let fetches = 0;
  globalThis.fetch = async () => { fetches++; throw new Error("Provider network forbidden"); };
  console.log = (...args) => { if (typeof args[0] === "string" && /\[MOCK (SMS|EMAIL)\]/.test(args[0])) return; realLog(...args); };
  const admin = await mysql.createConnection(target.toString());
  const name = `yessenia_waitlist_closeout_${Date.now()}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  target.pathname = `/${name}`;
  process.env.DATABASE_URL = target.toString();
  const conn = await mysql.createConnection(target.toString());
  const migrationDir = await mkdtemp(pathJoin(tmpdir(), "waitlist-prior-migrations-"));
  const db = await import("../server/db");
  const rows = async (query: string, params: any[] = []) => (await conn.query<mysql.RowDataPacket[]>(query, params))[0];
  try {
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8"));
    const prior = { ...journal, entries: journal.entries.filter((e: { idx: number }) => e.idx < 24) };
    await mkdir(pathJoin(migrationDir, "meta"));
    await writeFile(pathJoin(migrationDir, "meta/_journal.json"), JSON.stringify(prior));
    for (const e of prior.entries) await copyFile(`drizzle/${e.tag}.sql`, pathJoin(migrationDir, `${e.tag}.sql`));
    await migrate(drizzle(conn), { migrationsFolder: migrationDir });
    await conn.execute("INSERT INTO clients (name,email,phone) VALUES ('Synthetic closeout','closeout@example.com','+17135550123')");
    await conn.execute("INSERT INTO waitlist_entries (clientId,name,email,phone,serviceName,durationMinutes,preferredDate) VALUES (1,'Synthetic legacy','closeout@example.com','+17135550123','Massage — 60 Min',60,'2027-01-04')");
    const legacyBefore = (await rows("SELECT * FROM waitlist_entries WHERE id=1"))[0];
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    const legacyMigrated = (await rows("SELECT * FROM waitlist_entries WHERE id=1"))[0];
    assert.deepEqual(legacyMigrated, { ...legacyBefore, selectionKey: null });
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    assert.deepEqual((await rows("SELECT * FROM waitlist_entries WHERE id=1"))[0], legacyMigrated);
    console.log("PASS additive migration preserves actual pre0024 legacy row with null identity; repeated migrations unchanged");
    const fixedNow = new RealDate("2027-01-01T18:00:00Z");
    globalThis.Date = new Proxy(RealDate, {
      construct(target, args, newTarget) { return Reflect.construct(target, args.length ? args : [+fixedNow], newTarget); },
      get(target, property) { return property === "now" ? () => +fixedNow : Reflect.get(target, property); },
    });
    const { isMessagingMocked } = await import("../server/integrations/mock");
    const { isCalendarConfigured } = await import("../server/integrations/googleCalendar");
    assert.equal(isMessagingMocked(), true);
    assert.equal(isCalendarConfigured(null), false);
    const services = [
      { name: "Massage — 60 Min", durationMinutes: 60, price: 100 },
      { name: "Other Therapy — 60 Min", durationMinutes: 60, price: 100 },
      { name: "Other Therapy — 90 Min", durationMinutes: 90, price: 150 },
      { name: "Massage — 90 Min", durationMinutes: 90, price: 140 },
      { name: "Heat", durationMinutes: 15, price: 20 },
      { name: "Cold", durationMinutes: 15, price: 20 },
    ];
    const hours = Object.fromEntries(["monday","tuesday","wednesday","thursday","friday","saturday","sunday"].map(day => [day,{open:"09:00",close:"17:00",enabled:true}]));
    await conn.execute("INSERT INTO business_settings (businessHours,services,paymentMode,bookingBufferMinutes) VALUES (?,?,'zelle',15)", [JSON.stringify(hours),JSON.stringify(services)]);
    const { appRouter } = await import("../server/routers");
    const publicCaller = appRouter.createCaller({user:null,req:{headers:{}},res:{}} as TrpcContext);
    const contact = {name:"Synthetic closeout",email:"closeout@example.com",phone:"7135550123"};
    async function join(serviceName: string, durationMinutes: number, preferredDate: string | null = "2027-01-04", who = contact) {
      await publicCaller.waitlist.join({...who,serviceName,durationMinutes,preferredDate:preferredDate ?? undefined,smsConsent:false});
      return (await rows("SELECT * FROM waitlist_entries ORDER BY id DESC LIMIT 1"))[0];
    }
    const matching = await join("Massage — 60 Min",60);
    const openDate = await join("Massage — 60 Min",60,null);
    await conn.execute("UPDATE waitlist_entries SET status='notified',notifiedAt=? WHERE id=?", [fixedNow,matching.id]);
    const unrelated = await join("Other Therapy — 60 Min",60);
    const longerOther = await join("Other Therapy — 90 Min",90);
    const variant = await join("Massage — 90 Min",90);
    const addon = await join("Massage — 60 Min · + Heat",75);
    const anotherDate = await join("Massage — 60 Min",60,"2027-01-06");
    const anotherClient = await join("Massage — 60 Min",60,"2027-01-04",{name:"Synthetic other",email:"other@example.com",phone:"7135550124"});
    const mismatchedDuration = await join("Massage — 60 Min",90);
    const cancelled = await join("Massage — 60 Min",60);
    await conn.execute("UPDATE waitlist_entries SET status='cancelled' WHERE id=?",[cancelled.id]);
    const row = async (id: number) => (await rows("SELECT * FROM waitlist_entries WHERE id=?",[id]))[0];
    assert(matching.selectionKey);
    assert.equal(openDate.selectionKey,matching.selectionKey);
    assert.equal(mismatchedDuration.selectionKey,null);
    const preservedIds = [1,unrelated.id,longerOther.id,variant.id,addon.id,anotherDate.id,anotherClient.id,mismatchedDuration.id,cancelled.id];
    const preservedBefore = await Promise.all(preservedIds.map(row));
    const account = (clientId: number) => appRouter.createCaller({user:{id:clientId,openId:`synthetic-${clientId}`,role:"user",clientId},req:{headers:{}},res:{}} as TrpcContext);
    const input = {...contact,serviceName:"Massage — 60 Min",durationMinutes:60,price:100,startTime:parseBusinessDateTime("2027-01-04","10:00").toISOString(),bookingRequestId:randomUUID(),smsConsent:false};
    const booked = await publicCaller.booking.create(input);
    for (const id of [matching.id,openDate.id]) {
      assert.equal((await row(id)).status,"booked");
      assert.equal((await row(id)).bookedAppointmentId,booked.appointmentId);
    }
    assert.deepEqual(await Promise.all(preservedIds.map(row)),preservedBefore,"unrelated requests must remain byte-for-byte unchanged");
    const ownActiveIds = (await account(1).account.waitlist()).map(r=>r.id).sort((a,b)=>a-b);
    assert.deepEqual(ownActiveIds,[1,unrelated.id,longerOther.id,variant.id,addon.id,anotherDate.id,mismatchedDuration.id].sort((a,b)=>a-b));
    assert.deepEqual((await account(anotherClient.clientId).account.waitlist()).map(r=>r.id),[anotherClient.id]);
    const futureIds = (await db.listWaitingForDate("2027-01-04")).map(r=>r.id);
    for (const id of [1,unrelated.id,longerOther.id,variant.id,addon.id,anotherClient.id,mismatchedDuration.id]) assert(futureIds.includes(id));
    for (const id of [matching.id,openDate.id,anotherDate.id,cancelled.id]) assert(!futureIds.includes(id));
    console.log("PASS exact client/selection/date or open-date closes waiting/notified requests only; variants, durations, extras, other clients/dates and legacy null survive Account and future-offer reads");

    const newRequest = await join("Massage — 60 Min",60);
    const allBeforeRetry = await rows("SELECT * FROM waitlist_entries ORDER BY id");
    await publicCaller.booking.create(input);
    assert.deepEqual(await rows("SELECT * FROM waitlist_entries ORDER BY id"),allBeforeRetry);
    assert.equal((await row(newRequest.id)).status,"waiting");
    assert((await account(1).account.waitlist()).some(r=>r.id===newRequest.id));
    assert((await db.listWaitingForDate("2027-01-04")).some(r=>r.id===newRequest.id));
    console.log("PASS replay of original booking leaves all rows unchanged including a newly joined matching request");

    const matchingAddon = await join("Massage — 60 Min · + Heat",75,"2027-01-05");
    const differentAddon = await join("Massage — 60 Min · + Cold",75,"2027-01-05");
    const differentAddonBefore = await row(differentAddon.id);
    assert.notEqual(matchingAddon.selectionKey,differentAddon.selectionKey);
    const addonBooking = await publicCaller.booking.create({...input,serviceName:"Massage — 60 Min · + Heat",durationMinutes:75,price:120,startTime:parseBusinessDateTime("2027-01-05","10:00").toISOString(),bookingRequestId:randomUUID()});
    assert.equal((await row(matchingAddon.id)).bookedAppointmentId,addonBooking.appointmentId);
    assert.equal((await row(matchingAddon.id)).status,"booked");
    assert.deepEqual(await row(differentAddon.id),differentAddonBefore);
    assert.equal((await row(1)).selectionKey,null);
    assert.equal((await row(1)).status,"waiting");
    assert.equal(fetches,0);
    console.log("PASS equal-total different enhancements remain distinct; legacy identity is never inferred; zero fetch attempts");
    console.log(`Synthetic database retained: ${name}`);
  } finally {
    globalThis.Date=RealDate; globalThis.fetch=realFetch; console.log=realLog;
    await (await db.getDb() as any)?.$client?.end(); await conn.end(); await admin.end(); await rm(migrationDir,{recursive:true,force:true});
  }
}
main().catch(error=>{ console.error(error instanceof Error ? error.message : "Synthetic waitlist closeout failure"); process.exitCode=1; });
