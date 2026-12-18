import mysql, { type RowDataPacket } from "mysql2/promise";
import type { SessionPayload } from "./_core/session";

// No ORM, migrations, seeds or background jobs. The original database is used
// only in read-only transactions, using columns common to the two releases.
async function read<T>(work: (db: mysql.Connection) => Promise<T>) {
  const url = new URL(process.env.STUDIO_RECORDS_URL || "");
  if (
    url.protocol !== "mysql:" ||
    url.search ||
    url.hash ||
    !["mysql.railway.internal", "127.0.0.1", "localhost"].includes(
      url.hostname
    ) ||
    !/^\/[a-zA-Z0-9_-]+$/.test(url.pathname) ||
    url.pathname.startsWith("/yessenia_review_")
  )
    throw Error("Unexpected records target");
  const db = await mysql.createConnection({
    uri: url.toString(),
    connectTimeout: 5000,
    timezone: "Z",
  });
  try {
    await db.query("START TRANSACTION READ ONLY");
    return await work(db);
  } finally {
    try {
      await db.rollback();
    } finally {
      await db.end();
    }
  }
}

export async function checkSchema() {
  return read(async db => {
    const [rows] = await db.query<RowDataPacket[]>(`
      SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN
      ('users','clients','appointments','client_packages','invoices','schedule_guard','intake_form_templates','appointment_outbox','__synthetic_review_guard')`);
    const columns = new Set(rows.map(row => row.t + "." + row.c));
    if (columns.has("__synthetic_review_guard.marker"))
      throw Error("Wrong database");
    return {
      linkedVisits: [
        "users.openId",
        "users.clientId",
        "users.email",
        "clients.email",
        "appointments.clientId",
        "appointments.startTime",
        "appointments.serviceType",
        "appointments.status",
      ].every(x => columns.has(x)),
      migrationRequired: [
        "appointments.effectRevision",
        "invoices.invoiceDate",
        "client_packages.manualSaleId",
        "schedule_guard.id",
        "appointment_outbox.id",
        "intake_form_templates.recurrence",
      ].some(x => !columns.has(x)),
    };
  });
}

export async function readVisits(identity: SessionPayload, owner: boolean) {
  return read(async db => {
    const [markers] = await db.query<RowDataPacket[]>(
      "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='__synthetic_review_guard'"
    );
    if (markers.length) throw Error("Review database refused");
    if (owner) {
      // An explicit owner sees the schedule. Do not include contact or intake data.
      const [visits] = await db.query<RowDataPacket[]>(`
        SELECT a.startTime, a.serviceType, a.status, c.name AS client
        FROM appointments a JOIN clients c ON c.id=a.clientId
        WHERE a.startTime>=UTC_TIMESTAMP() AND a.status IN ('confirmed','scheduled')
        ORDER BY a.startTime, a.id LIMIT 50`);
      return { visits, owner: true };
    }
    // An email alone is never permission to read a record. Require both the
    // linked immutable Google ID and the current verified address on both rows.
    const [links] = await db.execute<RowDataPacket[]>(
      `
      SELECT c.id, u.openId, u.email AS login, c.email AS contact
      FROM users u JOIN clients c ON c.id=u.clientId WHERE u.openId=? LIMIT 2`,
      [identity.openId]
    );
    const link = links[0];
    if (
      links.length !== 1 ||
      link.openId !== identity.openId ||
      !identity.email ||
      [link.login, link.contact].some(
        x => x?.trim().toLowerCase() !== identity.email
      )
    )
      return { owner: false, linked: false };
    const [visits] = await db.execute<RowDataPacket[]>(
      `
      SELECT startTime, serviceType, status FROM appointments
      WHERE clientId=? AND startTime>=UTC_TIMESTAMP() AND status IN ('confirmed','scheduled')
      ORDER BY startTime,id`,
      [link.id]
    );
    const [past] = await db.execute<RowDataPacket[]>(
      `
      SELECT startTime, serviceType, status FROM appointments
      WHERE clientId=? AND startTime<UTC_TIMESTAMP() ORDER BY startTime DESC,id DESC LIMIT 20`,
      [link.id]
    );
    const [packages] = await db.execute<RowDataPacket[]>(
      `
      SELECT name, sessionsTotal, sessionsUsed FROM client_packages
      WHERE clientId=? AND status='active' AND (expiresAt IS NULL OR expiresAt>UTC_TIMESTAMP())
      AND sessionsUsed>=0 AND sessionsUsed<sessionsTotal ORDER BY id DESC`,
      [link.id]
    );
    const [invoices] = await db.execute<RowDataPacket[]>(
      `
      SELECT invoiceNumber,total,status FROM invoices WHERE clientId=? AND status IN ('sent','overdue','paid')
      ORDER BY id DESC LIMIT 20`,
      [link.id]
    );
    return { owner: false, linked: true, visits, past, packages, invoices };
  });
}
