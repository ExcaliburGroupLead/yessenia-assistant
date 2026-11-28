/** Stateful API fixture exercises actual Account controls; no real database or providers. */
import {test,expect,type Page,type Locator} from '@playwright/test';
import superjson from 'superjson';
const appointmentId=990021,oldStart='2026-12-05T00:00:00.000Z',newStart='2026-12-07T21:00:00.000Z';
const oldLabel='Friday, December 4 · 6:00 PM',newLabel='Monday, December 7 · 3:00 PM';
function gate(){let release!:()=>void;const wait=new Promise<void>(resolve=>{release=resolve;});return {wait,release};}
async function fixture(page:Page,success:boolean){
  await page.addInitScript(()=>{
    const NativeDate=Date,instant=NativeDate.parse('2026-12-01T16:00:00Z');
    const FixedDate=function(this:unknown,...args:unknown[]){if(!new.target)return new NativeDate(instant).toString();return Reflect.construct(NativeDate,args.length?args:[instant],new.target);};
    Object.setPrototypeOf(FixedDate,NativeDate);FixedDate.prototype=NativeDate.prototype;Object.defineProperty(FixedDate,'now',{value:()=>instant});window.Date=FixedDate as unknown as DateConstructor;
  });
  const rows=new Map([[appointmentId,{id:appointmentId,clientId:990021,serviceType:'Synthetic move visit',startTime:new Date(oldStart),endTime:new Date(Date.parse(oldStart)+3600000),durationMinutes:60,price:115,status:'confirmed',depositStatus:'none'}]]);
  const writes:any[]=[],availability:any[]=[],reads:string[][]=[];
  const move=gate(),refetch=gate();let committed=false;
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const payload=route.request().method()==='POST'?route.request().postDataJSON():JSON.parse(url.searchParams.get('input')??'{}');
    const result=[];
    for(const [index,name]of names.entries()){
      const encoded=url.searchParams.has('batch')?payload[index]:payload;
      const input=encoded?.json!==undefined?superjson.deserialize<any>(encoded):undefined;
      let data:unknown;
      if(route.request().method()==='POST')expect(name).toBe('account.reschedule');
      switch(name){
        case 'auth.me':data={id:990021,name:'Synthetic Customer',email:'move@example.test',role:'user'};break;
        case 'account.me':data={client:{id:990021,name:'Synthetic Customer',smsConsent:false}};break;
        case 'account.appointments':
          if(committed)await refetch.wait;
          reads.push([...rows.values()].map(row=>row.startTime.toISOString()));
          data={upcoming:[...rows.values()],past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}};break;
        case 'account.rescheduleAvailability':availability.push(input);data={slots:[{time:newStart,display:'3:00 PM'}]};break;
        case 'account.reschedule':
          writes.push(input);await move.wait;
          if(!success){result.push({error:{json:{message:'Synthetic slot conflict. Please choose another time.',code:-32009,data:{code:'CONFLICT',httpStatus:409}}}});continue;}
          const row=rows.get(input.appointmentId)!;
          expect(row.startTime.toISOString()).toBe(input.expectedStartTime);
          rows.set(row.id,{...row,startTime:new Date(input.startTime),endTime:new Date(Date.parse(input.startTime)+3600000)});committed=true;
          // Existing real route contract: no invented response timestamp fields.
          data={success:true};break;
        case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
        case 'account.packages':data={packages:[],membership:null};break;
        case 'account.balance':case 'account.referralInfo':data=null;break;
        default:throw new Error(`Unmocked API ${name}`);
      }
      result.push({result:{data:superjson.serialize(data)}});
    }
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
  });
  return {rows,writes,availability,reads,move,refetch};
}
for(const narrow of [false,true])test.describe(narrow?'touch390 Tokyo':'desktop1440 UTC',()=>{
  test.use({viewport:{width:narrow?390:1440,height:narrow?844:1000},hasTouch:narrow,timezoneId:narrow?'Asia/Tokyo':'UTC'});
  async function activate(locator:Locator){if(narrow)await locator.tap();else await locator.click();}
  for(const success of [true,false])test(success?'move refreshes and reloads one appointment on new Central date':'failed move keeps original Central appointment after reload',async({page})=>{
    const f=await fixture(page,success);
    await page.goto('/account');
    // The modal sets the underlying card aria-hidden; inspect its retained text without treating it as interactive.
    const card=page.getByRole('heading',{name:'Synthetic move visit',exact:true,includeHidden:true}).locator('..');
    await expect(card).toContainText(oldLabel);
    await activate(card.getByRole('button',{name:'Reschedule',exact:true}));
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('New date').fill('2026-12-07');
    await activate(dialog.getByRole('button',{name:'3:00 PM',exact:true}));
    expect(f.availability).toEqual([{date:'2026-12-07',appointmentId}]);
    await activate(dialog.getByRole('button',{name:'Confirm new time',exact:true}));
    await expect.poll(()=>f.writes.length).toBe(1);
    expect(f.writes).toEqual([{appointmentId,startTime:newStart,expectedStartTime:oldStart,requestId:expect.stringMatching(/^[0-9a-f-]{36}$/i)}]);
    await expect(dialog.getByRole('button',{name:'Moving…',exact:true})).toBeDisabled();
    await expect(card).toContainText(oldLabel);await expect(card).not.toContainText(newLabel);
    await expect(page.getByText('Appointment moved — see you then!',{exact:true})).toHaveCount(0);
    expect(f.rows.get(appointmentId)!.startTime.toISOString()).toBe(oldStart);
    f.move.release();
    if(success){
      await expect(dialog).not.toBeVisible();
      // A success acknowledgement alone must not fabricate the refreshed card.
      await expect(card).toContainText(oldLabel);await expect(card).not.toContainText(newLabel);
      f.refetch.release();
      await expect(card).toContainText(newLabel);await expect(card).not.toContainText(oldLabel);
      await expect(page.getByText('Appointment moved — see you then!',{exact:true})).toBeVisible();
    }else{
      await expect(page.getByText('Synthetic slot conflict. Please choose another time.',{exact:true})).toBeVisible();
      await expect(dialog).toBeVisible();await expect(card).toContainText(oldLabel);
      await expect(page.getByText('Appointment moved — see you then!',{exact:true})).toHaveCount(0);
    }
    await page.reload();
    await expect(card).toContainText(success?newLabel:oldLabel);
    await expect(card).not.toContainText(success?oldLabel:newLabel);
    await expect(page.getByRole('heading',{name:'Synthetic move visit',exact:true})).toHaveCount(1);
    await expect(page.getByRole('button',{name:'Reschedule',exact:true})).toHaveCount(1);
    await expect(page.getByText('Appointment moved — see you then!',{exact:true})).toHaveCount(0);
    expect(f.rows.size).toBe(1);expect(f.rows.get(appointmentId)!.id).toBe(appointmentId);
    expect(f.rows.get(appointmentId)!.startTime.toISOString()).toBe(success?newStart:oldStart);
    expect(f.reads.at(-1)).toEqual([success?newStart:oldStart]);expect(f.writes).toHaveLength(1);
  });
});
