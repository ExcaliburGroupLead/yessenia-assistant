/**
 * QA seed for LOCAL runs only. The production seed (seed.ts) deliberately
 * creates no people — this script adds the obviously-fake fixtures a QA pass
 * needs on top of it:
 *
 *   - owner login  : users row "dev_local_admin" (admin) — the same row
 *                    GET /api/dev-login creates, pre-seeded for visibility
 *   - client login : clients row + users row "magic:qa.client@example.com"
 *                    + a long-lived magic-link token, printed as a ready
 *                    sign-in URL (no email needs to be sent)
 *   - appointments : one completed last week, two upcoming inside business
 *                    hours (Central), so the dashboard/calendar/history have
 *                    data and the booked slots disappear from availability
 *
 * Services, business hours, intake forms, packages, and shop products come
 * from seedBusinessEssentials(), which runs first.
 *
 * Idempotent: safe to re-run; each block skips when its rows already exist.
 * Refuses to run when NODE_ENV=production, and against a non-local database
 * unless FORCE_QA_SEED=1.
 *
 * Run with: pnpm db:seed:qa
 */
import "dotenv/config";
import crypto from "crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { appointments, businessSettings, clients, magicLinkTokens, users } from "../drizzle/schema";
import { centralDateKey, centralWallClock, centralWeekday } from "./_core/time";
import { getDb } from "./db";
import { seedBusinessEssentials } from "./seed";

const QA_CLIENT_EMAIL = "qa.client@example.com";
const QA_CLIENT_NAME = "QA Test Client";
const QA_CLIENT_PHONE = "+15005550006"; // Twilio magic test number — never a real handset

function assertLocalTarget(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("[SeedQA] Refusing to run with NODE_ENV=production.");
  }
  const url = process.env.DATABASE_URL ?? "";
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    /* fall through to the guard below */
  }
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (!isLocal && process.env.FORCE_QA_SEED !== "1") {
    throw new Error(
      `[SeedQA] DATABASE_URL host "${host || "(unparseable)"}" is not local. ` +
        "This seed creates fake people — set FORCE_QA_SEED=1 only if you are certain.",
    );
  }
}

interface SlotPick {
  start: Date;
  end: Date;
}

/**
 * Walk day-by-day from `from` (inclusive) in `direction` until a business day
 * can fit `durationMinutes` starting at opening time. Pure calendar math in
 * BUSINESS_TIMEZONE, mirroring availability.ts.
 */
function findSlot(
  hours: Record<string, { open: string; close: string; enabled: boolean }>,
  from: Date,
  direction: 1 | -1,
  durationMinutes: number,
  atHourOffset = 0,
): SlotPick | null {
  for (let i = 0; i < 14; i++) {
    const cursor = new Date(from.getTime() + direction * i * 24 * 60 * 60 * 1000);
    const [y, m, d] = centralDateKey(cursor).split("-").map(Number);
    const dayName = centralWeekday(centralWallClock(y, m, d, 12));
    const day = hours[dayName];
    if (!day?.enabled) continue;
    const [openH, openM] = day.open.split(":").map(Number);
    const [closeH, closeM] = day.close.split(":").map(Number);
    const start = centralWallClock(y, m, d, openH + atHourOffset, openM);
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    const close = centralWallClock(y, m, d, closeH, closeM);
    if (end.getTime() <= close.getTime()) return { start, end };
  }
  return null;
}

export async function seedQaData(): Promise<void> {
  assertLocalTarget();

  await seedBusinessEssentials();

  const db = await getDb();
  if (!db) throw new Error("[SeedQA] Database unavailable — check DATABASE_URL.");

  // With Stripe unconfigured, booking.create refuses while requireDeposit is
  // on — turn it off so the public booking flow completes end-to-end in QA.
  const [qaSettings] = await db.select().from(businessSettings).limit(1);
  if (qaSettings?.requireDeposit) {
    await db
      .update(businessSettings)
      .set({ requireDeposit: false })
      .where(eq(businessSettings.id, qaSettings.id));
    console.log("[SeedQA] requireDeposit → false (Stripe is not configured locally).");
  }

  // ─── Owner login (matches what GET /api/dev-login creates) ────────────────
  const [owner] = await db.select().from(users).where(eq(users.openId, "dev_local_admin")).limit(1);
  if (!owner) {
    await db.insert(users).values({
      openId: "dev_local_admin",
      name: "Yessenia Rosales",
      email: "yessenia@dev.local",
      loginMethod: "dev",
      role: "admin",
    });
    console.log("[SeedQA] Owner account created (dev_local_admin, admin).");
  }

  // ─── QA client: CRM row + login row, linked ───────────────────────────────
  let [client] = await db.select().from(clients).where(eq(clients.email, QA_CLIENT_EMAIL)).limit(1);
  if (!client) {
    await db.insert(clients).values({
      name: QA_CLIENT_NAME,
      email: QA_CLIENT_EMAIL,
      phone: QA_CLIENT_PHONE,
      channel: "both",
      smsConsent: true,
      smsConsentAt: new Date(),
      preferences: "Medium pressure. QA fixture — not a real person.",
    });
    [client] = await db.select().from(clients).where(eq(clients.email, QA_CLIENT_EMAIL)).limit(1);
    console.log(`[SeedQA] Client record created (id ${client!.id}, ${QA_CLIENT_EMAIL}).`);
  }
  if (!client) throw new Error("[SeedQA] Client insert failed.");

  const clientOpenId = `magic:${QA_CLIENT_EMAIL}`;
  const [clientUser] = await db.select().from(users).where(eq(users.openId, clientOpenId)).limit(1);
  if (!clientUser) {
    await db.insert(users).values({
      openId: clientOpenId,
      name: QA_CLIENT_NAME,
      email: QA_CLIENT_EMAIL,
      loginMethod: "magic",
      role: "user",
      clientId: client.id,
    });
    console.log("[SeedQA] Client login account created (magic-link user).");
  } else if (!clientUser.clientId) {
    await db.update(users).set({ clientId: client.id }).where(eq(users.id, clientUser.id));
  }

  // Long-lived magic-link token so QA can sign the client in from a URL
  // without any email. Tokens are single-use; re-running the seed mints a
  // fresh one only when no live token remains.
  let [token] = await db
    .select()
    .from(magicLinkTokens)
    .where(
      and(
        eq(magicLinkTokens.email, QA_CLIENT_EMAIL),
        isNull(magicLinkTokens.usedAt),
        gt(magicLinkTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!token) {
    const value = crypto.randomBytes(32).toString("hex");
    await db.insert(magicLinkTokens).values({
      email: QA_CLIENT_EMAIL,
      token: value,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    [token] = await db
      .select()
      .from(magicLinkTokens)
      .where(eq(magicLinkTokens.token, value))
      .limit(1);
  }

  // ─── Appointments (only when the QA client has none) ──────────────────────
  const existing = await db
    .select()
    .from(appointments)
    .where(eq(appointments.clientId, client.id))
    .limit(1);
  if (existing.length === 0) {
    const [settings] = await db.select().from(businessSettings).limit(1);
    const hours = settings?.businessHours ?? null;
    if (!hours) throw new Error("[SeedQA] businessHours missing — did seedBusinessEssentials run?");

    const DAY = 24 * 60 * 60 * 1000;
    const past = findSlot(hours, new Date(Date.now() - 7 * DAY), -1, 60);
    // Second upcoming appointment starts an hour after opening so the two
    // bookings land on visibly different wall-clock times.
    const soon = findSlot(hours, new Date(Date.now() + 1 * DAY), 1, 60);
    const later = soon
      ? findSlot(hours, new Date(soon.start.getTime() + 2 * DAY), 1, 90, 1)
      : null;

    const rows = [];
    if (past) {
      rows.push({
        clientId: client.id,
        serviceType: "Deep Tissue Massage — 60 Min",
        durationMinutes: 60,
        price: 115,
        startTime: past.start,
        endTime: past.end,
        status: "completed" as const,
        notes: "QA fixture — completed session for history views.",
      });
    }
    if (soon) {
      rows.push({
        clientId: client.id,
        serviceType: "Deep Tissue Massage — 60 Min",
        durationMinutes: 60,
        price: 115,
        startTime: soon.start,
        endTime: soon.end,
        status: "confirmed" as const,
        notes: "QA fixture — upcoming confirmed session (reminder should mock-send).",
      });
    }
    if (later) {
      rows.push({
        clientId: client.id,
        serviceType: "Sports Massage — 90 Min",
        durationMinutes: 90,
        price: 190,
        startTime: later.start,
        endTime: later.end,
        status: "scheduled" as const,
        notes: "QA fixture — upcoming scheduled session; its slot must not appear in booking availability.",
      });
    }
    if (rows.length > 0) {
      await db.insert(appointments).values(rows);
      for (const r of rows) {
        console.log(
          `[SeedQA] Appointment: ${r.serviceType} (${r.status}) ${r.startTime.toISOString()}`,
        );
      }
    }
  }

  const base = process.env.PUBLIC_BASE_URL ?? "http://localhost:3000";
  console.log("\n[SeedQA] Done. QA logins:");
  console.log(`  Owner (admin):  ${base}/api/dev-login`);
  if (token) {
    console.log(`  Client:         ${base}/api/auth/magic/callback?token=${token.token}`);
    console.log(
      "  (single-use — afterwards use the login page; the sign-in email is mock-logged to this console)",
    );
  }
}

const isMain =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  seedQaData()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
