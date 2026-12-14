/** Education inquiry navigation only; synthetic API reads, no form delivery. */
import {test,expect} from '@playwright/test';
import superjson from 'superjson';
for(const width of [390,820,1440])test(`education interest at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});let writes=0;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();
  if(route.request().method()!=='GET'){writes++;return route.abort();}
  if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic only'});
  const data:Record<string,unknown>={'auth.me':null,'booking.info':{businessName:'Synthetic Practice'},'blogPublic.list':[]};
  const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
  const results=names.map(name=>{expect(name in data).toBe(true);return {result:{data:superjson.serialize(data[name])}};});
  await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
 });
 await page.goto('/contact');await page.getByRole('contentinfo').getByRole('link',{name:'Education',exact:true}).click();
 await expect(page).toHaveURL(/\/education$/);
 await expect(page.getByRole('heading',{level:1,name:'Learn with Yessie.'})).toBeVisible();
 await expect(page.getByText(/No CE credit or certificate is offered/)).toBeVisible();
 await page.screenshot({path:test.info().outputPath('education.png'),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.getByRole('link',{name:'Share your education interests',exact:true}).click();
 await expect(page).toHaveURL(/\/contact$/);
 await expect(page.getByLabel('Subject')).toBeVisible();
 expect(writes).toBe(0);
 await page.goto('/education');await page.getByRole('link',{name:'Read the Journal',exact:true}).click();
 await expect(page).toHaveURL(/\/blog$/);await expect(page.getByRole('heading',{name:'Notes from the table.'})).toBeVisible();expect(writes).toBe(0);
});
