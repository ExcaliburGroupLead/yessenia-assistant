/** Stateful upcoming-visit controls, synthetic API only; all external traffic blocked. */
import {test,expect,type Page,type Locator} from '@playwright/test';
import superjson from 'superjson';
const service='Synthetic Repeat Massage';
const starts=['2026-12-05T00:00:00.000Z','2026-12-07T21:00:00.000Z','2026-12-09T16:00:00.000Z'];
const labels=['Friday, December 4 · 6:00 PM','Monday, December 7 · 3:00 PM','Wednesday, December 9 · 10:00 AM'];
const regionLabel=(label:string)=>`Appointment: ${service} — ${label.replace(' ·', ', 2026 ·')}`;
const movedStart='2026-12-10T22:00:00.000Z',movedLabel='Thursday, December 10 · 4:00 PM';
async function fixture(page:Page,count:number){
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
    const results=names.map((name,index)=>{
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
        case 'account.rescheduleAvailability':availability.push(input);data={slots:[{time:movedStart,display:'4:00 PM'}]};break;
        case 'account.reschedule':{
          const old=rows.get(input.appointmentId)!;expect(old.startTime.toISOString()).toBe(input.expectedStartTime);
          rows.set(old.id,{...old,startTime:new Date(input.startTime),endTime:new Date(Date.parse(input.startTime)+3600000)});data={success:true};break;
        }
        case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
        case 'account.packages':data={packages:[],membership:null};break;
        case 'account.balance':case 'account.referralInfo':data=null;break;
        default:throw new Error(`Unmocked API ${name}`);
      }
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
  });
  return {rows,writes,availability};
}
for(const narrow of [false,true])test.describe(narrow?'touch390 Tokyo':'desktop1440 UTC',()=>{
  test.use({viewport:{width:narrow?390:1440,height:narrow?844:1000},hasTouch:narrow,timezoneId:narrow?'Asia/Tokyo':'UTC'});
  async function activate(locator:Locator){if(narrow)await locator.tap();else await locator.click();}
  test('all three repeated-service visits expose correctly targeted actions and persist changes',async({page})=>{
    const f=await fixture(page,3);await page.goto('/account');
    await expect(page.getByText(labels[0],{exact:true})).toBeVisible();
    // These fail independently on baseline: only one cancel button and no third visit.
    await expect.soft(page.getByRole('button',{name:'Cancel Session',exact:true})).toHaveCount(3);
    await expect(page.getByText(labels[2],{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Reschedule',exact:true})).toHaveCount(3);
    const second=page.getByRole('region',{name:regionLabel(labels[1]),exact:true});
    const third=page.getByRole('region',{name:regionLabel(labels[2]),exact:true});
    await expect(second).toBeVisible();await expect(third).toBeVisible();
    expect(await page.getByRole('region',{name:/^Appointment:/}).evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')))).toEqual(labels.map(regionLabel));
    const initialShot=test.info().outputPath('three-upcoming.png');await page.screenshot({path:initialShot,fullPage:true});
    await activate(second.getByRole('button',{name:'Cancel Session',exact:true}));
    const cancel=page.getByRole('alertdialog');
    await expect(cancel).toContainText('Monday, December 7 at 3:00 PM');
    await activate(cancel.getByRole('button',{name:'Keep it',exact:true}));await expect(cancel).not.toBeVisible();
    await activate(third.getByRole('button',{name:'Reschedule',exact:true}));
    const move=page.getByRole('dialog');await expect(move).toContainText('Wed, December 9 at 10:00 AM');
    await move.getByLabel('New date').fill('2026-12-10');await activate(move.getByRole('button',{name:'4:00 PM',exact:true}));
    await activate(move.getByRole('button',{name:'Close',exact:true}));await expect(move).not.toBeVisible();expect(f.writes).toEqual([]);
    await activate(second.getByRole('button',{name:'Cancel Session',exact:true}));await activate(cancel.getByRole('button',{name:'Yes, cancel',exact:true}));
    await expect(cancel).not.toBeVisible();await expect(second).toHaveCount(0);
    expect(f.writes).toEqual([{name:'account.cancelAppointment',input:{appointmentId:990252}}]);
    await activate(third.getByRole('button',{name:'Reschedule',exact:true}));
    await move.getByLabel('New date').fill('2026-12-10');await activate(move.getByRole('button',{name:'4:00 PM',exact:true}));
    await activate(move.getByRole('button',{name:'Confirm new time',exact:true}));await expect(move).not.toBeVisible();
    const moved=page.getByRole('region',{name:regionLabel(movedLabel),exact:true});
    await expect(moved).toBeVisible();await expect(third).toHaveCount(0);
    expect(f.writes).toEqual([
      {name:'account.cancelAppointment',input:{appointmentId:990252}},
      {name:'account.reschedule',input:{appointmentId:990253,expectedStartTime:starts[2],startTime:movedStart,requestId:expect.stringMatching(/^[a-f0-9-]{36}$/i)}},
    ]);
    expect(f.availability.every(input=>input.appointmentId===990253&&input.date==='2026-12-10')).toBe(true);
    await page.reload();await expect(moved).toBeVisible();await expect(second).toHaveCount(0);await expect(third).toHaveCount(0);
    await expect(page.getByText(labels[0],{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Cancel Session',exact:true})).toHaveCount(2);
    await expect(page.getByRole('button',{name:'Reschedule',exact:true})).toHaveCount(2);
    expect(f.rows.get(990251)!.status).toBe('confirmed');expect(f.rows.get(990251)!.endTime.toISOString()).toBe('2026-12-05T01:00:00.000Z');
    expect(f.rows.size).toBe(3);expect(f.rows.get(990251)!.startTime.toISOString()).toBe(starts[0]);
    expect(f.rows.get(990252)!.status).toBe('cancelled');expect(f.rows.get(990253)!.startTime.toISOString()).toBe(movedStart);expect(f.writes).toHaveLength(2);
    await page.screenshot({path:test.info().outputPath('after-targeted-actions.png'),fullPage:true});
  });
  for(const count of [0,1,2])test(`${count} upcoming visit controls retain nearest-visit behavior`,async({page})=>{
    const f=await fixture(page,count);await page.goto('/account');
    if(count===0)await expect(page.getByText('No upcoming appointments.',{exact:true})).toBeVisible();
    else await expect(page.getByText(labels[0],{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Reschedule',exact:true})).toHaveCount(count);
    await expect(page.getByRole('button',{name:'Cancel Session',exact:true})).toHaveCount(count);
    for(let i=1;i<count;i++)await expect(page.getByRole('region',{name:regionLabel(labels[i]),exact:true})).toBeVisible();
    if(count>0)await expect(page.getByText('Next session',{exact:true})).toBeVisible();
    expect(f.writes).toEqual([]);
  });
});
