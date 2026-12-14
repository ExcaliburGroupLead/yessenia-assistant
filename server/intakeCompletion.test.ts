import {describe,it,expect} from 'vitest';
import {intakeTemplateCompleted} from './intakeCompletion';
describe('explicit intake recurrence',()=>{
 const submissions=[{templateId:1,appointmentId:null},{templateId:2,appointmentId:10}];
 it('preserves once and legacy completion',()=>{expect(intakeTemplateCompleted({id:1},submissions,11)).toBe(true);expect(intakeTemplateCompleted({id:1,recurrence:'once'},submissions)).toBe(true)});
 it('does not reuse historical or another visit for recurring requirements',()=>{expect(intakeTemplateCompleted({id:1,recurrence:'per_appointment'},submissions,10)).toBe(false);expect(intakeTemplateCompleted({id:2,recurrence:'per_appointment'},submissions,11)).toBe(false);expect(intakeTemplateCompleted({id:2,recurrence:'per_appointment'},submissions)).toBe(false)});
 it('accepts exact appointment submission',()=>{expect(intakeTemplateCompleted({id:2,recurrence:'per_appointment'},submissions,10)).toBe(true)});
});

import { requiresFullIntakeForAppointment, validateCheckinFields } from './intakeCompletion';
describe('explicit short check-in escalation',()=>{
 const templates=[{id:1,role:'full_intake',recurrence:'once'},{id:2,role:'visit_checkin',recurrence:'per_appointment'}];
 it('only explicit yes for the same appointment requests updated full intake',()=>{
   const answers=[{templateId:1,appointmentId:null},{templateId:2,appointmentId:10,responses:{newIssues:'yes'}}];
   expect(requiresFullIntakeForAppointment(templates,answers,10)).toBe(true);
   expect(requiresFullIntakeForAppointment(templates,answers,11)).toBe(false);
   expect(intakeTemplateCompleted(templates[0],answers,10,true)).toBe(false);
   expect(intakeTemplateCompleted(templates[0],[...answers,{templateId:1,appointmentId:10}],10,true)).toBe(true);
 });
 it('no and free text do not trigger clinical inference',()=>{
   expect(requiresFullIntakeForAppointment(templates,[{templateId:2,appointmentId:10,responses:{newIssues:'no',notes:'new pain'}}],10)).toBe(false);
 });
 it('owner must configure structured check-in field and recurrence',()=>{
   expect(()=>validateCheckinFields({role:'visit_checkin',recurrence:'once',fields:[]})).toThrow();
   expect(()=>validateCheckinFields({role:'visit_checkin',recurrence:'per_appointment',fields:[{id:'newIssues',type:'radio',required:true,options:['yes','no']}]})).not.toThrow();
   expect(()=>validateCheckinFields({role:'general',fields:[]})).not.toThrow();
 });
});
