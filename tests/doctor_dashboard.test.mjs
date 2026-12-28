/**
 * The doctor's home page: only allowed reads, critical results first, inpatients before others, and a failed read shown as unavailable
 * and never as empty.
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {dynamicSync} from "./fixtures/next_dynamic_sync.mjs";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const doc=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/doctor.mjs")).href);
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>[s.id,s.route]))));
const cache=new Map();
/** TSX loader for server rendering: next/link becomes <a>, CSS modules echo class names, the facility clock is fixed. */
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="next/dynamic")return dynamicSync(React,localRequire);
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){throw Error("Navigation during static rendering");}})};
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("dashboards/doctor.mjs"))return doc;
  // facilityDayOf: since 26 December the "next patient" button passes over tickets of an earlier hospital day (Douala, one hour ahead all year).
  if(name.includes("facility-profile"))return {facilityDayOf:v=>new Date(new Date(v).getTime()+3_600_000).toISOString().slice(0,10),useFacilityProfile(){return {values:{},timeZone:"Africa/Douala"};},showTime:v=>"04/12/2026 "+new Date(v).toISOString().slice(11,16),homeTime:v=>"04/12/2026 "+new Date(v).toISOString().slice(11,16)};
  if(name.startsWith(".")&&!path.extname(name)){
   const t=path.resolve(path.dirname(file),name),base=existsSync(t+".ts")||existsSync(t+".tsx")?t:path.join(t,"index");
   return load(path.relative(root,base+(existsSync(base+".ts")?".ts":".tsx")));
  }
  return from(name);
 };
 new Function("require","module","exports",out)(localRequire,module,module.exports);return module.exports;
}
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const NOW=new Date("2026-12-04T12:00:00Z");
// The queue is judged against the clock ("of an earlier day"), so the clock stands at the day of these tickets.
Date.now=()=>NOW.getTime();

test("clinician work areas pick the doctor home; other roles keep the generic cards",()=>{
 for(const a of ["M03","M05","M14","M16"])assert.ok(doc.isDoctorHome(a),a);
 for(const a of [undefined,"","M10","M11","M01","M19","programmes"])assert.ok(!doc.isDoctorHome(a),String(a));
});

test("every read is an allow-listed BFF route and every target a canonical clinical screen",async()=>{
 for(const s of doc.SOURCES){assert.ok(routes.get(s.target)?.startsWith("/workforce/"),s.id);assert.match(doc.sourceUrl(s,NOW),/^\/api\//);}
 for(const a of doc.QUICK_ACTIONS){assert.ok(routes.has(a.screen),a.id);if(a.fallback)assert.ok(routes.has(a.fallback.screen));}
 for(const [area,list] of Object.entries(doc.AREA_QUICK_ACTIONS)){
  assert.ok(doc.isDoctorHome(area),area);
  for(const a of list){assert.ok(routes.get(a.screen)?.startsWith("/workforce/"),a.id);assert.equal(a.screen.split("-")[0],a.module,a.id+" is gated on its own module");}
 }
 for(const a of [...doc.QUICK_ACTIONS,...Object.values(doc.AREA_QUICK_ACTIONS).flat()])for(const lang of ["en","fr"]){
  const label=doc.DOCTOR_TEXT[lang]["qa_"+a.id];assert.ok(label,lang+" "+a.id);assert.doesNotMatch(label,/\bM\d\d\b|-S\d\d/,"no internal code in "+a.id);
 }
 const sched=await import(pathToFileURL(path.join(root,"apps/web/lib/scheduling/proxy-policy.ts")).href);
 const clinic=new URL("https://x"+doc.sourceUrl(doc.SOURCES.find(s=>s.id==="clinic"),NOW));
 assert.ok(sched.allowed("GET","appointments/day"));
 assert.ok(sched.scopedQuery("appointments/day",clinic.searchParams),"the day window passes the M02 query allow-list");
 assert.equal(sched.scopedQuery("appointments/day",new URLSearchParams("from=2026-12-04T00:00:00Z")),null,"to is required");
 assert.equal(sched.scopedQuery("appointments/day",new URLSearchParams(clinic.searchParams.toString()+"&facility=x")),null,"scope is never client-supplied");
 const beds=await import(pathToFileURL(path.join(root,"apps/web/lib/beds/proxy-policy.ts")).href);
 assert.ok(beds.policy("GET","encounter-worklist")&&beds.policy("GET","placement/"+id(1)));
 assert.ok(beds.policy("GET","encounter-worklist-mine"),"My patients route");
 assert.equal(beds.upstreamRoute("encounter-worklist-mine"),"/api/v1/clinical/encounters/worklist?assigned=me","the caller is never named by the browser");
 assert.equal(beds.upstreamRoute("encounter-worklist-mine/"+id(2)),"/api/v1/clinical/encounters/worklist?assigned=me&after="+id(2));
 assert.ok(!beds.policy("GET","encounter-worklist-mine/"+id(2)+"/x")&&!beds.policy("GET","encounter-worklist-clinician/"+id(2)),"no route names another clinician");
 const lab=await import(pathToFileURL(path.join(root,"apps/web/lib/lab/proxy-policy.ts")).href);
 assert.ok(lab.policy("GET","critical/open")&&lab.policy("GET","orders/status/VERIFIED"));
 const img=await import(pathToFileURL(path.join(root,"apps/web/lib/imaging/proxy-policy.ts")).href);
 assert.ok(img.policy("GET","worklists/results"));
 const ref=await import(pathToFileURL(path.join(root,"apps/web/lib/referrals/proxy-policy.ts")).href);
 assert.ok(ref.policy("GET","page")&&ref.scopedQuery("GET",new URLSearchParams("limit=50")));
 const day=doc.localDay(NOW);const h=(Date.parse(day.to)-Date.parse(day.from))/3600000;assert.ok(h>=23&&h<=25,"one local calendar day");
});

test("reads are gated on server-derived module status",()=>{
 assert.deepEqual(doc.selectSources({}).map(s=>s.id),[]);
 const ids=doc.selectSources({M04:"available",M05:"check",M11:"unavailable",M14:"available"}).map(s=>s.id);
 // V492 adds "assigned" (My patients), gated on M04 like the care-scope list.
 // The consultation queue is not read here: the counts and the large actions come from the queue panel's own read (onRead).
 assert.deepEqual(ids,["encounters","assigned","notes","theatre"]);
 assert.ok(!doc.SOURCES.some(s=>s.id==="queue"||/consultation\/queue/.test(doc.sourceUrl(s,NOW))),"the queue is read once, by the queue panel");
 assert.deepEqual(doc.quickActions({M05:"available",M11:"available",M16:"available"}).map(a=>a.id+":"+a.screen),["note:M05-S02","order:M11-S02","handover:M16-S04"]);
 const every=Object.fromEntries(["M01","M03","M05","M08","M11","M14","M16","M17"].map(m=>[m,"available"]));
 const row=area=>doc.quickActions(every,area).map(a=>a.id+":"+a.screen);
 assert.deepEqual(row("M05"),["note:M05-S02","order:M08-S03","find:M01-S01","handover:M03-S05"],"the general practitioner row is unchanged");
 assert.deepEqual(row("M03"),["intake:M03-S02","assess:M03-S01","reassess:M03-S04","note:M05-S02","order:M08-S03"],"triage actions lead the triage home");
 assert.deepEqual(row("M14"),["surgicalCase:M14-S01","readiness:M14-S03","operation:M14-S05","note:M05-S02","order:M08-S03"]);
 assert.deepEqual(row("M16"),["referral:M16-S01","prepareReferral:M16-S02","handoverReview:M16-S04","note:M05-S02","order:M08-S03"]);
 assert.deepEqual(row("M17"),["result:M11-S09","note:M05-S02","order:M08-S03","find:M01-S01","handover:M03-S05"]);
 for(const area of doc.DOCTOR_AREAS)assert.ok(row(area).length<=doc.QUICK_ACTION_LIMIT&&doc.QUICK_ACTION_LIMIT===5,area+" keeps one compact row");
 assert.deepEqual(doc.quickActions({M14:"unavailable",M05:"available"},"M14").map(a=>a.id),["note"],"a module the session cannot open adds no action");
 assert.deepEqual(doc.quickActions({M16:"check"},"M16").map(a=>a.id+":"+a.screen),["referral:M16-S01","prepareReferral:M16-S02","handoverReview:M16-S04"],"the handover screen is offered once, not twice");
 assert.deepEqual(doc.quickActions({M17:"available"},"M17"),[],"the specialty home gains no action unless the laboratory results screen may be opened");
});

test("each page reads only the lists it draws, and the home names only the results it shows",()=>{
 const every=Object.fromEntries(["M02","M03","M04","M05","M06","M08","M11","M12","M14","M16"].map(m=>[m,"available"]));
 const ids=view=>doc.viewSources(every,view).map(s=>s.id).sort();
 assert.deepEqual(ids("home"),["alerts","clinic","imagingCritical","imagingResults","labCritical","labResults","medication","referrals","triage"]);
 assert.deepEqual(ids("notes"),["notes"]);
 assert.deepEqual(ids(),doc.selectSources(every).map(s=>s.id).sort(),"the full worklists read every list");
 assert.deepEqual(doc.viewSources({},"home"),[],"a module the session cannot open is never read");
 // Every urgent line of the home still has its list behind it.
 const data={labCritical:[1,2,3].map(n=>({id:id(n),patientId:id(n),status:"OPEN",critical:true,at:"2026-12-04T0"+n+":00:00Z"})),labResults:[4,5,6].map(n=>({id:id(n),patientId:id(n),critical:false,at:"2026-12-04T0"+n+":00:00Z"})),
  clinic:[{patientId:id(9)}],triage:[{patientId:id(8)}]};
 assert.deepEqual(doc.patientsToName(doc.homePatients(data)),[id(1),id(2),id(4),id(5)]);
 assert.deepEqual(doc.readyOnHome({labCritical:data.labCritical}).map(r=>r.id),[id(1),id(2)],"with only critical results the card shows those");
});

test("parsers accept the documented contracts and refuse anything else (shown as unavailable, never empty)",()=>{
 const S=Object.fromEntries(doc.SOURCES.map(s=>[s.id,s]));
 assert.equal(S.encounters.parse({nope:[]}),null);
 assert.equal(S.labCritical.parse({items:[]}),null,"critical results come in notifications");
 assert.equal(doc.readPhase(200,null),"unavailable");
 assert.equal(doc.readPhase(200,[]),"empty");
 assert.equal(doc.readPhase(403,null),"denied");assert.equal(doc.readPhase(401,null),"login");assert.equal(doc.readPhase(503,null),"unavailable");assert.equal(doc.readPhase(0,null),"unavailable");
 assert.equal(S.theatre.parse([{caseId:id(9),patientRef:id(1),state:"BOOKED",scheduledStart:"2026-12-04T08:00:00Z",readinessConfirmed:true}])[0].ready,true,"M14 answers a bare array");
 assert.equal(S.imagingResults.parse({items:[{request_id:id(3),patient_id:id(1),critical_finding:true,verified_at:"2026-12-04T09:00:00Z"}]})[0].critical,true);
 assert.equal(S.encounters.parse({items:[{patientId:"x",encounterId:id(2),stage:"ACTIVE"}]}).length,0,"malformed rows are dropped");
 assert.equal(doc.parseAllergies({entries:[]}),null,"no assessment state is unknown, not \"no known allergies\"");
 assert.deepEqual(doc.parseAllergies({assessmentState:"NOT_ASSESSED",entries:[]}),{state:"not-assessed",count:0,high:false});
 assert.deepEqual(doc.parseAllergies({assessmentState:"ASSESSED",entries:[{clinicalStatus:"active",criticality:"high"}]}),{state:"present",count:1,high:true});
 assert.equal(doc.parseAllergies({assessmentState:"ASSESSED"}),null);
 assert.equal(doc.parseAllergies({assessmentState:"UNKNOWN",entries:[]}).state,"not-assessed","unknown is never shown as no known allergies");
 assert.equal(doc.parseAllergies({assessmentState:"NO_KNOWN_ALLERGIES",entries:[]}).state,"none-known");
 assert.equal(doc.parsePlacement({ward:"W1",bed:"B2",assignedAt:"2026-12-01T00:00:00Z"}).bed,"B2");
 assert.equal(doc.parseName({legalName:"Test Patient",identityStatus:"PROVISIONAL"}).provisional,true);
});

test("my patients: inpatients first, longest stay first; a failed bed read is never shown as no bed",()=>{
 const enc=[{patientId:id(1),encounterId:id(11),stage:"ACTIVE",startedAt:"2026-12-03T12:00:00Z"},{patientId:id(2),encounterId:id(12),stage:"DISCHARGE_PLANNED",startedAt:"2026-11-30T12:00:00Z"},
  {patientId:id(3),encounterId:id(13),stage:"DISCHARGED",startedAt:"2026-11-01T00:00:00Z"},{patientId:id(4),encounterId:id(14),stage:"ACTIVE",startedAt:"2026-12-04T09:00:00Z"}];
 const rows=doc.myPatients(enc,{[id(11)]:{ward:"MED",bed:"4",assignedAt:"2026-12-03T12:00:00Z"},[id(12)]:{ward:"SURG",bed:"1",assignedAt:"2026-11-30T12:00:00Z"},[id(14)]:"unavailable"},NOW);
 assert.deepEqual(rows.map(r=>r.encounterId),[id(12),id(11),id(14)],"discharged encounters are not current patients");
 assert.deepEqual(rows[0].stay,{unit:"d",value:4});assert.deepEqual(rows[1].stay,{unit:"d",value:1});
 assert.equal(rows[2].location,"unknown");assert.deepEqual(rows[2].stay,{unit:"h",value:3});
 assert.equal(doc.myPatients(enc.slice(0,1),{},NOW)[0].location,"pending");
 assert.equal(doc.myPatients(enc.slice(0,1),{[id(11)]:null},NOW)[0].location,"none");
});

test("results put critical first, urgent strip counts only successful reads, persona order leads with its own list",()=>{
 const r=doc.resultsToReview({labResults:[{id:"a",patientId:id(1),at:"2026-12-01T00:00:00Z",critical:false}],labCritical:[{id:"b",patientId:id(2),at:"2026-12-04T10:00:00Z",critical:true,status:"OPEN"}],imagingResults:[{id:"c",patientId:id(3),at:"2026-12-04T11:00:00Z",critical:true}]});
 assert.deepEqual(r.map(x=>x.id),["b","c","a"]);
 assert.deepEqual(doc.urgentItems({}),[]);
 const u=doc.urgentItems({labCritical:[{status:"OPEN"}],triage:[{stage:"WAITING",escalated:true},{stage:"CLOSED",escalated:true}],referrals:[{urgency:"EMERGENCY",status:"SENT"},{urgency:"EMERGENCY",status:"CLOSED"}],alerts:[{kind:"CRITICAL",acknowledged:false}]});
 assert.deepEqual(u.map(x=>x.id+":"+x.count),["labCritical:1","obsCritical:1","triageEscalated:1","referralsUrgent:1"]);
 for(const x of u)assert.ok(routes.has(x.target));
 assert.equal(doc.panelOrder("M14")[0],"theatre");assert.equal(doc.panelOrder("M03")[0],"triage");assert.equal(doc.panelOrder("M05")[0],"patients");
 assert.equal(doc.patientsToName([[{patientId:"a"},{patientId:"b"}],[{patientId:"a"},{patientId:null},{patientId:"c"}]],2).length,2);
 assert.equal(doc.codeLabel("NO_SHOW","fr"),"Absent");assert.equal(doc.codeLabel("SOME_NEW_CODE"),"Some new code");
});

test("EN and FR text have the same keys and no empty strings",()=>{
 const en=Object.keys(doc.DOCTOR_TEXT.en).sort(),fr=Object.keys(doc.DOCTOR_TEXT.fr).sort();
 assert.deepEqual(en,fr);
 for(const l of ["en","fr"])for(const [k,v] of Object.entries(doc.DOCTOR_TEXT[l]))assert.ok(typeof v==="string"&&v.length>0,l+"."+k);
});

const {DoctorDashboardView}=load("apps/web/components/dashboards/doctor/DoctorDashboard.tsx");
const STATE={signedIn:true,identityReady:true,user:"u",facility:"f",statuses:{M01:"available",M02:"available",M04:"available",M05:"available",M07:"available",M08:"available",M11:"available",M14:"available",M16:"available"}};
function fixture(over={}){
 return {
  phases:{encounters:"ready",clinic:"ready",labCritical:"ready",labResults:"empty",imagingResults:"denied",notes:"ready",medication:"unavailable",reassessment:"unavailable",referrals:"empty",theatre:"ready",triage:"off",alerts:"off",...over.phases},
  data:{encounters:[{patientId:id(1),encounterId:id(11),stage:"ACTIVE",startedAt:"2026-12-01T12:00:00Z",updatedAt:null}],
   clinic:[{id:id(21),patientId:id(2),status:"CONFIRMED",startsAt:"2026-12-04T13:30:00Z",endsAt:null,resource:"OPD-3"}],
   labCritical:[{id:id(31),patientId:id(1),interpretation:"HH",status:"OPEN",at:"2026-12-04T11:00:00Z",critical:true}],labResults:[],
   notes:[{id:id(41),patientId:id(2),kind:"COSIGN",since:"2026-12-03T12:00:00Z"}],referrals:[],
   theatre:[{id:id(51),patientId:id(1),procedure:"LAP-CHOLE",laterality:null,room:"OT2",priority:"ELECTIVE",state:"BOOKED",startsAt:"2026-12-04T14:00:00Z",signIn:null,ready:false}],...over.data},
  names:{[id(1)]:{name:"Synthetic Patient One",dateOfBirth:null,provisional:false},[id(2)]:"denied"},namesConnected:true,
  placements:{[id(11)]:{ward:"MED-A",bed:"12",assignedAt:"2026-12-01T12:00:00Z"}},
  allergies:{[id(1)]:{state:"present",count:1,high:true}},allergiesConnected:true,updatedAt:NOW,refresh(){},...over.top};
}
/** The consultation queue as doctor.mjs parses it: two waiting (one called in), one in consultation started by someone else. */
const QUEUE=[{entryId:id(61),patientId:id(2),encounterId:null,triageCaseId:id(71),state:"CALLED",revision:3,emergency:false,startedBy:null,startedAt:null,queuedAt:"2026-12-04T11:30:00Z",queueNumber:7},
 {entryId:id(62),patientId:id(3),encounterId:null,triageCaseId:null,state:"WAITING",revision:1,emergency:false,startedBy:null,startedAt:null,queuedAt:"2026-12-04T11:40:00Z",queueNumber:8},
 {entryId:id(63),patientId:id(4),encounterId:id(14),triageCaseId:null,state:"IN_CONSULTATION",revision:5,emergency:false,startedBy:"someone-else",startedAt:"2026-12-04T11:50:00Z",queuedAt:"2026-12-04T11:00:00Z",queueNumber:3}];
function withQueue(over={}){
 const f=fixture(over);
 return {...f,phases:{...f.phases,queue:"ready",...over.queuePhase},data:{...f.data,queue:QUEUE}};
}
const render=(lang,data=fixture(),workArea="M05")=>renderToStaticMarkup(React.createElement(DoctorDashboardView,{data,state:STATE,lang,workArea,now:NOW}));
// Owner, 13 Dec 2026 (2-doctor.html, "a total replacement"): the patient lists, the further page actions and notes to sign left the home for
// the encounter worklist (My patients) and clinical documents (Notes to sign). They are rendered there by DoctorWorklistsView, from the same reads.
const {DoctorWorklistsView}=load("apps/web/components/dashboards/doctor/DoctorWorklists.tsx");
const lists=(lang,data=fixture(),workArea="M05",only="lists")=>renderToStaticMarkup(React.createElement(DoctorWorklistsView,{data,state:STATE,lang,workArea,only,now:NOW}));

test("the hospital's switch shows the link to all workflows, in both languages, and nothing without it",()=>{
 const at=(lang,on)=>renderToStaticMarkup(React.createElement(DoctorDashboardView,{data:fixture(),state:STATE,lang,workArea:"M05",now:NOW,showAllWorkflows:on}));
 assert.match(at("en",true),/href="\/workforce\/[^"]+" data-doctor-all-workflows="[^"]*">All workflows</);assert.match(at("fr",true),/data-doctor-all-workflows="[^"]*">Tous les parcours</);
 assert.doesNotMatch(at("en",false),/data-doctor-all-workflows/);
});
test("renders real rows with names, location, stay, flags and canonical links; failures are not shown as empty",()=>{
 const html=render("en"),rows=lists("en");
 assert.match(html,/data-doctor-dashboard/);
 assert.match(html,/Synthetic Patient One/);assert.match(rows,/MED-A · Bed 12/);assert.match(rows,/3 d/);assert.match(rows,/High-risk allergy/);
 assert.match(rows,/Name not available/,"a refused name read shows no piece of the reference");assert.doesNotMatch(rows,/Ref\. 00000000/);
 // The drawn "Results ready" card shows one line; with only a critical result it is that one, said as drawn.
 assert.match(html,/data-doctor-panel="results"[\s\S]*?Laboratory result \(critical\)/);
 // One critical alert for critical results, naming the first patient, with "Review result".
 assert.equal((html.match(/data-critical-alert=/g)||[]).length,1);
 assert.match(html,/1 critical result awaiting review/);// As drawn, the alert names the patient with the record number, or says there is none: never the name alone.
 assert.match(html,/Synthetic Patient One \([^()]+\) – Laboratory result \(critical\) requires your review\./);
 assert.match(html,/class="criticalAction" href="\/workforce\/laboratory\/critical-result-acknowledgement">Review result/);
 // 2026-12-08: the patient lists are tabs of one card; only the open tab's rows are rendered (the surgeon test below opens the
 // theatre list). Each closed tab shows its count, and a list that could not be read shows no count rather than a zero.
 assert.match(rows,/Co-sign/);
 const tab=key=>{const at=rows.indexOf('id="doctor-tab-'+key+'"');return at<0?"":rows.slice(at,rows.indexOf("</button>",at));};
 // 18 Dec: the drawn tabs (2-doctor.html tabsW) write the count as " (n)" after the label.
 assert.match(tab("clinic"),/(?:<!-- -->)? \(1\)$/);assert.match(tab("theatre"),/(?:<!-- -->)? \(1\)$/);
 assert.ok(tab("orders"),"the orders tab is offered");assert.doesNotMatch(tab("orders"),/\(\d+\)/,"an unread list never reads as zero");
 assert.match(tab("referrals"),/(?:<!-- -->)? \(0\)$/);assert.doesNotMatch(rows,/Nothing waiting/);
 assert.doesNotMatch(rows,/data-doctor-panel="triage"/,"a module the session cannot open has no panel");
 const hrefs=[...(html+rows).matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
 // Rows open their canonical screen with the patient and encounter as context (opaque identifiers, no names); the path is canonical.
 assert.ok(hrefs.length>10);for(const h of hrefs)assert.ok(/^#doctor-[a-z]+$/.test(h)||[...routes.values()].includes(h.split("?")[0]),h);
 assert.match(rows,/href="\/workforce\/clinical-notes\/note-editor"[^>]*>.*?New note/,"new note quick action");
 assert.match(rows,/New order/);
 assert.match(rows,/No medical record number scheme|no medical record number scheme/);
 // Notes to sign alone, for clinical documents.
 const notes=lists("en",fixture(),"M05","notes");assert.match(notes,/data-doctor-panel="notes"/);assert.doesNotMatch(notes,/data-doctor-panel="patients"|doctor-tab-/);
 // heading outline: h2 for the home and panels, never skipping to h4
 assert.doesNotMatch(html,/<h4/);
});

test("French render and persona ordering",()=>{
 const fr=render("fr"),frRows=lists("fr");
 assert.match(frRows,/Mes patients/);assert.match(frRows,/Allergie à haut risque/);assert.match(frRows,/Contre-signer/);assert.match(fr,/Bon retour,/);assert.match(fr,/1 résultat critique à lire/);assert.match(fr,/Lire le résultat/);
 // The patient lists are tabs of one card: the clinic list is a labelled tab with its count, its rows open with the tab.
 assert.match(frRows,/id="doctor-tab-clinic"[^>]*aria-selected="false"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Consultations du jour(?:<!-- -->)? \(1\)<\/button>/);
 assert.doesNotMatch(fr+frRows,/Needs attention|My patients|Nothing waiting|Welcome back|Follow-ups/);
 const surgeon=lists("en",fixture(),"M14");
 assert.match(surgeon,/role="tablist"[^>]*><button[^>]*id="doctor-tab-theatre"[^>]*aria-selected="true"/,"surgeons see the theatre list first");
 assert.ok(surgeon.indexOf('id="doctor-tab-theatre"')<surgeon.indexOf('id="doctor-tab-patients"'));
 assert.match(surgeon,/data-lead="theatre"/);assert.match(surgeon,/data-doctor-panel="theatre" data-phase="ready"/);assert.match(surgeon,/LAP-CHOLE/);assert.match(surgeon,/Readiness not confirmed/);
 assert.match(lists("en"),/role="tablist"[^>]*><button[^>]*id="doctor-tab-patients"[^>]*aria-selected="true"/);
 // The work area's own actions follow the three large actions, at most three, none primary (Consult next patient is the primary).
 const surgeonActions=surgeon.slice(surgeon.indexOf("data-doctor-more-actions"),surgeon.indexOf("</ul>",surgeon.indexOf("data-doctor-more-actions")));
 assert.match(surgeonActions,/href="\/workforce\/surgery\/theatre-schedule"[^>]*>.*?Open surgical case/,"the surgeon's first area action opens the theatre schedule");
 assert.ok(surgeonActions.indexOf("Open surgical case")<surgeonActions.indexOf("Review readiness")&&surgeonActions.indexOf("Review readiness")<surgeonActions.indexOf("Record operation"));
 assert.equal((surgeonActions.match(/<li/g)||[]).length,3,"at most three further page actions (UI rules 2.3)");
 assert.doesNotMatch(surgeonActions,/data-primary/);
 const surgeonFr=lists("fr",fixture(),"M14");assert.match(surgeonFr,/Ouvrir le cas chirurgical/);assert.match(surgeonFr,/Enregistrer l’intervention/);assert.match(surgeonFr,/Programmé/,"the lead list shows its rows with French status words");
 assert.doesNotMatch(lists("en"),/Open surgical case|Emergency intake|Open pending referral/,"another work area's actions are not shown");
 assert.doesNotMatch(render("en",fixture(),"M14"),/data-doctor-more-actions|doctor-tab-/,"the home carries no lists and no further page actions, as drawn");
 // UI rules 2.4: a list behind "Needs attention" that failed to load says so and offers "Try again"; it never reads as "nothing urgent".
 const attention=html=>{const at=html.indexOf("data-doctor-attention");return at<0?"":html.slice(at,html.indexOf('data-doctor-panel="results"'));};
 assert.match(attention(render("en")),/data-home-failed[\s\S]*Could not be loaded\.[\s\S]*data-home-retry[^>]*>.*Try again/,"the failed medication read keeps the panel honest");
 assert.doesNotMatch(attention(render("en")),/Nothing else needs your attention/);
 const calm=render("en",fixture({phases:{labCritical:"empty",medication:"empty",reassessment:"empty"},data:{labCritical:[],medication:[],reassessment:[]}}));
 assert.match(attention(calm),/data-home-skeleton/,"until the returned work has answered the card says it is reading (tests/doctor_home_queue_first.test.mjs)");assert.doesNotMatch(attention(calm),/Nothing else needs/);assert.doesNotMatch(attention(calm),/data-home-failed/);
 assert.doesNotMatch(calm,/data-doctor-urgent|data-critical-alert=/,"no critical result, no failed critical read: no alert");
 const critDown=render("en",fixture({phases:{labCritical:"unavailable"},data:{labCritical:[]}}));
 assert.match(critDown.slice(critDown.indexOf("data-doctor-urgent")),/^[^]*?data-home-failed/,"a failed critical-results read is said where the alert would be");
 const stop=render("en",fixture({phases:{medication:"ready"},data:{medication:[{id:id(81),patientId:id(1),medication:"X",status:"AUTHORIZED",priority:null,reviewRequired:false,openStop:true,at:null}]}}));
 assert.match(attention(stop),/Medication orders with an open stop/,"other urgent exceptions are listed under Needs attention");
 assert.doesNotMatch(attention(stop),/Critical lab results/,"critical results are the alert, not repeated here");
});

test("the workforce home switches to the doctor dashboard only for clinician areas",()=>{
 const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
 const doctor=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",workArea:"M05",state:STATE}));
 assert.match(doctor,/data-doctor-dashboard/);assert.doesNotMatch(doctor,/data-role-dashboard/);
 const lab=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",workArea:"M28",state:STATE}));
 // M28 now has its own main worklist on the generic role home (FallbackRoleWidgets), so the generic home marker is checked.
 assert.doesNotMatch(lab,/data-doctor-dashboard/);assert.match(lab,/data-role-home/);
 // Without an area (where staff ID and PIN sign-in lands) a confirmed doctor's job or role opens the doctor home of its own area, when open.
 const signIn=(roleProfile,statuses=STATE.statuses)=>renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state:{...STATE,statuses,roleProfile}}));
 for(const profile of ["JOB-DOCTOR","JOB-DOCTOR-2","R01"])assert.match(signIn(profile,{...STATE.statuses,M03:"available"}),/data-doctor-dashboard/,profile);
 // The emergency doctor (R04) opens the drawn emergency page (OWN_HOME_PAGES in ModuleHome), not the clinic doctor's dashboard.
 {const er=signIn("R04",{...STATE.statuses,M03:"available"});assert.match(er,/data-own-home="\/workforce\/emergency"/,"R04");assert.doesNotMatch(er,/data-doctor-dashboard/,"R04");}
 // 2026-12-18: the ward doctor (R03) has the drawn ward home of 14-wards-maternity, not the clinic doctor's dashboard.
 assert.match(signIn("R03",{...STATE.statuses,M03:"available"}),/data-ward-home/);assert.doesNotMatch(signIn("R03",{...STATE.statuses,M03:"available"}),/data-doctor-dashboard/);
 for(const html of [signIn(undefined),signIn("JOB-DOCTOR",{...STATE.statuses,M05:"role"}),signIn("JOB-SURGEON")])assert.doesNotMatch(html,/data-doctor-dashboard/);
});

// Owner, 2026-12-13: the home copies the drawing's CSS as written (doctor-dashboard.html), so its text sizes are the drawn ones (12.5px to 31px).
test("doctor styles use tokens for colours, are flat, and use no text smaller than the drawing's",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/doctor/doctor.module.css"),"utf8");
 assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b/);assert.doesNotMatch(css,/box-shadow|text-shadow|gradient\(/);
 // The drawing's smallest text is 12px (the hour under each column of "Patients by hour today").
 for(const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g))assert.ok(Number(m[1])>=12,m[0]);
 const tsx=readFileSync(path.join(root,"apps/web/components/dashboards/doctor/DoctorDashboard.tsx"),"utf8");
 assert.doesNotMatch(tsx,/mock|fake|lorem/i);
});


// Owner, 2026-12-13: "My work" follows the approved drawing (doctor-dashboard.html): welcome card, three large actions, one critical alert,
// count tiles, then the patient queue with needs attention, results ready and follow-ups beside it, the charts and latest activity. The patient
// lists and notes to sign, which the drawing has no place for, are on their own pages (2-doctor.html, 13 Dec 2026).
test("doctor home reading order follows the drawing; each list once",()=>{
 for(const lang of ["en","fr"]){
  const html=render(lang,withQueue());
  const order=['<h1 id="my-work"','data-doctor-welcome','data-home-actions','data-doctor-urgent','data-doctor-counts','data-consultation-queue','data-doctor-attention','data-doctor-panel="results"','data-doctor-followups','data-doctor-charts','data-doctor-activity'].map(marker=>html.indexOf(marker));
  assert.ok(order.every(i=>i>=0),String(order));assert.ok(order.every((i,n)=>n===0||i>order[n-1]),String(order));
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1);assert.match(html,/<h1 id="my-work" class="visually-hidden">/);
  assert.equal(html.split('data-doctor-panel="results"').length,2,"results appear once");
  for(const panel of ["patients","notes"])assert.ok(!html.includes('data-doctor-panel="'+panel+'"'),panel+" is not on the home");
  assert.equal((html.match(/data-critical-alert=/g)||[]).length,1,"one critical alert");
 }
});

test("queue parser, counts, next patient and the consultation to resume",()=>{
 assert.equal(doc.parseQueue({items:[]}),null,"the queue answers entries");
 const rows=doc.parseQueue({entries:[{entryId:id(1),patientId:id(2).toUpperCase(),state:"WAITING",revision:2,queueNumber:4},{entryId:id(3),patientId:id(4),state:"DONE",revision:1},{entryId:"x",patientId:id(4),state:"WAITING",revision:1},{entryId:id(5),patientId:id(6),state:"CALLED"}]});
 assert.equal(rows.length,1,"unknown states, bad ids and a missing revision are dropped");
 assert.equal(rows[0].entryId,id(1),"the entry id travels unchanged to the START command");assert.equal(rows[0].patientId,id(2));assert.equal(rows[0].revision,2);
 assert.deepEqual(doc.queueCounts(QUEUE),{waiting:2,inConsultation:1});assert.deepEqual(doc.queueCounts(undefined),{waiting:0,inConsultation:0});
 assert.equal(doc.nextToAttend(QUEUE).entryId,id(61),"server order is kept: the first waiting or called ticket");
 assert.equal(doc.nextToAttend([QUEUE[2]]),null);
 assert.equal(doc.consultationToResume(QUEUE,"me"),null,"a colleague's consultation is not offered");
 assert.equal(doc.consultationToResume(QUEUE,"SOMEONE-ELSE").entryId,id(63),"the starter may resume");
 assert.equal(doc.consultationToResume([{...QUEUE[2],startedBy:null}],"me").entryId,id(63),"no recorded starter keeps the queue's behaviour");
 const crit=doc.criticalResults({labCritical:[{id:"a",patientId:id(1),status:"OPEN",at:"2026-12-04T10:00:00Z",critical:true},{id:"b",patientId:id(1),status:"ACKNOWLEDGED",critical:true}],imagingResults:[{id:"c",patientId:id(2),critical:true,at:"2026-12-04T09:00:00Z"},{id:"d",patientId:id(2),critical:false}]});
 assert.deepEqual(crit.map(r=>r.id),["c","a"],"open critical values and critical findings, oldest first");
 assert.deepEqual(doc.attentionItems({labCritical:[{status:"OPEN"}],imagingResults:[{critical:true}],medication:[{openStop:true}]}).map(u=>u.id),["medicationStop"]);
});

test("welcome card, large actions, count tiles and follow-ups say only what was read",()=>{
 const {CurrentStaff}=load("apps/web/components/app-shell/CurrentStaff.tsx");
 const as=(me,data)=>renderToStaticMarkup(React.createElement(CurrentStaff.Provider,{value:me},React.createElement(DoctorDashboardView,{data,state:STATE,lang:"en",workArea:"M05",now:NOW,timeZone:"Africa/Douala",
  who:{name:"Synthetic Doctor",job:"Physician",department:"General Medicine"},onDay(){}})));
 const html=as("me",withQueue());
 const mine=as("someone-else",withQueue());
 assert.match(mine,/<a href="\/workforce\/clinical-notes\/clinical-workspace"[^>]*data-doctor-resume="true"[^>]*>[\s\S]*?Resume consultation<\/a>/,"the clinician who started it resumes it");
 assert.match(html,/Welcome back,<\/span><strong>Synthetic Doctor<\/strong><span class="welcomeLine">Physician \| General Medicine · Friday, 4 December 2026<\/span>/);
 assert.match(html,/type="date"[^>]*value="2026-12-04"/,"the date control shows the hospital's day");
 const actions=html.slice(html.indexOf("data-doctor-actions"),html.indexOf("</nav>",html.indexOf("data-doctor-actions")));
 assert.ok(actions.indexOf("Consult next patient")<actions.indexOf("Find patient")&&actions.indexOf("Find patient")<actions.indexOf("Resume consultation"));
 assert.match(actions,/class="btn p bigAction" data-primary="true" data-doctor-attend="true"(?![^>]*disabled)/,"Consult next patient is the primary and is enabled");
 assert.match(actions,/Next: Name not available|Next: patient No\. 7/,"the next patient is said before pressing");
 assert.match(actions,/data-doctor-resume="true"(?![^>]*disabled)[\s\S]*You have no consultation in progress\./,"nothing of one's own in progress: the button opens Consultations and never a colleague's consultation");
 const tiles=html.slice(html.indexOf("data-doctor-counts"),html.indexOf('class="board"'));
 assert.match(tiles,/Waiting<\/h3><p class="tileValue">2<\/p>/);assert.match(tiles,/In consultation<\/h3><p class="tileValue">1<\/p>/);
 // Awaiting investigations reads the lab's expected results: on the server render it is still reading, never a zero and never "not connected".
 assert.match(tiles,/Awaiting investigations<\/h3>(?!<p class="tileValue">)(?!<p class="tileNone")/,"read from the lab: reading first, never a zero");
 assert.match(tiles,/Results to review<\/h3><p class="tileValue">1<\/p>[\s\S]*href="\/workforce\//,"the tile opens the results list");
 assert.match(html,/id="doctor-queue"/);// Follow-ups (Today) reads the scheduling waitlist (total-doctor-pages): on the server render it is still reading, never "not connected".
 assert.match(html,/data-doctor-followups="true" data-phase="loading"/);
 const failed=render("en",withQueue({queuePhase:{queue:"unavailable"}}));
 assert.match(failed.slice(failed.indexOf("data-doctor-counts")),/^[^]*?Waiting<\/h3><div class="state" data-kind="unavailable"/,"a failed queue read is never a zero");
 assert.match(failed,/data-doctor-attend="true" disabled=""/);
 const noQueue=render("en",fixture());
 assert.doesNotMatch(noQueue,/Consult next patient|Resume consultation|>Waiting<\/h3>/,"without the queue read there is no attend action and no queue count");
});

// Owner, 13 Dec 2026: the FINAL drawing (FINAL-doctor.html). The welcome card and the three large actions share one line, the day button is in the
// queue's head, Needs attention starts with the critical result's patient, each card has "View all", and the three charts and "Latest activity"
// follow the queue. Only the acuity chart has a read behind it; the others keep their drawn place and say so in one short line (2-doctor.html).
test("FINAL drawing: top line, day button in the queue head, View all, charts and latest activity say only what was read",()=>{
 for(const lang of ["en","fr"]){
  const t=doc.DOCTOR_TEXT[lang];
  const html=renderToStaticMarkup(React.createElement(DoctorDashboardView,{data:{...withQueue(),queueEntries:[{state:"WAITING",priorityCode:"P1"},{state:"CALLED",priorityLabelEn:"Standard",priorityCode:"P4"},{state:"WAITING"},{state:"IN_CONSULTATION",emergency:true}]},
   state:STATE,lang,workArea:"M05",now:NOW,timeZone:"Africa/Douala",onDay(){}}));
  const order=['data-doctor-top','data-doctor-welcome','data-home-actions','data-doctor-urgent','data-doctor-counts','data-consultation-queue','data-doctor-attention','data-doctor-followups','data-doctor-charts','data-doctor-activity'].map(m=>html.indexOf(m));
  assert.ok(order.every((i,n)=>i>=0&&(n===0||i>order[n-1])),lang+" "+order);
  const attention=html.slice(html.indexOf("data-doctor-attention"),html.indexOf('data-doctor-panel="results"'));
  const has=(text,...words)=>{let at=0;for(const w of words){at=text.indexOf(w,at);if(at<0)return false;}return true;};
  assert.ok(has(attention,'class="item itemUrgent"',"Synthetic Patient One",t.criticalLabWhat,t.reviewRequired),"the critical result's patient leads Needs attention, as drawn");
  assert.equal((html.match(new RegExp(">"+t.viewAll+"<","g"))||[]).length,3,"View all on the three cards");
  assert.match(html.slice(html.indexOf('id="doctor-followups"')),/^[^]*?href="\/workforce\/appointments\/waitlist-and-rescheduling"/,"Follow-ups View all opens the drawn menu's follow-ups page");
  assert.match(html.slice(html.indexOf('id="doctor-attention"')),/^[^]*?class="cardHead"[^]*?<a href="\/workforce\/laboratory\/critical-result-acknowledgement" class="sm viewAll"/,"Needs attention View all opens the results to review, as drawn (Results inbox)");
  assert.match(html,/data-chart="hours" data-phase="(?:ready|empty|loading|off|denied|unavailable|login)"/,"Patients by hour today follows the clinic read");assert.match(html,/data-chart="orders" data-phase="loading"/,"Today's orders is read: reading first, never a zero");
  assert.doesNotMatch(html,/data-kind="unavailable"/,"no yellow banner on the drawn home");
  const ring=html.slice(html.indexOf('data-chart="acuity"'),html.indexOf('data-chart="orders"'));
  assert.match(ring,/<text[^>]*>3<\/text>/,"three waiting (the one in consultation is not)");
  assert.match(ring,new RegExp(t.acuityUrgent+"</span><b>1</b>"));assert.match(ring,new RegExp(t.acuityRoutine+"</span><b>1</b>"));assert.match(ring,new RegExp(t.acuityUnset+"</span><b>1</b>"));
  // 2026-12-19: Latest activity reads the doctor's own audited actions; before the read returns it shows its loading state and no row.
  {const act=html.slice(html.indexOf("data-doctor-activity"));
   assert.ok(has(act,'data-doctor-activity="true" data-phase="reading"'),"latest activity follows its own read");
   assert.doesNotMatch(act.slice(0,act.indexOf("</section>")),/<tbody>/,"no activity row is invented");}
  assert.doesNotMatch(html.slice(html.indexOf("data-doctor-welcome"),html.indexOf("data-home-actions")),/type="date"/,"the day button is no longer in the welcome card");
 }
 assert.deepEqual(doc.acuityCounts([{state:"WAITING",emergency:true},{state:"CALLED",priorityCode:"red"},{state:"WAITING",priorityLabelFr:"Courant"},{state:"IN_CONSULTATION",priorityCode:"P1"}]),{urgent:2,routine:1,unset:0});
});
