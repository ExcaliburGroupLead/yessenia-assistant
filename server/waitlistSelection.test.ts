import {describe,expect,it} from 'vitest';
import {resolveSelection,type MenuService,type ResolvedSelection} from './pricing';
import {waitlistSelectionKey} from './waitlistSelection';
const menu:MenuService[]=[
  {name:'Synthetic Massage — 60 Min',durationMinutes:60,price:115},
  {name:'Synthetic Massage — 75 Min',durationMinutes:75,price:140},
  {name:'Suffixless Therapy',durationMinutes:60,price:125},
  {name:'Aroma',durationMinutes:5,price:15},
  {name:'Warm Stones',durationMinutes:10,price:20},
  {name:'Extended Focus',durationMinutes:15,price:25},
];
const base=menu[0].name;
const composed=`${base} · + Warm Stones + Aroma`;
const key=(services:MenuService[],name:string)=>waitlistSelectionKey(services,resolveSelection(services,name));
function changed(name:string,patch:Partial<MenuService>){return menu.map(entry=>entry.name===name?{...entry,...patch}:{...entry});}
describe('conservative waitlist selection metadata',()=>{
  it('keeps absent/unresolved selections null rather than guessing by display or duration',()=>{
    expect(waitlistSelectionKey(menu,null)).toBeNull();
    expect(key(menu,'Unknown Massage — 60 Min')).toBeNull();
    expect(key(menu,'Synthetic Massage')).toBeNull();
  });
  it('pins the persisted v1 canonical SHA256 format',()=>{
    const result=key(menu,composed);
    expect(result).toMatch(/^[a-f0-9]{64}$/);
    // Stable migration boundary: exact names/durations, version1, extras sorted by codepoint.
    expect(result).toBe('3e03f75cc743bdd8e1ef20c497810b8910e3330b77842f23fe15b065941516d0');
  });
  it('normalizes only resolved identity: suffixless service and valid composed alias match',()=>{
    expect(key(menu,'Suffixless Therapy')).toBe(key(menu,'Suffixless Therapy — 60 Min'));
    expect(key(menu,'Suffixless Therapy — 75 Min')).toBeNull();
  });
  it('menu and enhancement order do not change identity',()=>{
    expect(key(menu,composed)).toBe(key([...menu].reverse(),`${base} · + Aroma + Warm Stones`));
  });
  it('preserves repeated-enhancement multiplicity',()=>{
    const once=key(menu,`${base} · + Aroma`),twice=key(menu,`${base} · + Aroma + Aroma`);
    expect(once).not.toBeNull();expect(twice).not.toBeNull();expect(twice).not.toBe(once);
  });
  it('menu price changes do not invalidate the same selection',()=>{
    const repriced=menu.map((entry,index)=>({...entry,price:entry.price+100+index}));
    expect(key(repriced,composed)).toBe(key(menu,composed));
  });
  it('base rename conservatively changes identity even if duration/price match',()=>{
    const renamed=changed(base,{name:'Renamed Massage — 60 Min'});
    expect(key(renamed,'Renamed Massage — 60 Min · + Warm Stones + Aroma')).not.toBe(key(menu,composed));
  });
  it('base duration change changes identity even when the stored display name is unchanged',()=>{
    expect(key(changed(base,{durationMinutes:65}),composed)).not.toBe(key(menu,composed));
  });
  it('enhancement rename and duration changes conservatively change identity',()=>{
    expect(key(changed('Aroma',{name:'New Aroma'}),`${base} · + Warm Stones + New Aroma`)).not.toBe(key(menu,composed));
    expect(key(changed('Aroma',{durationMinutes:6}),composed)).not.toBe(key(menu,composed));
  });
  it('adding/removing enhancements changes identity',()=>{
    expect(key(menu,base)).not.toBe(key(menu,`${base} · + Aroma`));
    expect(key(menu,`${base} · + Aroma`)).not.toBe(key(menu,composed));
  });
  it('equal total duration never substitutes for exact service/enhancement identity',()=>{
    const a=resolveSelection(menu,'Synthetic Massage — 75 Min')!,b=resolveSelection(menu,`${base} · + Extended Focus`)!;
    expect(a.totalMinutes).toBe(b.totalMinutes);
    expect(waitlistSelectionKey(menu,a)).not.toBe(waitlistSelectionKey(menu,b));
  });
  it.each([60,90])('duplicate selected base name with duration %i is ambiguous',durationMinutes=>{
    const ambiguous=[...menu,{name:base,durationMinutes,price:999}];
    expect(key(ambiguous,composed)).toBeNull();
  });
  it('duplicate selected enhancement name is ambiguous even with different duration',()=>{
    expect(key([...menu,{name:'Aroma',durationMinutes:10,price:15}],composed)).toBeNull();
  });
  it('unselected duplicate names do not suppress an otherwise unambiguous key',()=>{
    const unrelated={name:'Unselected duplicate',durationMinutes:60,price:90};
    expect(key([...menu,unrelated,{...unrelated}],composed)).toBe(key(menu,composed));
  });
  it('rejects stale resolved selections when an entry was removed or its duration changed',()=>{
    const selected=resolveSelection(menu,composed)!;
    expect(waitlistSelectionKey(menu.filter(entry=>entry.name!=='Aroma'),selected)).toBeNull();
    expect(waitlistSelectionKey(changed('Aroma',{durationMinutes:6}),selected)).toBeNull();
  });
  it.each([0,-1,1.5,NaN,Infinity])('unusable selected duration %s stays conservatively null',durationMinutes=>{
    const invalid={name:'Invalid addon',durationMinutes,price:0};
    const selected:ResolvedSelection={base:menu[0],extras:[invalid],totalMinutes:60+durationMinutes,totalPrice:115};
    expect(waitlistSelectionKey([...menu,invalid],selected)).toBeNull();
  });
  it('normal raw selection preserves the same resolved key',()=>{
    const selected=resolveSelection(menu,composed)!;
    expect(waitlistSelectionKey(menu,selected,composed)).toBe(waitlistSelectionKey(menu,selected));
  });
  it('ignored trailing composition parts cannot acquire confident metadata',()=>{
    const raw=`${base} · + Aroma · + Warm Stones`;
    // Existing resolver intentionally unchanged: the metadata guard must reject
    // this lossy parse even though the resolver returns a selection.
    const selected=resolveSelection(menu,raw);
    expect(selected).not.toBeNull();expect(selected!.extras.map(extra=>extra.name)).toEqual(['Aroma']);
    expect(waitlistSelectionKey(menu,selected,raw)).toBeNull();
  });
  it('delimiter-bearing menu names cannot be confused with separate enhancements',()=>{
    const ambiguous=[...menu,{name:'Aroma + Warm Stones',durationMinutes:15,price:35}];
    const raw=`${base} · + Aroma + Warm Stones`;
    const selected=resolveSelection(ambiguous,raw)!;
    expect(selected.extras.map(extra=>extra.name)).toEqual(['Aroma','Warm Stones']);
    expect(selected.totalMinutes).toBe(75);
    expect(waitlistSelectionKey(ambiguous,selected,raw)).toBeNull();
    // An unrelated ambiguous name must not disable all normal menu matching.
    const plain=resolveSelection(ambiguous,base)!;
    expect(waitlistSelectionKey(ambiguous,plain,base)).toBe(waitlistSelectionKey(menu,plain,base));
  });
  it('does not mutate menu order or resolved enhancement order',()=>{
    const services=menu.map(entry=>({...entry}));const selected=resolveSelection(services,composed)!;
    const original=JSON.stringify({services,selected});waitlistSelectionKey(services,selected);
    expect(JSON.stringify({services,selected})).toBe(original);
  });
});
