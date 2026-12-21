// Disposable MySQL controls for test-studio-release.mjs. No hosted connection
// or release code. The unknown row and the two field positions are illustrative.
import assert from "node:assert/strict";
import { at, migrations, sha, shape } from "../dashboard/schema-check.mjs";

export const versions = migrations.map(m => [m.folderMillis, m.hash]);
export const history = [
  versions[0],
  [versions[0][0] + 1, sha("synthetic unknown migration")],
  ...versions.slice(1, 15),
];
export const indices = [0, -1, ...Array.from({ length: 14 }, (_, i) => i + 1)];

export async function snapshot(db, tables) {
  const values = {};
  for (const t of Object.keys(tables))
    values[t] = (
      await db.query(
        "SELECT * FROM " +
          db.escapeId(t) +
          (t === "appointments" ? " ORDER BY id" : " ORDER BY 1")
      )
    )[0];
  return values;
}

export function preserved(before, after) {
  for (const [table, old] of Object.entries(before)) {
    assert.equal(after[table].length, old.length, table);
    for (const [i, record] of old.entries()) {
      for (const [field, value] of Object.entries(record))
        assert.deepEqual(after[table][i][field], value, table + "." + field);
    }
  }
}

async function baseRecords(db) {
  await db.query(`INSERT INTO business_settings (businessName,agentMode,googleCalendarId)
    VALUES ('Synthetic','handoff_all','synthetic@example.test')`);
  await db.query(`INSERT INTO clients (name,email,smsOptOutAt)
    VALUES ('First','first@example.test',NOW()),('Second','second@example.test',NULL)`);
  await db.query(`INSERT INTO users (openId,clientId,email,role) VALUES
    ('google_first',1,'first@example.test','admin'),
    ('google_second',2,'second@example.test','user'),
    ('google_owner',NULL,'owner@example.test','user')`);
  await db.query(`INSERT INTO appointments
    (clientId,serviceType,startTime,endTime,status,googleEventId,depositAmountCents,depositStatus) VALUES
    (1,'One',NOW()+INTERVAL 1 DAY,NOW()+INTERVAL 25 HOUR,'scheduled',NULL,NULL,'none'),
    (1,'Two',NOW()+INTERVAL 2 DAY,NOW()+INTERVAL 49 HOUR,'confirmed','fixture-event',2000,'paid'),
    (1,'Three',NOW()-INTERVAL 2 DAY,NOW()-INTERVAL 47 HOUR,'completed',NULL,NULL,'none'),
    (1,'Four',NOW()+INTERVAL 3 DAY,NOW()+INTERVAL 73 HOUR,'cancelled',NULL,2000,'refunded'),
    (2,'Five',NOW()+INTERVAL 4 DAY,NOW()+INTERVAL 97 HOUR,'confirmed',NULL,NULL,'none')`);
  await db.query(`INSERT INTO campaigns (name,body,status,scheduledAt)
    VALUES ('Synthetic','Hold','scheduled',NOW()-INTERVAL 1 DAY)`);
  await db.query(`INSERT INTO invoices (clientId,appointmentId,invoiceNumber,lineItems,subtotal,total,status)
    VALUES (1,2,'A',JSON_ARRAY(),100,100,'paid'), (2,5,'B',JSON_ARRAY(),75,75,'sent')`);
  await db.query(
    "INSERT INTO client_notes (clientId,note) VALUES (1,'Synthetic private note')"
  );
  await db.query(
    "INSERT INTO intake_form_templates (name,category,fields) VALUES ('Synthetic','waiver',JSON_ARRAY())"
  );
  await db.query(
    "INSERT INTO intake_submissions (clientId,templateId,responses,signedAt) VALUES (1,1,JSON_OBJECT(),NOW())"
  );
  await db.query(
    "INSERT INTO waitlist_entries (clientId,name,serviceName,durationMinutes) VALUES (2,'Second','One',60)"
  );
}

// A separate known-good database starts at 0014 with rows. Only this control
// executes 0015–0017. The pinned manifest binds the exact SQL, including defaults.
export async function reference(db, apply, manifest) {
  const statements = migrations
    .slice(15, 18)
    .map(m => m.sql.map(s => s.replace(/^--.*$/gm, "").trim()));
  assert.deepEqual(
    statements.map(s => s.length),
    [5, 5, 7]
  );
  for (const s of statements.flat())
    assert.match(
      s,
      /^(?:CREATE (?:TABLE|INDEX)|ALTER TABLE `\w+` ADD )[^;]*;$/s
    );
  await apply(15);
  await baseRecords(db);
  const before = await snapshot(db, await shape(db));
  delete before.__drizzle_migrations;
  await apply(18);
  const current = await shape(db);
  assert.deepEqual(current, at(manifest, 18));
  const after = await snapshot(db, current);
  preserved(before, after);
  for (const table of Object.keys(after))
    if (!before[table] && table !== "__drizzle_migrations")
      assert.deepEqual(after[table], [], table);
  assert(
    after.appointments.every(
      a => a.clientPackageId === null && a.homework === null
    )
  );
  assert.equal(after.business_settings[0].addOns, null);
  assert.equal(after.business_settings[0].paymentMode, "zelle");
  assert.equal(after.campaigns[0].imageUrl, null);
  console.log(
    "PASS populated 0014 control, 17 additive statements through 0017, old fields, empty new tables and implicit defaults"
  );
}

export async function historyRecords(db) {
  await baseRecords(db);
  await db.query(
    "INSERT INTO packages (name,priceCents,sessionsTotal) VALUES ('Six',50000,6)"
  );
  await db.query(`INSERT INTO client_packages (clientId,packageId,name,sessionsTotal,sessionsUsed,amountCents) VALUES
    (1,1,'Six',6,2,50000),(2,1,'Six',6,5,50000)`);
  await db.query(
    "INSERT INTO service_packages (name,price,sessionCount,applicableServices) VALUES ('Old',200,3,JSON_ARRAY())"
  );
  await db.query(`INSERT INTO client_packages_legacy (clientId,packageId,packageName,applicableServices,sessionsTotal,sessionsRemaining,pricePaid)
    VALUES (1,1,'Old',JSON_ARRAY(),3,2,200)`);
  await db.query(
    "UPDATE appointments SET clientPackageId=1,homework='Synthetic' WHERE id IN (1,3)"
  );
  await db.query(
    "UPDATE business_settings SET paymentMode='stripe',addOns=JSON_ARRAY('test')"
  );
  await db.query("UPDATE campaigns SET imageUrl='synthetic.png'");
  await db.query(
    "INSERT INTO time_blocks (startTime,endTime) VALUES (NOW(),NOW()+INTERVAL 1 HOUR)"
  );
  await db.query(
    "INSERT INTO media_uploads (mediaKey,mimeType,sizeBytes,dataBase64) VALUES ('fixture','text/plain',1,'YQ==')"
  );
  await db.query(
    "INSERT INTO blog_posts (slug,title,content) VALUES ('fixture','Synthetic','Test')"
  );
}

export function checkDefaults(before, after) {
  for (const table of Object.keys(after)) {
    if (before[table] || table === "__studio_additions") continue;
    if (table === "schedule_guard" || table === "outbox_guard")
      assert.deepEqual(after[table], [{ id: 1 }]);
    else if (table === "gmail_sync_state") {
      assert.equal(after[table].length, 1);
      assert.equal(after[table][0].id, 1);
      assert.equal(after[table][0].status, "inactive");
      assert.equal(after[table][0].mailbox, null);
    } else assert.deepEqual(after[table], [], table);
  }
  assert.equal(after.client_notes[0].sharedWithClient, 0);
  assert(
    after.clients.every(
      c => c.marketingSmsAt === null && c.marketingSmsPhone === null
    )
  );
  assert(
    after.appointments.every(
      a =>
        a.effectRevision === 0 &&
        a.packageSessionReturnedAt === null &&
        a.bookingRequestId === null
    )
  );
  assert(
    after.invoices.every(
      i => i.invoiceDate === null && i.clientPackageId === null
    )
  );
  assert.equal(after.intake_form_templates[0].role, "general");
  assert.equal(after.intake_form_templates[0].recurrence, "once");
  assert.equal(after.intake_submissions[0].appointmentId, null);
  assert.equal(after.waitlist_entries[0].selectionKey, null);
}

// Read-only review signals, never a proposal to fix ambiguous data by guessing.
// Exercise these against the disposable fixtures only. No contact values leave SQL.
export async function checkLinks(db) {
  const [[counts]] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM business_settings) AS settings,
      (SELECT COUNT(*) FROM users u LEFT JOIN clients c ON c.id=u.clientId
       WHERE u.clientId IS NOT NULL AND
       (c.id IS NULL OR u.email IS NULL OR c.email IS NULL OR
        LOWER(TRIM(u.email))<>LOWER(TRIM(c.email)))) AS identityReview,
      (SELECT COUNT(*) FROM appointments a LEFT JOIN clients c ON c.id=a.clientId
       LEFT JOIN client_packages p ON p.id=a.clientPackageId
       WHERE c.id IS NULL OR
       (a.clientPackageId IS NOT NULL AND (p.id IS NULL OR p.clientId<>a.clientId))) AS visitReview,
      (SELECT COUNT(*) FROM client_packages p LEFT JOIN clients c ON c.id=p.clientId
       WHERE c.id IS NULL OR p.sessionsUsed<0 OR p.sessionsUsed>p.sessionsTotal) AS creditReview,
      (SELECT COUNT(*) FROM client_packages_legacy p LEFT JOIN clients c ON c.id=p.clientId
       WHERE c.id IS NULL OR p.sessionsRemaining<0 OR p.sessionsRemaining>p.sessionsTotal) AS oldCreditReview`);
  assert.deepEqual(
    counts,
    {
      settings: 1,
      identityReview: 0,
      visitReview: 0,
      creditReview: 0,
      oldCreditReview: 0,
    },
    "review fixture links and credits"
  );
}
