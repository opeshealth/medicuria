import {screenPath,homeArea} from "../apps/web/lib/app-shell/workforce-routes.mjs";
// Nursing role home: pure data rules (lib/dashboards/nurse.mjs) and a server render of the component.
import test from "node:test";
import assert from "node:assert/strict";
import {countWords,unitWords} from "../apps/web/lib/dashboards/count-words.ts";
import {NURSE_TEXT as nurseText} from "../apps/web/lib/dashboards/nurse.mjs";
import {readFileSync,existsSync,statSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {dynamicSync} from "./fixtures/next_dynamic_sync.mjs";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const nurse=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/nurse.mjs")).href);
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const screens=new Set(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>s.id))));
const {DEMO_ROLES}=await import(pathToFileURL(path.join(root,"apps/web/lib/demo-login.mjs")).href);
const modules=new Set(catalog.groups.flatMap(g=>g.modules.map(m=>m.id)));

const cache=new Map();
function resolveLocal(from,name){
 const t=path.resolve(path.dirname(from),name);
 for(const c of [t+".ts",t+".tsx",path.join(t,"index.ts")])if(existsSync(c)&&statSync(c).isFile())return c;
 return null;
}
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="next/dynamic")return dynamicSync(React,localRequire);
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/navigation")return {usePathname:()=>"/workforce/nurse"};
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("dashboards/nurse.mjs"))return nurse;
  if(name.includes("facility-profile"))return {useFacilityProfile(){return {values:{}};},showTime:v=>"04/12/2026 "+String(v).slice(11,16),facilityToday:()=>"2026-12-04",facilityZone:()=>null,facilityDayOf:()=>null,facilityClock:()=>"",facilityInstant:()=>null,showDate:v=>String(v),facilityCurrencyCode:()=>null};
  if(name.includes("navigation-intent"))return {workspaceNavigationIntent(){}};
  if(name.startsWith(".")){const r=resolveLocal(file,name);if(r)return load(r);}
  return from(name);
 };
 new Function("require","module","exports",out)(localRequire,module,module.exports);return module.exports;
}
const {NurseDashboard}=load(path.join(root,"apps/web/components/dashboards/nurse/NurseDashboard.tsx"));

const W1="11111111-1111-4111-8111-111111111111",P1="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",P2="bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const B1="22222222-2222-4222-8222-222222222222",B2="33333333-3333-4333-8333-333333333333",B3="44444444-4444-4444-8444-444444444444";
const T1="55555555-5555-4555-8555-555555555555",T2="66666666-6666-4666-8666-666666666666",D1="77777777-7777-4777-8777-777777777777";
const now=new Date(2026,11,4,10,0,0);
const at=(h,m=0)=>new Date(2026,11,4,h,m).toISOString();

test("nursing roles and work areas choose this home; the ward manager gets the charge view",()=>{
 for(const a of ["M10","M09","M06","M04"])assert.ok(nurse.isNursingArea(a),a);
 for(const a of [undefined,"M05","M11","M13","programmes"])assert.equal(nurse.isNursingArea(a),false,String(a));
 assert.ok(nurse.isChargeView("M04"));assert.equal(nurse.isChargeView("M10"),false);
 assert.ok(nurse.sourcesFor("M04").includes("rosters")&&nurse.sourcesFor("M04").includes("census"));
 assert.ok(!nurse.sourcesFor("M10").includes("rosters"));
 assert.ok(nurse.isNursingArea(homeArea(DEMO_ROLES.find(r=>r.id==="nurse").home)));
 assert.ok(nurse.isChargeView(homeArea(DEMO_ROLES.find(r=>r.id==="ward-manager").home)));
});

test("every source is an allow-listed BFF list route gated by a real module, and every link is a canonical screen",()=>{
 for(const [k,s] of Object.entries(nurse.SOURCES)){
  assert.ok(modules.has(s.module),k);
  assert.match(s.url,/^\/api\/(?:beds|nursing|dose-administration|hr|operations)\/proxy\/|^\/api\/clinical\/observation-governance\/alerts\?|^\/api\/clinical\/triage\/(?:consultation\/queue|facility-queue\?view=FACILITY_QUEUE)$/,k);
 }
 for(const id of Object.values(nurse.SCREENS))assert.ok(screens.has(id),id);
 assert.equal(nurse.screenRoute("M09-S01"),"/workforce/medication-administration/medication-administration-record");
 assert.equal(nurse.boardUrl(W1),"/api/beds/proxy/board/"+W1);assert.equal(nurse.boardUrl("../x"),null);
 assert.equal(nurse.wardTasksUrl(W1),"/api/nursing/proxy/wards/"+W1+"/tasks?limit=100");
 assert.equal(nurse.allergyUrl(P1),"/api/allergies/proxy/summary/"+P1);assert.equal(nurse.allergyUrl("x"),null);
 assert.ok(nurse.mayRead({M09:"available"},"doses"));assert.ok(nurse.mayRead({M09:"check"},"doses"));
 for(const s of [undefined,"role","off","setup"])assert.equal(nurse.mayRead({M09:s},"doses"),false);
});

test("the BFF allow-lists accept every URL this home reads",()=>{
 const src=readFileSync(path.join(root,"apps/web/lib/nursing/proxy-policy.ts"),"utf8");
 for(const r of ["my-tasks","tasks-to-verify","my-handovers","wards/\"+U+\"/tasks"])assert.ok(src.includes(r),r);
 const bedSrc=readFileSync(path.join(root,"apps/web/lib/beds/proxy-policy.ts"),"utf8");
 for(const r of ["occupancy","census","throughput","encounter-worklist","board"])assert.ok(bedSrc.includes(r),r);
 assert.ok(readFileSync(path.join(root,"apps/web/lib/hr/proxy-policy.ts"),"utf8").includes('"rosters", `rosters/${uuid}`'));
 assert.ok(readFileSync(path.join(root,"apps/web/lib/allergies/allergy-bff.mjs"),"utf8").includes('summary:{method:"GET"'));
 assert.ok(readFileSync(path.join(root,"apps/web/lib/dose-administration/dose-administration-bff.mjs"),"utf8").includes("worklist:{method:\"GET\""));
});

test("only a successful recognisable read may be empty; the module gate is not 'nothing waiting'",()=>{
 const p=nurse.parserFor("doses");
 assert.deepEqual(nurse.readPhase(200,{items:[],total:0},p),{phase:"empty",rows:[],total:0});
 const r=nurse.readPhase(200,{items:[{doseId:D1,patientId:P1,medicationDisplay:"Paracetamol",scheduledAt:at(9),overdue:true}],total:3,overdue:2},p);
 assert.equal(r.phase,"ready");assert.equal(r.more,true);assert.equal(r.total,3);assert.equal(r.overdue,2);
 assert.equal(nurse.readPhase(200,{unexpected:[]},p).phase,"unavailable");
 assert.equal(nurse.readPhase(200,null,p).phase,"unavailable");
 assert.equal(nurse.readPhase(401,null,p).phase,"login");
 for(const s of [403,404])assert.equal(nurse.readPhase(s,null,p).phase,"denied");
 assert.equal(nurse.readPhase(503,{status:503,code:"module_not_authorized"},p).phase,"off");
 assert.equal(nurse.readPhase(503,{error:"module_not_authorized"},p).phase,"off");
 for(const s of [0,400,500,502,503])assert.equal(nurse.readPhase(s,{},p).phase,"unavailable");
});

test("parsers keep only well-formed rows and never invent fields",()=>{
 const tasks=nurse.parserFor("myTasks")({tasks:[{taskId:T1,patientId:P1,encounterId:B1,description:"Wound dressing",priority:"URGENT",dueAt:at(9),overdue:true,critical:true},{taskId:"bad"}],nextAfter:T1});
 assert.equal(tasks.length,1);assert.equal(tasks[0].overdue,true);assert.equal(tasks[0].description,"Wound dressing");
 const duty=nurse.parserFor("duty")([{item_id:"n1",title:"Critical potassium",severity:"HIGH",state:"ESCALATED",local_escalated_at:at(9),created_at:at(9)},{state:"QUEUED"}]);
 assert.equal(duty.length,1);assert.equal(duty[0].escalated,true);
 const allergy=nurse.parserFor("allergy");
 assert.deepEqual(allergy({assessmentState:"HAS_ALLERGIES",entries:[{criticality:"high",substance:{display:"Penicillin"}}]}),[{state:"HAS_ALLERGIES",substances:["Penicillin"],high:true}]);
 assert.equal(allergy({assessmentState:"MAYBE"}),null,"an unknown state is unavailable, never 'no allergies'");
 assert.equal(nurse.parserFor("occupancy")({wards:[{wardId:W1,ward:"W1",name:"Medical",bedsInService:10,occupied:7,free:3}]})[0].free,3);
});

test("the ward board joins tasks, doses, alerts and allergies by patient and flags rows needing action",()=>{
 const beds=[{bedId:B1,bed:"A1",status:"IN_SERVICE",patientId:P1,encounterId:B3,assignedAt:at(8)},{bedId:B2,bed:"A2",status:"IN_SERVICE",patientId:P2,encounterId:B3,assignedAt:at(7)},{bedId:B3,bed:"A3",status:"OUT_OF_SERVICE",patientId:null,encounterId:null,assignedAt:null}];
 const tasks=[{taskId:T1,patientId:P1,overdue:true},{taskId:T2,patientId:P1,overdue:false}];
 const doses=[{doseId:D1,patientId:P2,overdue:false}];
 const allergies=new Map([[P1,{phase:"ready",rows:[{state:"HAS_ALLERGIES",substances:["Latex"],high:false}]}],[P2,{phase:"denied"}]]);
 const rows=nurse.buildBoard(beds,{tasks,doses,observations:[],allergies});
 assert.equal(rows[0].tasksOverdue,1);assert.equal(rows[0].tasksOpen,2);assert.equal(rows[0].allergy.state,"HAS_ALLERGIES");
 assert.ok(nurse.needsAttention(rows[0]));assert.equal(nurse.needsAttention(rows[1]),false);
 assert.equal(rows[1].dosesDue,1);assert.equal(rows[1].allergy.phase,"denied");
 assert.equal(rows[2].occupied,false);assert.equal(rows[2].allergy,null);
 const unread=nurse.buildBoard(beds,{});
 assert.equal(unread[0].tasksOpen,null,"an unread source is a dash, not zero");assert.equal(unread[0].allergy.phase,"unread");
});

test("urgent figures come only from successful reads",()=>{
 const loaded={doses:{phase:"ready",rows:[{overdue:true}],overdue:4,more:true},myTasks:{phase:"empty",rows:[]},wardTasks:{phase:"ready",rows:[{taskId:T1,overdue:true}]},
  observations:{phase:"unavailable"},duty:{phase:"ready",rows:[{state:"ACKNOWLEDGED"},{state:"QUEUED"}]}};
 const f=Object.fromEntries(nurse.urgentFigures(loaded).map(x=>[x.key,x]));
 assert.equal(f.doses.count,4,"the service's overdue count across all pages");
 assert.equal(f.myTasks.count,1,"ward tasks join my own");
 assert.equal(f.observations.count,undefined);assert.equal(f.observations.phase,"unavailable");
 assert.equal(f.duty.count,1,"acknowledged alerts are not waiting");
 assert.equal(f.handovers.phase,"loading");
});

test("the top row leaves out lists the role may not read, never a failed one, and says so once when all are refused",()=>{
 const fig=l=>nurse.urgentFigures(l);
 const some=nurse.urgentView(fig({doses:{phase:"denied"},myTasks:{phase:"empty",rows:[]},observations:{phase:"unavailable"},duty:{phase:"denied"},handovers:{phase:"off"}}));
 assert.deepEqual(some.shown.map(f=>f.key),["myTasks","observations","handovers"],"a failed or switched-off list stays");
 assert.equal(some.locked,2);assert.equal(some.allLocked,false);
 const none=nurse.urgentView(fig({doses:{phase:"denied"},myTasks:{phase:"denied"},observations:{phase:"denied"},duty:{phase:"denied"},handovers:{phase:"denied"}}));
 assert.deepEqual(none.shown,[]);assert.equal(none.locked,5);assert.equal(none.allLocked,true);
 const failed=nurse.urgentView(fig({doses:{phase:"denied"},myTasks:{phase:"denied"},observations:{phase:"denied"},duty:{phase:"denied"},handovers:{phase:"unavailable"}}));
 assert.deepEqual(failed.shown.map(f=>f.phase),["unavailable"]);assert.equal(failed.allLocked,false,"a failure is never folded into the one locked line");
 const loading=nurse.urgentView(fig({doses:{phase:"denied"}}));
 assert.equal(loading.shown.length,4);assert.ok(loading.shown.every(f=>f.phase==="loading"));
 assert.equal(nurse.NURSE_TEXT.en.deniedAll,"Your role cannot view these lists. Ask the system administrator if this is wrong.");
 assert.match(nurse.NURSE_TEXT.fr.deniedAll,/^Votre rôle ne permet pas de consulter ces listes\. /);
 const tsx=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/NurseDashboard.tsx"),"utf8");
 assert.match(tsx,/view\.allLocked\?<p className="cx-note" role="status" data-nurse-locked>/);
 // UI rules 2.4: the strip lists what is waiting or could not be loaded (with "Try again"); a list that was read and is empty adds no tile.
 assert.match(tsx,/const attention=view\.shown\.filter\(f=>f\.count===undefined\?\["unavailable","login"\]\.includes\(f\.phase\?\?"loading"\):f\.count>0\);/);
 // Drawn alert bar (nurse-dashboard.html): one bar. The most pressing waiting figure fills it; with nothing waiting, the lists that could not be read
 // are named in it with "Try again", never a zero.
 assert.match(tsx,/:<p className="cx-note warn" role="status" data-kind=\{failed\[0\]\.phase\}>[^\n]*failed\.map\(f=>t\["u_"\+f\.key\]\)[^\n]*\{stateOf\(failed\[0\]\.phase,t\)\.message\}[^\n]*<HomeRetry lang=\{lang\} onRetry=\{home\.refresh\}\/><\/p>\)/,"a failed list says so in the alert bar, never a zero");
 assert.match(tsx,/const ORDER=\["observations","doses","myTasks","duty","handovers"\];/,"a patient getting worse comes first");
 assert.match(tsx,/:view\.shown\.some\(f=>f\.count===undefined&&\(f\.phase\?\?"loading"\)==="loading"\)\?<p className="cx-note" role="status" aria-busy="true">[^\n]*\{t\.loading\}/,"nothing is called clear while a list is still loading");
 assert.match(tsx,/notRead\.length>0&&hasRows\(home\.board\)/,"the ward board still names the columns it could not read");
});

test("charge view bed figures come only from the occupancy row of the chosen ward",()=>{
 assert.equal(nurse.wardFigures(undefined),null);
 assert.deepEqual(nurse.wardFigures({wardId:W1,ward:"W1",name:"",bedsInService:4,bedsOutOfService:1,occupied:2,free:2}),
  [{key:"bedsOccupied",value:2,of:4},{key:"bedsFree",value:2},{key:"bedsOut",value:1}]);
 for(const k of ["wardFigures","bedsOccupied","bedsFree","bedsOut","ofBeds"])for(const lang of ["en","fr"])assert.ok(nurse.NURSE_TEXT[lang][k],k+" "+lang);
 const tsx=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/NurseDashboard.tsx"),"utf8");
 assert.match(tsx,/const wardTiles=charge\?wardFigures\(currentWard\):null;/,"only the charge view shows them");
});

test("times, ADT today and staffing are derived from the rows, in EN and FR",()=>{
 assert.equal(nurse.dueText(at(9,35),"en",now,true),"overdue 25 min");
 assert.equal(nurse.dueText(at(11,5),"en",now,false),"due in 1 h 5 min");
 assert.equal(nurse.dueText(at(11,5),"fr",now,false),"dans 1 h 05");
 assert.equal(nurse.dueText(null,"fr",now),"sans heure");
 assert.equal(nurse.patientRef(P1),"—");assert.equal(nurse.patientRef(null),"—");
 const enc=[{encounterId:T1,patientId:P1,stage:"ACTIVE",startedAt:at(8),updatedAt:at(8)},{encounterId:T2,patientId:P2,stage:"DISCHARGE_PLANNED",startedAt:new Date(2026,11,1).toISOString(),updatedAt:at(9)},
  {encounterId:D1,patientId:P2,stage:"DISCHARGED",startedAt:new Date(2026,11,1).toISOString(),updatedAt:new Date(2026,11,3).toISOString()}];
 const day=nurse.adtToday(enc,now);
 assert.equal(day.admitted.length,1);assert.equal(day.dischargePlanned.length,1);assert.equal(day.discharged.length,0,"yesterday's discharge is not today's");
 const rosters=[{id:W1,status:"PUBLISHED",periodStart:"2026-12-01",periodEnd:"2026-12-07",department:"MED"},{id:B1,status:"PUBLISHED",periodStart:"2026-11-01",periodEnd:"2026-11-07"}];
 assert.deepEqual(nurse.rostersToday(rosters,now).map(r=>r.id),[W1]);
 const s=nurse.shiftsToday([{id:"a",startsAt:at(7),endsAt:at(15)},{id:"b",startsAt:at(15),endsAt:at(23)},{id:"c",startsAt:at(0),endsAt:at(7)}],now);
 assert.deepEqual(s.on.map(x=>x.id),["a"]);assert.deepEqual(s.later.map(x=>x.id),["b"]);
 assert.deepEqual(Object.keys(nurse.NURSE_TEXT.en).sort(),Object.keys(nurse.NURSE_TEXT.fr).sort());
});

const state=(statuses)=>({signedIn:true,identityReady:true,user:"u",facility:"f",statuses});
test("server render: loading states, panels and EN/FR, with the charge panels only for the ward manager",()=>{
 const all={M04:"available",M06:"available",M07:"available",M09:"available",M10:"available",M24:"available",M37:"available"};
 const en=renderToStaticMarkup(React.createElement(NurseDashboard,{state:state(all),lang:"en",workArea:"M10",page:"inpatients"}));
 // The ward lists live on the Inpatients page (menu "Inpatients", ?view=...); the drawn home shows only the drawing.
 assert.match(en,/data-nurse-page="inpatients"/);assert.match(en,/<h1>[\s\S]*Inpatients/);
 assert.match(renderToStaticMarkup(React.createElement(NurseDashboard,{state:state(all),lang:"en",workArea:"M10"})),/data-nurse-urgent[\s\S]*Ward nursing|Ward nursing[\s\S]*data-nurse-urgent/,"the needs-attention strip is there; tiles appear only for what is waiting, a skeleton while loading");
 for(const s of ["Inpatients","Ward board","Medication round","Observations","My nursing tasks","Tasks to verify","Handovers to acknowledge","Admissions, transfers and discharges","Critical and on-duty alerts","Loading…"])assert.ok(en.includes(s),s);
 assert.ok(!en.includes("Staffing on shift"));assert.ok(!en.includes("Bed capacity"));
 
 for(const id of ["M04-S04","M09-S01","M06-S02","M10-S01","M10-S04","M37-S01","M04-S01"])assert.ok(en.includes('href="'+screenPath(id)+'"'),id);
 assert.doesNotMatch(en,/Nothing waiting/,"nothing is empty before a read");
 const fr=renderToStaticMarkup(React.createElement(NurseDashboard,{state:state(all),lang:"fr",workArea:"M04",page:"inpatients"}));
 for(const s of ["Hospitalisés","Tableau du service","Tour des médicaments","Effectifs du poste","Capacité en lits","Chargement…"])assert.ok(fr.includes(s),s);
 assert.match(fr,/data-nurse-home="charge"/);
});

test("drawn Vital signs, Doctor's orders and Samples pages: drawn words in EN and FR, honest empty lists, no invented rows",()=>{
 const all={M04:"available",M06:"available",M07:"available",M09:"available",M10:"available",M24:"available",M37:"available"};
 const view=(page,lang)=>renderToStaticMarkup(React.createElement(NurseDashboard,{state:state(all),lang,workArea:"M10",page}));
 const vit=view("vitals","en");
 assert.match(vit,/data-nurse-page="vitals"/);
 for(const s of ["Vital signs","Getting worse","Readings","Warning score"])assert.ok(vit.includes(s),s);
 const ord=view("orders","en");
 for(const s of ["Doctor&#x27;s orders","Carry out, then sign.","Ordered by","Ward orders","Orders by doctor","No list of"])assert.ok(ord.includes(s),s);
 assert.doesNotMatch(ord,/<tbody><tr/,"no order row is invented");
 const smp=view("samples","fr");
 for(const s of ["Prélèvements","Imprimer le bordereau","Tubes nécessaires"])assert.ok(smp.includes(s),s);
 assert.match(smp,/<button type="button" class="button-secondary" data-not-connected="nurse-dispatch-why"/,"the dispatch list is on and says it is not connected (owner order 14 Dec 2026)");
 assert.match(view("vitals","fr"),/Signes vitaux[\s\S]*S’aggrave/);
});

test("drawn My workday, Incidents, Team & roster and Reports: drawn words and order in EN and FR, no invented figure, unbuilt buttons on, saying nothing was saved",()=>{
 const all={M04:"available",M06:"available",M07:"available",M09:"available",M10:"available",M24:"available",M37:"available"};
 const view=(page,lang)=>renderToStaticMarkup(React.createElement(NurseDashboard,{state:state(all),lang,workArea:"M10",page}));
 const order=(html,words)=>{let at=-1;for(const w of words){const i=html.indexOf(w,at+1);assert.ok(i>at,w+" in the drawn order");at=i;}};
 const wd=view("workday","en");
 assert.match(wd,/data-nurse-page="workday"/);
 order(wd,["Back","My workday · ","Your day in one place","On duty","Still open","Today","Ask for leave or a swap","Work still open"]);
 assert.match(view("workday","fr"),/Ma journée[\s\S]*Votre journée en un coup d&#x27;œil[\s\S]*En service[\s\S]*Encore à faire[\s\S]*Demander un congé ou un échange[\s\S]*Travail restant/);
 const inc=view("incidents","en");
 order(inc,["Incidents","Report anything that harmed or could have harmed a patient or staff. Reporting is for learning, not blame.","Report incident","Open","Reported by me","With harm","Missed tasks now","Missed tasks, not yet dealt with","Open reports","Number","What","Patient","Where and when","Harm","Review","Action","Missed tasks by person"]);
 assert.match(inc,/data-nurse-report-incident/,"the incident report form is on: the incidents service is built");
 assert.doesNotMatch(inc.slice(inc.indexOf("Open reports")),/<tbody><tr><td data-label/,"no incident report is invented");
 assert.match(view("incidents","fr"),/Déclarez tout ce qui a nui ou aurait pu nuire\. On déclare pour apprendre, pas pour blâmer\./);
 const team=view("team","en");
 order(team,["Team &amp; roster","Nursing","Messages","On duty now","Week roster","All staff","Cover &amp; swaps","Staff listed, by area"]);
 assert.match(view("team","fr"),/Équipe et planning[\s\S]*Planning de la semaine[\s\S]*Personnel par zone/);
 const rep=view("reports","en");
 // Owner decision (README of the drawings): on Reports pages the documents to preview and print come first, the charts after.
 order(rep,["Reports","Print shift report","Export to Excel","Arrivals","Triaged","Doses given","Vital signs still due","Inpatients","Samples sent","Triage","Medicines","Ward","Orders and samples","Arrivals by state","Priority given","Waiting time","Arrivals by hour","Documents to preview and print","Document","Paper","In platform","Preview"]);
 assert.ok((rep.match(/href="\/ui\/printables\/[^"]+"/g)||[]).length>=1,"each document opens its blank template");
 for(const w of ["Print shift report","Export to Excel"]){assert.ok(rep.includes(w),w+" is shown");assert.doesNotMatch(rep,new RegExp('data-not-connected="[^"]*"><svg[\\s\\S]*?'+w),w+" is on (the shift report actions are built)");}
 assert.match(view("reports","fr"),/Rapports[\s\S]*Imprimer le rapport de poste[\s\S]*Documents à voir et imprimer/);
});

test("ModuleHome hands nursing areas to this home with a small hook and keeps the generic cards for others",()=>{
 const src=readFileSync(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
 // The home is loaded for the nurse alone; which areas are nursing is asked without loading it.
 assert.match(src,/const NurseDashboard=dynamic\(\(\)=>import\("\.\.\/dashboards\/nurse\/NurseDashboard"\)\.then\(m=>m\.NurseDashboard\)\);/);
 assert.match(src,/import \{isNursingArea\} from "\.\.\/\.\.\/lib\/dashboards\/nurse\.mjs";/);
 assert.match(src,/isNursingArea\(workArea\)/);assert.match(src,/nurse\?<NurseDashboard state=\{state\} lang=\{lang\} workArea=\{workArea\}\/>/);
 assert.match(src,/useRoleDashboard\(state,workArea,scope==="workforce"&&allowed&&!roleHome\)/);
});

test("without an area (where staff ID and PIN sign-in lands) a confirmed nursing job or role opens this home for its own area",()=>{
 const {ModuleHome}=load(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"));
 const all={M04:"available",M06:"available",M07:"available",M09:"available",M10:"available",M24:"available",M37:"available"};
 const signIn=(roleProfile,statuses=all)=>renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state:{...state(statuses),roleProfile}}));
 for(const [profile,view] of [["JOB-NURSE","ward"],["JOB-NURSE-2","ward"],["R06","ward"]])assert.match(signIn(profile),new RegExp('data-nurse-home="'+view+'"'),profile);
 // Unknown role, the role's own area closed, or a role whose home is elsewhere: no nursing home.
 for(const html of [signIn(undefined),signIn("JOB-NURSE",{...all,M10:"role"}),signIn("JOB-WARDMANAGER",{...all,M04:"off"}),signIn("JOB-DOCTOR")])assert.doesNotMatch(html,/data-nurse-home/);
});
test("styles: tokens only, no shadows or gradients, UI/UX v1.1 section 6 type sizes, 48px touch targets",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/nurse.module.css"),"utf8");
 // The drawn home (FINAL-nurse.html) copies the drawing's colours as tokens; a drawn colour with no token of identical value is a plainly named token in globals.css.
 assert.deepEqual([...new Set((css.replace(/\/\*[\s\S]*?\*\//g,"").match(/#[0-9a-f]{3,8}\b/gi)??[]).map(c=>c.toUpperCase()))].sort(),[],"no hex colours");
 assert.doesNotMatch(css,/shadow|gradient/i);
 for(const m of css.matchAll(/font-size:\s*([\d.]+)(px|rem)/g))assert.ok(Number(m[1])*(m[2]==="rem"?16:1)>=12,"UI/UX v1.1 s6: no text under 12px, "+m[0]);
 assert.match(css,/\.wardPick select\{min-height:var\(--control-height-bedside\)/);/* Refresh is RoleHome's button (one shell): 44px, 48px on touch. */const home=readFileSync(path.join(root,"apps/web/components/app-shell/workspace-home.module.css"),"utf8");assert.match(home,/\.homeButton,\.homeRetry,\.signin\{min-height:var\(--control-height-touch\)\}/);/* CSS-03: a bedside screen uses the bedside height (48px) at every width, not 44px with a touch-only override. */for(const sel of ["rowLink","filterBtn","viewBtn","quickChip","boardSearch","expandBtn","news2Select"])assert.match(css,new RegExp("\\."+sel+"\\{[^}]*min-height:var\\(--control-height-bedside\\)"),sel);assert.match(css,/\.tabs button\{min-height:var\(--control-height-bedside\)/);assert.doesNotMatch(css,/min-height:(?:4[0-7]|3\d)px/);
 assert.match(css,/outline:2px solid var\(--focus\)/);
 const tsx=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/NurseDashboard.tsx"),"utf8");
 assert.doesNotMatch(tsx,/#[0-9a-f]{6}\b/i);assert.doesNotMatch(tsx,/style=\{/,"no inline styles");
});


test("drawn large actions (FINAL-nurse.html): Triage next patient, Find patient, Resume, each gated on its module, in EN and FR",()=>{
 const words={en:["Triage next patient","Find patient","Resume"],fr:["Trier le patient suivant","Chercher un patient","Reprendre"]};
 for(const lang of ["en","fr"]){
  const html=renderToStaticMarkup(React.createElement(NurseDashboard,{state:state({M04:"available",M06:"role",M09:"check",M10:"available"}),lang,workArea:"M10"}));
  const shortcuts=html.match(/<nav [^>]*data-home-actions="true"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(shortcuts);assert.ok((shortcuts.match(/<a /g)||[]).length<=3,"at most three page actions");assert.equal((shortcuts.match(/button-primary/g)||[]).length,1,"one primary action");
  for(const w of words[lang])assert.ok(shortcuts.includes(w),w);
  // Nobody waiting yet, M01 not given, no triage in progress: Find patient stays disabled (no right); Triage next and Resume are on and say why (owner order 14 Dec 2026).
  for(const id of ["M01-S01","M03-S03"])assert.equal(shortcuts.includes('href="'+screenPath(id)+'"'),false,id+" remains permission-gated");
  assert.equal((shortcuts.match(/disabled=""/g)||[]).length,1);
  // Drawing order: welcome card with the page actions beside it, the alert strip, the six tiles, the work queue, the side list, the charts,
  // latest activity, and nothing after it: the ward lists are on the Inpatients page (menu "Inpatients").
  const order=['<h1 id="my-work"','data-nurse-welcome','data-home-actions','data-nurse-urgent','data-nurse-today','id="nurse-work-queue"','id="nurse-meds-next"','id="nurse-samples"','id="nurse-handover-next"','id="nurse-tasks-next"','id="nurse-ward-round"','data-nurse-charts','data-nurse-activity'].map(marker=>html.indexOf(marker));
  assert.ok(order.every(i=>i>=0),String(order));assert.ok(order.every((i,n)=>n===0||i>order[n-1]),String(order));
  for(const moved of ['id="nurse-board"','data-ward-census','id="nurse-handovers"','id="nurse-duty"','id="nurse-adt"'])assert.equal(html.includes(moved),false,moved+" is on the Inpatients page, not the home");
  const ward=renderToStaticMarkup(React.createElement(NurseDashboard,{state:state({M04:"available",M06:"role",M09:"check",M10:"available"}),lang,workArea:"M10",page:"inpatients"}));
  for(const marker of ['data-nurse-page="inpatients"','data-nurse-inpatients','data-nurse-inpatients-charts','id="nurse-board"'])assert.ok(ward.includes(marker),marker);
  assert.equal(ward.includes("data-nurse-welcome"),false,"the Inpatients page does not repeat the home");
 }
 const open=renderToStaticMarkup(React.createElement(NurseDashboard,{state:state({M01:"available",M04:"available",M09:"available",M10:"available"}),lang:"en",workArea:"M10"}));
 const nav=open.match(/<nav [^>]*data-home-actions="true"[^>]*>([\s\S]*?)<\/nav>/)[1];
 for(const id of ["M01-S01"])assert.ok(nav.includes('href="'+screenPath(id)+'"'),id);
 // The six drawn tiles, in drawn order; the two with no list behind them yet say so at their drawn size.
 const tiles=open.match(/data-nurse-today="true"[\s\S]*?<\/ul>/)[0];
 const at=["To triage","Medicines due","Vital signs due","Doctor&#x27;s orders","Samples to collect","Inpatients"].map(w=>tiles.indexOf(w));
 assert.ok(at.every((i,n)=>i>=0&&(n===0||i>at[n-1])),String(at));
 // 22 Dec 2026: every tile has a list behind it. Until it is read the figure is a dash with the word for it, never a zero.
 assert.equal((tiles.match(/<b aria-hidden="true" title="[^"]+">\u2014<\/b>/g)||[]).length,6);assert.doesNotMatch(tiles,/<b>0<\/b>/);assert.doesNotMatch(tiles,/Not available yet/);
});

test("Triage next and Resume wait until the triage queue has answered",()=>{
 const html=renderToStaticMarkup(React.createElement(NurseDashboard,{state:state({M01:"available",M03:"available",M10:"available"}),lang:"en",workArea:"M10"}));
 const nav=html.match(/<nav [^>]*data-home-actions="true"[^>]*>([\s\S]*?)<\/nav>/)[1];
 assert.equal((nav.match(/<button [^>]*disabled=""[^>]*aria-busy="true"/g)||[]).length,2,nav);
});
test("v2.4 role quick actions: R06 ward nurse and R07 supervisor, each to an existing catalogue screen, bilingual",()=>{
 assert.deepEqual(nurse.quickActionKeys(false),["board","qVitals","qDose","qRecordTask","qHandover"]);
 assert.deepEqual(nurse.quickActionKeys(true),["board","qOverdue","qCarePlan","qReviewHandover"]);
 assert.equal(nurse.SCREENS.recordTask,"M10-S03");assert.equal(nurse.SCREENS.carePlan,"M10-S05");
 const catalog=readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8");
 for(const id of ["M04-S04","M06-S01","M09-S01","M10-S01","M10-S03","M10-S04","M10-S05"])assert.ok(catalog.includes('"'+id+'"'),id);
 for(const k of [...nurse.quickActionKeys(false),...nurse.quickActionKeys(true)].filter(k=>k!=="board"))for(const lang of ["en","fr"])assert.ok(nurse.NURSE_TEXT[lang][k],k+" "+lang);
 assert.equal(nurse.NURSE_TEXT.en.qVitals,"Record vitals");assert.equal(nurse.NURSE_TEXT.fr.qVitals,"Saisir les constantes");
 // The home's page actions are now the drawing's three large actions (test above); these shortcut words stay for the menus that use them.
});

test("tabs and side lists the role may not read are left out; failed reads stay; one line when all are refused",()=>{
 const some=nurse.readableParts([{key:"a",phase:"denied"},{key:"b",phase:"unavailable"},{key:"c",phase:"loading"},{key:"d",phase:undefined},{key:"e",phase:"ready"}]);
 assert.deepEqual(some,{shown:["b","c","d","e"],allLocked:false});
 assert.deepEqual(nurse.readableParts([{key:"a",phase:"denied"},{key:"b",phase:"denied"}]),{shown:[],allLocked:true});
 assert.deepEqual(nurse.readableParts([]),{shown:[],allLocked:false});
 for(const k of ["listsLocked","panelsLocked"])for(const lang of ["en","fr"])assert.ok(nurse.NURSE_TEXT[lang][k],k+" "+lang);
 const tsx=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/NurseDashboard.tsx"),"utf8");
 assert.match(tsx,/tabParts\.allLocked\?<p className=\{styles\.note\} role="status" data-nurse-lists-locked>/);
 assert.match(tsx,/sideParts\.allLocked&&<p className=\{styles\.note\} role="status" data-nurse-panels-locked>/);
 for(const k of ["handovers","duty","adt"])assert.ok(tsx.includes('{side("'+k+'")&&<Panel id="nurse-'+k+'"'),k);
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/nurse.module.css"),"utf8");
 // CSS-14 (L-02/03): long ward names, medicine names and handover text wrap rather than being cut off; nothing uses break-all.
 assert.doesNotMatch(css,/word-break:break-all/,"never break-all");
 assert.doesNotMatch(css,/text-overflow:ellipsis/,"names are never cut off");
});

test("the ward board note states what the board shows, with no 'not connected yet' wording",()=>{
 for(const lang of ["en","fr"]){
  const note=nurse.NURSE_TEXT[lang].boardNotConnected;
  assert.doesNotMatch(note,/not connected|yet|pas encore/i,lang);
  assert.match(note,lang==="en"?/two identifiers/:/deux identifiants/,lang);
 }
});

// Ward setup lives in the admin panel, never in code: no invented ward number, floor, wing or round frequency.
const wardDir=load(path.join(root,"apps/web/lib/beds/ward-directory.ts"));
test("ward details come only from the ward record; nothing is invented when it is not set up",()=>{
 assert.equal(wardDir.WARD_DIRECTORY,undefined,"no built-in ward directory");
 for(const ward of ["MED-A","ICU","MAT-1","W1"]){
  const info=wardDir.resolveWardInfo({ward,name:"Medical"},"en");
  assert.equal(info.wardNumber,undefined,ward);assert.equal(info.floor,undefined,ward);assert.equal(info.wing,undefined,ward);
  assert.equal(info.roundingHours,null,ward+": no round frequency is assumed");assert.equal(info.specialtyLabel,undefined,ward);
  assert.ok(info.Icon,"the icon is still chosen from the ward's own code and name");
 }
 const set=wardDir.resolveWardInfo({ward:"W1",wardNumber:" 12 ",floor:"Level 3",wing:"North",specialty:"SURGERY",roundingHours:4},"fr");
 assert.deepEqual([set.wardNumber,set.floor,set.wing,set.roundingHours,set.specialtyLabel!==undefined],["12","Level 3","North",4,true]);
 for(const bad of [0,-1,1.5,null,undefined])assert.equal(wardDir.resolveWardInfo({ward:"W1",roundingHours:bad},"en").roundingHours,null,String(bad));
 assert.equal(nurse.parserFor("occupancy")({wards:[{wardId:W1,ward:"W1",name:"Medical",bedsInService:2,occupied:1,free:1}]})[0].roundingHours,null,"the parser assumes no round frequency");
 assert.equal(nurse.parserFor("occupancy")({wards:[{wardId:W1,ward:"W1",name:"Medical",roundingHours:3,bedsInService:2,occupied:1,free:1}]})[0].roundingHours,3);
 const src=readFileSync(path.join(root,"apps/web/lib/beds/ward-directory.ts"),"utf8");
 assert.doesNotMatch(src,/Floor \d|North Wing|roundingHours\s*:\s*\d|\?\?\s*2\b/,"no ward layout or round frequency is written in code");
});

test("nursing home and bed board say 'Round frequency not set up' instead of computing a due time, and leave unset floor and wing out",()=>{
 const tsx=readFileSync(path.join(root,"apps/web/components/dashboards/nurse/NurseDashboard.tsx"),"utf8");
 assert.match(tsx,/!r\.nextRoundDueAt&&<>.*Fréquence des tournées non configurée.*Round frequency not set up/);
 assert.match(tsx,/\(info\.floor\|\|info\.wing\)&&<div className=\{styles\.censusMeta\}>/);
 const board=readFileSync(path.join(root,"apps/web/components/beds/BedBoard.tsx"),"utf8");
 assert.match(board,/\{!b\.nextRoundDueAt\?" · "\+t\.noRoundFrequency:""\}/);
 assert.match(board,/noRoundFrequency:"Round frequency not set up"/);assert.match(board,/noRoundFrequency:"Fréquence des tournées non configurée"/);
 assert.match(board,/\[info\.specialtyLabel,info\.floor,info\.wing\]\.some\(Boolean\)&&/);
 const rounds=readFileSync(path.join(root,"apps/web/components/beds/WardRoundsPanel.tsx"),"utf8");
 assert.match(rounds,/ds==="ok"\?t\.onTrack:t\.noFrequency/);
 const admin=readFileSync(path.join(root,"apps/web/components/beds/WardAdminPanel.tsx"),"utf8");
 assert.doesNotMatch(admin,/"Floor 2"|"East Wing"|"Central Wing"/,"the ward form fills in no floor or wing");
 const reg=JSON.parse(readFileSync(path.join(root,"apps/web/lib/facility-configuration/facility-settings.json"),"utf8")).find(s=>s.key==="m04.wardRoundFrequencyHours");
 assert.ok(reg&&reg.default===null&&reg.clinical===true&&reg.state==="working"&&reg.approvePermission==="bed:round_frequency:approve","round frequency is a governed two-person clinical setting with no default");
});

// V482 ward setup form: the bed board sends the ward number, floor and wing it was given, and the round frequency goes through a proposal
// that a different person confirms.
const setupPanel=load(path.join(root,"apps/web/components/beds/WardSetupPanel.tsx"));
const adminPanel=load(path.join(root,"apps/web/components/beds/WardAdminPanel.tsx"));
const bedsPolicy=load(path.join(root,"apps/web/lib/beds/proxy-policy.ts"));
const CMD="12345678-1234-4234-8234-123456789abc";
test("ward form: only what was typed is sent, and blank details are 'not set up', never a made-up value",()=>{
 assert.deepEqual(adminPanel.newWardBody({code:"ORTH-1",name:" Orthopaedics ",wardNumber:"",floor:" ",wing:""}),{code:"ORTH-1",name:"Orthopaedics"});
 assert.deepEqual(adminPanel.newWardBody({code:"ORTH-1",name:"Ortho",wardNumber:" 12 ",floor:"Level 3",wing:"North"}),{code:"ORTH-1",name:"Ortho",wardNumber:"12",floor:"Level 3",wing:"North"});
 assert.deepEqual(setupPanel.detailsBody(4,{wardNumber:"",floor:" Level 2 ",wing:"  "}),{expectedRevision:4,wardNumber:null,floor:"Level 2",wing:null});
 const src=readFileSync(path.join(root,"apps/web/components/beds/WardAdminPanel.tsx"),"utf8");
 assert.doesNotMatch(src,/specialty:|SPECIALTIES/,"the beds service has no specialty field, so none is sent");
 assert.match(src,/<WardSetupPanel lang=\{lang\} ward=\{ward\} onChanged=\{onChanged\}\/>/);
});
test("round frequency: a whole number of hours with a reason is proposed; refusals are explained, including self-confirmation",()=>{
 assert.deepEqual(setupPanel.proposalBody(CMD,"4","Night staffing review"),{commandId:CMD,hours:4,reason:"Night staffing review"});
 for(const h of ["0","25","","2.5","-1","abc","100"])assert.equal(setupPanel.proposalBody(CMD,h,"Night staffing review"),null,h);
 assert.equal(setupPanel.proposalBody(CMD,"4","ok"),null,"a reason is required");
 assert.equal(setupPanel.setupPhase(403,"second_person_required"),"self");
 assert.equal(setupPanel.setupPhase(409,"proposal_open"),"open");
 assert.equal(setupPanel.setupPhase(409,"stale_revision"),"stale");
 assert.equal(setupPanel.setupPhase(403,"permission_denied"),"denied");
 assert.equal(setupPanel.setupPhase(503,"unavailable"),"unavailable");
 for(const lang of ["en","fr"]){const t=setupPanel.WARD_SETUP_TEXT[lang];for(const k of Object.keys(setupPanel.WARD_SETUP_TEXT.en))assert.ok(k in t,k+" "+lang);}
 assert.equal(setupPanel.WARD_SETUP_TEXT.fr.noFrequency,"Fréquence des tournées non configurée");
 const src=readFileSync(path.join(root,"apps/web/components/beds/WardSetupPanel.tsx"),"utf8");
 assert.match(src,/idempotencyKey:body\.commandId/,"one command id per intent is reused on retry");
 assert.match(src,/view\.canApprove&&<button/,"only a person with approval rights sees Confirm; the server refuses the proposer");
 const html=renderToStaticMarkup(React.createElement(setupPanel.WardSetupPanel,{lang:"en",ward:W1,onChanged:async()=>{}}));
 assert.match(html,/Loading ward setup/);
});
test("beds proxy maps the ward setup routes and nothing else",()=>{
 assert.ok(bedsPolicy.policy("GET","ward-setup/"+W1));
 for(const r of ["ward-details","round-frequency","round-frequency-confirm","round-frequency-withdraw"])assert.ok(bedsPolicy.policy("POST",r+"/"+W1),r);
 assert.ok(!bedsPolicy.policy("POST","ward-setup/"+W1));assert.ok(!bedsPolicy.policy("GET","round-frequency/"+W1));
 assert.equal(bedsPolicy.upstreamRoute("ward-setup/"+W1),"/api/v1/clinical/wards/"+W1+"/round-frequency");
 assert.equal(bedsPolicy.upstreamRoute("ward-details/"+W1),"/api/v1/clinical/wards/"+W1+"/details");
 assert.equal(bedsPolicy.upstreamRoute("round-frequency/"+W1),"/api/v1/clinical/wards/"+W1+"/round-frequency/proposals");
 assert.equal(bedsPolicy.upstreamRoute("round-frequency-confirm/"+W1),"/api/v1/clinical/ward-round-frequency-proposals/"+W1+"/confirm");
 assert.equal(bedsPolicy.upstreamRoute("round-frequency-withdraw/"+W1),"/api/v1/clinical/ward-round-frequency-proposals/"+W1+"/withdraw");
});

test("one waiting alert reads in the singular, several in the plural, in English and French",()=>{
 const en=nurseText.en,fr=nurseText.fr;
 for(const k of ["doses","myTasks","observations","duty","handovers"])for(const t of [en,fr])assert.ok(t["u1_"+k]&&t["u_"+k]);
 assert.equal(countWords(en,{key:"duty",count:1}),"1 on-duty alert waiting");
 assert.equal(countWords(en,{key:"duty",count:3}),"3 on-duty alerts waiting");
 assert.equal(countWords(en,{key:"duty",count:1,more:true}),en.more+"1 on-duty alerts waiting");
 assert.equal(countWords(fr,{key:"duty",count:1}),"1 alerte de garde en attente");
 assert.equal(countWords(fr,{key:"duty",count:2}),"2 alertes de garde en attente");
 assert.equal(unitWords("0",["transmission","transmissions"],"fr"),"0 transmission");
 assert.equal(unitWords("0",["handover","handovers"],"en"),"0 handovers");
 assert.equal(unitWords("—",["handover","handovers"],"en"),"— handovers");
});

test("vital signs saved to the bed board stay Done after a reload, for any nurse, until the next time or the next hospital day",async()=>{
 const {vitalsDone}=await import("../apps/web/components/nursing/ward-round.mjs");
 const now=Date.parse("2026-12-26T00:10:00Z"),taken="2026-12-25T23:53:33Z",day=iso=>new Date(Date.parse(iso)+3600000).toISOString().slice(0,10); // Africa/Douala
 const row={lastNews2At:taken,lastNews2:1,nextRoundDueAt:null};
 assert.deepEqual(vitalsDone(row,undefined,now,day),{at:Date.parse(taken),readings:"NEWS2 1"});
 assert.equal(vitalsDone({...row,lastNews2At:"2026-12-25T21:00:00Z"},undefined,now,day),null,"yesterday's set is not today's");
 assert.equal(vitalsDone({...row,nextRoundDueAt:"2026-12-26T00:05:00Z"},undefined,now,day),null,"a later round is past its time");
 assert.ok(vitalsDone({...row,nextRoundDueAt:"2026-12-26T04:00:00Z"},undefined,now,day));
 assert.equal(vitalsDone({nextRoundDueAt:null},undefined,now,day),null);
 const here={at:now-1000,readings:"37 °C"};assert.equal(vitalsDone(row,here,now,day),here,"the newest set, with its readings");
 const page=readFileSync(new URL("../apps/web/components/dashboards/nurse/NurseDashboard.tsx",import.meta.url),"utf8");
 assert.match(page,/done:vitalsDone\(r,/);
});

test("vital signs due follow the ward round's list, and a bed without a time is never counted as 0",async()=>{
 const {vitalsTime,vitalsDueCount}=await import("../apps/web/components/nursing/ward-round.mjs");
 const now=Date.parse("2026-12-23T10:00:00Z"),past="2026-12-23T09:00:00Z",later="2026-12-23T12:00:00Z";
 const plan=(...checks)=>({phase:"ready",checks}),vit=dueAt=>({kind:"vitals",source:"ORDER",dueAt});
 assert.equal(vitalsTime(later,plan(vit(past))),past);
 assert.equal(vitalsTime(null,plan(vit(null))),null);
 assert.equal(vitalsTime(null,undefined),null);
 assert.equal(vitalsTime(null,plan({kind:"pain",source:"ADDED",dueAt:null})),undefined);
 assert.equal(vitalsDueCount([past,later,null],now),1);
 assert.equal(vitalsDueCount([later,null],now),null);
 assert.equal(vitalsDueCount([later,undefined],now),0);
 assert.equal(vitalsDueCount([],now),0);
});

test("the Inpatients figure counts the chosen ward, as the Inpatients list does",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/components/dashboards/nurse/NurseDashboard.tsx",import.meta.url),"utf8");
 assert.match(src,/const inpatients=boardRows\.filter\(r=>r\.occupied&&!!r\.patientId\)\.length;/);
 assert.match(src,/const inRows=boardRows\.filter\(.*r\.occupied&&!!r\.patientId\);/);
 assert.doesNotMatch(src,/const inpatients=home\.wards/);
});
