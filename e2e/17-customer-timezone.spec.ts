/** Synthetic customer clock/calendar tests: no database or provider access. */
import { test, expect, type Page } from '@playwright/test';
import superjson from 'superjson';
type Call = {name:string; input:any};
const original = '2026-12-31T23:00:42.123Z';
const slot = '2026-12-31T22:00:00.000Z';
async function fixture(page:Page, now:string, appointment=original, offered=slot, includePast=false) {
  // Preserve native Date subclass construction (TZDate depends on new.target).
  // Playwright's clock installed before TZDate loads loses those semantics.
  await page.addInitScript(({now})=>{
    const NativeDate=Date;
    const instant=NativeDate.parse(now);
    const FixedDate=function(this:unknown,...args:unknown[]) {
      if (!new.target) return new NativeDate(instant).toString();
      return Reflect.construct(NativeDate,args.length ? args : [instant],new.target);
    };
    Object.setPrototypeOf(FixedDate,NativeDate);
    FixedDate.prototype=NativeDate.prototype;
    Object.defineProperty(FixedDate,'now',{value:()=>instant});
    window.Date=FixedDate as unknown as DateConstructor;
  },{now});
  const calls:Call[]=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin)) return route.abort();
    if(!url.pathname.startsWith('/api/')) return route.continue();
    if(!url.pathname.startsWith('/api/trpc/')) return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const payload=route.request().method()==='POST' ? route.request().postDataJSON() : JSON.parse(url.searchParams.get('input')??'{}');
    const result=names.map((name,index)=>{
      const encoded=url.searchParams.has('batch')?payload[index]:payload;
      const input=encoded?.json!==undefined?superjson.deserialize<any>(encoded):undefined;
      calls.push({name,input});
      let data:unknown;
      switch(name){
        case 'auth.me':data={id:990017,name:'Synthetic Customer',email:'timezone@example.test',role:'user'};break;
        case 'booking.info':data={businessName:'Synthetic Practice',paymentMode:'zelle',depositEnabled:false,groups:[{name:'Synthetic Massage',description:'Synthetic fixture',variants:[{minutes:60,price:115}]}],enhancements:[],businessHours:Object.fromEntries(['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].map(day=>[day,{enabled:true,start:'09:00',end:'20:00'}]))};break;
        case 'booking.availability':case 'account.rescheduleAvailability':data={slots:[{time:offered,display:'4:00 PM'}]};break;
        case 'booking.create':data={success:true,appointmentId:990017};break;
        case 'account.me':data={client:{id:990017,name:'Synthetic Customer',email:'timezone@example.test',smsConsent:false}};break;
        case 'account.appointments':data={annualSummary:{year:Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric'}).format(new Date(now))),completedVisits:includePast?1:0,scheduledMinutes:includePast?60:0},upcoming:[{id:990017,clientId:990017,serviceType:'Synthetic Massage',startTime:new Date(appointment),endTime:new Date(new Date(appointment).getTime()+3600000),durationMinutes:60,status:'confirmed',depositStatus:'none',price:115}],past:includePast?[{id:990018,serviceType:'Synthetic Massage',startTime:new Date('2026-06-01T18:00:00Z'),endTime:new Date('2026-06-01T19:00:00Z'),durationMinutes:60,status:'completed'}]:[]};break;
        case 'account.intakeForms':case 'account.waitlist':case 'account.orders':data=[];break;
        case 'account.packages':data={packages:[],membership:null};break;
        case 'account.balance':case 'account.referralInfo':data=null;break;
        case 'account.reschedule':data={success:true};break;
        default:throw new Error(`Unmocked API: ${name}`);
      }
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
  });
  return calls;
}
async function assertNativeTimezoneConstruction(page:Page) {
  const result=await page.evaluate(async()=>{
    const path='/@fs/workspace/yessenia-cancellation/shared/businessTime.ts';
    const helper=await import(/* @vite-ignore */ path);
    return {wall:helper.businessWallInput('2026-12-05T00:00:00Z'),instant:helper.parseBusinessDateTime('2026-07-04','18:00').toISOString(),nativeInstant:helper.businessDate('2026-12-05T00:00:00Z').getTime()===Date.parse('2026-12-05T00:00:00Z'),clockConsistent:new Date().getTime()===Date.now()};
  });
  expect(result).toEqual({wall:{date:'2026-12-04',time:'18:00'},instant:'2026-07-04T23:00:00.000Z',nativeInstant:true,clockConsistent:true});
}
async function bookingDateStep(page:Page) {
  await page.goto('/book');
  await assertNativeTimezoneConstruction(page);
  await page.getByRole('heading',{name:'Synthetic Massage',exact:true}).click();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
}
for(const timezoneId of ['Asia/Tokyo','America/Chicago']) test.describe(`customer in ${timezoneId}`,()=>{
  test.use({timezoneId});
  test('Central December31 stays bookable and submits the original server instant',async({page})=>{
    const calls=await fixture(page,'2026-12-31T16:00:00.000Z');
    await bookingDateStep(page);
    await expect.soft(page.getByText('December 2026',{exact:true})).toBeVisible();
    // Expose the same-day cutoff independently if the initial month is wrong.
    if(await page.getByText('January 2027',{exact:true}).isVisible()) await page.getByRole('button',{name:'Previous month'}).click();
    const day=page.getByRole('button',{name:'31',exact:true});
    await expect(day).toBeEnabled();await day.click();
    await page.getByRole('button',{name:'4:00 PM',exact:true}).click();
    expect(calls.find(c=>c.name==='booking.availability')!.input.date).toBe('2026-12-31');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByLabel('Full Name').fill('Synthetic Customer');
    await page.getByLabel('Phone Number').fill('7135550177');
    await page.getByLabel('Email Address').fill('timezone@example.test');
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByRole('button',{name:'Confirm Booking',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Your booking is saved.'})).toBeVisible();
    const writes=calls.filter(c=>c.name==='booking.create');
    expect(writes).toHaveLength(1);expect(writes[0].input.startTime).toBe(slot);
  });
  test('true Central midnight advances booking month and disables yesterday',async({page})=>{
    const calls=await fixture(page,'2027-01-01T06:01:00.000Z',original,'2027-01-01T22:00:00.000Z');
    await bookingDateStep(page);
    await expect(page.getByText('January 2027',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'1',exact:true}).click();
    await expect(page.getByRole('button',{name:'4:00 PM',exact:true})).toBeVisible();
    expect(calls.find(c=>c.name==='booking.availability')!.input.date).toBe('2027-01-01');
    await page.getByRole('button',{name:'Previous month'}).click();
    await expect(page.getByRole('button',{name:'31',exact:true})).toBeDisabled();
  });
  test('same Central day says Today; reschedule minimum and submitted instants stay authoritative',async({page})=>{
    const calls=await fixture(page,'2026-12-31T16:00:00.000Z');
    await page.goto('/account');
    await assertNativeTimezoneConstruction(page);
    // Soft assertions retain independent baseline evidence for both regressions.
    await expect.soft(page.getByText('Today',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Reschedule',exact:true}).click();
    const dialog=page.getByRole('dialog');
    await expect.soft(dialog.getByLabel('New date')).toHaveAttribute('min','2026-12-31');
    await dialog.getByLabel('New date').fill('2026-12-31');
    await dialog.getByRole('button',{name:'4:00 PM',exact:true}).click();
    expect(calls.find(c=>c.name==='account.rescheduleAvailability')!.input.date).toBe('2026-12-31');
    await dialog.getByRole('button',{name:'Confirm new time'}).click();
    await expect(dialog).not.toBeVisible();
    const writes=calls.filter(c=>c.name==='account.reschedule');
    expect(writes).toHaveLength(1);
    expect(writes[0].input.expectedStartTime).toBe(original);
    expect(writes[0].input.startTime).toBe(slot);
  });
  test('annual summary displays server Central year and excludes upcoming confirmed visits',async({page})=>{
    await fixture(page,'2026-12-31T16:00:00Z','2027-01-01T01:00:00Z',slot,true);
    await page.goto('/account');
    await assertNativeTimezoneConstruction(page);
    await expect(page.getByText('1 visit marked complete in 2026',{exact:true})).toBeVisible();
  });
  for(const sample of [
    {name:'tomorrow less than24h',now:'2026-12-31T23:30:00Z',start:'2027-01-01T16:00:00Z',label:'Tomorrow',date:'2026-12-31'},
    {name:'spring DST same day across skipped hour',now:'2026-03-08T06:30:00Z',start:'2026-03-08T20:00:00Z',label:'Today',date:'2026-03-08'},
    {name:'fall DST tomorrow more than24h',now:'2026-11-01T05:15:00Z',start:'2026-11-02T06:30:00Z',label:'Tomorrow',date:'2026-11-01'},
    {name:'true Central rollover same day',now:'2027-01-01T06:01:00Z',start:'2027-01-01T22:00:00Z',label:'Today',date:'2027-01-01'},
  ]) test(sample.name,async({page})=>{
    await fixture(page,sample.now,sample.start);
    await page.goto('/account');
    await assertNativeTimezoneConstruction(page);
    await expect.soft(page.getByText(sample.label,{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Reschedule',exact:true}).click();
    await expect(page.getByRole('dialog').getByLabel('New date')).toHaveAttribute('min',sample.date);
  });
});
