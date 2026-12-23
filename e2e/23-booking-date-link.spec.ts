/** Date links suggest a civil day only; all availability/create APIs are synthetic. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const slot='2027-01-04T21:00:00.000Z';
async function fixture(page:Page){
  await page.addInitScript(()=>{
    const NativeDate=Date,instant=NativeDate.parse('2026-12-31T16:00:00Z');
    const FixedDate=function(this:unknown,...args:unknown[]){if(!new.target)return new NativeDate(instant).toString();return Reflect.construct(NativeDate,args.length?args:[instant],new.target);};
    Object.setPrototypeOf(FixedDate,NativeDate);FixedDate.prototype=NativeDate.prototype;Object.defineProperty(FixedDate,'now',{value:()=>instant});window.Date=FixedDate as unknown as DateConstructor;
  });
  const availability:any[]=[],writes:any[]=[];let occupied=false;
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
      let data:unknown;
      if(route.request().method()==='POST')expect(name).toBe('booking.create');
      switch(name){
        case 'auth.me':data=null;break;
        case 'booking.info':data={businessName:'Synthetic Practice',paymentMode:'zelle',depositEnabled:false,groups:[{name:'Synthetic Massage',description:'Synthetic fixture',variants:[{minutes:60,price:115}]}],enhancements:[],businessHours:Object.fromEntries(['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].map(day=>[day,{enabled:day!=='sunday',open:'09:00',close:'20:00'}]))};break;
        case 'booking.availability':availability.push(input);data={slots:occupied?[]:[{time:slot,display:'3:00 PM'}]};break;
        case 'booking.create':
          writes.push(input);
          if(occupied)return {error:{json:{message:'Synthetic slot is no longer available. Please choose another time.',code:-32009,data:{code:'CONFLICT',httpStatus:409}}}};
          data={success:true,appointmentId:990023};break;
        default:throw new Error(`Unmocked API ${name}`);
      }
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
  });
  return {availability,writes,occupySlot:()=>{occupied=true;}};
}
async function chooseService(page:Page){
  await expect(page.getByRole('heading',{name:'Choose your service',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeDisabled();
  await page.getByRole('heading',{name:'Synthetic Massage',exact:true}).click();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
}
async function review(page:Page){
  await page.getByRole('button',{name:'3:00 PM',exact:true}).click();
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await page.getByLabel('Full Name').fill('Synthetic Date Client');
  await page.getByLabel('Phone Number').fill('7135550197');
  await page.getByLabel('Email Address').fill('date@example.test');
  await page.getByRole('button',{name:'Continue',exact:true}).click();
}
for(const timezoneId of ['Asia/Tokyo','America/Chicago','UTC'])test.describe(timezoneId,()=>{
  test.use({timezoneId});
  test('cross-year date preselects only the day and preserves referral/package context',async({page})=>{
    const f=await fixture(page);await page.goto('/book?date=2027-01-04&ref=SYNTHETIC&pkg=42');
    await expect(page.getByRole('heading',{name:'Choose your service',exact:true})).toBeVisible();
    expect(f.availability).toEqual([]);expect(f.writes).toEqual([]);
    await chooseService(page);
    await expect(page.getByText('January 2027',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'4',exact:true})).toHaveClass(/bg-white text-black/);
    await expect(page.getByRole('button',{name:'3:00 PM',exact:true})).toBeVisible();
    expect(f.availability[0]).toEqual({date:'2027-01-04',durationMinutes:60});
    await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeDisabled();
    // Explicit selection overrides the link and isn't reset by later rendering.
    await page.getByRole('button',{name:'5',exact:true}).click();
    await expect.poll(()=>f.availability.at(-1)?.date).toBe('2027-01-05');
    await page.getByRole('button',{name:'4',exact:true}).click();
    await review(page);await page.getByRole('button',{name:'Confirm Booking',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Your booking is saved.',exact:true})).toBeVisible();
    expect(f.writes).toHaveLength(1);expect(f.writes[0]).toMatchObject({ref:'SYNTHETIC',clientPackageId:42,startTime:slot,durationMinutes:60});
    expect(new URL(page.url()).searchParams.get('ref')).toBe('SYNTHETIC');expect(new URL(page.url()).searchParams.get('pkg')).toBe('42');
  });
});
test.describe('Tokyo link validation',()=>{
  test.use({timezoneId:'Asia/Tokyo'});
  for(const date of ['bad-date','2026-12-30','2027-01-03','2027-02-29','10000-01-04','0000-01-04','0100-01-04'])test(`ignores unselectable ${date}`,async({page})=>{
    const f=await fixture(page);await page.goto(`/book?date=${date}&ref=SYNTHETIC&pkg=42`);await chooseService(page);
    await expect(page.getByText('December 2026',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeDisabled();
    expect(f.availability).toEqual([]);expect(f.writes).toEqual([]);
    await page.getByRole('button',{name:'31',exact:true}).click();
    await expect.poll(()=>f.availability[0]?.date).toBe('2026-12-31');
    expect(new URL(page.url()).searchParams.get('pkg')).toBe('42');
  });
  test('Central today remains valid when the device is already in January',async({page})=>{
    const f=await fixture(page);await page.goto('/book?date=2026-12-31');await chooseService(page);
    await expect(page.getByText('December 2026',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'31',exact:true})).toHaveClass(/bg-white text-black/);
    await expect.poll(()=>f.availability[0]?.date).toBe('2026-12-31');
  });
  test('a competing booking after opening the link never produces false success',async({page})=>{
    const f=await fixture(page);await page.goto('/book?date=2027-01-04');await chooseService(page);await review(page);
    f.occupySlot();await page.getByRole('button',{name:'Confirm Booking',exact:true}).click();
    await expect(page.getByRole('alert')).toHaveText('Synthetic slot is no longer available. Please choose another time.');
    await expect(page.getByLabel('Notifications alt+T').getByText('Synthetic slot is no longer available. Please choose another time.',{exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Your booking is saved.',exact:true})).toHaveCount(0);
    await expect(page.getByText('Booking saved',{exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Confirm Booking',exact:true})).toBeEnabled();
    expect(f.writes).toHaveLength(1);expect(f.writes[0].startTime).toBe(slot);
  });
});
