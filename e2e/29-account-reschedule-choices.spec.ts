/** Stateful upcoming-visit controls, synthetic API only; all external traffic blocked. */
import {test,expect,type Page,type Locator} from '@playwright/test';
import superjson from 'superjson';
const service='Synthetic Repeat Massage';
const starts=['2026-12-05T00:00:00.000Z','2026-12-07T21:00:00.000Z','2026-12-09T16:00:00.000Z'];
const labels=['Friday, December 4 · 6:00 PM','Monday, December 7 · 3:00 PM','Wednesday, December 9 · 10:00 AM'];
const regionLabel=(label:string)=>`Appointment: ${service} — ${label.replace(' ·', ', 2026 ·')}`;
const movedStart='2026-12-07T22:00:00.000Z',movedLabel='Thursday, December 10 · 4:00 PM';
type Slot={time:string;display:string};
const current={time:starts[1],display:'3:00 PM'},alternate={time:movedStart,display:'4:00 PM'};
async function fixture(page:Page,initial:Slot[]){
  const count=3;let slots=initial,failed=false,hold:Promise<void>|undefined,release=()=>{};
  await page.addInitScript(()=>{
    const NativeDate=Date,instant=NativeDate.parse('2026-12-01T16:00:00Z');
    const FixedDate=function(this:unknown,...args:unknown[]){if(!new.target)return new NativeDate(instant).toString();return Reflect.construct(NativeDate,args.length?args:[instant],new.target);};
    Object.setPrototypeOf(FixedDate,NativeDate);FixedDate.prototype=NativeDate.prototype;Object.defineProperty(FixedDate,'now',{value:()=>instant});window.Date=FixedDate as unknown as DateConstructor;
  });
  const rows=new Map(starts.slice(0,count).map((start,i)=>[990251+i,{id:990251+i,clientId:990250,serviceType:service,startTime:new Date(start),endTime:new Date(Date.parse(start)+3600000),durationMinutes:60,price:115,status:'confirmed',depositStatus:'none'}]));
  const writes:Array<{name:string;input:any}>=[],availability:any[]=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const payload=route.request().method()==='POST'?route.request().postDataJSON():JSON.parse(url.searchParams.get('input')??'{}');
    const results=[];for(const [index,name] of names.entries()){
      const encoded=url.searchParams.has('batch')?payload[index]:payload;
      const input=encoded?.json!==undefined?superjson.deserialize<any>(encoded):undefined;
      if(route.request().method()==='POST'){
        expect(['account.cancelAppointment','account.reschedule']).toContain(name);writes.push({name,input});
      }
      let data:unknown;
      switch(name){
        case 'auth.me':data={id:990250,name:'Synthetic Customer',email:'upcoming@example.test',role:'user'};break;
        case 'account.me':data={client:{id:990250,name:'Synthetic Customer',smsConsent:false}};break;
        case 'account.appointments':{
          const all=[...rows.values()].sort((a,b)=>a.startTime.getTime()-b.startTime.getTime());
          data={upcoming:all.filter(row=>row.status==='confirmed').reverse(),past:all.filter(row=>row.status==='cancelled'),annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}};break;
        }
        case 'account.cancelAppointment':rows.get(input.appointmentId)!.status='cancelled';data={success:true,refunded:false,withinFreeWindow:true,refundNeedsReview:false,refundError:null};break;
        case 'account.rescheduleAvailability':
          availability.push(input);if(hold)await hold;
          if(failed){results.push({error:{json:{message:'Synthetic availability failure',code:-32603,data:{code:'INTERNAL_SERVER_ERROR',httpStatus:500}}}});continue;}
          data={slots};break;
        case 'account.reschedule':{
          const old=rows.get(input.appointmentId)!;expect(old.startTime.toISOString()).toBe(input.expectedStartTime);
          rows.set(old.id,{...old,startTime:new Date(input.startTime),endTime:new Date(Date.parse(input.startTime)+3600000)});data={success:true};break;
        }
        case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
        case 'account.packages':data={packages:[],membership:null};break;
        case 'account.balance':case 'account.referralInfo':data=null;break;
        default:throw new Error(`Unmocked API ${name}`);
      }
      results.push({result:{data:superjson.serialize(data)}});
    }
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
  });
  return {rows,writes,availability,
    beginRefresh(){hold=new Promise<void>(resolve=>{release=resolve;});},
    finishRefresh(next:Slot[],error=false){slots=next;failed=error;release();hold=undefined;}
  };
}

async function focus(page:Page){await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});window.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});window.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));});}
async function openSecond(page:Page){
 await page.goto('/account');await page.getByRole('region',{name:regionLabel(labels[1]),exact:true}).getByRole('button',{name:'Reschedule',exact:true}).click();
 const dialog=page.getByRole('dialog');await expect(dialog).toContainText('Mon, December 7 at 3:00 PM');await dialog.getByLabel('New date').fill('2026-12-07');return dialog;
}
// Exercise the React handler as well as the native disabled control. No production hooks.
async function invokeGuard(button:Locator){await button.evaluate(node=>{
 const key=Object.keys(node).find(k=>k.startsWith('__reactProps$'));if(!key)throw new Error('React props not found');
 (node as any)[key].onClick();
});}
for(const narrow of [false,true])test.describe(narrow?'touch390 Tokyo':'desktop1440 UTC',()=>{
 test.use({viewport:{width:narrow?390:1440,height:900},hasTouch:narrow,timezoneId:narrow?'Asia/Tokyo':'UTC'});
 for(const [name,slots] of [ ['original only',[current]], ['equivalent offset',[{...current,time:'2026-12-07T15:00:00-06:00'}]], ['truly empty',[]] ] as [string,Slot[]][])test(name,async({page})=>{
  const f=await fixture(page,slots),d=await openSecond(page);
  await expect(d.getByText('No open times that day — try another date.',{exact:true})).toBeVisible();
  await expect(d.getByRole('button',{name:'3:00 PM',exact:true})).toHaveCount(0);await expect(d.getByRole('button',{name:'Confirm new time',exact:true})).toBeDisabled();expect(f.writes).toEqual([]);
 });
 for(const outcome of ['removed','failed','valid'] as const)test(`same-date ${outcome} refresh guards selection`,async({page})=>{
  const f=await fixture(page,[current,alternate]),d=await openSecond(page);
  await expect(d.getByRole('button',{name:'3:00 PM',exact:true})).toHaveCount(0);await d.getByRole('button',{name:'4:00 PM',exact:true}).click();
  const confirm=d.getByRole('button',{name:'Confirm new time',exact:true});await expect(confirm).toBeEnabled();
  const before=f.availability.length;f.beginRefresh();await focus(page);await expect.poll(()=>f.availability.length).toBeGreaterThan(before);
  await expect.soft(confirm).toBeDisabled();await invokeGuard(confirm);await page.waitForTimeout(150);expect(f.writes).toEqual([]);
  f.finishRefresh(outcome==='valid'?[current,alternate]:[current],outcome==='failed');
  if(outcome==='valid'){
   await expect(confirm).toBeEnabled();if(narrow)await confirm.tap();else await confirm.click();await expect(d).not.toBeVisible();
   expect(f.writes).toEqual([{name:'account.reschedule',input:{appointmentId:990252,startTime:movedStart,expectedStartTime:starts[1],requestId:expect.stringMatching(/^[a-f0-9-]{36}$/i)}}]);
   expect(f.rows.get(990251)!.startTime.toISOString()).toBe(starts[0]);expect(f.rows.get(990253)!.startTime.toISOString()).toBe(starts[2]);
  }else{
   if(outcome==='failed')await expect(d.getByRole('alert')).toContainText('Unable to verify availability',{timeout:15000});
   else await expect(d.getByText('No open times that day — try another date.',{exact:true})).toBeVisible();
   await expect(confirm).toBeDisabled();await invokeGuard(confirm);await page.waitForTimeout(150);expect(f.writes).toEqual([]);
  }
  expect(f.availability.every(i=>i.appointmentId===990252&&i.date==='2026-12-07')).toBe(true);
 });
});
