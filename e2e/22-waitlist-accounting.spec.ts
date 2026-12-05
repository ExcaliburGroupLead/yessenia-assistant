/** Owner action acceptance accounting only: every API mocked, no provider/backend access. */
import {test,expect} from '@playwright/test';
import superjson from 'superjson';
const zero='No notifications were accepted by a provider. Entries without an accepted notification remain waiting.';
const accepted='Provider accepted notifications for 1 person. Delivery is not confirmed.';
for(const narrow of [false,true])test.describe(narrow?'touch390':'desktop1440',()=>{
  test.use({viewport:{width:narrow?390:1440,height:narrow?844:1000},hasTouch:narrow});
  test('zero acceptance retains waiting; next accepted attempt updates the same entry',async({page})=>{
    const entry={id:990022,clientId:990022,name:'Synthetic Waitlist Client',serviceName:'Synthetic Massage',preferredDate:'2026-12-07',phone:'+17135550199',email:'waitlist@example.test',notes:null,status:'waiting'};
    const writes:unknown[]=[],reads:string[]=[];
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
      if(!url.pathname.startsWith('/api/'))return route.continue();
      if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
      const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
      const payload=route.request().method()==='POST'?route.request().postDataJSON():{};
      const results=names.map((name,index)=>{
        if(route.request().method()==='POST')expect(name).toBe('waitlist.notifyDate');
        let data:unknown;
        switch(name){
          case 'auth.me':data={id:990022,name:'Synthetic Owner',role:'admin',email:'owner@example.test'};break;
          case 'messages.inbox':data=[];break;
          case 'waitlist.list':reads.push(entry.status);data=[entry];break;
          case 'waitlist.notifyDate':
            writes.push(superjson.deserialize(url.searchParams.has('batch')?payload[index]:payload));
            expect(writes.length).toBeLessThanOrEqual(2);
            if(writes.length===1)data={success:true,notified:0};
            else{entry.status='notified';data={success:true,notified:1};}
            break;
          default:throw new Error(`Unmocked API ${name}`);
        }
        return {result:{data:superjson.serialize(data)}};
      });
      await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
    });
    await page.goto('/waitlist');
    await expect(page.getByRole('heading',{name:'Waitlist',exact:true})).toBeVisible();
    await expect(page.getByText('Clients waiting for a spot. Cancellations attempt notifications through eligible channels. Provider acceptance does not confirm delivery.',{exact:true})).toBeVisible();
    const statusLine=page.getByText('Synthetic Waitlist Client',{exact:true}).locator('..');
    await expect(statusLine.getByText('waiting',{exact:true})).toBeVisible();
    const notify=page.getByRole('button',{name:'Notify',exact:true});
    await expect(notify).toBeDisabled();
    await page.locator('input[type=date]').fill('2026-12-07');
    if(narrow)await notify.tap();else await notify.click();
    await expect(page.getByText(zero,{exact:true})).toBeVisible();
    await expect(statusLine.getByText('waiting',{exact:true})).toBeVisible();
    await expect(page.getByText('No one is waiting for that date',{exact:true})).toHaveCount(0);
    expect(writes).toEqual([{date:'2026-12-07'}]);expect(entry.status).toBe('waiting');
    await expect.poll(()=>reads.length).toBeGreaterThanOrEqual(2);
    await page.screenshot({path:test.info().outputPath('zero-acceptance.png'),fullPage:true});
    await test.info().attach('zero-acceptance',{path:test.info().outputPath('zero-acceptance.png'),contentType:'image/png'});
    if(narrow)await notify.tap();else await notify.click();
    await expect(page.getByText(accepted,{exact:true})).toBeVisible();
    await expect(statusLine.getByText('notified',{exact:true})).toBeVisible();
    await expect(statusLine.getByText('waiting',{exact:true})).toHaveCount(0);
    await expect(page.getByText('Synthetic Waitlist Client',{exact:true})).toHaveCount(1);
    expect(writes).toEqual([{date:'2026-12-07'},{date:'2026-12-07'}]);
    expect(entry.status).toBe('notified');
    await page.screenshot({path:test.info().outputPath('provider-accepted-not-delivery.png'),fullPage:true});
    await test.info().attach('provider-accepted-not-delivery',{path:test.info().outputPath('provider-accepted-not-delivery.png'),contentType:'image/png'});
    await page.reload();
    await expect(statusLine.getByText('notified',{exact:true})).toBeVisible();
    await expect(page.getByText('Synthetic Waitlist Client',{exact:true})).toHaveCount(1);
    expect(reads.at(-1)).toBe('notified');expect(writes).toHaveLength(2);
  });
});
