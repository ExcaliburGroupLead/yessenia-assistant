/** Disposable localhost-only annual account summary and ownership regressions. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { parseBusinessDateTime } from "../shared/businessTime";
import type { TrpcContext } from "../server/_core/context";

async function main() {
  const target = new URL(process.env.ACCOUNT_SUMMARY_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
  assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
  assert.notEqual(process.env.NODE_ENV, "production");
  // DB driver timestamp serialization uses process timezone; fixtures run in UTC.
  process.env.TZ = "UTC";
  await import("../server/testEnv");
  const admin = await mysql.createConnection(target.toString());
  const name = `yessenia_account_summary_${Date.now()}`;
  await admin.query(`CREATE DATABASE \`${name}\``);
  target.pathname = `/${name}`;
  process.env.DATABASE_URL = target.toString();
  const connection = await mysql.createConnection(target.toString());
  const db = await import("../server/db");
  const RealDate = Date;
  const fixedNow = new Date("2026-11-15T18:00:00Z");
  async function appointment(clientId: number, status: string, start: Date, durationMinutes = 60) {
    const [result] = await connection.execute<mysql.ResultSetHeader>(
      "INSERT INTO appointments (clientId,serviceType,status,startTime,endTime,durationMinutes) VALUES (?,'Synthetic summary visit',?,?,?,?)",
      [clientId, status, start, new Date(start.getTime() + durationMinutes * 60000), durationMinutes],
    );
    return result.insertId;
  }
  try {
    await migrate(drizzle(connection), { migrationsFolder: "./drizzle" });
    await connection.query("INSERT INTO clients (name,email) VALUES ('Synthetic annual client','annual@example.com'),('Synthetic other client','other.annual@example.com'),('Synthetic upcoming client','upcoming.annual@example.com')");
    for (let day = 2; day <= 25; day++) {
      await appointment(1, "completed", parseBusinessDateTime(`2026-01-${String(day).padStart(2, "0")}`, "10:00"));
    }
    await appointment(1, "cancelled", new Date("2026-11-14T18:00:00Z"), 90);
    await appointment(1, "no_show", new Date("2026-11-14T16:00:00Z"), 90);
    await appointment(1, "confirmed", new Date("2026-11-13T18:00:00Z"), 120); // Historical unmarked visit is not inferred complete.
    await appointment(1, "scheduled", new Date("2026-11-12T18:00:00Z"), 120);
    await appointment(1, "confirmed", new Date("2026-11-16T18:00:00Z"), 120);
    const otherId = await appointment(2, "completed", new Date("2026-11-14T18:00:00Z"), 180);
    await appointment(3, "confirmed", new Date("2026-11-16T18:00:00Z"), 60);
    assert.deepEqual(await db.getClientAnnualAppointmentSummary(1, fixedNow), { year: 2026, completedVisits: 24, scheduledMinutes: 1440 });
    assert.deepEqual(await db.getClientAnnualAppointmentSummary(2, fixedNow), { year: 2026, completedVisits: 1, scheduledMinutes: 180 });
    assert.deepEqual(await db.getClientAnnualAppointmentSummary(3, fixedNow), { year: 2026, completedVisits: 0, scheduledMinutes: 0 });
    console.log("PASS 24 completed one-hour visits aggregate fully; other statuses and clients do not count; upcoming-only summary is zero");

    const from = parseBusinessDateTime("2026-01-01", "00:00"), to = parseBusinessDateTime("2027-01-01", "00:00");
    assert.equal(from.toISOString(), "2026-01-01T06:00:00.000Z");
    await appointment(1, "completed", new Date(from.getTime() - 1000), 45);
    await appointment(1, "completed", from, 30);
    await appointment(1, "completed", new Date(to.getTime() - 1000), 90);
    await appointment(1, "completed", to, 45);
    assert.deepEqual(await db.getClientAnnualAppointmentSummary(1, fixedNow), { year: 2026, completedVisits: 26, scheduledMinutes: 1560 });
    assert.deepEqual(await db.getClientAnnualAppointmentSummary(1, new Date("2027-01-01T05:59:59Z")), { year: 2026, completedVisits: 26, scheduledMinutes: 1560 });
    assert.deepEqual(await db.getClientAnnualAppointmentSummary(1, to), { year: 2027, completedVisits: 1, scheduledMinutes: 45 });
    for (const timezone of ["UTC", "America/Chicago", "Asia/Tokyo"]) {
      process.env.TZ = timezone;
      assert.deepEqual(await db.getClientAnnualAppointmentSummary(1, new Date("2027-01-01T05:59:59Z")), { year: 2026, completedVisits: 26, scheduledMinutes: 1560 });
      assert.deepEqual(await db.getClientAnnualAppointmentSummary(1, to), { year: 2027, completedVisits: 1, scheduledMinutes: 45 });
    }
    process.env.TZ = "UTC";
    console.log("PASS Central Jan1 inclusive/nextJan1 exclusive and Central year rollover under UTC/Chicago/Tokyo; future explicitly completed rows retain recorded-status semantics");

    // Freeze only this isolated process clock; no scheduler or provider is started.
    globalThis.Date = new Proxy(RealDate, {
      construct(target, args, newTarget) { return Reflect.construct(target, args.length ? args : [fixedNow.getTime()], newTarget); },
      get(target, property) { return property === "now" ? () => fixedNow.getTime() : Reflect.get(target, property); },
    });
    const { appRouter } = await import("../server/routers");
    const caller = (clientId: number | null, signedIn = true) => appRouter.createCaller({
      user: signedIn ? { id: 1, openId: "synthetic-summary", role: "user", clientId, email: clientId ? `summary${clientId}@example.com` : null } : null,
      req: { headers: {} }, res: {},
    } as TrpcContext);
    const response = await caller(1).account.appointments();
    assert.deepEqual(response.annualSummary, { year: 2026, completedVisits: 26, scheduledMinutes: 1560 });
    assert.equal(response.past.length, 20);
    assert.deepEqual(Object.keys(response.annualSummary).sort(), ["completedVisits", "scheduledMinutes", "year"]);
    assert(Object.values(response.annualSummary).every(value => typeof value === "number"));
    for (const timezone of ["America/Chicago", "Asia/Tokyo"]) {
      process.env.TZ = timezone;
      assert.deepEqual((await caller(1).account.appointments()).annualSummary, response.annualSummary);
    }
    process.env.TZ = "UTC";
    const [own] = await connection.query<mysql.RowDataPacket[]>("SELECT id FROM appointments WHERE clientId=1");
    const ownedIds = new Set(own.map(row => row.id));
    assert([...response.past, ...response.upcoming].every(row => ownedIds.has(row.id) && row.id !== otherId));
    const pastStarts = response.past.map(row => row.startTime.getTime());
    assert.deepEqual(pastStarts, [...pastStarts].sort((a, b) => b - a));
    assert.deepEqual((await caller(3).account.appointments()).annualSummary, { year: 2026, completedVisits: 0, scheduledMinutes: 0 });
    const unlinked = await caller(null).account.appointments();
    assert.deepEqual(unlinked, { upcoming: [], past: [], annualSummary: { year: 2026, completedVisits: 0, scheduledMinutes: 0 } });
    await assert.rejects(caller(null, false).account.appointments(), /login|unauthorized|sign in/i);
    console.log("PASS real account API returns own rows only, caps recent history at20 independently of full aggregate, handles unlinked accounts and rejects anonymous access");
    globalThis.Date = RealDate;

    const unavailable = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e",
      'const { getClientAnnualAppointmentSummary } = await import("./server/db.ts"); try { await getClientAnnualAppointmentSummary(1); process.exitCode=1; } catch (error) { if (!String(error.message).includes("unavailable")) process.exitCode=1; }',
    ], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: "" }, encoding: "utf8" });
    assert.equal(unavailable.status, 0, "Missing database must reject, never report a false zero");
    const [effects] = await connection.query<mysql.RowDataPacket[]>("SELECT COUNT(*) n FROM appointment_outbox");
    assert.equal(effects[0].n, 0);
    console.log("PASS unavailable DB rejects instead of false zero; read-only summary emits no held intents");
    console.log(`Synthetic database retained: ${name}`);
  } finally {
    globalThis.Date = RealDate;
    await (await db.getDb() as any)?.$client?.end();
    await connection.end(); await admin.end();
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Account summary regression failed"); process.exitCode = 1; });
