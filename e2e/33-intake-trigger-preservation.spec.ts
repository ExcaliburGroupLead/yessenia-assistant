/** Real router projections from test-intake-trigger-preservation; network is replayed, providers blocked. */
import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import superjson from 'superjson';
import {format} from 'date-fns';
import {businessDate} from '../shared/businessTime';
const path=process.env.TRIGGER_FIXTURE_PATH;
test.skip(!path,'Run disposable trigger SQL/API suite with TRIGGER_FIXTURE_PATH first.');
const fixtures:any=path?superjson.parse(readFileSync(path,'utf8')):{};
for(const state of ['retired','roleChanged','missing','completed']) for(const owner of [true,false]){
 test(`${owner?'Calendar':'Account'} retains explicit trigger: ${state}`,async({page})=>{
  test.skip(!fixtures[state],'Baseline has no corrected unavailable/completed projections');
  const f=fixtures[state];let mutations=0;
  await page.setViewportSize({width:820,height:1100});
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());if(!['http://127.0.0.1:3000','http://localhost:3000'].includes(url.origin))return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   if(route.request().method()!=='GET'){mutations++;return route.abort();}
   const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]??'').split(',');
   const result=names.map(name=>{let data:any;
    switch(name){
     case 'auth.me':data={id:1,name:'Synthetic Trigger Client',email:'trigger@example.test',role:owner?'admin':'user'};break;
     case 'appointments.list':data=f.appointments;break;
     case 'appointments.readiness':data=f.readiness;break;
     case 'clients.list':data=[{id:1,name:'Synthetic Trigger Client'}];break;
     case 'settings.get':data={services:[]};break;
     case 'account.me':data={client:{id:1,name:'Synthetic Trigger Client',smsConsent:false}};break;
     case 'account.appointments':data={upcoming:f.appointments,past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}};break;
     case 'account.intakeForms':data=f.forms;break;
     case 'account.packages':data={packages:[],membership:null};break;
     case 'account.balance':case 'account.referralInfo':data=null;break;
     case 'timeBlocks.list':case 'messages.inbox':case 'account.waitlist':case 'account.orders':data=[];break;
     default:throw Error(`Unexpected API ${name}`);
    }return {result:{data:superjson.serialize(data)}};
   });await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
  });
  await page.goto(owner?'/calendar':'/account');
  if(owner){
   await page.getByRole('button',{name:format(businessDate(f.appointments[0].startTime),'yyyy-MM-dd'),exact:true}).click();
   const card=page.getByTestId('owner-appointment-1');await expect(card).toBeVisible();
   await expect(card.getByText('Payment recorded',{exact:true})).toBeVisible();await expect(card.getByText('confirmed',{exact:true})).toBeVisible();
   if(state==='completed')await expect(card.getByText('Intake forms still needed')).toHaveCount(0);
   else await expect(card.getByText('Intake forms still needed')).toBeVisible();
   if(state==='missing')await expect(card.getByText(/Owner review needed/)).toBeVisible();
  }else{
   const region=page.getByRole('region',{name:'Forms and waivers'});
   if(state==='missing'){
    await expect(region.getByText(/Your saved check-in requires a full intake/)).toBeVisible();
    await expect(region.getByRole('link',{name:'Contact the practice'})).toHaveAttribute('href','/contact');
    await expect(region.getByRole('button',{name:'Complete visit forms'})).toHaveCount(0);
   }else await expect(region.getByRole('button',{name:'Complete visit forms'})).toHaveCount(state==='completed'?0:1);
   await expect(region.getByRole('heading',{name:'Waiver',exact:true})).toBeVisible();
  }
  expect(mutations).toBe(0);
 });
}
