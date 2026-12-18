import { beforeEach, expect, it, vi } from 'vitest';
import type { TrpcContext } from './_core/context';
vi.mock('./webhooks', async importOriginal => ({
  ...await importOriginal<typeof import('./webhooks')>(),
  upsertClientByEmail:vi.fn(),ingestAndProcess:vi.fn(),
}));
vi.mock('./db',async importOriginal=>({...await importOriginal<typeof import('./db')>(),updateClient:vi.fn()}));
import { upsertClientByEmail,ingestAndProcess } from './webhooks';
import { updateClient } from './db';
import { appRouter } from './routers';
const input={name:'Submitted visitor',email:'existing@example.com',phone:'7135550100',subject:'Question',message:'Synthetic inquiry'};
const caller=()=>appRouter.createCaller({user:null,req:{headers:{},protocol:'https'},res:{}} as TrpcContext);
beforeEach(()=>{vi.clearAllMocks();vi.mocked(upsertClientByEmail).mockResolvedValue(9);vi.mocked(ingestAndProcess).mockResolvedValue();});
it('does not let anonymous inquiry overwrite an existing client profile',async()=>{
  await expect(caller().contact.submit(input)).resolves.toEqual({success:true});
  expect(updateClient).not.toHaveBeenCalled();
  expect(ingestAndProcess).toHaveBeenCalledWith(expect.objectContaining({clientId:9,body:expect.stringContaining('Submitted phone (unverified): 7135550100')}));
});
it('waits for persistence pipeline completion before acknowledging success',async()=>{
  let finish!:()=>void;
  vi.mocked(ingestAndProcess).mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
  let acknowledged=false;
  const request=caller().contact.submit(input).then(()=>{acknowledged=true;});
  await new Promise(resolve=>setTimeout(resolve,0));
  expect(acknowledged).toBe(false);
  finish();await request;expect(acknowledged).toBe(true);
});
it('returns a clear sanitized failure instead of a false success',async()=>{
  vi.mocked(ingestAndProcess).mockRejectedValue(new Error('private database/provider diagnostic'));
  await expect(caller().contact.submit(input)).rejects.toThrow('We couldn’t finish processing your message');
});
