/** Commerce remains optional; browser return parameters are never proof of payment. */
import { expect,test } from '@playwright/test';

test('unverified purchase returns preserve cart and never claim order/package activation',async({page})=>{
  await page.route('**/api/trpc/**',async route=>{
    const names=new URL(route.request().url()).pathname.split('/api/trpc/')[1].split(',');
    const data:Record<string,unknown>={
      'auth.me':null,
      'booking.info':{businessName:'Synthetic QA',paymentMode:'zelle',smsTextLine:null},
      'shop.products':[{id:90001,name:'Synthetic item',priceCents:2500,description:'Fixture only',imageUrl:null,category:null,badge:null}],
      'packages.list':[],
      'shop.checkoutCart':{success:false,reason:'zelle',url:null,totalCents:2500},
    };
    if(names.some(name=>!(name in data))) return route.continue();
    await route.fulfill({contentType:'application/json',body:JSON.stringify(names.map(name=>({result:{data:{json:data[name]}}})))});
  });
  await page.goto('/shop');
  await page.getByRole('button',{name:'Add to Cart',exact:true}).click();
  await page.goto('/shop?purchase=success');
  await expect(page.getByText('Check your order status',{exact:true})).toBeVisible();
  await expect(page.getByText('Thank you — your order is confirmed!',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('yessie-cart')??'[]'))).toHaveLength(1);
  await page.getByRole('button',{name:/^Cart/}).click();
  await page.getByRole('button',{name:'Checkout',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Confirm your selection with us'})).toBeVisible();
  await expect(page.getByText(/has not placed an order, reserved items or activated a package/)).toBeVisible();
  await expect(page.getByRole('link',{name:'Contact us about this selection'})).toHaveAttribute('href','/contact');
  await expect(page.getByRole('img',{name:'Zelle QR code'})).toHaveCount(0);
  await page.goto('/packages?purchase=success');
  await expect(page.getByText('Check your package status',{exact:true})).toBeVisible();
  await expect(page.getByText('Your package is active.',{exact:true})).toHaveCount(0);
});
