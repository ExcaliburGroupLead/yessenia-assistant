/** Destinations referenced by SMS guidance; every API is mocked, no messages sent. */
import {test,expect,type Page} from '@playwright/test';
import superjson from 'superjson';
const unavailable = "Sign-in emails aren't enabled yet — please use Google sign-in, or reach us through the contact page.";
async function fixture(page:Page,signedIn=false) {
  const requests:unknown[]=[];
  const mutations:string[]=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    if(url.pathname==='/api/auth/magic/request' && route.request().method()==='POST'){
      requests.push(route.request().postDataJSON());
      return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,error:unavailable})});
    }
    if(route.request().method()!=='GET'){
      mutations.push(url.pathname);
      return route.fulfill({status:405,body:'No mutations permitted in navigation fixture'});
    }
    if(!url.pathname.startsWith('/api/trpc/'))return route.fulfill({status:404,body:'Synthetic API only'});
    const names=decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const user={id:990019,name:'Synthetic Customer',email:'entry@example.test',role:'user'};
    const data:Record<string,unknown>={
      'auth.me':signedIn?user:null,
      'account.me':{user,client:{id:990019,name:user.name,smsConsent:false}},
      'account.appointments':{upcoming:[],past:[],annualSummary:{year:2026,completedVisits:0,scheduledMinutes:0}},
      'account.intakeForms':[],'account.waitlist':[],'account.orders':[],
      'account.packages':{packages:[],membership:null},'account.balance':null,'account.referralInfo':null,
      'booking.info':{businessName:'Synthetic Practice',email:'practice@example.test'},
    };
    expect(names.every(name=>name in data),`Unexpected API ${names}`).toBe(true);
    const result=names.map(name=>({result:{data:superjson.serialize(data[name])}}));
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch')?result:result[0])});
  });
  return {requests,mutations};
}
async function assertContact(page:Page) {
  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole('heading',{name:'Ask anything.',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'practice@example.test',exact:true})).toHaveAttribute('href','mailto:practice@example.test');
  await expect(page.locator('form')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Message received.',exact:true})).toHaveCount(0);
}
for(const narrow of [false,true])test.describe(narrow?'touch390':'desktop1440',()=>{
  test.use({viewport:{width:narrow?390:1440,height:narrow?844:1000},hasTouch:narrow});
  async function followContact(page:Page){
    const link=page.getByRole('link',{name:'Contact the practice',exact:true});
    await expect(link).toBeVisible();await expect(link).toHaveAttribute('href','/contact');
    if(narrow)await link.tap();else await link.click();
    await assertContact(page);
  }
  test('failed email sign-in recovers from Account through a real Contact link',async({page})=>{
    const {requests,mutations}=await fixture(page);
    await page.goto('/account');await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading',{name:'Welcome back',exact:true})).toBeVisible();
    // Input type also works against baseline, exposing the missing recovery link.
    await page.locator('input[type=email]').fill('entry@example.test');
    const send=page.getByRole('button',{name:'Email me a sign-in link',exact:true});
    if(narrow)await send.tap();else await send.click();
    await expect(page.getByText(unavailable,{exact:true})).toBeVisible();
    expect(requests).toEqual([{email:'entry@example.test'}]);
    await expect(page.getByRole('link',{name:'Contact the practice',exact:true})).toBeVisible();
    await expect(page.getByLabel('Email address',{exact:true})).toHaveValue('entry@example.test');
    await expect(page.getByText('Use the email address you used when booking.',{exact:true})).toBeVisible();
    await expect(page.getByText(/Check your inbox — we emailed/)).toHaveCount(0);
    await followContact(page);expect(mutations).toEqual([]);expect(requests).toHaveLength(1);
  });
  test('expired-link query explains recovery and exposes a usable Contact link',async({page})=>{
    const {requests,mutations}=await fixture(page);
    await page.goto('/login?error=link_expired');
    await expect(page.getByText('This sign-in link is invalid or has expired. Request a new link below, or contact the practice.',{exact:true})).toBeVisible();
    await expect(page.getByLabel('Email address',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Email me a sign-in link',exact:true})).toBeDisabled();
    await followContact(page);expect(requests).toEqual([]);expect(mutations).toEqual([]);
  });
  test('unrelated auth error keeps generic failure copy with Contact recovery',async({page})=>{
    const {requests,mutations}=await fixture(page);
    await page.goto('/login?error=oauth_failed');
    await expect(page.getByText('Sign in failed. Please try again.',{exact:true})).toBeVisible();
    await expect(page.getByText(/This sign-in link is invalid/)).toHaveCount(0);
    await followContact(page);expect(requests).toEqual([]);expect(mutations).toEqual([]);
  });
});
test('Account without an accessible visit can use public Contact',async({page})=>{
  const {requests,mutations}=await fixture(page,true);
  await page.goto('/account');
  await expect(page.getByText('No upcoming appointments.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Cancel Session',exact:true})).toHaveCount(0);
  await page.goto('/contact');await assertContact(page);
  expect(requests).toEqual([]);expect(mutations).toEqual([]);
});
