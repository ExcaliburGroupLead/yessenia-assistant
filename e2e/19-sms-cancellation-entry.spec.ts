/** Destinations referenced by SMS guidance; every API is mocked, no messages sent. */
import {test,expect} from '@playwright/test';
import superjson from 'superjson';
for(const signedIn of [false,true]) test(signedIn ? 'Account without an accessible visit can use public Contact' : 'Account requires sign-in and Contact remains public',async({page})=>{
  const mutations:string[]=[];
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(!['http://localhost:3000','http://127.0.0.1:3000'].includes(url.origin))return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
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
  // Local equivalents of the guidance's /account and /contact destinations;
  // never navigate to the synthetic external domain or invoke an SMS provider.
  await page.goto('/account');
  if(signedIn){
    await expect(page.getByText('No upcoming appointments.',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Cancel Session',exact:true})).toHaveCount(0);
  }else{
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading',{name:'Welcome back',exact:true})).toBeVisible();
    await expect(page.getByText('Sign in to manage your appointments — or run the studio.')).toBeVisible();
  }
  await page.goto('/contact');
  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole('heading',{name:'Ask anything.',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'practice@example.test',exact:true})).toHaveAttribute('href','mailto:practice@example.test');
  await expect(page.locator('form')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Message received.',exact:true})).toHaveCount(0);
  expect(mutations).toEqual([]);
});
