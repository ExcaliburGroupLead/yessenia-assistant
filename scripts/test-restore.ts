/** Actual mysqldump/restore rehearsal using newly-created synthetic databases only. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
const target=new URL(process.env.RESTORE_TEST_DATABASE_URL??'mysql://root@127.0.0.1:3307/mysql');
assert(['localhost','127.0.0.1'].includes(target.hostname),'Restore rehearsal refuses remote databases');
assert.notEqual(process.env.NODE_ENV,'production');
assert.equal(target.username,'root');assert.equal(target.password,'','Rehearsal expects a disposable local passwordless test container');
const container=process.env.RESTORE_TEST_CONTAINER??'yessenia-pmo-mysql';
const ports=JSON.parse(execFileSync('docker',['inspect','--format','{{json .NetworkSettings.Ports}}',container],{encoding:'utf8'}));
assert(ports['3306/tcp']?.length > 0 && ports['3306/tcp'].every((p:{HostIp:string;HostPort:string})=>p.HostPort===(target.port||'3306')&&['127.0.0.1','::1'].includes(p.HostIp)),'Container must publish this database only to loopback');
const admin=await mysql.createConnection(target.toString());
const prefix=`yessenia_restore_${Date.now()}`;
const sourceName=`${prefix}_source`, restoredName=`${prefix}_restored`;
await admin.query(`CREATE DATABASE \`${sourceName}\``);
await admin.query(`CREATE DATABASE \`${restoredName}\``);
target.pathname=`/${sourceName}`;
const source=await mysql.createConnection(target.toString());
target.pathname=`/${restoredName}`;
const restored=await mysql.createConnection(target.toString());
async function snapshot(conn:mysql.Connection){
  const [tables]=await conn.query<mysql.RowDataPacket[]>('SHOW TABLES');
  const result:Record<string,string[]>={};
  for(const item of tables){const table=String(Object.values(item)[0]);assert(/^[a-zA-Z0-9_]+$/.test(table));const [rows]=await conn.query<mysql.RowDataPacket[]>(`SELECT * FROM \`${table}\``);result[table]=rows.map(r=>JSON.stringify(r)).sort();}
  return result;
}
try {
  await migrate(drizzle(source),{migrationsFolder:'./drizzle'});
  await source.query("INSERT INTO clients(name,email,phone) VALUES('Synthetic restore client','restore@example.com','+17135550100')");
  await source.query("INSERT INTO client_packages(clientId,packageId,name,sessionsTotal,sessionsUsed,amountCents) VALUES(1,1,'Synthetic preserved package',6,2,50000)");
  await source.query("INSERT INTO appointments(clientId,serviceType,startTime,endTime,status,clientPackageId) VALUES(1,'Synthetic restore visit','2030-11-04 16:00:00','2030-11-04 17:00:00','scheduled',1)");
  await source.query("INSERT INTO intake_tokens(token,clientId,appointmentId,expiresAt) VALUES('synthetic-restore-token',1,1,'2030-11-04 16:00:00')");
  await source.query("INSERT INTO appointment_outbox(appointmentId,revision,kind,payload) VALUES(1,0,'state_observation',JSON_OBJECT('synthetic',true))");
  await source.query("INSERT INTO gmail_sync_state(id) VALUES(1) ON DUPLICATE KEY UPDATE id=id");
  const before=await snapshot(source);
  assert.equal(Object.keys(await snapshot(restored)).length,0,'Restore target must be newly created and empty');
  const dump=execFileSync('docker',['exec',container,'mysqldump','-uroot','--single-transaction','--routines','--triggers','--events','--set-gtid-purged=OFF','--no-tablespaces',sourceName],{maxBuffer:32*1024*1024});
  const artifact=`/tmp/${prefix}.sql`;
  writeFileSync(artifact,dump,{mode:0o600,flag:'wx'});
  const checksum=createHash('sha256').update(dump).digest('hex');
  assert.equal(createHash('sha256').update(readFileSync(artifact)).digest('hex'),checksum);
  execFileSync('docker',['exec','-i',container,'mysql','-uroot',restoredName],{input:dump,maxBuffer:1024*1024});
  assert.deepEqual(await snapshot(restored),before,'Dump/restore must preserve every table including journal, balances, tokens and held intents');
  console.log(`PASS actual dump/restore: ${Object.keys(before).length} tables preserved; artifact SHA256 ${checksum}`);
  await migrate(drizzle(restored),{migrationsFolder:'./drizzle'});
  assert.deepEqual(await snapshot(restored),before,'Startup migration on restored DB must be a no-op');
  console.log('PASS restored database accepts current migrations without changing any data or journal');
  const [balances]=await restored.query<mysql.RowDataPacket[]>('SELECT sessionsTotal-sessionsUsed remaining FROM client_packages WHERE id=1');
  const [links]=await restored.query<mysql.RowDataPacket[]>('SELECT a.clientId,t.appointmentId FROM intake_tokens t JOIN appointments a ON a.id=t.appointmentId');
  assert.equal(balances[0].remaining,4);assert.equal(links[0].clientId,1);assert.equal(links[0].appointmentId,1);
  console.log('PASS restored package entitlement and customer/appointment/intake linkage intact');
  console.log(`Synthetic sources retained: ${sourceName}, ${restoredName}; private local artifact: ${artifact}`);
} finally {await source.end();await restored.end();await admin.end();}
