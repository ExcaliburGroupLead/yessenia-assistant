import { test, expect } from '@playwright/test';
import superjson from 'superjson';
for(const failed of [false,true])test(failed?'AI failure preserves manual campaign text':'AI suggestion requires deliberate acceptance and stays unsaved',async({page})=>{
 const writes:string[]=[];
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();
  if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:''});
  const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
  const result=names.map(name=>{
   let data:unknown;
   if(route.request().method()==='POST'){writes.push(name);expect(name).toBe('campaigns.draftText');}
   switch(name){
    case 'auth.me':data={id:990037,name:'Synthetic Owner',email:'owner@example.test',role:'admin'};break;
    case 'campaigns.list':case 'messages.inbox':data=[];break;
    case 'campaigns.draftText':{
     const body=JSON.stringify(route.request().postDataJSON());expect(body).not.toContain('Manual original');
     if(failed)return {error:{json:{message:'AI drafting is unavailable right now. You can still write your campaign manually.',code:-32603,data:{code:'SERVICE_UNAVAILABLE',httpStatus:503}}}};
     data={text:'Synthetic generated suggestion. Reply STOP to opt out.'};break;
    }
    default:throw new Error(`Unmocked API ${name}`);
   }return {result:{data:superjson.serialize(data)}};
  });await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
 });
 await page.goto('/marketing');await page.getByRole('button',{name:'New Campaign'}).click();
 await page.getByLabel('Message',{exact:true}).fill('Manual original');
 await page.getByRole('button',{name:'Suggest promotional text'}).click();
 if(failed){await expect(page.getByRole('alert')).toContainText('AI drafting is unavailable');await expect(page.getByLabel('Message',{exact:true})).toHaveValue('Manual original');}
 else{
  await expect(page.getByLabel('Editable suggestion')).toHaveValue('Synthetic generated suggestion. Reply STOP to opt out.');
  await expect(page.getByLabel('Message',{exact:true})).toHaveValue('Manual original');
  await page.getByLabel('Editable suggestion').fill('Owner edited suggestion. Reply STOP to opt out.');
  await page.getByRole('button',{name:'Use this text',exact:true}).click();
  await expect(page.getByLabel('Message',{exact:true})).toHaveValue('Owner edited suggestion. Reply STOP to opt out.');
  await expect(page.getByLabel('Editable suggestion')).toHaveCount(0);
 }
 expect(writes).toEqual(['campaigns.draftText']);
});
