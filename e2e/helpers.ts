/**
 * Shared helpers for the E2E suite. Talks to the same local QA database the
 * dev server uses (DATABASE_URL from .env) — needed because magic-link emails
 * are mock-logged to the server console, which tests cannot read; the token
 * row in the database is the test's way in.
 */
import "dotenv/config";
import crypto from "crypto";
import mysql from "mysql2/promise";

export const QA_CLIENT_EMAIL = "qa.client@example.com";

let pool: mysql.Pool | null = null;

export function db(): mysql.Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL missing — e2e needs the local QA database");
    const host = new URL(url).hostname;
    if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
      throw new Error(`E2E refuses non-local database host "${host}"`);
    }
    pool = mysql.createPool({ uri: url, connectionLimit: 4 });
  }
  return pool;
}

/** Mint a fresh single-use magic-link token for an email; returns the callback path. */
export async function mintMagicLink(email: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  await db().execute(
    "INSERT INTO magic_link_tokens (email, token, expiresAt) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))",
    [email.toLowerCase(), token],
  );
  return `/api/auth/magic/callback?token=${token}`;
}

/** Latest magic-link token the APP created for an email (e.g. via the login form). */
export async function latestMagicTokenFor(email: string): Promise<string | null> {
  const [rows] = await db().execute(
    "SELECT token FROM magic_link_tokens WHERE email = ? AND usedAt IS NULL AND expiresAt > NOW() ORDER BY id DESC LIMIT 1",
    [email.toLowerCase()],
  );
  const r = rows as Array<{ token: string }>;
  return r[0]?.token ?? null;
}

export interface AppointmentRow {
  id: number;
  clientId: number;
  serviceType: string;
  status: string;
  startTime: Date;
  endTime: Date;
}

export async function appointmentsForEmail(email: string): Promise<AppointmentRow[]> {
  const [rows] = await db().execute(
    `SELECT a.id, a.clientId, a.serviceType, a.status, a.startTime, a.endTime
     FROM appointments a JOIN clients c ON c.id = a.clientId
     WHERE c.email = ? ORDER BY a.id`,
    [email.toLowerCase()],
  );
  return rows as AppointmentRow[];
}

export async function notificationLogFor(email: string): Promise<Array<{ type: string; channel: string; status: string; body: string }>> {
  const [rows] = await db().execute(
    `SELECT n.type, n.channel, n.status, n.body
     FROM notification_log n JOIN clients c ON c.id = n.clientId
     WHERE c.email = ? ORDER BY n.id`,
    [email.toLowerCase()],
  );
  return rows as Array<{ type: string; channel: string; status: string; body: string }>;
}

/**
 * Remove everything a test created for a throwaway email (client, its
 * appointments/notifications/messages, login user, tokens). Seeded QA data
 * uses QA_CLIENT_EMAIL and is never touched by this.
 */
export async function cleanupEmail(email: string): Promise<void> {
  if (email.toLowerCase() === QA_CLIENT_EMAIL) {
    throw new Error("cleanupEmail must not be used on the seeded QA client");
  }
  const conn = db();
  const [clientRows] = await conn.execute("SELECT id FROM clients WHERE email = ?", [
    email.toLowerCase(),
  ]);
  for (const { id } of clientRows as Array<{ id: number }>) {
    await conn.execute("DELETE FROM notification_log WHERE clientId = ?", [id]);
    await conn.execute("DELETE FROM messages WHERE clientId = ?", [id]);
    await conn.execute("DELETE r FROM intake_submission_receipts r JOIN intake_tokens t ON t.id = r.tokenId WHERE t.clientId = ?", [id]);
    await conn.execute("DELETE FROM intake_tokens WHERE clientId = ?", [id]);
    await conn.execute("DELETE FROM intake_submissions WHERE clientId = ?", [id]);
    await conn.execute("DELETE FROM public_booking_requests WHERE clientId = ?", [id]);
    await conn.execute("DELETE o FROM appointment_outbox o JOIN appointments a ON a.id=o.appointmentId WHERE a.clientId = ?", [id]);
    await conn.execute("DELETE FROM appointments WHERE clientId = ?", [id]);
    await conn.execute("DELETE FROM clients WHERE id = ?", [id]);
  }
  await conn.execute("DELETE FROM users WHERE email = ?", [email.toLowerCase()]);
  await conn.execute("DELETE FROM magic_link_tokens WHERE email = ?", [email.toLowerCase()]);
}

/** Delete appointments (by id) that a test created, restoring availability. */
export async function deleteAppointments(ids: number[]): Promise<void> {
  for (const id of ids) {
    await db().execute("DELETE FROM appointments WHERE id = ?", [id]);
  }
}

/** Find an actually open business date; fixed day offsets can land on closed
 * days or short opening windows. Still fail if no usable day exists. */
export async function availableDate(request: import("@playwright/test").APIRequestContext, minimumSlots = 1) {
  for (let offset = 5; offset < 19; offset++) {
    const key = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date(Date.now() + offset * 86_400_000));
    const input = encodeURIComponent(JSON.stringify({ json: { date: key, durationMinutes: 60 } }));
    const response = await request.get(`/api/trpc/booking.availability?input=${input}`);
    if (!response.ok()) throw new Error(`Availability query failed (${response.status()})`);
    const body = await response.json();
    const slots = body.result.data.json.slots as Array<{ time: string; display: string }>;
    if (slots.length >= minimumSlots) {
      const [year, month, day] = key.split("-").map(Number);
      return { key, year, month, day, slots };
    }
  }
  throw new Error(`No business date with ${minimumSlots} slots in the next 5–18 days`);
}
