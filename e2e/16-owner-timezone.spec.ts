/** Browser-timezone regressions. Every API is synthetic; no backend/providers needed. */
import { test, expect, type Page } from '@playwright/test';
import superjson from 'superjson';

type Call = { name: string; input: any };
type Block = { blockId: number; title: string; startTime: Date; endTime: Date; recurring: boolean };
function appointment(start: string, end?: string) {
  return { id: 990016, clientId: 990016, serviceType: 'Synthetic timezone visit',
    startTime: new Date(start), endTime: new Date(end ?? new Date(new Date(start).getTime()+3600000).toISOString()),
    durationMinutes: 60, price: 115, status: 'confirmed', notes: null, homework: null };
}
async function fixture(page: Page, clock: string, rows: ReturnType<typeof appointment>[] = [], blocks: Block[] = []) {
  const calls: Call[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:3000' && url.origin !== 'http://localhost:3000') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (!url.pathname.startsWith('/api/trpc/')) return route.fulfill({status:404,body:'Synthetic API only'});
    const names = decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const payload = route.request().method() === 'POST' ? route.request().postDataJSON() : JSON.parse(url.searchParams.get('input') ?? '{}');
    const results = names.map((name, index) => {
      const encoded = url.searchParams.has('batch') ? payload[index] : payload;
      const input = encoded?.json !== undefined ? superjson.deserialize<any>(encoded) : undefined;
      calls.push({name,input});
      let data: unknown;
      switch(name) {
        case 'auth.me': data = {id:990016,name:'Synthetic Owner',role:'admin',email:'owner@example.test'}; break;
        case 'appointments.list': data = rows; break;
        case 'packages.forAppointment': data = []; break;
        case 'clients.list': data = [{id:990016,name:'Synthetic Client'}]; break;
        case 'settings.get': data = {services:[{name:'Synthetic Massage',durationMinutes:60,price:115}]}; break;
        case 'appointments.readiness': data = rows.map(row=>({appointmentId:row.id,paymentLabel:'Zelle at visit',formsOnFile:1,activeForms:1,intakeComplete:true,intakeRequired:true})); break;
        case 'messages.inbox': data = []; break;
        case 'timeBlocks.list': data = blocks; break;
        case 'appointments.create': case 'appointments.update': case 'timeBlocks.create': data = {success:true,id:990017}; break;
        default: throw new Error(`Unmocked API: ${name}`);
      }
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({contentType:'application/json',body:JSON.stringify(url.searchParams.has('batch') ? results : results[0])});
  });
  await page.goto('/calendar');
  await expect(page.getByRole('button',{name:'New Appointment',exact:true})).toBeVisible();
  // Keep native Date intact: clock shims installed before TZDate loads can break
  // its subclass semantics. Navigate from the actual Central month instead.
  const current = await page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-US', {timeZone:'America/Chicago',year:'numeric',month:'numeric'}).formatToParts(new Date());
    return {year:Number(parts.find(p=>p.type==='year')!.value),month:Number(parts.find(p=>p.type==='month')!.value)};
  });
  const target = new Date(clock);
  const distance=(target.getUTCFullYear()-current.year)*12+target.getUTCMonth()+1-current.month;
  for(let i=0;i<Math.abs(distance);i++) await page.getByRole('button',{name:distance<0?'Previous month':'Next month'}).click();
  await page.getByRole('button',{name:clock.slice(0,10),exact:true}).click();
  await expect.poll(()=>calls.filter(c=>c.name==='timeBlocks.list').length).toBeGreaterThan(0);
  return calls;
}
async function openCreate(page: Page, date: string, time: string) {
  await page.getByRole('button',{name:'New Appointment',exact:true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').nth(0).click();
  await page.getByRole('option',{name:'Synthetic Client',exact:true}).click();
  await dialog.getByRole('combobox').nth(1).click();
  await page.getByRole('option',{name:/Synthetic Massage/}).click();
  await dialog.locator('input[type=date]').fill(date);
  await dialog.locator('input[type=time]').fill(time);
  return dialog;
}
for (const timezoneId of ['UTC', 'America/Chicago']) {
  test.describe(`owner calendar in ${timezoneId}`, () => {
    test.use({timezoneId});
    for (const season of [
      {name:'winter',date:'2026-12-04',instant:'2026-12-05T00:00:00.000Z',next:'2026-12-06T00:00:00.000Z',clock:'2026-12-04T18:00:00Z'},
      {name:'summer',date:'2026-07-04',instant:'2026-07-04T23:00:00.000Z',next:'2026-07-05T23:00:00.000Z',clock:'2026-07-04T18:00:00Z'},
    ]) {
      test(`${season.name} create submits Central 6PM`, async ({page}) => {
        const calls = await fixture(page,season.clock);
        const dialog = await openCreate(page,season.date,'18:00');
        await dialog.getByRole('button',{name:'Schedule Appointment',exact:true}).click();
        await expect(dialog).not.toBeVisible();
        const write = calls.filter(c=>c.name==='appointments.create');
        expect(write).toHaveLength(1);
        expect(write[0].input.startTime.toISOString()).toBe(season.instant);
        expect(write[0].input.endTime.getTime()-write[0].input.startTime.getTime()).toBe(3600000);
      });
      test(`${season.name} display and reschedule keep Central date and time`, async ({page}) => {
        const calls = await fixture(page,season.clock,[appointment(season.instant)]);
        const day = page.getByRole('button',{name:season.date,exact:true});
        await expect(day).toContainText('6:00');
        await day.click();
        const card = page.getByTestId('owner-appointment-990016');
        await expect(card).toContainText('6:00 PM — 7:00 PM');
        if (season.name === 'winter') {
          await page.getByRole('button',{name:'2026-12-05',exact:true}).click();
          await expect(card).not.toBeVisible();
          await day.click();
        }
        await card.getByRole('button',{name:'Reschedule',exact:true}).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.locator('input[type=date]')).toHaveValue(season.date);
        await expect(dialog.locator('input[type=time]')).toHaveValue('18:00');
        await dialog.locator('input[type=date]').fill(season.date.replace('-04','-05'));
        await dialog.getByRole('button',{name:'Move Appointment'}).click();
        await expect(dialog).not.toBeVisible();
        const write = calls.filter(c=>c.name==='appointments.update');
        expect(write).toHaveLength(1);
        expect(write[0].input.startTime.toISOString()).toBe(season.next);
        expect(write[0].input.endTime.getTime()-write[0].input.startTime.getTime()).toBe(3600000);
      });
    }
    test('weekly block cutoff and month query boundaries are Central',async ({page})=>{
      const calls = await fixture(page,'2026-12-04T18:00:00Z');
      await expect.poll(()=>calls.filter(c=>c.name==='timeBlocks.list').at(-1)?.input.from.toISOString()).toBe('2026-11-29T06:00:00.000Z');
      const initial = calls.filter(c=>c.name==='timeBlocks.list').at(-1)!.input;
      expect(initial.from.toISOString()).toBe('2026-11-29T06:00:00.000Z');
      expect(initial.to.toISOString()).toBe('2027-01-03T06:00:00.000Z');
      const appointmentRange = calls.find(c=>c.name==='appointments.list')!.input;
      expect(appointmentRange.from.toISOString()).toBe('2020-01-01T06:00:00.000Z');
      expect(appointmentRange.to.toISOString()).toBe('2030-12-31T06:00:00.000Z');
      await page.getByRole('button',{name:'Block Time',exact:true}).click();
      const dialog=page.getByRole('dialog');
      await dialog.locator('input[type=date]').fill('2026-12-04');
      await dialog.locator('input[type=time]').nth(0).fill('18:00');
      await dialog.locator('input[type=time]').nth(1).fill('19:00');
      await dialog.getByRole('checkbox').check();
      await dialog.locator('input[type=date]').nth(1).fill('2026-12-18');
      await dialog.getByRole('button',{name:'Block This Time'}).click();
      await expect(dialog).not.toBeVisible();
      const write=calls.find(c=>c.name==='timeBlocks.create')!.input;
      expect(write.startTime.toISOString()).toBe('2026-12-05T00:00:00.000Z');
      expect(write.endTime.toISOString()).toBe('2026-12-05T01:00:00.000Z');
      expect(write.until.toISOString()).toBe('2026-12-19T05:59:00.000Z');
      expect(write.weekly).toBe(true);
      await page.getByRole('button',{name:'Previous month'}).click();
      await expect.poll(()=>calls.filter(c=>c.name==='timeBlocks.list').at(-1)?.input.from.toISOString()).toBe('2026-11-01T05:00:00.000Z');
      expect(calls.filter(c=>c.name==='timeBlocks.list').at(-1)!.input.to.toISOString()).toBe('2026-12-06T06:00:00.000Z');
      await page.getByRole('button',{name:'Next month'}).click();
      await expect(page.getByRole('button',{name:'2026-12-04',exact:true})).toBeVisible();
    });
    test('overnight block displays on both overlapping Central days',async ({page})=>{
      await fixture(page,'2026-12-04T18:00:00Z',[],[{
        blockId:990016,title:'Synthetic overnight block',recurring:false,
        startTime:new Date('2026-12-05T05:30:00.000Z'),endTime:new Date('2026-12-05T07:30:00.000Z'),
      }]);
      for(const date of ['2026-12-04','2026-12-05']) {
        const day=page.getByRole('button',{name:date,exact:true});
        await expect(day).toContainText('11:30 blocked');
        await day.click();
        await expect(page.getByText('Synthetic overnight block',{exact:true})).toBeVisible();
        await expect(page.getByText('11:30 PM — 1:30 AM',{exact:true})).toBeVisible();
      }
      await page.getByRole('button',{name:'2026-12-06',exact:true}).click();
      await expect(page.getByText('Synthetic overnight block',{exact:true})).not.toBeVisible();
    });
    test('new gap and ambiguous fold times are rejected without a write',async ({page})=>{
      const calls=await fixture(page,'2026-03-08T18:00:00Z');
      const dialog=await openCreate(page,'2026-03-08','02:30');
      await dialog.getByRole('button',{name:'Schedule Appointment',exact:true}).click();
      await expect(page.getByText(/That time does not exist in America\/Chicago/)).toBeVisible();
      expect(calls.filter(c=>c.name==='appointments.create')).toHaveLength(0);
      await dialog.locator('input[type=date]').fill('2026-11-01');
      await dialog.locator('input[type=time]').fill('01:30');
      await dialog.getByRole('button',{name:'Schedule Appointment',exact:true}).click();
      await expect(page.getByText(/That time occurs twice in America\/Chicago/)).toBeVisible();
      expect(calls.filter(c=>c.name==='appointments.create')).toHaveLength(0);
    });
    test('unchanged existing second fold preserves seconds and actual end',async ({page})=>{
      const start='2026-11-01T07:30:42.123Z', end='2026-11-01T08:45:51.456Z';
      const calls=await fixture(page,'2026-11-01T18:00:00Z',[appointment(start,end)]);
      await page.getByRole('button',{name:'2026-11-01',exact:true}).click();
      await page.getByTestId('owner-appointment-990016').getByRole('button',{name:'Reschedule'}).click();
      const dialog=page.getByRole('dialog');
      await expect(dialog.locator('input[type=date]')).toHaveValue('2026-11-01');
      await expect(dialog.locator('input[type=time]')).toHaveValue('01:30');
      await dialog.getByRole('button',{name:'Move Appointment'}).click();
      await expect(dialog).not.toBeVisible();
      const writes=calls.filter(c=>c.name==='appointments.update');
      expect(writes).toHaveLength(1);
      expect(writes[0].input.startTime.toISOString()).toBe(start);
      expect(writes[0].input.endTime.toISOString()).toBe(end);
    });
  });
}
