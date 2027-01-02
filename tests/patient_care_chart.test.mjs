// Patient care chart: one page with everything given or done to a patient (medicines, measurements, nursing care, transfusions).
// Pure merge/sort/group helpers, the page route and BFF allow-list, no identifiers in links or browser storage, EN/FR parity.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(fileURLToPath(new URL("..",import.meta.url)));
const read=p=>readFileSync(resolve(root,p),"utf8");
const lib=await import(new URL("../apps/web/lib/care-chart/care-chart.mjs",import.meta.url).href);
const {CARE_CHART_TEXT}=await import(new URL("../apps/web/lib/care-chart/care-chart-text.mjs",import.meta.url).href);

const P="0b0b0b0b-1111-4222-8333-444444444444";
const E1="1c1c1c1c-1111-4222-8333-444444444444";
const E2="2d2d2d2d-1111-4222-8333-444444444444";
const A1="3e3e3e3e-1111-4222-8333-444444444444";
const D1="4f4f4f4f-1111-4222-8333-444444444444";
const D2="5a5a5a5a-1111-4222-8333-444444444444";
const D3="6b6b6b6b-1111-4222-8333-444444444444";
const D4="7c7c7c7c-1111-4222-8333-444444444444";
const T1="8d8d8d8d-1111-4222-8333-444444444444";
const T2="9e9e9e9e-1111-4222-8333-444444444444";
const T3="af0f0f0f-1111-4222-8333-444444444444";
const U1="b0101010-1111-4222-8333-444444444444";
const U2="c1212121-1111-4222-8333-444444444444";
const NOW=Date.parse("2026-12-07T12:00:00Z");

const page="apps/web/app/workforce/patients/care-chart/page.tsx";
const view="apps/web/components/care-chart/PatientCareChart.tsx";
const link="apps/web/components/care-chart/CareChartLink.tsx";

test("the page lives at a readable patient route with no identifier or module code in it",()=>{
 assert.equal(lib.CARE_CHART_PATH,"/workforce/patients/care-chart");
 assert.ok(existsSync(resolve(root,page)));
 assert.doesNotMatch(lib.CARE_CHART_PATH,/M\d{2}|S\d{2}|\[|\?/);
 assert.match(read(page),/bilingualTitle\("Patient care chart · Medicuria","Dossier de soins du patient · Medicuria"\)/);
});

test("the current visit is the open one, else the latest; outpatients without a visit still get a period",()=>{
 const rows=[
  {patientId:P,encounterId:E1,stage:"COMPLETED",revision:3,startedAt:"2026-11-01T08:00:00Z",updatedAt:"2026-11-02T08:00:00Z"},
  {patientId:P,encounterId:E2,stage:"ACTIVE",revision:1,startedAt:"2026-12-05T08:00:00Z",updatedAt:"2026-12-06T08:00:00Z"}
 ];
 assert.equal(lib.currentEncounter(rows).encounterId,E2);
 assert.equal(lib.currentEncounter([rows[0]]).encounterId,E1);
 assert.equal(lib.currentEncounter([]),null);
 assert.equal(lib.defaultPeriod(rows[1]),"visit");
 assert.equal(lib.defaultPeriod(null),"7d");
 const visit=lib.periodWindow("visit",NOW,rows[1]);
 assert.deepEqual(visit,{from:Date.parse("2026-12-05T08:00:00Z"),to:NOW});
 assert.deepEqual(lib.periodWindow("24h",NOW,null),{from:NOW-24*3600e3,to:NOW});
 assert.deepEqual(lib.periodWindow("72h",NOW,null),{from:NOW-72*3600e3,to:NOW});
 assert.deepEqual(lib.periodWindow("7d",NOW,null),{from:NOW-7*24*3600e3,to:NOW});
 assert.equal(lib.periodWindow("visit",NOW,null),null);
 assert.equal(lib.periodWindow("forever",NOW,null),null);
 // Visit: only the current visit. A period: open visits and visits touched in the window, most recent first, bounded.
 assert.deepEqual(lib.encountersToRead(rows,"visit",lib.periodWindow("visit",NOW,rows[1]),rows[1]),[E2]);
 assert.deepEqual(lib.encountersToRead(rows,"7d",lib.periodWindow("7d",NOW,null),rows[1]),[E2]);
 assert.deepEqual(lib.encountersToRead(rows,"7d",{from:Date.parse("2026-10-01T00:00:00Z"),to:NOW},rows[1]),[E2,E1]);
 const many=Array.from({length:9},(_,i)=>({...rows[0],encounterId:`${i}c1c1c1c-1111-4222-8333-444444444444`,updatedAt:`2026-12-0${i%5+1}T08:00:00Z`}));
 assert.equal(lib.encountersToRead(many,"7d",lib.periodWindow("7d",NOW,null),null).length,lib.MAX_ENCOUNTERS);
});

test("medication administration records keep what was recorded: dose, unit, route, time, who, given/held/refused/missed",()=>{
 const mar={patientId:P,doses:[
  {doseId:D1,medicationDisplay:"Ceftriaxone",doseValue:"1",unit:{system:"ucum",code:"g"},route:{system:"r",code:"IV"},scheduledAt:"2026-12-07T06:00:00Z",status:"ADMINISTERED",late:false,
   record:{outcome:"ADMINISTERED",occurredAt:"2026-12-07T06:10:00Z",doseValue:"1",doseUnitCode:"g",routeCode:"IV",siteCode:"LEFT_ARM",actorId:A1,reasonCode:null,entryMode:"REALTIME",medicationDisplay:"Ceftriaxone"}},
  {doseId:D2,medicationDisplay:"Paracetamol",doseValue:"500",unit:{code:"mg"},route:{code:"PO"},scheduledAt:"2026-12-07T08:00:00Z",status:"HELD",late:false,
   record:{outcome:"HELD",occurredAt:"2026-12-07T08:05:00Z",doseValue:null,doseUnitCode:null,routeCode:null,actorId:A1,reasonCode:"NIL_BY_MOUTH"}},
  {doseId:D3,medicationDisplay:"Heparin",doseValue:"5000",unit:{code:"[iU]"},route:{code:"SC"},scheduledAt:"2026-12-07T10:00:00Z",status:"DUE",late:true,record:null},
  {doseId:D4,medicationDisplay:"Insulin",doseValue:"4",unit:{code:"[iU]"},route:{code:"SC"},scheduledAt:"2026-12-07T18:00:00Z",status:"DUE",late:false,record:null}
 ]};
 const rows=lib.medicationEntries(mar,P);
 assert.equal(rows.length,3,"a dose that is not yet due is not something given or done");
 const given=rows.find(r=>r.key==="med:"+D1);
 assert.deepEqual([given.kind,given.status,given.title,given.amount,given.route,given.site,given.at,given.actor,given.timeKind],
  ["medication","given","Ceftriaxone","1 g","IV","LEFT_ARM","2026-12-07T06:10:00Z",A1,"done"]);
 const held=rows.find(r=>r.key==="med:"+D2);
 assert.equal(held.status,"held");assert.equal(held.reason,"NIL_BY_MOUTH");assert.equal(held.amount,"");
 const missed=rows.find(r=>r.key==="med:"+D3);
 assert.deepEqual([missed.status,missed.timeKind,missed.at,missed.amount,missed.actor],["missed","scheduled","2026-12-07T10:00:00Z","5000 [iU]",null]);
 assert.equal(lib.medicationEntries({patientId:P,doses:[{...mar.doses[1],record:{...mar.doses[1].record,outcome:"ADMINISTERED",enteredInError:true}}]},P)[0].status,"taken_back","an entry taken back is never shown as given");
 assert.equal(lib.medicationEntries({patientId:E1,doses:mar.doses},P),null,"an answer about another patient is refused");
 assert.equal(lib.medicationEntries({patientId:P},P),null);
 for(const [outcome,status] of [["REFUSED","refused"],["OMITTED","omitted"]])
  assert.equal(lib.medicationEntries({patientId:P,doses:[{...mar.doses[1],record:{...mar.doses[1].record,outcome}}]},P)[0].status,status);
});

test("measurements taken together become one entry; every value keeps its unit and status",()=>{
 const rows=[
  {id:T1,code:"BODY_TEMPERATURE",value:"38.1",unit:"°C",measuredAt:"2026-12-07T09:00:00Z",status:"VERIFIED",interpretation:"NOT_EVALUATED"},
  {id:T2,code:"HEART_RATE",value:"104",unit:"/min",measuredAt:"2026-12-07T09:00:00Z",status:"CAPTURED",interpretation:"NOT_EVALUATED"},
  {id:T3,code:"PAIN_SCORE",value:"6",unit:"/10",measuredAt:"2026-12-07T07:00:00Z",status:"VERIFIED",interpretation:"NOT_EVALUATED"},
  {id:"not-an-id",code:"HEART_RATE",value:"1",unit:"/min",measuredAt:"2026-12-07T07:00:00Z",status:"VERIFIED"}
 ];
 const {entries,values}=lib.observationEntries(rows,E1);
 assert.equal(values.length,3,"malformed rows are dropped");
 assert.equal(entries.length,2);
 const set=entries.find(e=>e.at==="2026-12-07T09:00:00Z");
 assert.equal(set.kind,"observation");
 assert.equal(set.status,"recorded","one value is not yet verified");
 assert.deepEqual(set.items.map(i=>[i.code,i.value,i.unit,i.status]),[["BODY_TEMPERATURE","38.1","°C","VERIFIED"],["HEART_RATE","104","/min","CAPTURED"]]);
 assert.equal(entries.find(e=>e.at==="2026-12-07T07:00:00Z").status,"verified");
 assert.equal(set.encounter,E1);
});

test("the measurement list covers every code the capture forms record and names each one in both languages",()=>{
 const capture=read("apps/web/components/observations/ObservationCapture.tsx");
 const presets=[...capture.matchAll(/\["([A-Z0-9_]+)","[^"]*","[^"]*","[^"]*"\]/g)].map(m=>m[1]);
 assert.ok(presets.length>=10);
 const triage=read("apps/web/lib/triage-vitals.mjs");
 const triageCodes=[...triage.matchAll(/code:"([A-Z0-9_]+)"/g)].map(m=>m[1]);
 const known=new Set(lib.OBSERVATION_CODES.map(c=>c.code));
 for(const code of [...presets,...triageCodes])assert.ok(known.has(code),code);
 for(const c of lib.OBSERVATION_CODES){assert.ok(c.en&&c.fr,c.code);}
 assert.equal(lib.measurementName("BODY_TEMPERATURE","fr"),"Température");
 assert.equal(lib.measurementName("LOCAL_CODE","en"),"LOCAL_CODE","an unknown code is shown as recorded");
});

test("nursing care uses the time and person of the event that completed it, and shows overdue care as missed",()=>{
 const tasks=[
  {taskId:T1,encounterId:E1,patientId:P,categoryDisplay:"Wound dressing",description:"Change dressing",status:"PERFORMED",dueAt:"2026-12-07T08:00:00Z",overdue:false},
  {taskId:T2,encounterId:E1,patientId:P,categoryDisplay:"Turn patient",description:"",status:"NOT_DONE",dueAt:"2026-12-07T09:00:00Z",overdue:false},
  {taskId:T3,encounterId:E1,patientId:P,categoryDisplay:"Mouth care",description:"",status:"PLANNED",dueAt:"2026-12-07T10:00:00Z",overdue:true},
  {taskId:U1,encounterId:E1,patientId:P,categoryDisplay:"Later",description:"",status:"PLANNED",dueAt:"2026-12-07T20:00:00Z",overdue:false},
  {taskId:U2,encounterId:E1,patientId:E2,categoryDisplay:"Other patient",description:"",status:"PERFORMED",dueAt:"2026-12-07T08:00:00Z",overdue:false}
 ];
 const details={[T1]:{events:[{type:"CREATED",actorId:A1,at:"2026-12-06T08:00:00Z"},{type:"PERFORMED",actorId:A1,at:"2026-12-07T08:20:00Z"}]},
  [T2]:{events:[{type:"NOT_DONE",actorId:A1,at:"2026-12-07T09:10:00Z",reasonCode:"PATIENT_ASLEEP"}]}};
 const rows=lib.nursingEntries(tasks,details,P);
 assert.equal(rows.length,3);
 const done=rows.find(r=>r.key==="task:"+T1);
 assert.deepEqual([done.status,done.at,done.actor,done.timeKind,done.title,done.detail],["done","2026-12-07T08:20:00Z",A1,"done","Wound dressing","Change dressing"]);
 const notDone=rows.find(r=>r.key==="task:"+T2);
 assert.deepEqual([notDone.status,notDone.reason],["not_done","PATIENT_ASLEEP"]);
 const missed=rows.find(r=>r.key==="task:"+T3);
 assert.deepEqual([missed.status,missed.timeKind,missed.at],["missed","due","2026-12-07T10:00:00Z"]);
 // Without the detail read, the due time is shown and labelled as such.
 assert.equal(lib.nursingEntries(tasks,{},P).find(r=>r.key==="task:"+T1).timeKind,"due");
 assert.deepEqual(lib.tasksNeedingDetail(tasks,P),[T1,T2]);
});

test("transfusions are only the units given or issued to this patient",()=>{
 const units=[
  {unitId:U1,unitRef:"DON-123",productCode:"RBC",groupCode:"O_POS",state:"ADMINISTERED",reservation:{patientRef:P,reactionOpen:false,issuedAt:"2026-12-07T05:00:00Z"}},
  {unitId:U2,unitRef:"DON-456",productCode:"FFP",groupCode:"A_POS",state:"ISSUED",reservation:{patientRef:P,reactionOpen:true,issuedAt:"2026-12-07T11:00:00Z"}},
  {unitId:T1,unitRef:"DON-789",productCode:"PLT",groupCode:"B_POS",state:"ADMINISTERED",reservation:{patientRef:E2}}
 ];
 const traces={[U1]:[{action:"ISSUE",toState:"ISSUED",actorId:A1,occurredAt:"2026-12-07T05:00:00Z"},{action:"ADMINISTER",toState:"ADMINISTERED",actorId:A1,occurredAt:"2026-12-07T05:30:00Z",patientRef:P}]};
 assert.deepEqual(lib.patientUnits(units,P).map(u=>u.unitId),[U1,U2]);
 const rows=lib.transfusionEntries(units,traces,P);
 assert.equal(rows.length,2);
 const given=rows.find(r=>r.key==="unit:"+U1);
 assert.deepEqual([given.kind,given.status,given.at,given.actor,given.title],["transfusion","given","2026-12-07T05:30:00Z",A1,"RBC · O_POS"]);
 const issued=rows.find(r=>r.key==="unit:"+U2);
 assert.deepEqual([issued.status,issued.flag],["issued","reaction"]);
 assert.ok(!JSON.stringify(rows).includes("DON-"),"the donation number is not carried into the chart");
});

test("merging de-duplicates, sorts newest first, keeps the window and groups by the hospital's day",()=>{
 const a={key:"med:1",kind:"medication",at:"2026-12-06T23:30:00Z"};
 const b={key:"task:1",kind:"nursing",at:"2026-12-07T01:00:00Z"};
 const c={key:"obs:1",kind:"observation",at:"2026-11-01T01:00:00Z"};
 const merged=lib.mergeEntries([[a,c],[b,a]]);
 assert.deepEqual(merged.map(e=>e.key),["task:1","med:1","obs:1"]);
 assert.deepEqual(lib.inWindow(merged,{from:Date.parse("2026-12-01T00:00:00Z"),to:NOW}).map(e=>e.key),["task:1","med:1"]);
 assert.deepEqual(lib.byKinds(merged,new Set(["nursing"])).map(e=>e.key),["task:1"]);
 assert.deepEqual(lib.byKinds(merged,new Set()).map(e=>e.key),["task:1","med:1","obs:1"],"no kind chosen means all kinds");
 assert.deepEqual(lib.kindCounts(merged),{medication:1,observation:1,nursing:1,transfusion:0,other:0});
 // 23:30 UTC on the 6th is already the 7th in Lagos (UTC+1): both entries fall on one hospital day.
 const days=lib.groupByDay(merged.slice(0,2),"Africa/Lagos");
 assert.deepEqual(days.map(d=>[d.day,d.entries.length]),[["2026-12-07",2]]);
 assert.deepEqual(lib.groupByDay(merged.slice(0,2),"UTC").map(d=>d.day),["2026-12-07","2026-12-06"]);
 assert.deepEqual(lib.groupByDay(merged.slice(0,2),"Not/AZone").map(d=>d.day),["2026-12-07","2026-12-06"],"an unknown zone falls back to UTC");
});

test("a failing source is reported on its own: signed out, not permitted, switched off or unavailable",()=>{
 assert.equal(lib.failureOf(401,""),"login");
 assert.equal(lib.failureOf(403,""),"denied");
 assert.equal(lib.failureOf(404,""),"denied");
 assert.equal(lib.failureOf(503,"module_not_authorized"),"off");
 assert.equal(lib.failureOf(503,"cell_not_integrated"),"off");
 assert.equal(lib.failureOf(503,"blood_bank_not_configured"),"off");
 assert.equal(lib.failureOf(500,""),"unavailable");
 assert.equal(lib.failureOf(0,"offline"),"unavailable");
 assert.deepEqual(lib.combineReads([{ok:true},{ok:false,failure:"unavailable"}]),{phase:"ready",partial:true});
 assert.deepEqual(lib.combineReads([{ok:true},{ok:true}]),{phase:"ready",partial:false});
 assert.deepEqual(lib.combineReads([{ok:false,failure:"unavailable"},{ok:false,failure:"denied"}]),{phase:"denied",partial:false});
 assert.deepEqual(lib.combineReads([]),{phase:"ready",partial:false});
 const ui=read(view);
 // Each source keeps its own state; nothing is hidden because another source failed.
 assert.ok(ui.includes('(["medication","observation","nursing","transfusion"] as SourceKey[]).map(sourceLine)'));
 for(const setter of ["setMed(","setObs(","setCare(","setBlood("])assert.ok(ui.includes(setter),setter);
 assert.match(ui,/Promise\.allSettled/);
});

test("reads go only through the existing authenticated BFF routes; nothing calls a service directly",()=>{
 const ui=read(view);
 const urls=[...ui.matchAll(/["'`](\/api\/[^"'`$]*)/g)].map(m=>m[1]);
 assert.ok(urls.length>0);
 for(const u of urls)assert.match(u,/^\/api\/(clinical\/longitudinal\/|dose-administration\/proxy\/mar\/|nursing\/proxy\/(encounters\/|tasks\/)|blood-bank\/proxy\/(units|trace\/))/,u);
 assert.doesNotMatch(ui,/https?:\/\//);
 assert.doesNotMatch(ui,/method:"POST"|method:'POST'/);
 // The proxies the page relies on already allow these reads; no new route was added.
 const nursing=read("apps/web/lib/nursing/proxy-policy.ts");
 assert.match(nursing,/"encounters\/"\+U\+"\/tasks"/);assert.match(nursing,/"tasks\/"\+U/);
 assert.match(read("apps/web/lib/dose-administration/dose-administration-bff.mjs"),/mar:\{method:"GET",subject:"patient"/);
 const blood=read("apps/web/lib/blood-bank/proxy-policy.ts");
 assert.match(blood,/route==="units"/);assert.match(blood,/\(unit\|screening\|transfusion\|trace\)/);
 assert.match(read("apps/web/app/api/clinical/longitudinal/[patientId]/[encounterId]/[...resource]/route.ts"),/"observations"/);
});

test("no patient identifier is put in a link, the address bar or browser storage",()=>{
 for(const file of [view,link,page]){
  const src=read(file);
  assert.doesNotMatch(src,/localStorage|sessionStorage|document\.cookie|indexedDB/,file);
  assert.doesNotMatch(src,/[?&](patientId|encounterId)=/,file);
  assert.doesNotMatch(src,/history\.(push|replace)State/,file);
  assert.doesNotMatch(src,/console\.(log|info|warn|error)/,file);
 }
 const l=read(link);
 assert.match(l,/href=\{CARE_CHART_PATH\}/);
 assert.match(l,/setPatientHandoff/);assert.match(l,/setEncounterContext/);assert.match(l,/isEncounterNavigation/);
 assert.match(read(view),/takeHandedPatient/);
});

test("the chart is reachable from the visit overview, the bed board and the ward round",()=>{
 for(const file of ["apps/web/components/encounters/EncounterOverview.tsx","apps/web/components/beds/BedBoard.tsx","apps/web/components/beds/WardRoundsPanel.tsx"]){
  const src=read(file);
  assert.match(src,/import \{CareChartLink\} from "[./]+\/care-chart\/CareChartLink"/,file);
  assert.match(src,/<CareChartLink /,file);
 }
 const l=read(link);
 assert.match(l,/ClipboardList/,"the link has an icon");
 assert.match(l,/Care chart/);assert.match(l,/Feuille de soins/);
});

test("every English string has a French one and the page follows the one-h1 rule",()=>{
 const flat=(o,p="")=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==="object"?flat(v,p+k+"."):[p+k]);
 assert.deepEqual(flat(CARE_CHART_TEXT.fr).sort(),flat(CARE_CHART_TEXT.en).sort());
 for(const lang of ["en","fr"])for(const key of flat(CARE_CHART_TEXT[lang])){
  const v=key.split(".").reduce((o,k)=>o[k],CARE_CHART_TEXT[lang]);
  assert.ok(typeof v==="string"&&v.trim(),lang+" "+key);
 }
 for(const s of lib.STATUSES){assert.ok(CARE_CHART_TEXT.en.status[s]&&CARE_CHART_TEXT.fr.status[s],s);}
 for(const k of lib.KINDS){assert.ok(CARE_CHART_TEXT.en.kinds[k]&&CARE_CHART_TEXT.fr.kinds[k],k);}
 for(const p of lib.PERIODS){assert.ok(CARE_CHART_TEXT.en.periods[p]&&CARE_CHART_TEXT.fr.periods[p],p);}
 const ui=read(view);
 // The page's one h1 is drawn by the shared drawn head (record-detail/drawn-kit.tsx), once per variant, with the page title; the view mounts it once and writes no h1 of its own.
 assert.equal((ui.match(/<h1[ >]/g)||[]).length,0);
 assert.equal((ui.match(/<DrawnHead /g)||[]).length,1);
 assert.match(ui,/<DrawnHead [^>]*title=\{t\.title\}/);
 const kitHead=read("apps/web/components/record-detail/drawn-kit.tsx");
 const headBody=kitHead.slice(kitHead.indexOf("export function DrawnHead"));
 for(const line of headBody.split("\n").slice(1,5).filter(l=>l.trim().startsWith("if(v===")||l.trim().startsWith("return <")))assert.equal((line.match(/<h1>|<h1[ >]/g)||[]).length,1);
 assert.doesNotMatch(ui,/box-shadow|#[0-9a-fA-F]{3,6}\b/);
 const css=read("apps/web/components/care-chart/care-chart.module.css");
 assert.doesNotMatch(css,/box-shadow|gradient|#[0-9a-fA-F]{3,6}\b|rgb\(/);
 // The chart is a paper of the print engine: its own rows and values, never a picture of the page.
 assert.doesNotMatch(css,/@media print/);assert.match(ui,/printDocument\(\{kind:"report"/);assert.match(ui,/record:\{kind:"CARE_CHART",ref:patient\}/);assert.doesNotMatch(ui,/window\.print/);
 // Staff never see internal codes as words.
 assert.doesNotMatch(JSON.stringify(CARE_CHART_TEXT),/M0\d-S\d|M1\d-S\d/);
});
