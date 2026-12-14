/** Synthetic, localhost-only MySQL transaction tests; leaves its new DB for inspection. */
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
const target = new URL(process.env.TRANSACTION_TEST_DATABASE_URL ?? "mysql://root@127.0.0.1:3307/mysql");
assert(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Local database required");
assert.notEqual(process.env.NODE_ENV, "production");
const connection = await mysql.createConnection(target.toString());
const name = `yessenia_intake_${Date.now()}`;
await connection.query(`CREATE DATABASE \`${name}\``);
await connection.changeUser({ database: name });
await migrate(drizzle(connection), { migrationsFolder: "./drizzle" });
target.pathname = `/${name}`;
process.env.DATABASE_URL = target.toString();
delete process.env.STRIPE_SECRET_KEY;
const { submitIntakeAtomically, intakeRequestHash } = await import("../server/intakeSubmission");
const { getDb } = await import("../server/db");
const fields = [{ id: "consent", type: "checkbox", required: true, label: "Consent" },
  { id: "signature", type: "signature", required: true, label: "Signature" }];
const answers = { consent: true, signature: "Synthetic QA" };
const submit = (token: string, templateId = 1, responses: Record<string, unknown> = answers) =>
  submitIntakeAtomically({ token, templateId, responses });
async function rows(sql: string, values: unknown[] = []) {
  return (await connection.query<mysql.RowDataPacket[]>(sql, values))[0];
}
async function fixture(label: string, withAppointment = false) {
  const [client] = await connection.execute<mysql.ResultSetHeader>("INSERT INTO clients (name,email) VALUES (?,?)", ["Synthetic QA", `${label}@example.com`]);
  let appointmentId: number | null = null;
  if (withAppointment) {
    const [appointment] = await connection.execute<mysql.ResultSetHeader>("INSERT INTO appointments (clientId,serviceType,startTime,endTime) VALUES (?, 'QA', DATE_ADD(NOW(), INTERVAL 3 DAY), DATE_ADD(NOW(), INTERVAL 73 HOUR))", [client.insertId]);
    appointmentId = appointment.insertId;
  }
  await connection.execute("INSERT INTO intake_tokens (token,clientId,appointmentId,expiresAt) VALUES (?,?,?,DATE_ADD(NOW(),INTERVAL 1 DAY))", [label,client.insertId,appointmentId]);
  return { clientId: client.insertId, appointmentId, token: label };
}
try {
  await connection.execute("INSERT INTO business_settings (paymentMode,requireIntakeSigned) VALUES ('zelle',true)");
  for (const title of ["QA consent", "QA medical"]) {
    await connection.execute("INSERT INTO intake_form_templates (name,category,fields) VALUES (?, 'waiver', ?)", [title,JSON.stringify(fields)]);
  }
  const one = await fixture("retry", true);
  await assert.rejects(submit(one.token, 1, {}), /required/);
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submissions"))[0].n, 0);
  assert.equal((await rows("SELECT status FROM appointments WHERE id=?", [one.appointmentId]))[0].status, "scheduled");
  const concurrent = await Promise.all(Array.from({ length: 8 }, () => submit(one.token)));
  assert(concurrent.every(result => result.success && !result.allCompleted));
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submissions WHERE clientId=?", [one.clientId]))[0].n, 1);
  await assert.rejects(submit(one.token, 1, { ...answers, signature: "Changed" }), /different answers/);
  // Simulate response loss: discard the accepted response, resend identical JSON
  // with a different key order. There must still be one submission and receipt.
  await submit(one.token, 1, { signature: answers.signature, consent: true });
  assert.equal(intakeRequestHash(answers), intakeRequestHash({ signature: answers.signature, consent: true }));
  const last = await Promise.all(Array.from({ length: 8 }, () => submit(one.token, 2)));
  assert(last.every(result => result.allCompleted));
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submissions WHERE clientId=?", [one.clientId]))[0].n, 2);
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submission_receipts"))[0].n, 2);
  assert.equal((await rows("SELECT status FROM appointments WHERE id=?", [one.appointmentId]))[0].status, "confirmed");
  assert((await rows("SELECT usedAt FROM intake_tokens WHERE token=?", [one.token]))[0].usedAt);
  assert((await submit(one.token)).allCompleted, "Earlier-form replay after final token consumption succeeds");
  await assert.rejects(submit(one.token, 2, {}), /already been used/);
  console.log("PASS invalid answers rejected; 8 concurrent clicks and lost-response retries save once; final form confirms atomically");
  assert.equal((await rows("SELECT effectRevision FROM appointments WHERE id=?", [one.appointmentId]))[0].effectRevision, 0);
  const confirmationEffects = await rows("SELECT * FROM appointment_outbox WHERE appointmentId=?", [one.appointmentId]);
  assert.equal(confirmationEffects.length, 1);
  assert.equal(confirmationEffects[0].kind, "confirmation_observation");
  assert.equal(confirmationEffects[0].revision, 0);
  assert.equal(confirmationEffects[0].executionMode, "record_only");
  assert.equal(confirmationEffects[0].state, "held");
  await Promise.all(Array.from({ length: 8 }, () => submit(one.token, 2)));
  assert.deepEqual(await rows("SELECT * FROM appointment_outbox WHERE appointmentId=?", [one.appointmentId]), confirmationEffects);
  assert.equal((await rows("SELECT effectRevision FROM appointments WHERE id=?", [one.appointmentId]))[0].effectRevision, 0);
  console.log("PASS intake confirmation retains effect revision and records one held confirmation observation; replays create none");

  const parallel = await fixture("parallel");
  await Promise.all([submit(parallel.token), submit(parallel.token, 2)]);
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submissions WHERE clientId=?", [parallel.clientId]))[0].n, 2);
  assert((await rows("SELECT usedAt FROM intake_tokens WHERE token=?", [parallel.token]))[0].usedAt);
  console.log("PASS different forms submitted concurrently complete one token consistently");

  const bad = await fixture("rollback", true);
  // Appointment-scoped forms reject a mismatched appointment before storing answers.
  await connection.execute("UPDATE intake_tokens SET appointmentId=? WHERE token=?", [one.appointmentId,bad.token]);
  await assert.rejects(submit(bad.token), /does not match/);
  await assert.rejects(submit(bad.token, 2), /does not match/);
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submissions WHERE clientId=?", [bad.clientId]))[0].n, 0);
  assert.equal((await rows("SELECT COUNT(*) AS n FROM intake_submission_receipts r JOIN intake_tokens t ON t.id=r.tokenId WHERE t.token=?", [bad.token]))[0].n, 0);
  assert.equal((await rows("SELECT usedAt FROM intake_tokens WHERE token=?", [bad.token]))[0].usedAt, null);
  await connection.execute("UPDATE intake_tokens SET appointmentId=? WHERE token=?", [bad.appointmentId,bad.token]);
  await submit(bad.token);
  assert((await submit(bad.token, 2)).allCompleted);
  console.log("PASS mismatched appointment rejects before form/receipt writes; same requests succeed after repair");

  const legacy = await fixture("legacy");
  await connection.execute("INSERT INTO intake_submissions (clientId,templateId,responses) VALUES (?,1,'{}')", [legacy.clientId]);
  const before = await rows("SELECT * FROM intake_submissions WHERE clientId=?", [legacy.clientId]);
  await assert.rejects(submit(legacy.token, 2, {}), /required/);
  const after = await rows("SELECT * FROM intake_submissions WHERE clientId=?", [legacy.clientId]);
  assert.deepEqual(after, before, "Historical records must remain byte-for-byte unchanged");
  assert.equal((await rows("SELECT usedAt FROM intake_tokens WHERE token=?", [legacy.token]))[0].usedAt, null);
  // Existing historical completion semantics remain unchanged pending owner policy.
  assert((await submit(legacy.token, 2)).allCompleted);
  assert.deepEqual((await rows("SELECT * FROM intake_submissions WHERE id=?", [before[0].id]))[0], before[0]);
  console.log("PASS invalid new forms never add completion; historical submissions/treatment unchanged");

  const expired = await fixture("expired");
  await connection.execute("UPDATE intake_tokens SET expiresAt=DATE_SUB(NOW(), INTERVAL 1 DAY) WHERE token=?", [expired.token]);
  await assert.rejects(submit(expired.token), /expired/);
  await assert.rejects(submit("missing"), /Invalid form link/);
  const inactive = await fixture("inactive");
  await assert.rejects(submit(inactive.token, 999), /no longer available/);
  await connection.execute("UPDATE intake_form_templates SET isActive=false WHERE id=2");
  await assert.rejects(submit(inactive.token, 2), /no longer available/);
  console.log("PASS unknown/expired links and unknown/inactive templates fail without writes");
  console.log(`Synthetic database retained: ${name}`);
} finally {
  await connection.end();
  const db = await getDb();
  await (db as any)?.$client?.end();
}
