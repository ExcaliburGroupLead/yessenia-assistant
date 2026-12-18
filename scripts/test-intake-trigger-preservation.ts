/** Disposable synthetic DB only. Baseline mode records the pre-fix regression. */
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import mysql from 'mysql2/promise';
import {drizzle} from 'drizzle-orm/mysql2';
import {migrate} from 'drizzle-orm/mysql2/migrator';
import superjson from 'superjson';
import type {TrpcContext} from '../server/_core/context';
assert.notEqual(process.env.NODE_ENV,'production');
await import('../server/testEnv');
const baseline=process.env.TRIGGER_BASELINE==='1';
const conn=await mysql.createConnection('mysql://root@127.0.0.1:3307/mysql');
const name=`yessenia_trigger_${Date.now()}`;
await conn.query(`CREATE DATABASE \`${name}\``);await conn.changeUser({database:name});
process.env.DATABASE_URL=`mysql://root@127.0.0.1:3307/${name}`;
await migrate(drizzle(conn),{migrationsFolder:'./drizzle'});
const db=await import('../server/db');const {appRouter}=await import('../server/routers');
const {submitIntakeAtomically}=await import('../server/intakeSubmission');
const caller=(role:'admin'|'user')=>appRouter.createCaller({user:{id:1,clientId:1,openId:'synthetic-trigger',role},req:{headers:{}},res:{}} as TrpcContext);
const customer=caller('user'),owner=caller('admin');
const rows=async(sql:string)=>(await conn.query<mysql.RowDataPacket[]>(sql))[0];
const snapshot=async()=>({appointments:await rows('SELECT * FROM appointments'),submissions:await rows('SELECT * FROM intake_submissions')});
const projections:Record<string,unknown>={};
async function capture(label:string){projections[label]={forms:await customer.account.intakeForms(),readiness:await owner.appointments.readiness({appointmentIds:[1,2,3,4]}),appointments:await rows('SELECT * FROM appointments')};return projections[label] as any;}
try{
 await conn.query("INSERT INTO clients (name,email) VALUES ('Synthetic Trigger Client','trigger@example.test')");
 await conn.query(`INSERT INTO intake_form_templates (name,category,fields,role,recurrence) VALUES ('Full intake','medical','[]','full_intake','once'),('Waiver','waiver','[]','general','once'),('Check-in','medical','[{"id":"newIssues","type":"radio","required":true,"options":["yes","no"]}]','visit_checkin','per_appointment'),('Unrelated','preferences','[]','general','once')`);
 for(let i=1;i<=4;i++)await conn.query("INSERT INTO appointments (clientId,serviceType,startTime,endTime,status,depositStatus) VALUES (1,?,DATE_ADD(NOW(),INTERVAL ? DAY),DATE_ADD(DATE_ADD(NOW(),INTERVAL ? DAY),INTERVAL 1 HOUR),'confirmed','paid')",[`Synthetic Visit ${i}`,i,i]);
 await conn.query("INSERT INTO intake_submissions (clientId,templateId,responses) VALUES (1,1,'{}'),(1,2,'{}'),(1,4,'{}')");
 for(const [id,answer] of [[1,'yes'],[2,'no']] as const){const link=await customer.account.getIntakeLink({appointmentId:id});await submitIntakeAtomically({token:link.path.split('/').pop()!,templateId:3,responses:{newIssues:answer}});}
 // Unrelated general form with identically named data must not create a trigger.
 await conn.query(`INSERT INTO intake_submissions (clientId,templateId,appointmentId,responses) VALUES (1,4,3,'{"newIssues":"yes"}')`);
 const saved=await snapshot();const before=await capture('before');assert.equal(before.readiness[0].intakeComplete,false);
 await owner.intake.updateTemplate({id:3,isActive:false});
 const retired=await capture('retired');assert.equal(retired.readiness[0].intakeComplete,baseline);
 assert.equal(retired.forms.find((f:any)=>f.templateId===1&&f.appointmentId===1).completed,baseline);
 assert(retired.readiness.slice(1).every((r:any)=>r.intakeComplete),'no, unrelated yes, and no-answer controls');
 assert.deepEqual(await snapshot(),saved,'retirement and reads do not rewrite appointments/submissions');
 if(baseline){await owner.intake.updateTemplate({id:3,role:'general'});const changed=await capture('roleChanged');assert.equal(changed.readiness[0].intakeComplete,true);console.log('BASELINE reproduced: retirement and role change clear Calendar/Account pending full intake');}
 else {
  await assert.rejects(owner.intake.updateTemplate({id:3,role:'general'}),/cannot change/);
  await assert.rejects(owner.intake.deleteTemplate({id:3}),/cannot be deleted/);
  await assert.rejects(owner.intake.updateTemplate({id:4,role:'visit_checkin',recurrence:'per_appointment',fields:[{id:'newIssues',type:'radio',label:'New issues?',required:true,options:['yes','no']}]}),/cannot change/);
  const preserved=await capture('roleChanged');assert.equal(preserved.readiness[0].intakeComplete,false);
  assert.deepEqual(await snapshot(),saved);
  // Full form unavailable: explicit review even with no active check-in to carry a pending label.
  await owner.intake.updateTemplate({id:1,isActive:false});const missing=await capture('missing');
  assert.equal(missing.readiness[0].intakeComplete,false);assert.equal(missing.readiness[0].intakeReviewRequired,true);
  assert(missing.forms.some((f:any)=>f.appointmentId===1&&f.unavailable&&!f.completed));
  const link=await customer.account.getIntakeLink({appointmentId:1});assert.equal((await customer.intakePublic.load({token:link.path.split('/').pop()!})).intakeReviewRequired,true);
  await owner.intake.updateTemplate({id:1,isActive:true,role:'general'});
  assert.equal((await owner.appointments.readiness({appointmentIds:[1]}))[0].intakeReviewRequired,true,'repurposed full intake is unavailable too');
  assert((await customer.account.intakeForms()).some(f=>f.appointmentId===1&&f.unavailable));
  await owner.intake.updateTemplate({id:1,role:'full_intake'});
  // Another appointment's new full intake cannot clear Visit1's trigger.
  const other=await customer.account.getIntakeLink({appointmentId:4});await submitIntakeAtomically({token:other.path.split('/').pop()!,templateId:1,responses:{}});
  assert.equal((await owner.appointments.readiness({appointmentIds:[1]}))[0].intakeComplete,false);
  const correct=await customer.account.getIntakeLink({appointmentId:1});await submitIntakeAtomically({token:correct.path.split('/').pop()!,templateId:1,responses:{}});
  const done=await capture('completed');assert.equal(done.readiness[0].intakeComplete,true);assert(done.forms.find((f:any)=>f.templateId===1&&f.appointmentId===1).completed);
  assert.deepEqual(await rows('SELECT * FROM appointments'),saved.appointments);
  assert.deepEqual((await rows('SELECT * FROM intake_submissions')).filter(s=>s.id<=saved.submissions.at(-1)!.id),saved.submissions);
  assert.equal((await rows('SELECT * FROM notification_log')).length,0);
  console.log('PASS retirement, guarded purpose/delete/promotion, unavailable review, no/no-answer/unrelated/other-visit controls, correct-visit completion, unchanged historical answers/status/payment, zero provider notices');
 }
 if(process.env.TRIGGER_FIXTURE_PATH)writeFileSync(process.env.TRIGGER_FIXTURE_PATH,superjson.stringify(projections));
 console.log(`Synthetic database retained: ${name}`);
}finally{await(await db.getDb() as any)?.$client?.end();await conn.end();}
