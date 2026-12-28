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
test("discharge plan: the medicines to take home are proposed and sent whole, or refused, with a counter",()=>{
 const code=part(read("dashboards/doctor/drawn/DoctorAdtForms.tsx"),"export function DischargePlanningDrawn","export default ");
 assert.ok(!/\.slice\(0,/.test(code)&&code.includes("useState(medicines)"));
 // A box with maxLength cuts what is pasted into it without a word.
 for(const id of ["dp-follow","dp-needs","dp-meds","da-summary"])assert.ok(!/maxLength/.test(part(code,'<Field id="'+id+'"',"</Field>")),id);
 assert.ok(code.indexOf("tooLong(lang,t.planningTitle,folded,DISCHARGE_PLAN_MAX)")<code.indexOf('"encounter.submit_discharge_plan"'));
 assert.ok(code.indexOf("tooLong(lang,t.summary,summary.trim(),summaryRoom)")<code.indexOf("createNoteDraft("));
 assert.match(code,/<Left id="dp-left"/);assert.match(code,/<Left id="da-summary-left"/);
});
test("the reason of a stay's outcome is whole, refused, or a marked copy of a text kept whole",()=>{
 assert.ok(!/\.slice\(0,/.test(read("dashboards/doctor/drawn/ward-handoffs.ts")));
 const ward=read("wards-maternity/InpatientRecord.tsx"),propose=part(ward,"const propose=","const settle="),plan=part(ward,'if(k==="dcplan")','if(k==="ama")');
 assert.ok(!propose.includes(".slice(")&&propose.indexOf("tooLong(")<propose.indexOf('"outcome/"'));
 assert.ok(!/\.slice\(0,\d{3,4}\)/.test(plan.replace('(v.type??"").slice(0,120)',""/* a choice from a list */)));
 // A plan written by somebody else does not hold this summary: refused before the discharge is authorised.
 assert.ok(plan.indexOf("!t.planSent&&summary.length>STAY_REASON_MAX")<plan.indexOf('"encounter.authorize_discharge"'));
 const doctor=part(read("dashboards/doctor/drawn/DoctorInpatients.tsx"),"const signDischarge=","setDrawerMsg((end.ok");
 assert.ok(doctor.indexOf("!plansSent.has(planKey)")<doctor.indexOf("proposeStayOutcome("));
});
test("an allergy name that is too long is refused before the stay is saved",()=>{
 const care=read("wards-maternity/InpatientRecord.tsx");
 assert.ok(care.indexOf('"One allergy"')>0&&care.indexOf('"One allergy"')<care.indexOf('"stay-details/"+e,{idempotencyKey:cmd'));
});
test("handover, reminders, triage again and theatre keep the text or say what is missing",()=>{
 assert.ok(read("nursing/NurseHandoverRound.tsx").includes('line(b),1000,"round")'));
 assert.match(read("nursing/NursingWorkbench.tsx"),/wholeLines\(/);
 for(const f of ["nursing/NurseTaskPanel.tsx","dashboards/doctor/drawn/DoctorTasks.tsx"])assert.ok(!read(f).includes("words.slice(0,500)"),f);
 const again=read("nursing/NurseTriageAgain.tsx");assert.ok(!again.includes(".slice(0,2000)")&&again.includes("text,2000)"));
 assert.ok(read("surgery-and-theatre/PeriopCards.tsx").includes('2000,"operation")'));
 assert.match(read("drawn-work/DrawnKit.tsx"),/leftNear\(p\.lang/);
});
