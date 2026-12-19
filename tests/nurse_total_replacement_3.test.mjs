// <total-nurse-3> The nurse's drawn Record vital signs, Doctor's orders, Samples, repeat triage and Write handover (3-nurse.html,
// 13 Dec 2026). Pure rules plus source checks; synthetic only, never clinical acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {VITAL_CODES,againSteps,checkVitals,handoverBody,newsOf,vitalsCommands,WHY_NOT} from "../apps/web/lib/nursing/carry-out.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
const vitals=read("apps/web/components/nursing/NurseVitalsRecord.tsx");
const orders=read("apps/web/components/nursing/NurseDoctorOrders.tsx");
const samples=read("apps/web/components/nursing/NurseSamples.tsx");
const again=read("apps/web/components/nursing/NurseTriageAgain.tsx");
const triage=read("apps/web/components/nursing/NurseTriage.tsx");
const ho=read("apps/web/components/nursing/NurseWriteHandover.tsx");
const bench=read("apps/web/components/nursing/NursingWorkbench.tsx");
const dash=read("apps/web/components/dashboards/nurse/NurseDashboard.tsx");
const css=read("apps/web/components/nursing/nurse-carry-out.module.css");

const T={eVital:"Enter {l}",eWrong:"Check {l}",eBp:"bp",ePain:"pain",eOxygen:"oxygen",eAvpu:"avpu",eWeight:"weight",temp:"Temp",sys:"Sys",dia:"Dia",hr:"HR",rr:"RR",o2:"SpO2"};
const ok={t:"37",sys:"120",dia:"80",hr:"80",rr:"16",o2:"97",pain:"",oxygen:"ROOM_AIR",avpu:"A",wt:"",com:""};

test("routes: the five drawn pages open for the nurse only, in marked blocks",()=>{
 for(const line of ['if(nurse&&screenId==="M06-S01")return <NurseVitalsRecordRoute/>;','if(nurse&&screenId==="M08-S05")return <NurseDoctorOrders/>;',
  'if(nurse&&screenId==="M11-S03")return <NurseSamples/>;','if(nurse&&screenId==="M03-S04")return <NurseTriage again/>;'])assert.ok(page.includes(line),line);
 const begin=page.lastIndexOf("// <total-nurse-3> begin"),end=page.lastIndexOf("// <total-nurse-3> end");
 assert.ok(begin>0&&end>begin&&page.indexOf('screenId==="M03-S04")return <NurseTriage again/>')>begin);
 // 2026-12-19: the charge nurse (R07) and R57 share the nurse's real orders and samples pages; nobody else does.
 assert.match(dash,/\["R06","R07","R57"\]\.includes\(dashboardProfile\(state\.roleProfile\)\?\?""\)&&\(page==="orders"\|\|page==="samples"\)/);
 assert.match(bench,/if\(drawnOnly&&view==="M10-S04"&&writingHandover&&!locked\)return/);
 assert.match(triage,/data-nurse-triage-again="" onClick=/);
});

test("vitals: drawing's checks in order, NEWS2 questions, typing bounds",()=>{
 assert.equal(checkVitals(ok,T),"");
 assert.equal(checkVitals({...ok,t:""},T),"t:Enter Temp");
 assert.equal(checkVitals({...ok,hr:"900"},T),"hr:Check HR");
 assert.equal(checkVitals({...ok,dia:"130"},T),"dia:bp");
 assert.equal(checkVitals({...ok,pain:"11"},T),"pain:pain");
 assert.equal(checkVitals({...ok,oxygen:""},T),"oxygen:oxygen");
 assert.equal(checkVitals({...ok,avpu:""},T),"avpu:avpu");
 assert.deepEqual(VITAL_CODES.map(v=>v.id),["t","sys","dia","hr","rr","o2"]);
});

test("vitals: NEWS2 from lib/triage-news, oxygen scored, outside range listed",()=>{
 assert.equal(newsOf(ok).total,0);
 const sick=newsOf({...ok,rr:"26",o2:"90",oxygen:"SUPPLEMENTAL_OXYGEN",hr:"135"});
 assert.ok(sick.total>=7&&sick.response==="emergency");
 assert.ok(sick.outside.includes("RESPIRATORY_RATE"));
});

test("vitals: one M06 command set per reading, oxygen code, source with NEWS2, comment once",()=>{
 let n=0;const id=()=>"00000000-0000-4000-8000-"+String(++n).padStart(12,"0");
 const c=vitalsCommands({...ok,oxygen:"SUPPLEMENTAL_OXYGEN",com:"after walk"},"2026-12-13T08:00:00Z",id);
 assert.ok(c.some(x=>x.inputs.code==="SPO2_ON_OXYGEN"));
 assert.equal(c.filter(x=>x.operation==="observation.record_context").length,1);
 assert.ok(c.filter(x=>x.operation==="observation.attach_source").every(x=>/^MANUAL_ENTRY:NEWS2=\d+$/.test(x.inputs.source)));
 assert.equal(new Set(c.map(x=>x.commandId)).size,c.length,"a new command id for every command");
 assert.ok(c.some(x=>x.operation==="observation.capture_categorical"&&x.inputs.code==="CONSCIOUSNESS_AVPU"));
 assert.match(vitals,/CriticalAlert/);
});

test("orders: why-not reasons are valid M10 reason codes; Repeats hourly and ward orders say why they are off",()=>{
 assert.deepEqual(WHY_NOT.map(w=>w.code),["PATIENT_DECLINED","PATIENT_OFF_WARD","RESOURCE_UNAVAILABLE","UNSAFE_FOR_PATIENT"]);
 for(const w of WHY_NOT)assert.match(w.code,/^[A-Z][A-Z0-9_]{2,63}$/);
 assert.match(orders,/not-done/);assert.match(orders,/Tell the doctor/);assert.match(orders,/Go to bedside/);
});

test("samples: the laboratory's identity, read-back and container checks stay; one command id per intent",()=>{
 assert.match(samples,/identifiersVerified:\["NAME","BIRTH_DATE"\]/);
 assert.match(samples,/labelReadback:f\.readback/);
 assert.match(samples,/ACCESSION=\/\^LAB\[A-HJ-NP-Z2-9\]\{10\}\$\//);
 assert.match(samples,/commands\.current\[intent\]\?\?=uuidV4\(\)/);
 assert.match(samples,/label_mismatch/);
 for(const w of ["The patient said their name and date of birth, and they match","I labelled the tube at the bedside","Send to laboratory","Print label","Collect again","Tubes needed"])assert.ok(samples.includes(w),w);
 assert.ok(!/readback:str\(specimen/.test(samples),"the read-back is never filled from the expected number");
});

test("repeat triage: reassessment steps in order, priority after, M03-S04, Save new triage",()=>{
 assert.deepEqual(againSteps("x","r").map(s=>s.action),["REASSESSMENT_REQUESTED","REASSESSMENT_STARTED","REASSESSMENT_DOCUMENTED","REASSESSMENT_COMPLETED"]);
 assert.match(again,/action:"CLINICIAN_PRIORITY_REVISED"/);
 assert.match(again,/screen:"M03-S04"/);
 assert.match(again,/Save new triage/);assert.match(again,/repeat triage/);
 assert.match(again,/commandLedger\(/);
});

test("write handover: four SBAR parts required, drawn extras into What to do, 1000 characters at most",()=>{
 const w={eSituation:"s",eBackground:"b",eAssessment:"a",eTodo:"r",eLong:"long",lvLabel:"Condition",todoLabel:"To do",waitLabel:"Waiting for",shiftLabel:"Shift",generalLabel:"General message"};
 const note={patientId:"A0000000-0000-4000-8000-000000000001",s:"Fever",b:"Malaria",a:"Better",r:"Check temp",td:"bloods\n\nfluids",pd:"Lab",lvText:"Watch"};
 const r=handoverBody(note,{receiver:"B0000000-0000-4000-8000-000000000002",shift:"Day to Night",general:""},w);
 assert.equal(r.ok,true);
 assert.equal(r.body.recommendation,"Check temp\nCondition: Watch\nTo do: bloods; fluids\nWaiting for: Lab\nShift: Day to Night");
 assert.equal(r.body.patientId,note.patientId.toLowerCase());
 assert.deepEqual(handoverBody({...note,b:""},{receiver:"x",shift:"",general:""},w),{ok:false,field:"hob",words:"b"});
 assert.equal(handoverBody({...note,s:"x".repeat(1001)},{receiver:"x",shift:"",general:""},w).field,"hos");
 for(const words of ["Shift and receiver","Hand over to *","General message","To do (one per line)","Waiting for","Notes are pre-filled from the last handover you received. Update what changed.","Send handover","Save draft"])assert.ok(ho.includes(words),words);
 assert.match(ho,/nursingCall\("POST","encounters\/"\+n\.encounterId\+"\/handovers"/);
});

test("styles: tokens only, no raw colours, no shadows",()=>{
 assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css));
 assert.ok(!/box-shadow:\s*(?!none)/.test(css));
 assert.ok(!/gradient\(/.test(css));
});

test("English and French for every new text block",()=>{
 for(const [src,name] of [[samples,"SAMPLES_TEXT"],[again,"TRIAGE_AGAIN_TEXT"],[ho,"WRITE_HANDOVER_TEXT"]]){
  const block=src.slice(src.indexOf("export const "+name),src.indexOf("} as const;",src.indexOf("export const "+name)));
  const keys=lang=>[...block.slice(block.indexOf(lang+":{")).matchAll(/(?:^|[,{\n])\s*([a-zA-Z]+):/g)].map(m=>m[1]);
  assert.ok(block.includes("en:{")&&block.includes("fr:{"),name);
  assert.ok(keys("fr").length>5,name);
 }
});
