/** Summary contract rendering only; all API responses synthetic, no backend/provider calls. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
function visit(id:number,status:string,start:string) {
  return {id,clientId:990018,serviceType:`Synthetic visit ${id}`,status,startTime:new Date(start),endTime:new Date(new Date(start).getTime()+3600000),durationMinutes:60,price:115,depositStatus:'none'};
}
const completed=Array.from({length:24},(_,i)=>visit(990100+i,'completed',`2026-06-${String(i+1).padStart(2,'0')}T18:00:00Z`));
const excluded=[visit(990201,'cancelled','2026-11-25T18:00:00Z'),visit(990202,'no_show','2026-11-24T18:00:00Z'),visit(990203,'confirmed','2026-11-23T18:00:00Z')];
const upcoming=visit(990204,'confirmed','2026-12-31T22:00:00Z');
async function fixture(page:Page, mode:'repeat'|'upcoming'|'fractional'|'missing'|'error') {
  await page.addInitScript(()=>{
    const NativeDate=Date,now=NativeDate.parse('2026-12-31T16:00:00Z');
    const FixedDate=function(this:unknown,...args:unknown[]){if(!new.target)return new NativeDate(now).toString();return Reflect.construct(NativeDate,args.length?args:[now],new.target);};
    Object.setPrototypeOf(FixedDate,NativeDate);FixedDate.prototype=NativeDate.prototype;
    Object.defineProperty(FixedDate,'now',{value:()=>now});window.Date=FixedDate as unknown as DateConstructor;
  });
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const result=names.map(name=>{
      let data:unknown;
      switch(name){
        case 'auth.me':data={id:990018,name:'Synthetic Customer',email:'annual@example.test',role:'user'};break;
        case 'account.me':data={client:{id:990018,name:'Synthetic Customer',email:'annual@example.test',smsConsent:false}};break;
        case 'account.appointments':
          if(mode==='error')return {error:{json:{message:'Synthetic annual summary unavailable',code:-32603,data:{code:'INTERNAL_SERVER_ERROR',httpStatus:500}}}};
          data={upcoming:[upcoming],past:mode==='repeat'?[...excluded,...completed.slice().reverse()].slice(0,20):[],...(mode==='missing'?{}:{annualSummary:{year:2026,completedVisits:mode==='repeat'?24:mode==='fractional'?1:0,scheduledMinutes:mode==='repeat'?1440:mode==='fractional'?90:0}})};break;
        case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
        case 'account.packages':data={packages:[],membership:null};break;
        case 'account.balance':case 'account.referralInfo':data=null;break;
        default:throw new Error(`Unmocked API ${name}`);
      }
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
  });
  await page.goto('/account');
  await expect(page.getByRole('heading',{name:'Welcome back, Synthetic.'})).toBeVisible();
}
test.use({timezoneId:'Asia/Tokyo'});
test('server full-year totals show24completed visits while history remains capped20',async({page})=>{
  await fixture(page,'repeat');
  await expect.soft(page.getByText('24 visits marked complete in 2026',{exact:true})).toBeVisible();
  await expect.soft(page.getByText('24 scheduled hours for those visits',{exact:true})).toBeVisible();
  await expect(page.getByText('20 shown',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Rebook',exact:true})).toHaveCount(20);
  await expect(page.getByText(/hrs on the table|sessions this year| regular$/)).toHaveCount(0);
});
test('upcoming-only account has zero completed visits and no earned-hour or favorite claim',async({page})=>{
  await fixture(page,'upcoming');
  await expect(page.getByText('0 visits marked complete in 2026',{exact:true})).toBeVisible();
  await expect(page.getByText(/scheduled hours for those visits|hrs on the table| regular$/)).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Reschedule',exact:true})).toBeVisible();
});
test('scheduled duration retains fractional hours without claiming measured attendance',async({page})=>{
  await fixture(page,'fractional');
  await expect(page.getByText('1 visit marked complete in 2026',{exact:true})).toBeVisible();
  await expect(page.getByText('1.5 scheduled hours for those visits',{exact:true})).toBeVisible();
  await expect(page.getByText(/hrs on the table| regular$/)).toHaveCount(0);
});
for(const mode of ['missing','error'] as const)test(`${mode} summary cannot masquerade as zero completed visits`,async({page})=>{
  await fixture(page,mode);
  await expect(page.getByText(/annual summary.*unavailable|couldn't load.*summary/i)).toBeVisible({timeout:15000});
  await expect(page.getByText(/visits marked complete|scheduled hours for those visits|sessions this year|hrs on the table/)).toHaveCount(0);
});
