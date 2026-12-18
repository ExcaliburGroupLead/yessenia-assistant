/** Real-router synthetic SQL snapshots, mocked browser transport. No live API/provider calls.
 * WAITLIST_READ_BASELINE=1 reconstructs the previous status-only response contract
 * from the same untouched history rows; it is expected to fail cutoff assertions.
 */
import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import superjson from 'superjson';
type Row={id:number;clientId:number|null;name:string;serviceName:string;preferredDate:string|null;status:string;[key:string]:unknown};
type Snapshot={now:string;account:Row[];ownerActive:Row[];ownerAll:Row[]};
type Fixture={source?:string;provenance?:{source?:string;base:string;generationCommand:string};accountClientId:number;cases:Snapshot[]};
const snapshots=JSON.parse(readFileSync(new URL('./fixtures/waitlist-active.json',import.meta.url),'utf8')) as Fixture;
const baseline=process.env.WAITLIST_READ_BASELINE==='1';
const clocks=[{now:'2027-01-05T05:59:00.000Z',today:'2027-01-04'},{now:'2027-01-05T06:00:00.000Z',today:'2027-01-05'}];
const activeStatus=(row:Row)=>row.status==='waiting'||row.status==='notified';
async function fixture(page:Page,source:Snapshot,owner:boolean){
  await page.addInitScript(({now})=>{
    const NativeDate=Date,instant=NativeDate.parse(now);
    const FixedDate=function(this:unknown,...args:unknown[]){if(!new.target)return new NativeDate(instant).toString();return Reflect.construct(NativeDate,args.length?args:[instant],new.target);};
    Object.setPrototypeOf(FixedDate,NativeDate);FixedDate.prototype=NativeDate.prototype;Object.defineProperty(FixedDate,'now',{value:()=>instant});window.Date=FixedDate as unknown as DateConstructor;
  },{now:source.now});
  const listQueries:boolean[]=[],writes:string[]=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(route.request().method()!=='GET'){writes.push(url.pathname);return route.fulfill({status:405,body:'Read-only fixture'});}
    if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const payload=JSON.parse(url.searchParams.get('input')??'{}');
    const results=names.map((name,index)=>{
      const encoded=url.searchParams.has('batch')?payload[index]:payload;
      const input=encoded?.json!==undefined?superjson.deserialize<any>(encoded):undefined;
      let data:unknown;
      switch(name){
        case 'auth.me':data={id:snapshots.accountClientId,name:'Synthetic Browser Customer',email:'active@example.test',role:owner?'admin':'user'};break;
        case 'account.me':data={client:{id:snapshots.accountClientId,name:'Synthetic Browser Customer',smsConsent:false}};break;
        case 'account.appointments':data={upcoming:[],past:[],annualSummary:{year:2027,completedVisits:0,scheduledMinutes:0}};break;
        case 'account.waitlist':data=baseline?source.ownerAll.filter(row=>row.clientId===snapshots.accountClientId&&activeStatus(row)):source.account;break;
        case 'waitlist.list':
          listQueries.push(input.activeOnly);
          data=input.activeOnly?(baseline?source.ownerAll.filter(activeStatus):source.ownerActive):source.ownerAll;break;
        case 'messages.inbox':case 'account.intakeForms':case 'account.orders':data=[];break;
        case 'account.packages':data={packages:[],membership:null};break;
        case 'account.balance':case 'account.referralInfo':data=null;break;
        default:throw new Error(`Unmocked API ${name}`);
      }
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
  });
  return {listQueries,writes};
}
async function capture(page:Page,name:string){const path=test.info().outputPath(`${name}.png`);await page.screenshot({path,fullPage:true});await test.info().attach(name,{path,contentType:'image/png'});}
test.use({timezoneId:'Asia/Tokyo'});
for(const {now,today}of clocks){
  const source=snapshots.cases.find(item=>new Date(item.now).toISOString()===now)!;
  test.describe(`Central ${today} at ${now}`,()=>{
    test.beforeEach(()=>{
      expect(snapshots.source??snapshots.provenance?.source).toBe('real-router-synthetic-db');
      expect(source).toBeTruthy();
      // Avoid vacuous success if generated history omitted important controls.
      for(const date of ['2027-01-03','2027-01-04','2027-01-05',null])expect(source.ownerAll.some(row=>row.preferredDate===date&&activeStatus(row))).toBe(true);
      for(const status of ['booked','cancelled','expired'])expect(source.ownerAll.some(row=>row.status===status)).toBe(true);
      expect(source.ownerAll.some(row=>row.clientId!==snapshots.accountClientId)).toBe(true);
    });
    test('Account excludes past offers and terminal rows while retaining today and undated requests',async({page})=>{
      const f=await fixture(page,source,false);await page.goto('/account');
      await expect(page.getByText('On the waitlist',{exact:true})).toBeVisible();
      await capture(page,'account-waitlist');
      const expected=source.ownerAll.filter(row=>row.clientId===snapshots.accountClientId&&activeStatus(row)&&(row.preferredDate===null||row.preferredDate>=today));
      for(const row of source.ownerAll)await expect(page.getByText(row.serviceName,{exact:true})).toHaveCount(expected.some(item=>item.id===row.id)?1:0);
      const offered=expected.filter(row=>row.status==='notified');
      await expect(page.getByText(/a spot was offered — book soon!/)).toHaveCount(offered.length);
      expect(f.writes).toEqual([]);
    });
    test('owner active list filters by Central day and Show all preserves original history',async({page})=>{
      const f=await fixture(page,source,true);await page.goto('/waitlist');
      await expect(page.getByRole('heading',{name:'Waitlist',exact:true})).toBeVisible();
      await expect(page.getByText(source.ownerActive[0].name,{exact:true})).toBeVisible();
      await capture(page,'owner-active');
      const expected=source.ownerAll.filter(row=>activeStatus(row)&&(row.preferredDate===null||row.preferredDate>=today));
      for(const row of source.ownerAll)await expect(page.getByText(row.name,{exact:true})).toHaveCount(expected.some(item=>item.id===row.id)?1:0);
      await page.getByRole('button',{name:'Show all',exact:true}).click();
      for(const row of source.ownerAll){
        const name=page.getByText(row.name,{exact:true});await expect(name).toBeVisible();
        await expect(name.locator('..').getByText(row.status,{exact:true})).toBeVisible();
      }
      await capture(page,'owner-all-history');
      await page.getByRole('button',{name:'Show active only',exact:true}).click();
      for(const row of source.ownerAll)await expect(page.getByText(row.name,{exact:true})).toHaveCount(expected.some(item=>item.id===row.id)?1:0);
      expect(f.listQueries).toEqual([true,false,true]);expect(f.writes).toEqual([]);
    });
  });
}
