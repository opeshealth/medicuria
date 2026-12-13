// Ward round shared by nurse and doctor (drawings ward.js / ward2.js): the pure rules of components/nursing/ward-round.mjs and the source rules
// of the screen. Alert limits are never in the web app: a reading worries only through the hospital's reviewed alert or the platform NEWS2 response.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import * as wr from "../apps/web/components/nursing/ward-round.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=f=>readFileSync(path.join(root,f),"utf8");
const P="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",E="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const vitals={temp:"36.8",sbp:"120",dbp:"80",hr:"72",rr:"16",spo2:"97",avpu:"A"};

test("every check, field and choice has English and French words",()=>{
 const {en,fr}=wr.WARD_ROUND_TEXT;
 assert.deepEqual(Object.keys(en).sort(),Object.keys(fr).sort());
 for(const c of wr.CHECKS){
  assert.ok(en["check_"+c.id]&&fr["check_"+c.id],c.id);
  for(const f of c.fields){assert.ok(en[c.id+"_"+f.id]&&fr[c.id+"_"+f.id],c.id+"."+f.id);for(const o of f.options??[])assert.ok(en["opt_"+o]&&fr["opt_"+o],o);}
 }
});

test("the form is checked before sending; bounds are only what a field means",()=>{
 assert.equal(wr.validateCheck("vitals",vitals).ok,true);
 assert.equal(wr.validateCheck("vitals",{...vitals,temp:""}).errors.temp,"required");
 assert.equal(wr.validateCheck("vitals",{...vitals,hr:"abc"}).errors.hr,"number");
 assert.equal(wr.validateCheck("vitals",{...vitals,dbp:"130"}).errors.dbp,"dbpBelowSbp");
 assert.equal(wr.validateCheck("vitals",{...vitals,spo2:"101"}).errors.spo2,"range");
 assert.equal(wr.validateCheck("vitals",{...vitals,temp:"36,8"}).ok,true,"a decimal comma is accepted");
 assert.equal(wr.validateCheck("pain",{score:"11",site:"leg",quality:"SHARP",action:"NOTHING_NEEDED"}).errors.score,"range");
 assert.equal(wr.validateCheck("fluids",{}).errors.oral,"oneAmount");
 assert.equal(wr.validateCheck("fluids",{urine:"300"}).ok,true);
 assert.equal(wr.validateCheck("oxygen",{device:"NASAL_PRONGS",spo2:"95"}).errors.flow,"flowNeeded");
 assert.equal(wr.validateCheck("oxygen",{device:"ROOM_AIR",spo2:"95"}).ok,true);
 assert.equal(wr.validateCheck("nothing",{}).ok,false);
});

test("readings become the observation codes the capture screen already uses",()=>{
 const v=wr.observationEntries("vitals",{...vitals,onO2:true});
 assert.deepEqual(v.entries.map(e=>e.code),["BODY_TEMPERATURE","BP_SYSTOLIC","BP_DIASTOLIC","HEART_RATE","RESPIRATORY_RATE","SPO2_ON_OXYGEN","CONSCIOUSNESS_AVPU"]);
 assert.equal(v.entries.at(-1).categorical,true);
 assert.equal(wr.observationEntries("vitals",vitals).entries[5].code,"SPO2_ROOM_AIR");
 const o=wr.observationEntries("oxygen",{device:"ROOM_AIR",flow:"2",spo2:"94"});
 assert.deepEqual(o.entries.map(e=>e.code),["SPO2_ROOM_AIR"],"no flow on room air");
 assert.deepEqual(wr.observationEntries("fluids",{oral:"200",urine:"350"}).entries.map(e=>[e.code,e.value,e.unit]),[["FLUID_INTAKE_ORAL","200","mL"],["URINE_OUTPUT","350","mL"]]);
 assert.ok(wr.observationEntries("pain",{score:"6",site:"x".repeat(300),quality:"DULL",action:"POSITION_CHANGED"}).context.length<=256);
 for(const k of ["wound","drip","falls","incident","review"])assert.equal(wr.observationEntries(k,{}),null,k+" is not an observation");
 assert.deepEqual(wr.fluidTotals({oral:"200",iv:"500",urine:"300"}),{inMl:700,outMl:300,balance:400});
});

test("one draft per save: consecutive revisions, the context kept with each value, the same ids on a retry",()=>{
 let n=0;const newId=()=>`00000000-0000-4000-8000-${String(++n).padStart(12,"0")}`;
 const {entries,context}=wr.observationEntries("glucose",{value:"5.4",timing:"FASTING",action:"NONE"});
 const d=wr.buildCaptureDraft({entries,context,revision:7,source:"MANUAL_ENTRY:WARD_ROUND",boundary:"b",measuredAt:"2026-12-13T08:00:00.000Z",newId});
 assert.deepEqual(d.commands.map(c=>c.operation),["observation.capture_numeric","observation.attach_source","observation.record_context","observation.request_verification"]);
 assert.deepEqual(d.commands.map(c=>c.expectedRevision),[7,8,9,10]);
 assert.equal(d.observations.length,1);assert.equal(d.next,0);
 assert.ok(d.commands.every(c=>c.inputs.observationId===d.observations[0].observationId));
 assert.equal(new Set(d.commands.map(c=>c.commandId)).size,4);
});

test("worry comes from the hospital's alert or the NEWS2 response, never from a limit in the web app",()=>{
 assert.equal(wr.newsFor({...vitals,rr:""}),null,"no score until every reading is typed");
 assert.equal(wr.newsFor(vitals).response,"routine");
 const bad=wr.newsFor({...vitals,rr:"30",spo2:"88",hr:"135",avpu:"V"});
 assert.equal(bad.response,"emergency");
 const alert={alertId:P,kind:"CRITICAL",version:1,resolved:false,escalatedAt:null};
 assert.equal(wr.worryOf({alerts:[{observationId:E,read:"ok",alert}]}).worrying,true);
 assert.equal(wr.worryOf({alerts:[{observationId:E,read:"ok",alert}]}).notEscalated.length,1);
 assert.equal(wr.worryOf({alerts:[{observationId:E,read:"ok",alert:{...alert,kind:"INTERPRETATION_UNAVAILABLE"}}]}).worrying,false);
 assert.equal(wr.worryOf({alerts:[{observationId:E,read:"failed",alert:null}]}).unread,true,"a failed read is never 'no alert'");
 assert.equal(wr.worryOf({news:bad}).worrying,true);
 assert.equal(wr.worryOf({news:wr.newsFor(vitals)}).worrying,false);
 const src=read("apps/web/components/nursing/ward-round.mjs")+read("apps/web/components/nursing/WardRound.tsx");
 assert.doesNotMatch(src,/(temp|sys|sbp|hr|rr|o2|spo2|glucose|score)\)?\s*(>=|<=|>|<)\s*\d/i,"no vital-sign threshold in the web app");
});

test("checks per patient: the plan when the API answers, every check for the role until then",()=>{
 const none=wr.checksFor("nurse",{phase:"not_available"});
 assert.equal(none.planKnown,false);assert.ok(!none.ids.includes("review"));assert.ok(none.ids.includes("wound"));
 assert.ok(wr.checksFor("doctor",null).ids.includes("review"));
 const plan=wr.checksFor("nurse",{phase:"ready",checks:[{kind:"vitals",dueAt:"2026-12-13T12:00:00Z"},{kind:"wound"},{kind:"bogus"}]});
 assert.deepEqual(plan.ids,["vitals","wound","incident"]);assert.equal(plan.planKnown,true);assert.equal(plan.due.vitals,"2026-12-13T12:00:00Z");
 assert.equal(wr.reasonError(" a "),"reasonShort");assert.equal(wr.reasonError("x".repeat(301)),"reasonLong");assert.equal(wr.reasonError("New wound on the heel"),null);
 assert.ok(!wr.ADDABLE.includes("incident")&&!wr.ADDABLE.includes("review"));
});

test("beds in order, the next bed, and the parts without an API answer honestly",async()=>{
 const beds=[{bed:"10",patientId:P,encounterId:E},{bed:"2",patientId:E,encounterId:P},{bed:"3",patientId:null,encounterId:null}];
 assert.deepEqual(wr.roundBeds(beds).map(b=>b.bed),["2","10"]);
 assert.equal(wr.nextBed(beds,E).bed,"10");assert.equal(wr.nextBed(beds,P),null);
 assert.deepEqual(await wr.readWardChecks(E),{phase:"not_available"});
 for(const f of [wr.addWardCheck,wr.recordWardCheckEntry,wr.requestDoctorCall])assert.deepEqual(await f(E,{}),{ok:false,error:"not_available_yet"});
 for(const k of ["readChecks","addCheck","recordEntry","doctorCall"])assert.match(wr.MISSING_API[k].path,/^\/api\/v1\/clinical\/nursing\/encounters\/\{encounterId\}\//);
});

test("the screen: one design system, one CriticalAlert, patient list rows, nothing it may not show",()=>{
 const tsx=read("apps/web/components/nursing/WardRound.tsx"),css=read("apps/web/components/nursing/ward-round.module.css");
 assert.doesNotMatch(tsx,/style=\{/);assert.doesNotMatch(tsx,/#[0-9a-f]{6}\b/i);
 assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b/i);assert.doesNotMatch(css,/shadow|gradient/i);assert.deepEqual([...new Set(css.match(/\d+px/g))].sort(),["1px","2px","767px"],"tokens only: 1px borders, 2px focus, the phone breakpoint");
 assert.match(tsx,/<table className="list-rows"/);assert.match(tsx,/<CriticalAlert id="ward-round-worry"/);assert.match(tsx,/<PatientBanner /);
 assert.match(tsx,/observation-commands/);assert.match(tsx,/observation-governance\/alerts\/\$\{encodeURIComponent\(a\.alertId\)\}\/escalate/);
 assert.match(tsx,/fieldset className=\{styles\.fields\} disabled=\{missing\|\|busy\}/,"checks without an API stay disabled");
 const home=read("apps/web/components/dashboards/nurse/NurseDashboard.tsx");
 assert.match(home,/<WardRound lang=\{lang\} role="nurse"/);assert.match(home,/<WardRoundsPanel/,"the existing rounds log stays");
 assert.match(home,/data-nurse-today/);assert.match(home,/data-nurse-triage-list/);
}
);

test("the ward round is a registered screen with a plain address, reached from the nurse's and the doctor's inpatient menus",()=>{
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 const screen=canon.screen_register.find(s=>s.id==="M04-S08");
 assert.equal(screen.path,"/workforce/admissions/ward-round");assert.equal(screen.en,"Ward round");assert.equal(screen.fr,"Tournée du service");
 assert.equal(canon.byId["M04-S08"].path,screen.path);
 const catalog=JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
 const m04=catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M04");
 assert.deepEqual(m04.screens.find(s=>s.id==="M04-S08"),{id:"M04-S08",en:"Ward round",fr:"Tournée du service",route:"/workforce/admissions/ward-round"});
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 const has=(role,group)=>nav.roles[role].groups.find(g=>g.en===group).ids.includes("M04-S08");
 assert.ok(has("R06","Inpatients"),"nurse menu");assert.ok(has("R01","Inpatients"),"doctor menu, IPD · Inpatients");assert.ok(has("R03","Ward patients"),"inpatient physician menu");
 assert.ok(nav.sections.R01.find(s=>s.en==="IPD · Inpatients").groups.includes("Inpatients"));
 const jobs=JSON.parse(read("apps/web/lib/app-shell/job-nav.json"));
 for(const job of ["JOB-NURSE","JOB-DOCTOR"])assert.ok(jobs.roles[job].groups.some(g=>g.ids.includes("M04-S08")),job);
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/screenId==="M04-S08"\)return <><ScreenHeading screenId=\{screenId\}\/><WardRoundPage role=\{wardRoundRole\(dashboardProfile\(shellState\.roleProfile\)\)\}\/><\/>/);
 assert.match(read("apps/web/components/nursing/WardRound.tsx"),/export function WardRoundPage\(\{role="nurse"\}[^)]*\)\{\n const \[lang\]=useShellLanguage\(\);/);
});

test("a doctor's menu gets the doctor's round; any other or unknown role gets the nurse's",()=>{
 for(const menu of ["R01","R02","R03","R04","R20"])assert.equal(wr.wardRoundRole(menu),"doctor",menu);
 for(const menu of ["R06","R07","R05","R57",null,undefined,"","JOB-DOCTOR"])assert.equal(wr.wardRoundRole(menu),"nurse",String(menu));
});
