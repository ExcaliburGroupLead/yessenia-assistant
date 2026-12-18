/** Synthetic read/write adapters only; actual Account, IntakePage and owner Forms UI. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const templates=[
 {id:1,name:'Synthetic full intake',category:'intake',role:'full_intake',recurrence:'once',fields:[{id:'details',type:'text',label:'Current concerns',required:true}],isActive:true,sortOrder:0},
 {id:2,name:'Synthetic check-in',category:'intake',role:'visit_checkin',recurrence:'per_appointment',fields:[{id:'newIssues',type:'radio',label:'New issues?',required:true,options:['no','yes']}],isActive:true,sortOrder:1},
 {id:3,name:'Synthetic waiver',category:'waiver',role:'general',recurrence:'once',fields:[],isActive:true,sortOrder:2},
];
async function fixture(page:Page,initialFull=true,owner=false){
 const writes:Array<{name:string;input:any}>=[];const submitted=new Map<number,Map<number,any>>();let selected=101;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic only'});
  const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');const payload=route.request().method()==='POST'?route.request().postDataJSON():JSON.parse(url.searchParams.get('input')??'{}');
  const results=names.map((name,index)=>{
   const encoded=url.searchParams.has('batch')?payload[index]:payload;const input=encoded?.json!==undefined?superjson.deserialize<any>(encoded):undefined;
   if(route.request().method()==='POST'){expect(['account.getIntakeLink','intakePublic.submit','intake.updateTemplate']).toContain(name);writes.push({name,input});}
   let data:any;
   const complete=(id:number)=>id===3||submitted.get(selected)?.has(id)||(id===1&&initialFull&&submitted.get(selected)?.get(2)?.newIssues!=='yes');
   switch(name){
    case 'auth.me':data={id:990032,name:'Synthetic person',role:owner?'admin':'user',email:'fixture@example.test'};break;
    case 'account.me':data={client:{id:990032,name:'Synthetic person',smsConsent:false}};break;
    case 'account.appointments':data={upcoming:[],past:[],annualSummary:{year:2027,completedVisits:0,scheduledMinutes:0}};break;
    case 'account.packages':data={packages:[],membership:null};break;
    case 'account.intakeForms':data=[{templateId:3,name:templates[2].name,category:'waiver',recurrence:'once',appointmentId:null,completed:true},...[101,102].map((id,i)=>({templateId:2,name:templates[1].name,category:'intake',recurrence:'per_appointment',appointmentId:id,appointmentStartTime:new Date(`2027-01-0${4+i}T16:00:00Z`),completed:submitted.get(id)?.has(2)??false}))];break;
    case 'account.getIntakeLink':selected=input.appointmentId;data={path:`/intake/synthetic-${selected}`};break;
    case 'intakePublic.load':data={clientName:'Synthetic person',clientId:990032,appointmentId:selected,templates,completionStatus:templates.map(t=>({templateId:t.id,completed:complete(t.id)}))};break;
    case 'intakePublic.submit':{const rows=submitted.get(selected)??new Map();rows.set(input.templateId,input.responses);submitted.set(selected,rows);data={success:true,allCompleted:templates.every(t=>complete(t.id))};break;}
    case 'intake.templates':data=templates;break;
    case 'intake.formStats':case 'messages.inbox':case 'account.waitlist':case 'account.orders':data=[];break;
    case 'intake.updateTemplate':data={success:true};break;
    case 'account.balance':case 'account.referralInfo':data=null;break;
    default:throw Error(`Unexpected API ${name}`);
   }return {result:{data:superjson.serialize(data)}};
  });await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
 });return {writes,submitted};
}
for(const width of [820,1440])test(`scoped returning check-in yes/no at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1100});const f=await fixture(page);await page.goto('/account');
 const forms=page.getByRole('region',{name:'Forms and waivers'});await expect(forms.getByRole('button',{name:'Complete visit forms'})).toHaveCount(2);
 await forms.getByRole('button',{name:'Complete visit forms'}).first().click();await expect(page).toHaveURL(/synthetic-101$/);
 await page.getByRole('button').filter({hasText:'Synthetic check-in'}).click();await page.getByRole('button',{name:'yes',exact:true}).click();await page.getByRole('button',{name:'Submit Synthetic check-in',exact:true}).click();
 await expect(page.getByRole('button').filter({hasText:'Synthetic full intake'})).toBeEnabled();
 await page.getByRole('button').filter({hasText:'Synthetic full intake'}).click();await page.getByLabel('Current concerns').fill('Synthetic changed concern');await page.getByRole('button',{name:'Submit Synthetic full intake',exact:true}).click();await expect(page.getByRole('heading',{name:'Forms for this link completed.'})).toBeVisible();
 await page.goto('/account');await expect(forms.getByRole('button',{name:'Complete visit forms'})).toHaveCount(1);await forms.getByRole('button',{name:'Complete visit forms'}).click();await expect(page).toHaveURL(/synthetic-102$/);
 await expect(page.getByRole('button').filter({hasText:'Synthetic full intake'})).toBeDisabled();await page.getByRole('button').filter({hasText:'Synthetic check-in'}).click();await page.getByRole('button',{name:'no',exact:true}).click();await page.getByRole('button',{name:'Submit Synthetic check-in',exact:true}).click();await expect(page.getByRole('heading',{name:'Forms for this link completed.'})).toBeVisible();
 expect(f.writes.filter(w=>w.name==='account.getIntakeLink').map(w=>w.input)).toEqual([{appointmentId:101},{appointmentId:102}]);expect(f.submitted.get(101)?.has(1)).toBe(true);expect(f.submitted.get(102)?.has(1)).toBe(false);expect(f.writes.some(w=>w.input?.templateId===3)).toBe(false);
});
test('initial full intake remains pending after a no check-in',async({page})=>{
 await fixture(page,false);await page.goto('/account');await page.getByRole('button',{name:'Complete visit forms'}).first().click();await page.getByRole('button').filter({hasText:'Synthetic check-in'}).click();await page.getByRole('button',{name:'no',exact:true}).click();await page.getByRole('button',{name:'Submit Synthetic check-in',exact:true}).click();await expect(page.getByRole('button').filter({hasText:'Synthetic full intake'})).toBeEnabled();await expect(page.getByRole('heading',{name:'Forms for this link completed.'})).toHaveCount(0);
});
test('owner purpose editor submits explicit recurrence and required check-in question',async({page})=>{
 const f=await fixture(page,true,true);await page.goto('/forms');await page.getByLabel('Form purpose for Synthetic full intake').selectOption('visit_checkin');await expect(page.getByLabel('Completion frequency for Synthetic full intake')).toHaveValue('per_appointment');await page.getByRole('button',{name:'Save Changes',exact:true}).click();await expect.poll(()=>f.writes.length).toBeGreaterThan(0);const saved=f.writes.find(w=>w.name==='intake.updateTemplate'&&w.input.id===1)?.input;expect(saved.role).toBe('visit_checkin');expect(saved.recurrence).toBe('per_appointment');expect(saved.fields).toEqual(expect.arrayContaining([expect.objectContaining({id:'newIssues',required:true,options:['no','yes']})]));
});
