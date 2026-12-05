/** Disposable MySQL regression for Central-date active waitlist reads. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import type { TrpcContext } from "../server/_core/context";

async function main() {
  assert.notEqual(process.env.NODE_ENV, "production");
  const target = new URL(process.env.WAITLIST_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
  assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
  process.env.TZ = "UTC";
  await import("../server/testEnv");
  const RealDate = Date, realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = async () => { fetches++; throw new Error("Provider network forbidden"); };
  const admin = await mysql.createConnection(target.toString());
  const name = `yessenia_waitlist_active_${Date.now()}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  target.pathname = `/${name}`;
  process.env.DATABASE_URL = target.toString();
  const conn = await mysql.createConnection(target.toString());
  const db = await import("../server/db");
  try {
    await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
    await conn.query("INSERT INTO clients (name,email) VALUES ('Synthetic own client','own@example.com'),('Synthetic other client','other@example.com')");
    const fixtures: Array<[number, string | null, string]> = [
      [1,"2027-01-04","waiting"], [1,"2027-01-04","notified"],
      [1,"2027-01-05","waiting"], [1,"2027-01-05","notified"], [1,null,"waiting"],
      [1,"2027-01-05","booked"], [1,null,"cancelled"], [1,"2027-01-05","expired"],
      [2,"2027-01-04","waiting"], [2,"2027-01-05","notified"], [2,null,"waiting"],
      [1,null,"notified"], [1,"2027-01-03","waiting"],
    ];
    for (const [clientId,preferredDate,status] of fixtures) {
      await conn.execute("INSERT INTO waitlist_entries (clientId,name,email,serviceName,durationMinutes,preferredDate,status,notifiedAt) VALUES (?,?,'synthetic@example.com',?,60,?,?,?)",
        [clientId,`Synthetic client${clientId} ${preferredDate ?? "undated"} ${status}`,`Synthetic client${clientId} ${preferredDate ?? "undated"} ${status}`,preferredDate,status,status === "notified" ? new RealDate("2027-01-03T18:00:00Z") : null]);
    }
    const snapshot = async () => (await conn.query<mysql.RowDataPacket[]>("SELECT * FROM waitlist_entries ORDER BY id"))[0];
    const before = await snapshot();
    let nowMs = +new RealDate("2027-01-05T05:59:00Z");
    globalThis.Date = new Proxy(RealDate, {
      construct(target,args,newTarget) { return Reflect.construct(target,args.length ? args : [nowMs],newTarget); },
      get(target,key) { return key === "now" ? () => nowMs : Reflect.get(target,key); },
    });
    const { appRouter } = await import("../server/routers");
    const caller = (clientId: number | null, role: "admin" | "user" = "user", signedIn = true) => appRouter.createCaller({
      user: signedIn ? {id:clientId ?? 99,openId:`synthetic-${clientId}`,role,clientId,email:null} : null,
      req:{headers:{}},res:{},
    } as TrpcContext);
    const owner = caller(null,"admin"), own = caller(1), other = caller(2);
    const capture = async () => ({ now: new RealDate(nowMs).toISOString(), account: await own.account.waitlist(),
      ownerActive: await owner.waitlist.list({activeOnly:true}), ownerAll: await owner.waitlist.list({activeOnly:false}) });
    const cases = [await capture()];
    const ids = (rows: Array<{id:number}>) => rows.map(row=>row.id).sort((a,b)=>a-b);
    assert.deepEqual(ids(await own.account.waitlist()),[1,2,3,4,5,12]);
    assert.deepEqual(ids(await other.account.waitlist()),[9,10,11]);
    assert.deepEqual(ids(await owner.waitlist.list({activeOnly:true})),[1,2,3,4,5,9,10,11,12]);
    console.log("PASS 05:59Z is still January4 Central: same-day waiting/notified and undated requests active; terminal statuses excluded");

    nowMs = +new RealDate("2027-01-05T06:00:00Z");
    cases.push(await capture());
    const ownAtMidnight = ids(await own.account.waitlist());
    const ownerAtMidnight = ids(await owner.waitlist.list({activeOnly:true}));
    assert.deepEqual({customer:ownAtMidnight,owner:ownerAtMidnight},
      {customer:[3,4,5,12],owner:[3,4,5,10,11,12]}, "Central midnight must hide January4 waiting/notified from both active lists");
    assert.deepEqual(ids(await other.account.waitlist()),[10,11]);
    console.log("PASS 06:00Z Central midnight hides previous-date rows; today and undated requests remain active and customer-owned");

    for (const timezone of ["UTC","America/Chicago","Asia/Tokyo"]) {
      process.env.TZ = timezone;
      assert.deepEqual(ids(await own.account.waitlist()),[3,4,5,12]);
      assert.deepEqual(ids(await owner.waitlist.list({activeOnly:true})),[3,4,5,10,11,12]);
    }
    process.env.TZ = "UTC";
    assert.deepEqual(ids(await owner.waitlist.list({activeOnly:false})),before.map(row=>row.id));
    assert.deepEqual(ids(await owner.waitlist.list()),before.map(row=>row.id));
    assert.deepEqual(await caller(null).account.waitlist(),[]);
    await assert.rejects(caller(null,"user",false).account.waitlist(), /login|unauthorized|sign in/i);
    await assert.rejects(own.waitlist.list({activeOnly:false}), /admin|permission|forbidden/i);
    assert.deepEqual(await snapshot(),before, "all stored waitlist fields/status/timestamps must remain unchanged");
    const [notifications] = await conn.query<mysql.RowDataPacket[]>("SELECT COUNT(*) n FROM notification_log");
    assert.equal(Number(notifications[0].n),0);
    assert.equal(fetches,0);
    console.log("PASS UTC/Chicago/Tokyo read consistency, complete owner history, account isolation/auth guards, unchanged SQL rows and zero notifications/fetches");
    const snapshotPath = "/tmp/yessenia-waitlist-active.json";
    await writeFile(snapshotPath, JSON.stringify({source:"real-router-synthetic-db",accountClientId:1,
      base:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),
      workingTree:true,generationCommand:"pnpm exec tsx scripts/test-waitlist-active.ts",cases},null,2));
    console.log(`Synthetic router snapshots: ${snapshotPath}`);
    console.log(`Synthetic database retained: ${name}`);
  } finally {
    globalThis.Date=RealDate; globalThis.fetch=realFetch; process.env.TZ="UTC";
    await (await db.getDb() as any)?.$client?.end(); await conn.end(); await admin.end();
  }
}
main().catch(error=>{console.error(error instanceof Error ? error.message : "Synthetic active waitlist regression failed");process.exitCode=1;});
