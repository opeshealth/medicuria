// Ward round shared by nurse and doctor (drawings ward.js / ward2.js): the pure rules of components/nursing/ward-round.mjs, its M10 ward-check
// client functions (against a fake nursing call) and the source rules of the screen. Alert limits are never in the web app: a reading worries
// only through the hospital's reviewed alert, the platform NEWS2 response, or the server's answer for a ward-check entry.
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
 // Launch test IP2: the values no living person can have are refused for every sign, by the rule triage uses; an unusual one is asked about once.
 for(const [id,value] of [["temp","50"],["temp","50,0"],["temp","12"],["sbp","301"],["dbp","201"],["hr","400"],["rr","151"],["spo2","101"]])
  assert.equal(wr.validateCheck("vitals",{...vitals,[id]:value}).errors[id],"range",id+" "+value);
 assert.equal(wr.validateCheck("oxygen",{device:"NASAL_PRONGS",flow:"71",spo2:"95"}).errors.flow,"range");
 assert.equal(wr.validateCheck("vitals",{...vitals,temp:"26"}).ok,true);
 assert.deepEqual(wr.unusualFields("vitals",{...vitals,temp:"26",hr:"0"}),["temp","hr"]);
 assert.deepEqual(wr.unusualFields("vitals",vitals),[]);
 assert.equal(wr.validateCheck("pain",{score:"11",site:"leg",quality:"SHARP",action:"NOTHING_NEEDED"}).errors.score,"range");
 assert.equal(wr.validateCheck("fluids",{}).errors.oral,"oneAmount");
 assert.equal(wr.validateCheck("fluids",{urine:"300"}).ok,true);
 assert.equal(wr.validateCheck("oxygen",{device:"NASAL_PRONGS",spo2:"95"}).errors.flow,"required","litres per minute is required, as drawn");
 assert.equal(wr.validateCheck("oxygen",{device:"ROOM_AIR",flow:"0",spo2:"95"}).ok,true);
 assert.equal(wr.validateCheck("wound",{site:"leg",kind:"SURGICAL",length:"6",width:"2",look:"CLEAN_HEALING",exudate:"NONE",smell:"NO",pain:"2.5",dressing:"gauze",nextChange:"TOMORROW"}).errors.pain,"range","wound pain is a whole number");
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
 assert.deepEqual(d.commands.map(c=>[c.operation,c.expectedRevision]),[["observation.capture_vitals",7]],"one save, one command");
 const [r]=d.commands[0].inputs.readings;
 assert.equal(d.observations.length,1);assert.equal(d.next,0);assert.equal(r.observationId,d.observations[0].observationId);
 assert.equal(r.context,context);assert.equal(d.commands[0].inputs.source,"MANUAL_ENTRY:WARD_ROUND");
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

test("the drawn forms: field order, the first choice shown, and the closed answers the server accepts",()=>{
 assert.deepEqual(wr.CHECKS.map(c=>c.id),["vitals","wound","pain","fluids","drip","oxygen","glucose","falls","incident","review"],"the drawing's order of checks");
 assert.deepEqual(wr.initialValues("drip"),{site:"LEFT_HAND",look:"HEALTHY",running:"YES",action:"NONE"});
 assert.deepEqual(wr.initialValues("falls"),{mobility:"WALKS_ALONE",protection:"BED_RAILS_UP"},"risk of falling and skin start on Choose");
 assert.equal(wr.initialValues("vitals").avpu,"A");
 const answers=wr.entryAnswers("wound",{site:" heel ",kind:"PRESSURE_SORE",length:"6,5",width:"2",depth:"",look:"RED_SWOLLEN",exudate:"PUS",smell:"YES",pain:"7",dressing:"Gauze",nextChange:"TOMORROW"});
 assert.deepEqual(answers,{site:"heel",kind:"PRESSURE_SORE",length:6.5,width:2,look:"RED_SWOLLEN",exudate:"PUS",smell:"YES",pain:7,dressing:"Gauze",nextChange:"TOMORROW"},"numbers as numbers, empty optional left out");
 assert.equal(wr.entryAnswers("vitals",{}),null);
 for(const [id,k] of [["vitals","VITALS"],["glucose","BLOOD_SUGAR"],["drip","DRIP_LINE"],["falls","FALLS_SKIN"],["review","DOCTOR_REVIEW"]]){assert.equal(wr.serverKind(id),k);assert.equal(wr.kindOfServer(k),id);}
 assert.deepEqual(wr.CHECKS.filter(c=>c.record==="entry").map(c=>c.server).sort(),["DRIP_LINE","FALLS_SKIN","INCIDENT","WOUND"],"the four ward-check entry kinds of the contract");
});

test("checks per patient: the stay's list when it is read, every check for the role (said why) when it is not",()=>{
 const none=wr.checksFor("nurse",{phase:"off"});
 assert.equal(none.planKnown,false);assert.ok(!none.ids.includes("review"));assert.ok(none.ids.includes("wound"));
 assert.ok(wr.checksFor("doctor",null).ids.includes("review"));
 const plan={phase:"ready",version:2,admissionReason:"Chest infection",checks:[
  {kind:"vitals",source:"DIAGNOSIS_DEFAULT",dueAt:null,reason:null},{kind:"vitals",source:"ORDER",dueAt:"2026-12-13T10:00:00Z",reason:"Vital signs every 4 hours"},
  {kind:"oxygen",source:"ORDER",dueAt:"2026-12-13T12:00:00Z",reason:"Oxygen to keep SpO2 above 94%"},{kind:"wound",source:"ADDED",dueAt:null,reason:"New heel sore"}]};
 const c=wr.checksFor("nurse",plan);
 assert.deepEqual(c.ids,["vitals","oxygen","wound","incident"]);assert.equal(c.planKnown,true);assert.equal(c.due.vitals,"2026-12-13T10:00:00Z");assert.equal(c.due.wound,null);
 assert.deepEqual(wr.checksFor("doctor",plan).ids.slice(-2),["incident","review"]);
 assert.deepEqual(wr.toCheckToday(plan),[{kind:"vitals",dueAt:"2026-12-13T10:00:00Z"},{kind:"oxygen",dueAt:"2026-12-13T12:00:00Z"},{kind:"wound",dueAt:null}]);
 assert.deepEqual(wr.ordersOf(plan).map(o=>o.reason),["Vital signs every 4 hours","Oxygen to keep SpO2 above 94%"]);
 assert.equal(wr.overdue("2026-12-13T10:00:00Z",Date.parse("2026-12-13T11:00:00Z")),true);assert.equal(wr.overdue(null),false);
 assert.equal(wr.reasonError(" a "),"reasonShort");assert.equal(wr.reasonError("x".repeat(301)),"reasonLong");assert.equal(wr.reasonError("New wound on the heel"),null);
 assert.ok(!wr.ADDABLE.includes("incident")&&!wr.ADDABLE.includes("review"));
});

/** A fake nursing call that records every request and answers from a queue. */
const fake=(...answers)=>{const sent=[];const f=async(method,route,body)=>{sent.push({method,route,body});return answers.shift()??{ok:false,status:0,error:"nursing_unavailable"};};f.sent=sent;return f;};
const checksBody={encounterId:E,version:3,admissionReason:"Severe malaria",checks:[{kind:"VITALS",source:"DIAGNOSIS_DEFAULT",dueAt:null,reason:"Severe malaria",addedBy:null,addedAt:null},{kind:"BOGUS",source:"ADDED",dueAt:null,reason:"x",addedBy:null,addedAt:null}]};

test("the stay's check list is read through the nursing proxy route, and every refusal is named",async()=>{
 const call=fake({ok:true,status:200,data:checksBody});
 const plan=await wr.readWardChecks(call,E.toUpperCase());
 assert.deepEqual(call.sent,[{method:"GET",route:"encounters/"+E+"/ward-checks",body:undefined}]);
 assert.deepEqual(plan,{phase:"ready",version:3,admissionReason:"Severe malaria",checks:[{kind:"vitals",source:"DIAGNOSIS_DEFAULT",dueAt:null,reason:"Severe malaria"}]},"an unknown kind is left out, never guessed");
 for(const [r,phase] of [[{ok:false,status:403,error:"permission_denied"},"denied"],[{ok:false,status:503,error:"module_not_authorized"},"off"],[{ok:false,status:503,error:"cell_not_integrated"},"off"],
  [{ok:false,status:503,error:"unavailable"},"unavailable"],[{ok:false,status:401,error:"identity_denied"},"login"],[{ok:false,status:0,error:"offline"},"offline"],[{ok:false,status:409,error:"encounter_not_in_bed"},"notInBed"]])
  assert.deepEqual(await wr.readWardChecks(fake(r),E),{phase},phase);
 assert.deepEqual(await wr.readWardChecks(fake({ok:true,status:200,data:{checks:[]}}),E),{phase:"unavailable"},"no version is not a list");
 assert.deepEqual(await wr.readWardChecks(fake(),"not-an-id"),{phase:"notFound"});
 const s=await wr.readWardRoundSettings(fake({ok:true,status:200,data:{version:0,diagnosisChecks:{"*":["VITALS"]},worryingRules:[]}}));
 assert.equal(s.phase,"ready");assert.equal(s.version,0);
});

test("add a check: the reason and the version read are sent; the same command id after a lost reply; conflicts in words",async()=>{
 const ok=fake({ok:true,status:201,data:{...checksBody,version:4}});
 const r=await wr.addWardCheck(ok,E,{commandId:P,expectedVersion:3,kind:"wound",reason:"  New heel sore "});
 assert.deepEqual(ok.sent[0],{method:"POST",route:"encounters/"+E+"/ward-checks",body:{commandId:P,expectedVersion:3,kind:"WOUND",reason:"New heel sore"}});
 assert.equal(r.ok,true);assert.equal(r.plan.version,4);
 const body={commandId:P,expectedVersion:3,kind:"wound",reason:"New heel sore"};
 assert.deepEqual(await wr.addWardCheck(fake({ok:false,status:0,error:"nursing_unavailable"}),E,body),{ok:false,failure:"unavailable",definite:false},"not definite: the caller keeps the command id and sends it again");
 assert.deepEqual(await wr.addWardCheck(fake({ok:false,status:409,error:"version_conflict"}),E,body),{ok:false,failure:"conflict",definite:true});
 assert.deepEqual(await wr.addWardCheck(fake({ok:false,status:409,error:"already_listed"}),E,body),{ok:false,failure:"already",definite:true});
 assert.deepEqual(await wr.addWardCheck(fake({ok:false,status:403,error:"permission_denied"}),E,body),{ok:false,failure:"denied",definite:true});
 assert.deepEqual(await wr.addWardCheck(fake({ok:false,status:503,error:"module_not_authorized"}),E,body),{ok:false,failure:"off",definite:false});
 const short=fake();assert.equal((await wr.addWardCheck(short,E,{...body,reason:"no"})).failure,"invalid");assert.equal(short.sent.length,0,"nothing sent without a reason");
 const {en,fr}=wr.WARD_ROUND_TEXT;
 for(const f of ["offline","login","denied","off","conflict","already","notInBed","reused","notFound","invalid","unavailable"]){assert.ok(en["fail_"+f]&&fr["fail_"+f],f);assert.ok(en["plan_"+f]&&fr["plan_"+f],f);}
 const tsx=read("apps/web/components/nursing/WardRound.tsx");
 assert.match(tsx,/if\(!addDraft\.current\|\|addDraft\.current\.key!==key\)addDraft\.current=\{key,commandId:uuidV4\(\)\}/,"one command id per intent, kept for the retry");
 assert.match(tsx,/if\(r\.definite\)addDraft\.current=null;/,"a new id only after a definite answer");
 assert.match(tsx,/if\(!entryDraft\.current\|\|entryDraft\.current\.key!==key\)entryDraft\.current=\{key,commandId:uuidV4\(\),recordedAt:new Date\(\)\.toISOString\(\)\}/);
});

test("a ward-check entry: closed answers, the server's worry and reasons, a retry that resends the same command",async()=>{
 const call=fake({ok:true,status:201,data:{entryId:P,recordedAt:"2026-12-13T09:00:00Z",recordedBy:E,worrying:true,reasons:["DRIP_NOT_RUNNING","HOSPITAL_OWN_CODE"],alertId:null}});
 const body={commandId:P,kind:"drip",recordedAt:"2026-12-13T09:00:00Z",values:{site:"LEFT_ARM",look:"HEALTHY",running:"NO",action:"FLUSHED"}};
 const r=await wr.recordWardCheckEntry(call,E,body);
 assert.deepEqual(call.sent[0],{method:"POST",route:"encounters/"+E+"/ward-check-entries",body:{commandId:P,kind:"DRIP_LINE",recordedAt:"2026-12-13T09:00:00Z",answers:{site:"LEFT_ARM",look:"HEALTHY",running:"NO",action:"FLUSHED"}}});
 assert.deepEqual(r,{ok:true,entry:{entryId:P,recordedAt:"2026-12-13T09:00:00Z",worrying:true,reasons:["DRIP_NOT_RUNNING","HOSPITAL_OWN_CODE"]}});
 assert.equal(wr.reasonWords("DRIP_NOT_RUNNING","en"),"drip line problem: not running");assert.equal(wr.reasonWords("DRIP_NOT_RUNNING","fr"),"problème de voie veineuse : ne coule pas");
 assert.equal(wr.reasonWords("HOSPITAL_OWN_CODE","en"),"hospital own code","a hospital's own reason is shown, never dropped");
 assert.deepEqual(await wr.recordWardCheckEntry(fake({ok:false,status:0,error:"nursing_unavailable"}),E,body),{ok:false,failure:"unavailable",definite:false});
 assert.deepEqual(await wr.recordWardCheckEntry(fake({ok:false,status:409,error:"command_id_reused"}),E,body),{ok:false,failure:"reused",definite:true});
 assert.deepEqual(await wr.recordWardCheckEntry(fake({ok:false,status:422,error:"invalid_answers"}),E,body),{ok:false,failure:"invalid",definite:true});
 assert.equal((await wr.recordWardCheckEntry(fake(),E,{...body,kind:"vitals"})).failure,"invalid","observations do not go to ward-check entries");
 const src=read("apps/web/components/nursing/ward-round.mjs");
 assert.doesNotMatch(src,/(look|exudate|smell|running|skin|fallRisk)\s*===\s*"/,"the web never decides which answers are worrying");
});

test("beds in order, the next bed, the proxy allows the ward-check routes, and the doctor call without an API answers honestly",async()=>{
 const beds=[{bed:"10",patientId:P,encounterId:E},{bed:"2",patientId:E,encounterId:P},{bed:"3",patientId:null,encounterId:null}];
 assert.deepEqual(wr.roundBeds(beds).map(b=>b.bed),["2","10"]);
 assert.equal(wr.nextBed(beds,E).bed,"10");assert.equal(wr.nextBed(beds,P),null);
 assert.deepEqual(await wr.requestDoctorCall(E,{}),{ok:false,error:"not_available_yet"});
 assert.deepEqual(Object.keys(wr.MISSING_API),["doctorCall"]);
 const policy=read("apps/web/lib/nursing/proxy-policy.ts");
 for(const r of ['"encounters/"+U+"/ward-checks","ward-round-settings"','"encounters/"+U+"/ward-checks","encounters/"+U+"/ward-check-entries","ward-round-settings"'])assert.ok(policy.includes(r),r);
});

test("the screen copies the drawing: head card, the bed table, the bedside cards, worded actions, no placeholder left",()=>{
 const tsx=read("apps/web/components/nursing/WardRound.tsx"),css=read("apps/web/components/nursing/ward-round.module.css");
 assert.doesNotMatch(tsx,/style=\{/);assert.doesNotMatch(tsx,/#[0-9a-f]{6}\b/i);
 assert.deepEqual([...new Set(css.match(/#[0-9a-f]{6}\b/gi))].sort(),[],"drawn colours come from globals.css tokens");
 assert.doesNotMatch(css,/shadow|gradient/i);
 for(const rule of [".head{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 16px;",".tile{width:46px;height:46px;",
  ".title{margin:0;line-height:1.25;font-size:23px;",".card{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;margin-bottom:12px",
  ".tb th{background:var(--surface-subtle);color:var(--navy);text-align:left;font-size:13px;font-weight:700;height:40px;padding:0 14px}",".tb td{height:56px;padding:0 14px;border-bottom:1px solid var(--border)",
  ".pill{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 10px;border-radius:6px;font-size:13.5px;font-weight:700;",".in{width:100%;height:40px;border:1px solid var(--border-soft);border-radius:6px;padding:0 12px;",
  ".label{display:block;font-size:13px;font-weight:700;margin-bottom:5px}",".cardTitle{display:block;font-size:18px;font-weight:700;color:var(--navy);margin-bottom:6px}",
  ".addRow{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:12px;border-top:1px solid var(--border);padding-top:10px}"])assert.ok(css.includes(rule),rule);
 const {en}=wr.WARD_ROUND_TEXT;
 for(const k of ["wardAndBed","patient","inFor","toCheck","lastEntry","action"])assert.ok(tsx.includes("{t."+k+"}"),k);
 // FINAL-nurse.html list tools: "Search this list" with its count, sortable headers on the shared list, the print button (no document yet, said),
 // and the two drawn bar charts from the stay check lists and the board's last warning score.
 for(const rule of [".bar{display:flex;gap:12px;align-items:center;padding:4px 0 8px}","table.roundList th{height:40px;padding:0;",".charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:12px;margin:12px 0 0}"])assert.ok(css.includes(rule),rule);
 assert.match(tsx,/className=\{cx\("list-rows",styles\.roundList\)\}/);assert.match(tsx,/aria-sort=/);assert.ok(tsx.includes("{t.printSheet}")&&tsx.includes("printNurseList(")&&tsx.includes("data-ward-round-print"),"print round sheet on the universal letterhead from the read round");
 for(const k of ["searchList","shownOf","noMatch","printSheet","printLater","checksLeft","byBed","warningScore"])assert.ok(en[k]&&wr.WARD_ROUND_TEXT.fr[k],k);
 assert.equal(en.intro,"Bed by bed. Record what you find; it goes on the patient's chart under your name.");
 assert.equal(en.checking,"What are you checking?");assert.equal(en.chart,"Chart today and before");assert.equal(en.addKind,"New problem to check");assert.equal(en.addSave,"Add to this patient");
 assert.equal(en.tellDoctor,"Tell the doctor now");assert.equal(en.save,"Save to chart");
 assert.match(tsx,/recordWardCheckEntry\(call,enc,/);assert.match(tsx,/addWardCheck\(call,enc,\{commandId:addDraft\.current\.commandId,expectedVersion:ready\.version/);
 assert.match(tsx,/readWardChecks\(call,/);assert.match(tsx,/nursingCall/);
 assert.match(tsx,/observation-commands/);assert.match(tsx,/observation-governance\/alerts\/\$\{encodeURIComponent\(a\.alertId\)\}\/escalate/);
 assert.doesNotMatch(tsx,/notAvailable|missingForm|addUnavailable|disabled=\{missing/,"no 'not available yet' placeholder for the built API");
 const home=read("apps/web/components/dashboards/nurse/NurseDashboard.tsx");
 assert.match(home,/<WardRound lang=\{lang\} role="nurse"/);assert.match(home,/<WardRoundsPanel/,"the existing rounds log stays");
 assert.match(home,/data-nurse-today/);assert.match(home,/data-nurse-triage-list/);
});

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
 assert.match(page,/screenId==="M04-S08"\)return <>(?:<ScreenHeading screenId=\{screenId\}\/>)?<WardRoundPage role=\{wardRoundRole\(dashboardProfile\(shellState\.roleProfile\)\)\}\/><\/>/);
 assert.match(read("apps/web/components/nursing/WardRound.tsx"),/export function WardRoundPage\(\{role="nurse"\}[^)]*\)\{\r?\n const \[lang\]=useShellLanguage\(\);/);
});

test("a doctor's menu gets the doctor's round; any other or unknown role gets the nurse's",()=>{
 for(const menu of ["R01","R02","R03","R04","R20"])assert.equal(wr.wardRoundRole(menu),"doctor",menu);
 for(const menu of ["R06","R07","R05","R57",null,undefined,"","JOB-DOCTOR"])assert.equal(wr.wardRoundRole(menu),"nurse",String(menu));
});

test("blood sugar is typed in the unit of the hospital's meters and kept in mmol/L",()=>{
 const typed={value:"1,1",timing:"FASTING",action:"NONE"},kept=(v,u)=>wr.observationEntries("glucose",wr.inChartUnits("glucose",v,u)).entries[0];
 assert.deepEqual(kept(typed,"G_L"),{code:"BLOOD_GLUCOSE",value:"6.11",unit:"mmol/L",categorical:false},"1.1 g/L is a normal patient");
 assert.equal(kept({...typed,value:"110"},"MG_DL").value,"6.11");
 assert.equal(kept(typed,"MMOL_L").value,"1.1");
 const ok=(value,unit)=>wr.validateCheck("glucose",wr.inChartUnits("glucose",{...typed,value},unit)).ok;
 assert.ok(ok("1.1","G_L"));assert.ok(!ok("110","MMOL_L"),"a value of another meter is refused, not saved");assert.ok(!ok("0","G_L"));assert.ok(!ok("","G_L"));
 const other={value:"5"};assert.equal(wr.inChartUnits("pain",other,"G_L"),other);
 const src=readFileSync(new URL("../apps/web/components/nursing/WardRound.tsx",import.meta.url),"utf8");
 assert.match(src,/validateCheck\(kind,inChartUnits\(kind,values,glucoseUnit\)\)/);assert.match(src,/observationEntries\(k,sent\)/);
});

test("values typed by one person are never recorded under the next person on a shared computer",()=>{
 const src=read("apps/web/components/nursing/WardRound.tsx"),save=src.slice(src.indexOf("const save=async()"),src.indexOf("const add=async()"));
 assert.match(src,/const choose=\(k:CheckId\)=>\{begunUnder\.current=observationSessionBoundary\(\)/,"the sign-in is noted when a check is opened");
 const asks=save.indexOf("handsSince(begunUnder.current"),clears=save.indexOf('if(hands==="other"){choose(kind);setFormMsg(t.otherPerson);return;}');
 assert.ok(asks>0&&clears>asks,"somebody else: the values are cleared and the save ends");
 for(const send of ["await saveEntry(kind)","await saveObservation(kind)"])assert.ok(save.indexOf(send)>clears,send+" comes only after the question who is signed in");
});

test("the wound, drip line, falls and incident entries of a stay are read back; an unread answer is never none",async()=>{
 const item={entryId:P,kind:"DRIP_LINE",recordedAt:"2026-12-24T08:00:00Z",recordedBy:P,answers:{site:"x"},worrying:true,reasons:["A",3]};
 const answers=data=>async(m,route)=>{assert.equal(m,"GET");assert.equal(route,"encounters/"+E+"/ward-check-entries");return data;};
 const r=await wr.readWardCheckEntries(answers({ok:true,status:200,data:{encounterId:E,items:[item],truncated:true}}),E);
 assert.equal(r.items[0].kind,"drip");assert.deepEqual(r.items[0].reasons,["A"]);assert.equal(r.more,true);
 assert.equal(await wr.readWardCheckEntries(answers({ok:false,status:503,error:"unavailable"}),E),null);
 assert.equal(await wr.readWardCheckEntries(answers({ok:true,status:200,data:{encounterId:P,items:[]}}),E),null,"another stay's answer");
 assert.equal(await wr.readWardCheckEntries(answers({ok:true,status:200,data:{encounterId:E,items:[{...item,kind:"NEW"}]}}),E),null);
});
test("a check without a time that was made today is not asked again; one with a time is left to the service",()=>{
 const plan={phase:"ready",version:1,admissionReason:null,checks:[{kind:"wound",source:"DIAGNOSIS",dueAt:null},{kind:"pain",source:"ORDER",dueAt:"2026-12-24T12:00:00Z"}]};
 const made=[{kind:"wound",day:"2026-12-24"},{kind:"pain",day:"2026-12-24"},{kind:"falls",day:"2026-12-24"}];
 assert.deepEqual([...wr.madeToday(plan,made,"2026-12-24")],["wound"]);
 assert.equal(wr.madeToday(plan,made,"2026-12-25").size,0);assert.equal(wr.madeToday(null,made,"2026-12-24").size,0);assert.equal(wr.madeToday(plan,[{kind:"wound",day:""}],"").size,0);
});
