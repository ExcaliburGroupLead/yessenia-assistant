/** Fixed-time Account eligibility rendering; real batch transport, synthetic APIs, no writes/providers. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const now='2026-12-01T16:00:00.000Z';
function pkg(id:number,overrides:Record<string,unknown>={}){return {id,name:`Synthetic package ${id}`,status:'active',sessionsTotal:6,sessionsUsed:2,expiresAt:null,...overrides};}
const scenarios=[
 {name:'newer expired active row does not hide older eligible package',rows:[pkg(44,{expiresAt:new Date('2026-11-30T16:00:00Z')}),pkg(42)],selected:42},
 {name:'newest eligible package wins in mixed newest-first response',rows:[pkg(46,{sessionsUsed:6}),pkg(45,{status:'cancelled'}),pkg(44,{expiresAt:new Date(now)}),pkg(43),pkg(42)],selected:43},
 {name:'expired-only stored active package offers no redemption',rows:[pkg(42,{expiresAt:new Date('2026-11-30T16:00:00Z')})],selected:null},
 {name:'exact expiry instant offers no redemption',rows:[pkg(42,{expiresAt:new Date(now)})],selected:null},
 {name:'one millisecond before expiry remains eligible',rows:[pkg(42,{expiresAt:new Date(Date.parse(now)+1)})],selected:42},
 {name:'null expiry remains eligible',rows:[pkg(42)],selected:42},
 {name:'exhausted stored active package offers no redemption',rows:[pkg(42,{sessionsUsed:6})],selected:null},
 {name:'overused stored active package offers no redemption',rows:[pkg(42,{sessionsUsed:7})],selected:null},
 {name:'zero total package offers no redemption',rows:[pkg(42,{sessionsTotal:0,sessionsUsed:0})],selected:null},
];
async function fixture(page:Page,packages:ReturnType<typeof pkg>[]){
 await page.addInitScript(instant=>{
  const NativeDate=Date;
  const FixedDate=function(this:unknown,...args:unknown[]){if(!new.target)return new NativeDate(instant).toString();return Reflect.construct(NativeDate,args.length?args:[instant],new.target);};
  Object.setPrototypeOf(FixedDate,NativeDate);FixedDate.prototype=NativeDate.prototype;Object.defineProperty(FixedDate,'now',{value:()=>instant});window.Date=FixedDate as unknown as DateConstructor;
 },Date.parse(now));
 let posts=0;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin))return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();
  if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
  if(route.request().method()==='POST')posts++;expect(route.request().method()).toBe('GET');
  const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
  const results=names.map(name=>{let data:unknown;switch(name){
   case 'auth.me':data={id:990270,name:'Synthetic Customer',email:'eligibility@example.test',role:'user'};break;
   case 'account.me':data={client:{id:990270,name:'Synthetic Customer',smsConsent:false}};break;
   case 'account.appointments':data={upcoming:[],past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}};break;
   case 'account.packages':data={packages,membership:{name:'Synthetic unchanged membership',sessionsTotal:4,sessionsUsed:1}};break;
   case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
   case 'account.balance':case 'account.referralInfo':data=null;break;
   default:throw new Error(`Unmocked API ${name}`);
  }return {result:{data:superjson.serialize(data)}};});
  await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
 });
 await page.goto('/account');await expect(page.getByText('3 session credits available',{exact:true})).toBeVisible();
 return ()=>posts;
}
for(const touch of [false,true])test.describe(touch?'touch390 Tokyo':'desktop1440 UTC',()=>{
 test.use({viewport:{width:touch?390:1440,height:900},hasTouch:touch,timezoneId:touch?'Asia/Tokyo':'UTC'});
 for(const scenario of scenarios)test(scenario.name,async({page})=>{
  const posts=await fixture(page,scenario.rows);
  const use=page.getByRole('link',{name:'Use a Session',exact:true});
  if(scenario.selected===null){
   await expect.soft(use).toHaveCount(0);
   await expect(page.getByText('No package is currently available to use.',{exact:true})).toBeVisible();
  }else{
   await expect(use).toHaveCount(1);await expect(use).toHaveAttribute('href',`/book?pkg=${scenario.selected}`);
   await expect(page.getByRole('heading',{name:`Synthetic package ${scenario.selected}`,exact:true})).toBeVisible();
   const expectedIds=scenario.selected===43 ? [43,42] : [scenario.selected];
   await expect(page.getByText(/2 of 6 used · 4 remaining/)).toHaveCount(expectedIds.length);
   const links=page.locator('a[href^="/book?pkg="]');
   await expect(links).toHaveCount(expectedIds.length);
   for(const [index,id] of expectedIds.entries()){
    await expect(links.nth(index)).toHaveAttribute('href',`/book?pkg=${id}`);
    await expect(page.getByRole('heading',{name:`Synthetic package ${id}`,exact:true})).toBeVisible();
   }
  }
  await expect(page.getByRole('link',{name:'Browse Packages',exact:true})).toHaveCount(0);
  await expect(page.getByText('3 session credits available',{exact:true})).toBeVisible();expect(posts()).toBe(0);
  if(scenario.name.startsWith('newer expired'))await page.screenshot({path:test.info().outputPath('eligible-older-package.png'),fullPage:true});
 });
});
