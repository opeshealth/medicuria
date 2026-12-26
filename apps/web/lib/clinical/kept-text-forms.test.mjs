// Every form that joined or shortened typed clinical text before saving now keeps it whole or says that it is too long, before anything is sent.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../components/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
/** The part of a file from one text to the next. */
const part=(src,from,to)=>{const i=src.indexOf(from);assert.ok(i>=0,from);const j=src.indexOf(to,i+from.length);assert.ok(j>i,to);return src.slice(i,j);};

for(const [name,file,from,to] of [
 ["doctor: finish a task","dashboards/doctor/drawn/DoctorTasks.tsx","const markDone=","const events="],
 ["nurse: finish a task","nursing/NurseTaskPanel.tsx","const markDone=","const skipRound="],
 ["doctor: write a handover","dashboards/doctor/drawn/DoctorHandover.tsx","const bad=chosen.find","cmds.delete(sendKey)"],
 ["doctor: emergency intake","dashboards/doctor/drawn/DoctorTriageForms.tsx","export function EmergencyIntakeDrawn","return <form"],
 ["doctor: reassessment","dashboards/doctor/drawn/DoctorTriageForms.tsx","export function TriageReassessmentDrawn","return <form"],
 ["prescription","consultation/ConsultationDrawers.tsx","const indicationText=","const intent=\"rx \""],
 ["doctor document","clinical-documents/ClinicalDocuments.tsx","const text=[kind===","const named="],
 ["dispense despite an allergy","pharmacy/drawn/dispense.tsx","if(allergyHeld&&allergyNoted.current","allergyNoted.current=allergyWhy.trim()"],
])test(name+": refused when too long, never cut",()=>{
 const code=part(read(file),from,to);
 assert.ok(!/\.slice\(0,\s*\d{3,}/.test(code.replaceAll("changed.trim().slice(0,500)",""/* the short reason of a step; the whole text is in its note */)));
 assert.match(code,/(tooLong|linesTooLong)\(/);
});
test("emergency intake says it before the patient is registered",()=>{
 const code=part(read("dashboards/doctor/drawn/DoctorTriageForms.tsx"),"export function EmergencyIntakeDrawn","return <form");
 assert.ok(code.indexOf("tooLong(")<code.indexOf("fetch("));
});
test("the prescription is checked before the draft is saved",()=>{
 const src=read("consultation/ConsultationDrawers.tsx");
 assert.ok(src.indexOf("indicationText,390)")<src.indexOf('"draft",{commandId'));
});
test("nurse documents and the care plan send the whole text",()=>{
 const doc=part(read("clinical-documents/NurseDocumentCreate.tsx"),"const fullBody=","return <form");
 assert.ok(!doc.includes(".slice(0,8000)")&&doc.includes("tooLong(L,t.body,text,8000)"));
 const plan=read("nursing/NurseCarePlanForm.tsx"),content=part(plan,"export function carePlanContent","type PlanDoc");
 assert.ok(!content.includes(".slice("));
 for(const step of ["const create=","const saveDraft=","const revise="])assert.match(plan.slice(plan.indexOf(step),plan.indexOf(step)+900),/planTooLong\(|stopped\(/);
});
test("both nurse triage forms check what is typed",()=>{
 for(const f of ["nursing/NurseTriage.tsx","nursing/NurseTriageAgain.tsx"])assert.ok(read(f).includes("form.cc.trim()+form.since.trim()+form.tn.trim(),1500)"),f);
});
test("the two form kits refuse a field longer than the service keeps",()=>{
 assert.match(read("drawn-work/DrawnKit.tsx"),/x\.keep\?tooLong\(/);
 assert.match(read("dashboards/dw/dw.tsx"),/f\.keep&&x\.length>f\.keep/);
});
test("ward record: the limit of each form is not above what its save keeps",()=>{
 const spec=read("wards-maternity/ward-record-spec.ts"),keep=(form,field)=>{const f=part(spec," "+form+":{key:","]},"),at=f.indexOf('name:"'+field+'"');assert.ok(at>=0,form+"."+field);return Number(/keep:(\d+)/.exec(f.slice(at,at+260))?.[1]);};
 for(const [form,field,max] of [["note","n",1000],["planreview","n",480],["transfer","note",1000],["dcplan","summary",3000],["dcplan","meds",2000],["dcplan","followup",1000],["dcplan","pending",1000],["ama","risks",500],["dcundo","why",500],["death","cause",500],["dcback","why",1000]])
  assert.ok(keep(form,field)<=max,form+"."+field+" "+keep(form,field));
 assert.match(spec,/keep:x\.keep/);
});
test("blood bank: reaction signs, action taken and indication are whole or refused in both languages",()=>{
 const src=read("drawn-support/register/connect-blood.ts"),words=read("drawn-support/register/text.ts");
 assert.ok(!/\.slice\(0,(500|1000)\)/.test(src));
 for(const n of [300,500,1000]){assert.ok(src.includes("text_over_"+n));assert.match(words,new RegExp("text_over_"+n+":\\{en:.+fr:"));}
});
