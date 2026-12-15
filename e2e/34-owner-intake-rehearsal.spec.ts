/** Actual local HTTP routes + disposable MySQL; providers disabled. No customer/provider records. */
import {test,expect} from '@playwright/test';
import type {ResultSetHeader,RowDataPacket} from 'mysql2/promise';
import {db,mintMagicLink} from './helpers';
import {format} from 'date-fns';
import {businessDate} from '../shared/businessTime';

test('owner form retirement preserves customer requirement and missing-form recovery over real HTTP',async({page,browser})=>{
 const base=process.env.E2E_BASE_URL??'http://localhost:3003';expect(new URL(base).hostname).toBe('localhost');
 const database=new URL(process.env.DATABASE_URL!).pathname;expect(database).toMatch(/^\/yessenia_owner_rehearsal_/);
 const suffix=Date.now();const email=`owner.rehearsal.${suffix}@example.test`;
 const query=async(sql:string,args:any[]=[]) => (await db().query<RowDataPacket[]>(sql,args))[0];
 const insert=async(sql:string,args:any[]=[]) => (await db().execute<ResultSetHeader>(sql,args))[0].insertId;
 // This test owns a new disposable DB; existing synthetic starter templates stay inactive.
 await db().query('UPDATE intake_form_templates SET isActive=false');
 const full=await insert("INSERT INTO intake_form_templates (name,category,role,recurrence,fields) VALUES (?,'medical','full_intake','once',?)",[`Rehearsal full ${suffix}`,JSON.stringify([{id:'details',type:'text',label:'Current concerns',required:true}])]);
 const checkin=await insert("INSERT INTO intake_form_templates (name,category,role,recurrence,fields) VALUES (?,'medical','visit_checkin','per_appointment',?)",[`Rehearsal check-in ${suffix}`,JSON.stringify([{id:'newIssues',type:'radio',label:'New issues?',required:true,options:['yes','no']}])]);
 const waiver=await insert("INSERT INTO intake_form_templates (name,category,role,recurrence,fields) VALUES (?,'waiver','general','once','[]')",[`Rehearsal waiver ${suffix}`]);
 const client=await insert("INSERT INTO clients (name,email,channel) VALUES (? ,?,'email')",['Synthetic Rehearsal',email]);
 const appointment=await insert("INSERT INTO appointments (clientId,serviceType,startTime,endTime,status,depositStatus) VALUES (?,'Synthetic Rehearsal Visit',DATE_ADD(NOW(),INTERVAL 2 DAY),DATE_ADD(NOW(),INTERVAL 49 HOUR),'confirmed','paid')",[client]);
 await db().query("INSERT INTO intake_submissions (clientId,templateId,responses) VALUES (?,?,'{}'),(?,?,'{}')",[client,full,client,waiver]);
 const history=await query('SELECT * FROM intake_submissions WHERE clientId=?',[client]);
 const original=(await query('SELECT * FROM appointments WHERE id=?',[appointment]))[0];
 const inbox=await query('SELECT COUNT(*) n FROM messages');const notices=await query('SELECT COUNT(*) n FROM notification_log');
 const customer=await browser.newContext({baseURL:base,viewport:{width:390,height:900}});const cp=await customer.newPage();
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));cp.on('pageerror',e=>errors.push(e.message));
 for(const context of [page.context(),customer])await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
 try{
  await page.setViewportSize({width:820,height:1100});await page.goto('/api/dev-login');
  await cp.goto(await mintMagicLink(email));await cp.goto('/account');
  await cp.getByRole('button',{name:'Complete visit forms',exact:true}).click();
  await cp.getByRole('button').filter({hasText:`Rehearsal check-in ${suffix}`}).click();await cp.getByRole('button',{name:'yes',exact:true}).click();await cp.getByRole('button',{name:`Submit Rehearsal check-in ${suffix}`,exact:true}).click();
  await expect(cp.getByRole('button').filter({hasText:`Rehearsal full ${suffix}`})).toBeEnabled();const intakeURL=cp.url();
  const checkName=`Rehearsal check-in ${suffix}`,fullName=`Rehearsal full ${suffix}`;
  await page.goto('/forms');
  const purpose=page.getByRole('combobox',{name:`Form purpose for ${checkName}`});await purpose.selectOption('general');await page.getByRole('button',{name:'Save Changes',exact:true}).click();
  await expect(page.getByText(/A form with saved submissions cannot change/)).toBeVisible();
  expect((await query('SELECT role FROM intake_form_templates WHERE id=?',[checkin]))[0].role).toBe('visit_checkin');
  expect(errors,'a handled save rejection must not escape as an unhandled promise').toEqual([]);
  await page.reload();
  async function toggle(name:string){const card=page.locator('div.rounded-2xl').filter({has:page.getByRole('combobox',{name:`Form purpose for ${name}`})});await card.getByRole('switch').click();await page.getByRole('button',{name:'Save Changes',exact:true}).click();await expect(page.getByText('Forms saved',{exact:true})).toBeVisible();}
  await toggle(checkName);await page.reload();await toggle(fullName);
  await cp.goto('/account');await expect(cp.getByText(/Your saved check-in requires a full intake/)).toBeVisible();
  await cp.goto(intakeURL);await expect(cp.getByRole('alert').filter({hasText:'Your saved check-in requires a full intake'})).toBeVisible();await expect(cp.getByRole('heading',{name:'Forms for this link completed.'})).toHaveCount(0);
  await cp.getByRole('link',{name:'Contact the practice before this visit.'}).click();await expect(cp).toHaveURL(/\/contact$/);await expect(cp.getByRole('heading',{name:'Ask anything.'})).toBeVisible();
  await page.goto('/calendar');await page.getByRole('button',{name:format(businessDate(original.startTime),'yyyy-MM-dd'),exact:true}).click();
  const card=page.getByTestId(`owner-appointment-${appointment}`);await expect(card.getByText(/Owner review needed/)).toBeVisible();await expect(card.getByText('Payment recorded',{exact:true})).toBeVisible();
  await page.goto('/forms');await toggle(fullName);
  await cp.goto('/account');await cp.getByRole('button',{name:'Complete visit forms',exact:true}).click();await cp.getByRole('button').filter({hasText:fullName}).click();await cp.getByLabel('Current concerns').fill('Synthetic updated concern');await cp.getByRole('button',{name:`Submit ${fullName}`,exact:true}).click();await expect(cp.getByRole('heading',{name:'Forms for this link completed.'})).toBeVisible();
  await cp.goto('/account');await expect(cp.getByRole('button',{name:'Complete visit forms',exact:true})).toHaveCount(0);
  expect(await query('SELECT * FROM appointments WHERE id=?',[appointment])).toEqual([original]);
  expect(await query('SELECT * FROM intake_submissions WHERE clientId=? AND appointmentId IS NULL',[client])).toEqual(history);
  expect((await query('SELECT * FROM intake_submissions WHERE clientId=? AND appointmentId=? AND templateId=?',[client,appointment,full])).length).toBe(1);
  expect(await query('SELECT COUNT(*) n FROM messages')).toEqual(inbox);expect(await query('SELECT COUNT(*) n FROM notification_log')).toEqual(notices);expect(errors).toEqual([]);
 }finally{await customer.close();}
});
