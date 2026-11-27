import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TrpcContext } from './_core/context';
vi.mock('./db',async original=>({...await original<typeof import('./db')>(),
  getBusinessSettings:vi.fn(async()=>({paymentMode:'zelle',services:[{name:'Synthetic massage',durationMinutes:60,price:100}]})),
  createAppointmentChecked:vi.fn(async()=>({insertId:91})), getClientById:vi.fn(async()=>({id:81,name:"Synthetic owner client",email:null})),
  createNotification:vi.fn(),listIntakeTemplates:vi.fn(async()=>[]),getAppointmentIntakePath:vi.fn(async()=>null),markWaitlistBooked:vi.fn(),
}));
vi.mock('./publicBooking',()=>({findPublicBookingReplay:vi.fn(async()=>undefined),createPublicBooking:vi.fn(async(input:any)=>({appointment:{id:91,clientId:81,startTime:input.startTime},createdClient:true,replayed:false}))}));
vi.mock('./aiBooking',async original=>({...await original<typeof import('./aiBooking')>(),computeOpenSlots:vi.fn(async()=>[{time:'2030-01-05T00:00:00.000Z',label:'6:00 PM'}])}));
vi.mock('./_core/notification',()=>({notifyOwner:vi.fn(async()=>true)}));
vi.mock('./webhooks',async original=>({...await original<typeof import('./webhooks')>(),sendAppointmentConfirmation:vi.fn(),maybeConfirmAppointment:vi.fn(async()=>undefined)}));
import {appRouter} from './routers';
import {notifyOwner} from './_core/notification';
import {createNotification,createAppointmentChecked} from './db';
import {createPublicBooking} from './publicBooking';
import {computeOpenSlots} from './aiBooking';
import {formatCentralDate,formatCentralTime} from './_core/time';
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("TZ","UTC");});
afterEach(()=>vi.unstubAllEnvs());
it.each([false,true])('guest consent=%s preserves instant and renders both owner alerts in Central under UTC',async smsConsent=>{
  expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
  const instant=new Date('2030-01-05T00:00:00.000Z');
  const result=await appRouter.createCaller({user:null,req:{headers:{host:'localhost'},protocol:'http'},res:{}} as TrpcContext).booking.create({
    name:'Synthetic guest',phone:'7135550100',email:'guest@example.com',serviceName:'Synthetic massage',durationMinutes:60,price:100,startTime:instant.toISOString(),smsConsent,bookingRequestId:'97d51369-71a9-431a-a12a-f3223b650609',
  });
  expect(createPublicBooking).toHaveBeenCalledTimes(1);
  expect(createPublicBooking).toHaveBeenCalledWith(expect.objectContaining({smsConsent,startTime:instant}));
  expect(result.startTime).toBe(instant.toISOString());
  expect(computeOpenSlots).toHaveBeenCalledWith('2030-01-04',60);
  const when=`${formatCentralDate(instant)} at ${formatCentralTime(instant)}`;
  expect(when).toBe('Friday, January 4 at 6:00 PM');
  expect(notifyOwner).toHaveBeenCalledWith(expect.objectContaining({content:`Synthetic massage on ${when}`}));
  expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({type:'booking_alert',body:`Online booking: Synthetic guest — Synthetic massage on ${when}`}));
});

it.each([
  ['2026-12-05T00:00:00.000Z','Friday, December 4 at 6:00 PM'],
  ['2026-07-04T23:00:00.000Z','Saturday, July 4 at 6:00 PM'],
])('admin-create push uses Central in UTC runtime: %s',async(iso,when)=>{
  const startTime=new Date(iso),endTime=new Date(startTime.getTime()+3600000);
  await appRouter.createCaller({user:{id:1,role:'admin'},req:{headers:{}},res:{}} as TrpcContext).appointments.create({clientId:81,serviceType:'Synthetic massage',durationMinutes:60,startTime,endTime});
  expect(createAppointmentChecked).toHaveBeenCalledWith(expect.objectContaining({startTime,endTime,durationMinutes:60}));
  expect(notifyOwner).toHaveBeenCalledWith(expect.objectContaining({content:`Synthetic massage on ${when}`}));
});
