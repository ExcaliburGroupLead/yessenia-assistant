import { describe, expect, it } from "vitest";
import { createRescheduleRequests } from "../client/src/lib/rescheduleRequests";
const old = "2026-12-07T21:00:00.000Z", next = "2026-12-07T22:00:00.000Z";
const key = `reschedule:2:${old}:${next}`;
function fixture() {
  const values = new Map<string,string>();
  let mode = "normal", sequence = 0;
  const store = {
    getItem(k:string) { if(mode==="read")throw Error("denied");return values.get(k) ?? null; },
    setItem(k:string,v:string) { if(mode==="quota")throw Error("quota");values.set(k,v); },
    removeItem(k:string) { if(mode==="cleanup")throw Error("denied");values.delete(k); },
  };
  const create = () => createRescheduleRequests(() => {if(mode==="access")throw Error("denied getter");return store;},()=>`id-${++sequence}`);
  return {values,create,setMode(v:string){mode=v;}};
}
describe("Account mount request identities",()=>{
  for(const mode of ["read","quota","access"])it(`${mode} retains identity and wins over recovered storage`,()=>{
    const f=fixture();f.setMode(mode);const r=f.create(),id=r.requestId(2,old,next);
    expect(r.requestId(2,old,next)).toBe(id);f.setMode("normal");f.values.set(key,"conflicting-receipt");
    expect(r.requestId(2,old,next)).toBe(id);expect(f.values.get(key)).toBe(id);
    expect(f.create().requestId(2,old,next)).toBe(id);
  });
  it("canonical offset timestamps identify the same exact operation",()=>{
    const f=fixture(),r=f.create(),id=r.requestId(2,old,next);
    expect(r.requestId(2,"2026-12-07T15:00:00-06:00","2026-12-07T16:00:00-06:00")).toBe(id);
    expect(f.values.size).toBe(1);
  });
  it("separates appointment, old start and new start",()=>{
    const r=fixture().create();expect(new Set([r.requestId(2,old,next),r.requestId(3,old,next),r.requestId(2,next,next),r.requestId(2,old,old)]).size).toBe(4);
  });
  it("reads a persisted receipt across mount/reload",()=>{
    const f=fixture();f.values.set(key,"persisted-id");expect(f.create().requestId(2,old,next)).toBe("persisted-id");
  });
  for(const mode of ["cleanup","access"])it(`${mode} cleanup cannot throw after success`,()=>{
    const f=fixture(),r=f.create();r.requestId(2,old,next);f.setMode(mode);expect(()=>r.complete(2,old,next)).not.toThrow();
  });
  it("normal completion clears only its own stored receipt",()=>{
    const f=fixture(),r=f.create();r.requestId(2,old,next);r.requestId(3,old,next);r.complete(2,old,next);expect(f.values.has(key)).toBe(false);expect(f.values.size).toBe(1);
  });
  it("does not promise cross-mount identity without persistence",()=>{
    const f=fixture();f.setMode("quota");expect(f.create().requestId(2,old,next)).not.toBe(f.create().requestId(2,old,next));expect(f.values.size).toBe(0);
  });
});
