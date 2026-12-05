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
type StorageMode='normal'|'read'|'quota'|'cleanup';
async function fixture(page:Page,mode:StorageMode,loss:'none'|'after'|'before'='none'){
 const initial=[current,alternate];let commits=0;const receipts=new Set<string>();
 await page.addInitScript(mode=>{
  (window as any).storageMode=mode;
  const get=Storage.prototype.getItem,set=Storage.prototype.setItem,remove=Storage.prototype.removeItem;
  Storage.prototype.getItem=function(key){if(key.startsWith('reschedule:')&&(window as any).storageMode==='read')throw new DOMException('Denied','SecurityError');return get.call(this,key);};
  Storage.prototype.setItem=function(key,value){if(key.startsWith('reschedule:')&&(window as any).storageMode==='quota')throw new DOMException('Full','QuotaExceededError');return set.call(this,key,value);};
  Storage.prototype.removeItem=function(key){if(key.startsWith('reschedule:')&&(window as any).storageMode==='cleanup')throw new DOMException('Denied','SecurityError');return remove.call(this,key);};
 },mode==='cleanup'?'normal':mode);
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
          if(loss==='before'&&writes.length===1)return route.abort('failed');
          if(!receipts.has(input.requestId)){
           const old=rows.get(input.appointmentId)!;expect(old.startTime.toISOString()).toBe(input.expectedStartTime);
           rows.set(old.id,{...old,startTime:new Date(input.startTime),endTime:new Date(Date.parse(input.startTime)+3600000)});receipts.add(input.requestId);commits++;
          }
          if(loss==='after'&&writes.length===1)return route.abort('failed');
          if(mode==='cleanup')await page.evaluate(()=>{(window as any).storageMode='cleanup';});
          data={success:true};break;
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
  return {rows,writes,availability,get commits(){return commits;},
    beginRefresh(){hold=new Promise<void>(resolve=>{release=resolve;});},
    finishRefresh(next:Slot[],error=false){slots=next;failed=error;release();hold=undefined;}
  };
}


async function openSecond(page:Page){
 await page.goto('/account');await page.getByRole('region',{name:regionLabel(labels[1]),exact:true}).getByRole('button',{name:'Reschedule',exact:true}).click();
 const d=page.getByRole('dialog');await d.getByLabel('New date').fill('2026-12-07');await d.getByRole('button',{name:'4:00 PM',exact:true}).click();return d;
}
async function moved(page:Page){await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.getByText('Monday, December 7 · 4:00 PM',{exact:true})).toBeVisible();await expect(page.getByText(labels[1],{exact:true})).toHaveCount(0);}
for(const narrow of [false,true])test.describe(narrow?'touch390 Tokyo':'desktop1440 UTC',()=>{
 test.use({viewport:{width:narrow?390:1440,height:900},hasTouch:narrow,timezoneId:narrow?'Asia/Tokyo':'UTC'});
 for(const mode of ['read','quota','cleanup'] as const)test(`${mode} storage failure cannot block or hide successful move`,async({page})=>{
  const f=await fixture(page,mode),d=await openSecond(page);await d.getByRole('button',{name:'Confirm new time',exact:true}).click();
  await moved(page);await expect(page.getByText('Appointment moved — see you then!',{exact:true})).toBeVisible();expect(f.commits).toBe(1);expect(f.writes).toHaveLength(1);expect(f.writes[0].input.appointmentId).toBe(990252);
 });
 test('lost response with quota then recovered conflicting storage retains in-memory receipt',async({page})=>{
  const f=await fixture(page,'quota','after'),d=await openSecond(page);await d.getByRole('button',{name:'Confirm new time',exact:true}).click();await expect(page.locator('[data-sonner-toast]')).toBeVisible();
  expect(f.commits).toBe(1);const id=f.writes[0].input.requestId;
  await page.evaluate(({old,next})=>{(window as any).storageMode='normal';sessionStorage.setItem(`reschedule:990252:${old}:${next}`,'00000000-0000-4000-8000-000000000001');},{old:starts[1],next:movedStart});
  await d.getByRole('button',{name:'Confirm new time',exact:true}).click();await moved(page);expect(f.writes.map(w=>w.input.requestId)).toEqual([id,id]);expect(f.commits).toBe(1);
  expect(f.rows.get(990251)!.startTime.toISOString()).toBe(starts[0]);expect(f.rows.get(990253)!.startTime.toISOString()).toBe(starts[2]);
 });
 test('available storage replays receipt after reload when initial request did not commit',async({page})=>{
  const f=await fixture(page,'normal','before');let d=await openSecond(page);await d.getByRole('button',{name:'Confirm new time',exact:true}).click();await expect(page.locator('[data-sonner-toast]')).toBeVisible();const id=f.writes[0].input.requestId;
  await page.reload();d=await openSecond(page);await d.getByRole('button',{name:'Confirm new time',exact:true}).click();await moved(page);expect(f.writes.map(w=>w.input.requestId)).toEqual([id,id]);expect(f.commits).toBe(1);
 });
 test('unpersisted lost response reload uses refreshed appointment truth without retry',async({page})=>{
  const f=await fixture(page,'quota','after'),d=await openSecond(page);await d.getByRole('button',{name:'Confirm new time',exact:true}).click();await expect(page.locator('[data-sonner-toast]')).toBeVisible();await page.reload();await moved(page);expect(f.commits).toBe(1);expect(f.writes).toHaveLength(1);
 });
});
