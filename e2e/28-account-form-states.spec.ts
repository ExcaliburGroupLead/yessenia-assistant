/** Synthetic queries only. Test-only maxItems:1 isolates forms latency; this does not test real batch latency. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const oldLoaded={packages:[{id:42,name:'Synthetic six visit package',status:'active',sessionsTotal:6,sessionsUsed:2,expiresAt:null}],membership:{name:'Synthetic membership',sessionsTotal:4,sessionsUsed:1}};
const mixed=[{templateId:1,name:'Synthetic pending intake',category:'intake',completed:false},{templateId:2,name:'Synthetic completed waiver',category:'consent',completed:true}];
const errorText="We couldn't load your forms and waivers. Previously shown completion status is hidden until this lookup succeeds.";
async function fixture(page:Page,initial:'pending'|'error'|'mixed'|'empty'|'completed'){
 let mode=initial,release:()=>void=()=>{},calls=0,posts=0,transport=false,linkError=false;
 const held=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin))return route.abort();
  if(url.pathname==='/src/main.tsx'){
   const response=await route.fetch();const body=await response.text();
   expect(body).toContain('httpBatchLink({');transport=true;
   return route.fulfill({response,body:body.replace('httpBatchLink({','httpBatchLink({ maxItems: 1,')});
  }
  if(!url.pathname.startsWith('/api/'))return route.continue();
  if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
  if(route.request().method()==='POST')posts++;
  if(route.request().method() !== 'GET') expect(url.pathname).toContain('account.getIntakeLink');
  const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');expect(names).toHaveLength(1);
  const name=names[0];let data:unknown;
  if(name==='account.intakeForms'){
   calls++;if(mode==='pending')await held;
   if(mode==='error')return route.fulfill({contentType:'application/json',body:JSON.stringify([{error:{json:{message:'Synthetic forms lookup failed',code:-32603,data:{code:'INTERNAL_SERVER_ERROR',httpStatus:500}}}}])});
   data=mode==='empty'?[]:mode==='completed'?[mixed[1]]:mixed;
  }else switch(name){
   case 'auth.me':data={id:990260,name:'Synthetic Customer',email:'packages@example.test',role:'user'};break;
   case 'account.me':data={client:{id:990260,name:'Synthetic Customer',smsConsent:false}};break;
   case 'account.appointments':data={upcoming:[{id:990262,serviceType:'Synthetic existing visit',startTime:new Date(Date.now()+172800000),endTime:new Date(Date.now()+176400000),durationMinutes:60,status:'confirmed',depositStatus:'none',price:115}],past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}};break;
   case 'account.balance':data={total:25,invoiceId:990261,invoiceNumber:'SYN-26',description:'Synthetic invoice',daysOut:1};break;
   case 'account.packages':data=oldLoaded;break;
   case 'account.getIntakeLink':if(linkError)return route.fulfill({contentType:'application/json',body:JSON.stringify([{error:{json:{message:'Synthetic link failure',code:-32603,data:{code:'INTERNAL_SERVER_ERROR',httpStatus:500}}}}])});data={path:'/intake/synthetic-token'};break;
   case 'intakePublic.load':data={clientName:'Synthetic Customer',templates:mixed.map(f=>({id:f.templateId,name:f.name,category:f.category,fields:[]})),completionStatus:mixed.map(f=>({templateId:f.templateId,completed:f.completed}))};break;
   case 'account.waitlist':case 'account.orders':data=[];break;
   case 'account.referralInfo':data=null;break;
   default:throw new Error(`Unmocked API ${name}`);
  }
  await route.fulfill({contentType:'application/json',body:JSON.stringify([{result:{data:superjson.serialize(data)}}])});
 });
 await page.goto('/account');await expect(page.getByRole('heading',{name:'Synthetic existing visit',exact:true})).toBeVisible();expect(transport).toBe(true);
 return {setMode(next:typeof mode){mode=next;release();},setLinkError(){linkError=true;},get calls(){return calls;},get posts(){return posts;}};
}

const region=(page:Page)=>page.getByRole('region',{name:'Forms and waivers',exact:true});
async function loaded(page:Page){
 await expect(region(page).getByRole('heading',{name:mixed[0].name})).toBeVisible();
 await expect(region(page).getByRole('heading',{name:mixed[1].name})).toBeVisible();
 await expect(region(page).getByText('Completed',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'View Document',exact:true})).toHaveCount(0);
}
for(const touch of [false,true])test.describe(touch?'touch390':'desktop1440',()=>{
 test.use({viewport:{width:touch?390:1440,height:900},hasTouch:touch});
 test('pending and failure retain independent data; Retry restores mixed status without mutation',async({page})=>{
  const f=await fixture(page,'pending');await expect(page.getByText('$25.00',{exact:true})).toBeVisible();
  await expect(page.getByRole('status').filter({hasText:'Loading forms and waivers…'})).toBeVisible();
  f.setMode('error');await expect(page.getByRole('alert').filter({hasText:errorText})).toBeVisible({timeout:15000});
  await expect(page.getByRole('heading',{name:'Synthetic existing visit',exact:true})).toBeVisible();await expect(page.getByText('$25.00',{exact:true})).toBeVisible();
  f.setMode('mixed');const retry=page.getByRole('button',{name:'Retry forms and waivers',exact:true});if(touch)await retry.tap();else await retry.click();
  await loaded(page);expect(f.posts).toBe(0);
 });
 test('failed refresh suppresses cached pending and completed status',async({page})=>{
  const f=await fixture(page,'mixed');await loaded(page);f.setMode('error');
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});window.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});window.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));});
  await expect(page.getByRole('alert').filter({hasText:errorText})).toBeVisible({timeout:15000});
  await expect(region(page).getByText(mixed[0].name,{exact:true})).toHaveCount(0);await expect(region(page).getByText(mixed[1].name,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Open forms to sign',exact:true})).toHaveCount(0);
  f.setMode('mixed');await page.getByRole('button',{name:'Retry forms and waivers',exact:true}).click();await loaded(page);expect(f.posts).toBe(0);
 });
 test('pending action opens actual signing list; completed item is disabled there',async({page})=>{
  const f=await fixture(page,'mixed');await loaded(page);await page.getByRole('button',{name:'Open forms to sign',exact:true}).click();
  await expect(page).toHaveURL(/intake\/synthetic-token$/);await expect(page.getByRole('button').filter({hasText:mixed[1].name})).toBeDisabled();
  await expect(page.getByRole('button').filter({hasText:mixed[0].name})).toBeEnabled();expect(f.posts).toBe(1);
 });
 test('pending link failure retains existing feedback and Account',async({page})=>{
  const f=await fixture(page,'mixed');f.setLinkError();await loaded(page);await page.getByRole('button',{name:'Open forms to sign',exact:true}).click();
  await expect(page.getByText("Couldn't open your forms. Please try again.",{exact:true})).toBeVisible();await expect(page).toHaveURL(/account$/);expect(f.posts).toBe(1);
 });
 for(const mode of ['completed','empty'] as const)test(`${mode} lookup has no signing mutation/action`,async({page})=>{
  const f=await fixture(page,mode);
  if(mode==='empty')await expect(region(page).getByText('No forms or waivers are currently listed.')).toBeVisible();
  else{await expect(region(page).getByRole('heading',{name:mixed[1].name})).toBeVisible();await expect(region(page).getByText('Completed',{exact:true})).toBeVisible();}
  await expect(region(page).getByRole('button')).toHaveCount(0);expect(f.posts).toBe(0);
 });
});
