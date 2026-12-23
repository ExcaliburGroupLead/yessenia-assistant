/** Real reminder worker, synthetic mutable DB, deferred mocked provider acceptance. */
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({list:vi.fn(),client:vi.fn(),update:vi.fn(),mark:vi.fn(),current:vi.fn(),notification:vi.fn(),sms:vi.fn(),email:vi.fn()}));
vi.mock('./db',()=>({listAppointments:m.list,getClientById:m.client,updateAppointment:m.update,markAppointmentReminderSent:m.mark,isAppointmentReminderCurrent:m.current,createNotification:m.notification,canSendSmsTo:()=>true,getBusinessSettings:async()=>({businessName:'Synthetic Practice',paymentMode:'zelle'})}));
vi.mock('./integrations/twilio',async original=>({...await original<typeof import('./integrations/twilio')>(),isTwilioConfigured:()=>true,sendSms:m.sms}));
vi.mock('./integrations/resend',()=>({isResendConfigured:()=>true,sendResendEmail:m.email}));
vi.mock('./integrations/gmail',async original=>({...await original<typeof import('./integrations/gmail')>(),sendEmail:vi.fn(()=>{throw new Error('Unexpected Gmail provider');})}));
import {sendPendingReminders} from './webhooks';
const A='2026-11-30T20:00:00.000Z',B='2026-11-30T22:00:00.000Z';
function visit(){return {id:7,clientId:9,startTime:new Date(A),endTime:new Date(Date.parse(A)+3600000),effectRevision:0,serviceType:'Synthetic Massage',durationMinutes:60,price:115,status:'confirmed',reminderSentAt:null as Date|null};}
let row:ReturnType<typeof visit>;
function matches(observed:ReturnType<typeof visit>){return row.id===observed.id&&row.clientId===observed.clientId&&row.effectRevision===observed.effectRevision&&row.startTime.getTime()===observed.startTime.getTime()&&row.endTime.getTime()===observed.endTime.getTime()&&!['cancelled','no_show'].includes(row.status);}
function move(start:string){row={...row,startTime:new Date(start),endTime:new Date(Date.parse(start)+3600000),effectRevision:row.effectRevision+1,reminderSentAt:null};}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
function holdProvider(provider:typeof m.sms){const entered=deferred<void>(),accepted=deferred<{success:boolean;sid?:string;id?:string}>();provider.mockImplementationOnce(()=>{entered.resolve();return accepted.promise;});return {entered:entered.promise,accept:()=>accepted.resolve({success:true,sid:'synthetic-held-sms',id:'synthetic-held-email'})};}
beforeEach(()=>{
  vi.clearAllMocks();vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-30T16:00:00Z'));vi.stubEnv('PUBLIC_BASE_URL','https://synthetic.invalid');
  row=visit();
  m.list.mockImplementation(async({from,to})=>row.startTime>=from&&row.startTime<=to?[{...row}]:[]);
  m.client.mockResolvedValue({id:9,name:'Synthetic Client',phone:'+17135550199',email:'client@example.test',channel:'both'});
  m.current.mockImplementation(async observed=>matches(observed));
  m.mark.mockImplementation(async(observed,sentAt)=>{if(!matches(observed)||row.reminderSentAt!==null)return false;row.reminderSentAt=sentAt;return true;});
  // Only the unfixed baseline worker uses this unsafe write.
  m.update.mockImplementation(async(_id,patch)=>Object.assign(row,patch));
  m.sms.mockResolvedValue({success:true,sid:'synthetic-sms'});m.email.mockResolvedValue({success:true,id:'synthetic-email'});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
for(const roundTrip of [false,true])it(roundTrip?'A→B→A during SMS acceptance cannot mark the new revision':'A→B during SMS acceptance skips stale email and leaves moved visit eligible',async()=>{
  const held=holdProvider(m.sms);const pending=sendPendingReminders();await held.entered;
  const acceptedBody=m.sms.mock.calls[0][1];move(B);if(roundTrip)move(A);held.accept();await pending;
  expect.soft(row.reminderSentAt).toBeNull();expect.soft(m.email).not.toHaveBeenCalled();
  expect(m.notification.mock.calls[0][0]).toMatchObject({appointmentId:7,clientId:9,channel:'sms',body:acceptedBody,status:'sent'});
  expect(acceptedBody).toContain('2:00 PM');
  await sendPendingReminders();
  expect(m.sms).toHaveBeenCalledTimes(2);expect(m.email).toHaveBeenCalledTimes(1);
  expect(m.sms.mock.calls[1][1]).toContain(roundTrip?'2:00 PM':'4:00 PM');expect(row.reminderSentAt).not.toBeNull();
  await sendPendingReminders();expect(m.sms).toHaveBeenCalledTimes(2);expect(m.email).toHaveBeenCalledTimes(1);
});
it('move while email awaits acceptance records old body without marking moved slot',async()=>{
  m.client.mockResolvedValue({id:9,name:'Synthetic Client',email:'client@example.test',channel:'email'});
  const held=holdProvider(m.email);const pending=sendPendingReminders();await held.entered;
  const oldBody=m.email.mock.calls[0][0].text;move(B);held.accept();await pending;
  expect.soft(row.reminderSentAt).toBeNull();expect(m.notification.mock.calls[0][0]).toMatchObject({channel:'email',body:oldBody,status:'sent'});
  await sendPendingReminders();expect(m.email).toHaveBeenCalledTimes(2);expect(m.email.mock.calls[1][0].text).toContain('4:00 PM');expect(row.reminderSentAt).not.toBeNull();
});
it('normal both-channel pass accepts both once and preserves first marker',async()=>{
  await sendPendingReminders();expect(m.sms).toHaveBeenCalledTimes(1);expect(m.email).toHaveBeenCalledTimes(1);expect(m.mark).toHaveBeenCalledTimes(2);
  expect(await m.mark.mock.results[0].value).toBe(true);expect(await m.mark.mock.results[1].value).toBe(false);
  expect(row.reminderSentAt).toEqual(new Date());expect(m.notification).toHaveBeenCalledTimes(2);
  await sendPendingReminders();expect(m.sms).toHaveBeenCalledTimes(1);expect(m.email).toHaveBeenCalledTimes(1);expect(m.update).not.toHaveBeenCalled();
});
it('failed SMS still allows current email and marks its accepted delivery',async()=>{
  m.sms.mockResolvedValue({success:false});await sendPendingReminders();
  expect(m.sms).toHaveBeenCalledTimes(1);expect(m.email).toHaveBeenCalledTimes(1);expect(m.mark).toHaveBeenCalledTimes(1);expect(row.reminderSentAt).not.toBeNull();
  expect(m.notification).toHaveBeenCalledTimes(1);expect(m.notification.mock.calls[0][0].channel).toBe('email');
});
it('move during client lookup is rejected before either provider',async()=>{
  const entered=deferred<void>(),client=deferred<any>();m.client.mockImplementationOnce(()=>{entered.resolve();return client.promise;});
  const pending=sendPendingReminders();await entered.promise;move(B);client.resolve({id:9,name:'Synthetic',phone:'+17135550199',email:'client@example.test',channel:'both'});await pending;
  expect(m.sms).not.toHaveBeenCalled();expect(m.email).not.toHaveBeenCalled();expect(row.reminderSentAt).toBeNull();
});
for(const status of ['cancelled','no_show'])it(`${status} during SMS acceptance is not marked and suppresses later email`,async()=>{
  const held=holdProvider(m.sms);const pending=sendPendingReminders();await held.entered;row.status=status;held.accept();await pending;
  expect(row.reminderSentAt).toBeNull();expect(m.email).not.toHaveBeenCalled();expect(m.notification).toHaveBeenCalledTimes(1);
});
