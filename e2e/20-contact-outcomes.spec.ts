/** Actual Account fallback navigation; all API writes intercepted, external traffic blocked. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const inquiry={name:'Synthetic Contact Client',email:'contact@example.test',phone:'7135550198',subject:'Synthetic payment review',message:'Please review my synthetic payment. This inquiry is not an appointment change.'};
async function fixture(page:Page,configured:boolean,success:boolean){
  const writes:Array<{name:string;input:any}>=[];
  const receipts:unknown[]=[];
  let cancelled=false,release!:()=>void;
  const responseReady=new Promise<void>(resolve=>{release=resolve;});
  const user={id:990020,name:'Synthetic Customer',email:'contact@example.test',role:'user'};
  const start=new Date(Date.now()+60*3600000);
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const payload=route.request().method()==='POST'?route.request().postDataJSON():{};
    for(const [index,name] of names.entries())if(route.request().method()==='POST'){
      expect(['account.cancelAppointment','contact.submit']).toContain(name);
      writes.push({name,input:superjson.deserialize(url.searchParams.has('batch')?payload[index]:payload)});
      if(name==='account.cancelAppointment')cancelled=true;
      // Capture the synthetic receipt before returning an error: failure may follow acceptance.
      if(name==='contact.submit'){ receipts.push(writes.at(-1)!.input); await responseReady; }
    }
    const data:Record<string,unknown>={
      'auth.me':user,'account.me':{user,client:{id:user.id,name:user.name,smsConsent:false}},
      'account.appointments':{upcoming:cancelled?[]:[{id:990020,serviceType:'Synthetic Massage',startTime:start,endTime:new Date(start.getTime()+3600000),durationMinutes:60,status:'confirmed',depositStatus:'paid',depositAmountCents:5000,price:115}],past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}},
      'account.intakeForms':[],'account.waitlist':[],'account.orders':[],'account.balance':null,'account.referralInfo':null,'account.packages':{packages:[],membership:null},
      'account.cancelAppointment':{success:true,refunded:false,withinFreeWindow:true,refundNeedsReview:true,refundError:'Synthetic refund failure'},
      'booking.info':{businessName:'Synthetic Practice',...(configured?{phone:'+17135550199',email:'practice@example.test'}:{})},
      'contact.submit':{success:true},
    };
    const result=names.map(name=>{
      expect(name in data,`Unexpected API ${name}`).toBe(true);
      if(name==='contact.submit'&&!success)return {error:{json:{message:'Synthetic receipt failure',code:-32603,data:{code:'INTERNAL_SERVER_ERROR',httpStatus:500}}}};
      return {result:{data:superjson.serialize(data[name])}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
  });
  await page.goto('/account');
  await page.getByRole('button',{name:'Cancel Session',exact:true}).click();
  await expect(page.getByRole('alertdialog')).toContainText('attempt an automatic refund');
  await page.getByRole('button',{name:'Yes, cancel',exact:true}).click();
  const feedback=page.getByRole('status').filter({hasText:'Appointment cancelled.'});
  await expect(feedback).toContainText('automatic refund has not been confirmed');
  await feedback.getByRole('link',{name:'Contact the practice about this payment'}).click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole('heading',{name:'Ask anything.',exact:true})).toBeVisible();
  expect(writes.filter(w=>w.name==='account.cancelAppointment')).toHaveLength(1);
  return {writes,receipts,release};
}
for(const configured of [true,false])for(const success of [true,false])test(`Contact ${success?'success':'error'} with ${configured?'configured':'missing'} direct contacts after Account fallback`,async({page})=>{
  const {writes,receipts,release}=await fixture(page,configured,success);
  await expect.soft(page.locator('form').getByRole('link',{name:'Privacy notice',exact:true})).toHaveAttribute('href','/privacy');
  // Soft baseline assertions let the actual submission outcome be inspected too.
  await expect.soft(page.getByText(/never share your info|within a few hours|inbox shortly/i)).toHaveCount(0);
  for(const [id,value]of Object.entries(inquiry))await page.locator(`#${id}`).fill(value);
  await page.getByRole('button',{name:'Send message',exact:true}).click();
  await expect.poll(()=>writes.filter(w=>w.name==='contact.submit').length).toBe(1);
  await expect(page.getByRole('button',{name:'Sending…',exact:true})).toBeDisabled();
  release();
  if(success){
    await expect(page.getByRole('heading',{name:'Message received.',exact:true})).toBeVisible();
    await expect(page.getByText('Your inquiry has been received. This receipt does not confirm an appointment cancellation or change.',{exact:true})).toBeVisible();
    await expect(page.getByText(/within a few hours|inbox shortly/i)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }else{
    const alert=page.getByRole('alert');
    await expect(alert).toContainText('We couldn’t confirm receipt of your inquiry. Your message may already have been received. Your entries are still in the form.');
    await expect(page.getByRole('heading',{name:'Message received.',exact:true})).toHaveCount(0);
    for(const [id,value]of Object.entries(inquiry))await expect(page.locator(`#${id}`)).toHaveValue(value);
    if(configured){
      await expect(alert.getByRole('link',{name:'Call the practice',exact:true})).toHaveAttribute('href','tel:+17135550199');
      await expect(alert.getByRole('link',{name:'Email the practice',exact:true})).toHaveAttribute('href','mailto:practice@example.test');
    }else{
      await expect(alert.locator('a[href^="tel:"],a[href^="mailto:"]')).toHaveCount(0);
      await expect(alert).toContainText('Direct contact details aren’t available here. Keep a copy of your message and check any contact details you already have before submitting again.');
      await expect(alert).not.toContainText(/undefined|null/);
    }
    // Observe past the first retry interval: failure must not auto-resubmit an inquiry.
    await page.waitForTimeout(1500);
  }
  expect(writes.filter(w=>w.name==='contact.submit')).toEqual([{name:'contact.submit',input:inquiry}]);
  expect(receipts).toEqual([inquiry]);
  expect(writes.filter(w=>w.name==='account.cancelAppointment')).toHaveLength(1);
});
