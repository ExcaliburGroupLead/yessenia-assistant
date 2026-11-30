/** Synthetic queries only. Test-only maxItems:1 isolates package latency; this does not test real batch latency. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const loaded={packages:[{id:42,name:'Synthetic six visit package',status:'active',sessionsTotal:6,sessionsUsed:2,expiresAt:null}],membership:{name:'Synthetic membership',sessionsTotal:4,sessionsUsed:1}};
const errorText="We couldn't load your packages and membership. Previously shown credits are hidden until this lookup succeeds.";
async function fixture(page:Page,initial:'pending'|'error'|'active'|'empty'|'inactive'|'membership'){
 let mode=initial,release:()=>void=()=>{},calls=0,posts=0,transport=false;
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
  expect(route.request().method()).toBe('GET');
  const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');expect(names).toHaveLength(1);
  const name=names[0];let data:unknown;
  if(name==='account.packages'){
   calls++;if(mode==='pending')await held;
   if(mode==='error')return route.fulfill({contentType:'application/json',body:JSON.stringify([{error:{json:{message:'Synthetic package lookup failed',code:-32603,data:{code:'INTERNAL_SERVER_ERROR',httpStatus:500}}}}])});
   data=mode==='empty'?{packages:[],membership:null}:mode==='inactive'?{packages:[{...loaded.packages[0],status:'expired'}],membership:null}:mode==='membership'?{packages:[],membership:loaded.membership}:loaded;
  }else switch(name){
   case 'auth.me':data={id:990260,name:'Synthetic Customer',email:'packages@example.test',role:'user'};break;
   case 'account.me':data={client:{id:990260,name:'Synthetic Customer',smsConsent:false}};break;
   case 'account.appointments':data={upcoming:[{id:990262,serviceType:'Synthetic existing visit',startTime:new Date(Date.now()+172800000),endTime:new Date(Date.now()+176400000),durationMinutes:60,status:'confirmed',depositStatus:'none',price:115}],past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}};break;
   case 'account.balance':data={total:25,invoiceId:990261,invoiceNumber:'SYN-26',description:'Synthetic invoice',daysOut:1};break;
   case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
   case 'account.referralInfo':data=null;break;
   default:throw new Error(`Unmocked API ${name}`);
  }
  await route.fulfill({contentType:'application/json',body:JSON.stringify([{result:{data:superjson.serialize(data)}}])});
 });
 await page.goto('/account');await expect(page.getByRole('heading',{name:'Synthetic existing visit',exact:true})).toBeVisible();expect(transport).toBe(true);
 return {setMode(next:typeof mode){mode=next;release();},get calls(){return calls;},get posts(){return posts;}};
}
async function noEntitlements(page:Page){
 await expect(page.getByRole('link',{name:'Browse Packages',exact:true})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Use a Session',exact:true})).toHaveCount(0);
 await expect(page.getByText('Synthetic membership',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Synthetic six visit package',{exact:true})).toHaveCount(0);
}
async function active(page:Page){
 await expect(page.getByText('2 of 6 used · 4 remaining',{exact:true})).toBeVisible();
 await expect(page.getByText('3 session credits available',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Use a Session',exact:true})).toHaveAttribute('href','/book?pkg=42');
 await expect(page.getByRole('link',{name:'Browse Packages',exact:true})).toHaveCount(0);
}
for(const touch of [false,true])test.describe(touch?'touch390':'desktop1440',()=>{
 test.use({viewport:{width:touch?390:1440,height:900},hasTouch:touch});
 test('pending lookup hides purchase prompts while independent account data succeeds',async({page})=>{
  const f=await fixture(page,'pending');await expect(page.getByText('$25.00',{exact:true})).toBeVisible();
  await expect.soft(page.getByRole('link',{name:'Browse Packages',exact:true})).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'Loading packages and membership…'})).toBeVisible();
  await noEntitlements(page);f.setMode('error');
  await expect(page.getByRole('alert').filter({hasText:errorText})).toBeVisible({timeout:15000});await noEntitlements(page);await expect(page.getByRole('heading',{name:'Synthetic existing visit',exact:true})).toBeVisible();await expect(page.getByText('$25.00',{exact:true})).toBeVisible();
  await page.screenshot({path:test.info().outputPath('package-error.png'),fullPage:true});
  f.setMode('active');const retry=page.getByRole('button',{name:'Retry packages and membership',exact:true});if(touch)await retry.tap();else await retry.click();
  await active(page);expect(f.posts).toBe(0);await expect(page.getByRole('heading',{name:'Synthetic existing visit',exact:true})).toBeVisible();await expect(page.getByText('$25.00',{exact:true})).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:test.info().outputPath('package-restored.png'),fullPage:true});
 });
 test('failed refresh hides cached entitlements until successful explicit retry',async({page})=>{
  const f=await fixture(page,'active');await active(page);f.setMode('error');const before=f.calls;
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});window.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});window.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));});
  await expect.poll(()=>f.calls).toBeGreaterThan(before);
  await expect(page.getByRole('alert').filter({hasText:errorText})).toBeVisible({timeout:15000});await noEntitlements(page);
  f.setMode('active');await page.getByRole('button',{name:'Retry packages and membership',exact:true}).click();await active(page);expect(f.posts).toBe(0);
 });
 for(const mode of ['inactive','membership'] as const)test(`${mode} account is not a verified empty purchase opportunity`,async({page})=>{
  const f=await fixture(page,mode);await expect(page.getByRole('region',{name:'Packages and membership',exact:true})).toBeVisible();await expect(page.getByText('No package is currently available to use.',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Browse Packages',exact:true})).toHaveCount(0);await expect(page.getByRole('link',{name:'Use a Session',exact:true})).toHaveCount(0);
  if(mode==='membership')await expect(page.getByText('3 session credits available',{exact:true})).toBeVisible();expect(f.posts).toBe(0);
 });
 test('verified empty lookup alone offers package browsing',async({page})=>{
  const f=await fixture(page,'empty');await expect(page.getByRole('link',{name:'Browse Packages',exact:true})).toHaveAttribute('href','/packages');
  await expect(page.getByRole('link',{name:'Use a Session',exact:true})).toHaveCount(0);expect(f.posts).toBe(0);
 });
});
