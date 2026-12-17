/** Free educational practice, synthetic API reads only; no enrollment or external traffic. */
import {test,expect} from '@playwright/test';
import superjson from 'superjson';
for(const width of [390,820,1440])test(`research learning and inquiry at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});let writes=0;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.origin!==new URL(test.info().project.use.baseURL as string).origin)return route.abort();
  if(!url.pathname.startsWith('/api/'))return route.continue();
  if(route.request().method()!=='GET'){writes++;return route.abort();}
  if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic only'});
  const data:Record<string,unknown>={'auth.me':null,'booking.info':{businessName:'Synthetic Practice'},'blogPublic.list':[]};
  const results=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',').map(name=>{expect(name in data).toBe(true);return {result:{data:superjson.serialize(data[name])}};});
  await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?results:results[0])});
 });
 await page.goto('/education');await expect(page.getByRole('heading',{name:'Start learning today'})).toBeVisible();
 await page.getByText('1. Turn a topic into a research question',{exact:true}).click();await expect(page.getByText(/rewrite “Does stretching work/)).toBeVisible();
 await page.getByText('2. Read beyond the headline',{exact:true}).click();
 await expect(page.getByRole('button',{name:'Check my answer'})).toBeDisabled();
 await page.getByLabel('The workshop produced lasting practical skills.',{exact:true}).check();await page.getByRole('button',{name:'Check my answer'}).click();await expect(page.getByRole('status')).toContainText('Try again.');
 await page.getByLabel('This group scored higher immediately afterward; lasting skills were not assessed.',{exact:true}).check();await expect(page.getByRole('status')).toHaveCount(0);await page.getByRole('button',{name:'Check my answer'}).click();await expect(page.getByRole('status')).toContainText('Correct.');
 await page.getByText('3. Plan a clear learning conversation',{exact:true}).click();await expect(page.getByText(/draft a short workshop interest note/)).toBeVisible();
 await page.getByRole('button',{name:/put you down for the next round/}).click();
 await expect(page.getByText(/The participant hasn’t agreed/)).toBeVisible();
 await page.getByRole('button',{name:/welcome to watch/}).click();
 await expect(page.getByText(/keeps the decision with the participant/)).toBeVisible();
 await expect(page.getByRole('link',{name:'Massage Therapy: What You Need To Know — NCCIH'})).toHaveAttribute('href','https://www.nccih.nih.gov/health/massage-therapy-what-you-need-to-know');
 await expect(page.getByRole('link',{name:'Finding and Evaluating Online Resources — NCCIH'})).toHaveAttribute('href','https://www.nccih.nih.gov/health/know-science/finding-and-evaluating-online-resources');
 await expect(page.getByText(/No CE credit or certificate is offered/)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath('learning.png'),fullPage:true});
 await page.getByRole('link',{name:'Share your education interests',exact:true}).click();await expect(page).toHaveURL(/\/contact$/);expect(writes).toBe(0);
 await page.goto('/education');await page.getByRole('link',{name:'Read the Journal',exact:true}).click();await expect(page).toHaveURL(/\/blog$/);await expect(page.getByRole('heading',{name:'Notes from the table.'})).toBeVisible();expect(writes).toBe(0);
});
