/**
 * The general role home page: a job's own work first, only permitted modules, and "nothing waiting" only after a list was read.
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {dynamicSync} from "./fixtures/next_dynamic_sync.mjs";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const dash=await import(pathToFileURL(path.join(root,"apps/web/lib/app-shell/role-dashboard.mjs")).href);
const {DEMO_ROLES}=await import(pathToFileURL(path.join(root,"apps/web/lib/demo-login.mjs")).href);
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const screens=new Set(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>s.id))));
const modules=new Set(catalog.groups.flatMap(g=>g.modules.map(m=>m.id)));
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="next/dynamic")return dynamicSync(React,localRequire);
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  // The reception home reads ?desk= (its drawn Arrivals and Check-in points pages); outside the router there is no query.
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){}})};
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("role-dashboard.mjs"))return dash;
  if(name.includes("facility-profile"))return {useFacilityProfile:()=>({timeZone:"Africa/Douala"}),showTime:String};
  if(name.startsWith(".")&&!path.extname(name)){const t=path.resolve(path.dirname(file),name);const f=[".ts",".tsx","/index.ts","/index.tsx"].map(x=>t+x).find(x=>existsSync(x));return load(path.relative(root,f??t+".tsx"));}
  return from(name);
 };
 new Function("require","module","exports",out)(localRequire,module,module.exports);return module.exports;
}
const {RoleStatusRows,RoleAlerts,RoleWorklists}=load("apps/web/components/app-shell/RoleDashboard.tsx");
// Each demo staff role and the modules its seeded persona can open (the server derives these statuses from grants).
const ROLE_MODULES={doctor:["M05","M01","M11","M02"],nurse:["M10","M09","M11"],pharmacist:["M13"],"lab-technician":["M11"],radiographer:["M12"],radiologist:["M12"],"facility-admin":["M29"],"facility-approver":["M29"],"evidence-requester":["M29"],"evidence-issuer":["M29"],receptionist:["M01","M02"],"identity-verifier":["M01"],
 "ward-manager":["M04","M10"],accountant:["M19","M20"],"hr-manager":["M24"],"hr-officer":["M24"],"hr-approver":["M24"],"roster-planner":["M24"],"roster-reviewer":["M24"],"payroll-officer":["M24"],"payroll-approver":["M24"],procurement:["M21"],stores:["M22"],facilities:["M23"],driver:["M25"],dietitian:["M26"],mortuary:["M27"],"blood-bank-technician":["M15"],"blood-bank-reviewer":["M15"],"transfusion-nurse":["M15"],"transfusion-physician":["M15"],"it-admin":["M40"],"reliability-approver":["M40"],auditor:["M34"],"payer-configurer":["M20"],"payer-activator":["M20"],"claims-adjudicator":["M20"],"adjudication-checker":["M20"],"programmes-coverage":[],"programmes-finance":[],"programmes-surveillance":[]};
const {homeArea,homePath,screenPath}=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
// The midwife opens the labour view of the maternity page, which belongs to the ward area (M10).
const area=role=>role==="midwife"?"M10":homeArea(DEMO_ROLES.find(r=>r.id===role).home);

test("every staff role lands on the role home, ordered by its own work area",()=>{
 for(const role of DEMO_ROLES){
  if(role.portal){assert.match(role.home,/^\/portal\//);continue;}
  if(role.id==="midwife"){assert.equal(role.home,"/workforce/wards/maternity?view=labour");continue;}
  assert.match(role.home,/^\/workforce\/[a-z][a-z-]*$/,role.id);assert.ok(modules.has(area(role.id))||["programmes","management"].includes(area(role.id)),role.id);
  assert.equal(role.home,homePath(area(role.id)),role.id);
 }
});
test("each role's dashboard shows its own work first and only modules it may open",()=>{
 // Roles without a listed module set are checked with their home area alone, when that area has work-list cards.
 const every={...Object.fromEntries(DEMO_ROLES.filter(r=>!r.portal).map(r=>[r.id,[area(r.id)]]).filter(([,[m]])=>dash.DASHBOARD_CARDS.some(c=>c.module===m))),...ROLE_MODULES};
 for(const [role,granted] of Object.entries(every)){
  const statuses=Object.fromEntries([...modules].map(m=>[m,granted.includes(m)?"available":"role"]));
  const cards=dash.selectCards(statuses,area(role));
  const own=cards.filter(c=>c.module!=="probe");
  if(area(role)==="programmes"){assert.equal(own.length,0);assert.equal(cards[0].module,"probe",role+" programme cards first");continue;}
  assert.ok(own.length>0,role+" has at least one work list");
  assert.ok(own.every(c=>granted.includes(c.module)),role+" sees only permitted modules");
  if(dash.DASHBOARD_CARDS.some(c=>c.module===area(role)))assert.equal(own[0].module,area(role),role+" own area first");
  assert.ok(cards.length<=dash.MAX_CARDS);
  assert.equal(new Set(cards.map(c=>c.id)).size,cards.length,"no duplicate cards");
 }
});
test("denied, unset, setup and unreachable modules never produce cards",()=>{
 for(const s of [undefined,"role","off","setup","unreachable","signin"])
  assert.deepEqual(dash.selectCards({M11:s,M13:s}).filter(c=>c.module!=="probe"),[]);
 assert.ok(dash.selectCards({M11:"check"}).some(c=>c.module==="M11"),"server-gated check status stays navigable");
});
test("urgent alerts lead within the role's area",()=>{
 const cards=dash.selectCards({M11:"available"},"M11");assert.equal(cards[0].id,"lab-critical");assert.ok(cards[0].urgent);
});
test("every card targets an existing screen and an allow-listed BFF route, with EN and FR labels",()=>{
 for(const c of dash.DASHBOARD_CARDS){
  assert.ok(c.target.startsWith("/workforce/")||screens.has(c.target),c.id);
  assert.match(c.api,/^\/api\/(?:[a-z0-9-]+\/proxy\/|clinical\/notes\/awaiting-signature\?)/,c.id);
  assert.ok(c.en&&c.fr&&c.en!==c.fr,c.id);
  assert.ok(c.module==="probe"||modules.has(c.module),c.id);
 }
 assert.deepEqual(Object.keys(dash.DASHBOARD_TEXT.en).sort(),Object.keys(dash.DASHBOARD_TEXT.fr).sort());
});
test("only a successful readable list may say nothing is waiting",()=>{
 assert.deepEqual(dash.cardPhase(200,{items:[]}),{phase:"empty",count:0});
 assert.deepEqual(dash.cardPhase(200,{items:[1,2],nextCursor:"x"}),{phase:"ready",count:2,more:true});
 assert.deepEqual(dash.cardPhase(200,{total:7,items:[1]}),{phase:"ready",count:7,more:false});
 // A capped server scan (M09 worklist "truncated") is a lower bound and never reads as "nothing waiting".
 assert.deepEqual(dash.cardPhase(200,{items:[1],total:1000,truncated:true}),{phase:"ready",count:1000,more:true});
 assert.notEqual(dash.cardPhase(200,{items:[],total:0,truncated:true}).phase,"empty");
 assert.deepEqual(dash.cardPhase(200,{wards:[1]},"wards"),{phase:"ready",count:1,more:false});
 assert.deepEqual(dash.cardPhase(200,{unexpected:true}),{phase:"unavailable"});
 assert.deepEqual(dash.cardPhase(200,null),{phase:"unavailable"});
 assert.equal(dash.cardPhase(401).phase,"login");
 for(const s of [403,404])assert.equal(dash.cardPhase(s).phase,"denied");
 for(const s of [0,500,502,503,400])assert.equal(dash.cardPhase(s).phase,"unavailable");
});
const html=(lang,loaded,ids)=>renderToStaticMarkup(React.createElement(RoleStatusRows,{lang,loaded,onRetry(){},cards:dash.DASHBOARD_CARDS.filter(c=>ids.includes(c.id))}));
test("list rows render counts, alerts, empty and failed states in EN and FR",()=>{
 const loaded={"lab-critical":{phase:"ready",count:3},"lab-worklist":{phase:"empty",count:0},"pharmacy-queue":{phase:"unavailable"},"hr-leave":{phase:"denied"}};
 const en=html("en",loaded,Object.keys(loaded));
 assert.match(en,/data-dashboard-card="lab-critical"[^>]*data-alert="true"/);assert.match(en,/<strong>3<\/strong>/);assert.match(en,/Needs attention/);
 assert.match(en,/Nothing waiting\./);
 // UI rules 2.4: a list that failed to load says so and offers "Try again"; it never shows zero.
 const failed=en.split('data-dashboard-card="pharmacy-queue"')[1].split("</li>")[0];
 assert.match(failed,/data-phase="unavailable"/);assert.match(failed,/data-home-failed[\s\S]*Could not be loaded\.[\s\S]*<button type="button"[^>]*data-home-retry[^>]*>.*Try again<\/button>/);
 assert.doesNotMatch(en,/<strong>0<\/strong>/);
 assert.match(en.split('data-dashboard-card="hr-leave"')[1],/Your role cannot view this list\./);
 assert.ok(en.includes(`href="${screenPath("M11-S01")}"`));
 assert.doesNotMatch(en.split('data-dashboard-card="hr-leave"')[1],/href=/,"denied card offers no link");
 const fr=html("fr",loaded,Object.keys(loaded));
 assert.match(fr,/Résultats critiques à acquitter/);assert.match(fr,/Rien en attente\./);assert.match(fr,/Chargement impossible\./);assert.match(fr,/Réessayer/);assert.match(fr,/À traiter/);
 assert.match(html("en",{"pharmacy-queue":{phase:"ready",count:25,more:true}},["pharmacy-queue"]),/more than 25/);
});
test("programme cards appear only after an authorised read",()=>{
 assert.doesNotMatch(html("en",{"programmes-inbox":{phase:"denied"}},["programmes-inbox"]),/data-dashboard-card/);
 assert.doesNotMatch(html("en",{},["programmes-inbox"]),/data-dashboard-card/);
 assert.match(html("en",{"programmes-inbox":{phase:"ready",count:2}},["programmes-inbox"]),/Programme feedback inbox/);
});
test("loading state and the no-work-list fallback are explicit",()=>{
 const lists=(statuses,lang)=>renderToStaticMarkup(React.createElement(RoleWorklists,{lang,data:{cards:dash.selectCards(statuses,"M01"),loaded:{},refresh(){},tick:0}}));
 const out=lists({M11:"available"},"en");
 assert.match(out,/Your work today/);assert.match(out,/role="status" aria-busy="true"[^>]*data-home-skeleton[^>]*>.*Loading…/);
 assert.doesNotMatch(out,/data-dashboard-card|<strong>0<\/strong>|Nothing waiting/,"nothing is claimed before the lists answer");
 const none=lists({},"fr");
 assert.match(none,/Votre travail du jour/);assert.match(none,/Aucune liste de travail/);assert.doesNotMatch(none,/data-dashboard-card/);
});
test("dashboard layout adapts to desktop, tablet and phone widths without hardcoded hospital values",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/app-shell/workspace-home.module.css"),"utf8");
 // Rows wrap instead of scrolling sideways; page actions stack and touch targets grow on narrow screens.
 assert.match(css,/\.rows li\{[^}]*flex-wrap:wrap/);assert.match(css,/\.rowLabel\{[^}]*min-width:0[^}]*overflow-wrap:anywhere/);
 assert.match(css,/\.homeHead\{[^}]*flex-wrap:wrap/);
 assert.match(css,/@media\(max-width:767px\)\{[\s\S]*?min-height:var\(--control-height-touch\)/);
 assert.match(css,/@media\(max-width:600px\)\{[\s\S]*?\.homeActions\{display:grid;grid-template-columns:minmax\(0,1fr\)\}/);
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/#[0-9a-fA-F]{3,8}\b|rgba?\(|box-shadow|gradient\(/,"tokens only, flat");
 const src=readFileSync(path.join(root,"apps/web/lib/app-shell/role-dashboard.mjs"),"utf8")+readFileSync(path.join(root,"apps/web/components/app-shell/RoleDashboard.tsx"),"utf8");
 assert.doesNotMatch(src,/Hospital (?:General|Central)|XAF|FCFA|Yaound|Douala|\+237/);
 
});
test("card endpoints follow the service contracts: list keys, no stray query keys, today range",()=>{
 const by=id=>dash.DASHBOARD_CARDS.find(c=>c.id===id);
 assert.deepEqual(dash.cardPhase(200,{notifications:[1]},by("lab-critical").list),{phase:"ready",count:1,more:false});
 assert.deepEqual(dash.cardPhase(200,{specimens:[]},by("lab-worklist").list),{phase:"empty",count:0});
 assert.deepEqual(dash.cardPhase(200,{tasks:[1],nextAfter:"x"},by("nursing-my-tasks").list),{phase:"ready",count:1,more:true});
 assert.deepEqual(dash.cardPhase(200,{handovers:[1,2]},by("nursing-handovers").list),{phase:"ready",count:2,more:false});
 assert.deepEqual(dash.cardPhase(200,[1,2,3]),{phase:"ready",count:3,more:false},"bare arrays (pharmacy, operations, billing, M37 inbox)");
 assert.deepEqual(dash.cardPhase(200,{items:[1],page:0,size:25,total:40}),{phase:"ready",count:40,more:false},"paged services report their total");
 assert.deepEqual(dash.cardPhase(200,{items:[1],nextCursor:"c"}),{phase:"ready",count:1,more:true},"scheduling cursor");
 // Routes whose proxy accepts no query must be called without one.
 for(const id of ["lab-critical","lab-worklist","nursing-handovers","pharmacy-queue","imaging-requests","imaging-verification","registry-provisional","ward-occupancy"])assert.ok(!by(id).api.includes("?"),id);
 const url=new URL(dash.cardUrl(by("theatre-today"),new Date(2026,11,4,15)),"https://x.invalid");
 const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;assert.match(url.searchParams.get("from"),iso);assert.match(url.searchParams.get("to"),iso);
 assert.equal(Date.parse(url.searchParams.get("to"))-Date.parse(url.searchParams.get("from")),86400000);
 assert.equal(dash.cardUrl(by("pharmacy-queue")),"/api/pharmacy/proxy/queue");
 // Today's appointments count the facility day in the M02 zone, never the browser's; without a zone there is no URL.
 const appts=by("appointments");assert.equal(appts.en,"Today's appointments");assert.equal(appts.fr,"Rendez-vous du jour");
 assert.equal(dash.cardUrl(appts,new Date("2026-12-04T23:30:00Z"),null),null);
 const lagos=new URL(dash.cardUrl(appts,new Date("2026-12-04T23:30:00Z"),"Africa/Douala"),"https://x.invalid");
 assert.equal(lagos.searchParams.get("from"),"2026-12-04T23:00:00Z","already 5 December in Douala");assert.equal(lagos.searchParams.get("to"),"2026-12-05T23:00:00Z");
 const ny=new URL(dash.cardUrl(appts,new Date("2026-03-08T12:00:00Z"),"America/New_York"),"https://x.invalid");
 assert.equal(ny.searchParams.get("from"),"2026-03-08T05:00:00Z");assert.equal(ny.searchParams.get("to"),"2026-03-09T04:00:00Z","a 23-hour DST day");
 assert.equal(dash.zoneOf({configured:true,timeZone:"Africa/Douala"}),"Africa/Douala");
 assert.equal(dash.zoneOf({configured:false}),null);assert.equal(dash.zoneOf(null),null);
 assert.equal(dash.dayIn("Not/AZone"),null);
 for(const [id,m] of [["theatre-today","M14"],["blood-available","M15"],["duty-alerts","M37"]])assert.equal(by(id).module,m);
});
test("role home order follows UIUX v1.1: urgent exceptions, then the work lists; figures are not repeated in a second block",()=>{
 const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
 const statuses={M11:"available",M01:"available",M28:"available"};
 const out=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",workArea:"M28",state:{signedIn:true,identityReady:true,user:"u",facility:null,statuses}}));
 const at=re=>out.search(re);
 // The page actions sit in the page head (at most three, never a repeat of the sidebar); the main list follows the urgent strip.
 assert.ok(at(/data-role-alerts/)>=0&&at(/data-role-alerts/)<at(/id="role-worklist"|data-role-dashboard/),"alerts before the work lists");
 assert.doesNotMatch(out,/At a glance/,"no second block of figures (UI rules 2.2)");
 assert.match(out,/Needs attention now/);
 const platform=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"platform",state:{signedIn:true,identityReady:true,user:"u",facility:null,statuses:{M40:"available"}}}));
 assert.doesNotMatch(platform,/data-role-alerts|data-role-dashboard/,"platform home stays a platform home");
 const signedOut=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state:{signedIn:false,identityReady:true,user:null,facility:null,statuses}}));
 assert.doesNotMatch(signedOut,/data-role-alerts|data-role-dashboard/);
});
test("clinical homes never start with finance or programme cards; finance homes keep theirs",()=>{
 const all={M05:"available",M11:"available",M19:"available",M20:"available"};
 assert.ok(dash.selectCards(all,"M05").every(c=>!["M19","M20","probe"].includes(c.module)));
 assert.equal(dash.selectCards(all,"M19")[0].module,"M19");
});
test("an unreadable work list says it could not be loaded and offers Try again, never zero or calm",()=>{
 const cards=dash.DASHBOARD_CARDS.filter(c=>["lab-critical","lab-worklist"].includes(c.id));
 const data={cards,refresh(){},tick:0,loaded:{"lab-critical":{phase:"unavailable"},"lab-worklist":{phase:"unavailable"}}};
 const alerts=renderToStaticMarkup(React.createElement(RoleAlerts,{lang:"fr",data}));
 const lists=renderToStaticMarkup(React.createElement(RoleWorklists,{lang:"fr",data}));
 // The urgent list stays in the attention strip, the other in the work lists: each list is reported once.
 assert.match(alerts,/data-dashboard-card="lab-critical" data-phase="unavailable"/);assert.doesNotMatch(alerts,/lab-worklist/);
 assert.match(lists,/data-dashboard-card="lab-worklist" data-phase="unavailable"/);assert.doesNotMatch(lists,/lab-critical/);
 for(const out of [alerts,lists]){
  assert.match(out,/data-home-failed[\s\S]*Chargement impossible\.[\s\S]*data-home-retry[^>]*>.*Réessayer/);
  assert.doesNotMatch(out,/<strong>0<\/strong>|Rien en attente|Rien à traiter/);
 }
 assert.doesNotMatch(alerts,/data-urgent/,"a failed read is not an alarm");
});
test("M05 and M09 staff worklist cards call the new paged cell routes and read their totals",()=>{
 const by=id=>dash.DASHBOARD_CARDS.find(c=>c.id===id);
 assert.equal(by("notes-to-sign").module,"M05");assert.equal(by("doses-due").module,"M09");assert.ok(by("doses-due").urgent);
 assert.equal(by("notes-to-sign").api,"/api/clinical/notes/awaiting-signature?page=0&size=25");
 assert.equal(by("doses-due").api,"/api/dose-administration/proxy/worklist?page=0&size=25");
 assert.deepEqual(dash.cardPhase(200,{items:[{}],page:0,size:25,total:31}),{phase:"ready",count:31,more:false});
 assert.equal(dash.selectCards({M05:"available",M11:"available"},"M05")[0].id,"notes-to-sign","a doctor's own notes come first");
 assert.equal(dash.selectCards({M09:"available",M10:"available"},"M10")[0].module,"M10");
 assert.ok(dash.selectCards({M09:"available",M10:"available"},"M10").some(c=>c.id==="doses-due"));
});
test("generic role homes lead with their v2.4 quick actions, gated like every other start",()=>{
 const screenSet=screens;
 for(const [area,list] of Object.entries(dash.ROLE_ACTIONS)){
  assert.ok(list.length>=3,area+" has its spec quick actions");
  for(const a of list){
   assert.ok(a.en&&a.fr&&a.en!==a.fr,area+" "+a.target);
   if(a.probe){assert.match(a.target,/^\/workforce\/programmes\/(?:universal-health-coverage|health-financing|exchange|surveillance)\/[a-z-]+$/);assert.ok(dash.DASHBOARD_CARDS.some(c=>c.id===a.probe&&c.module==="probe"),a.probe);}
   else assert.ok(screenSet.has(a.target),a.target);
  }
 }
 const ids=(statuses,area,loaded)=>dash.roleActions(statuses,area,loaded).map(a=>a.target);
 assert.deepEqual(ids({M27:"available"},"M27"),["M27-S02","M27-S03","M27-S04","M27-S01"]);
 for(const s of [undefined,"role","off","setup","unreachable","signin"])assert.deepEqual(ids({M27:s},"M27"),[]);
 assert.deepEqual(ids({M40:"available",M39:"role"},"M40"),["M40-S02","M40-S03","M40-S01"],"each action follows its own module");
 assert.deepEqual(ids({M27:"available"},undefined),[]);assert.deepEqual(ids({M27:"available"},"M05"),[]);
 assert.deepEqual(ids({},"programmes",{}),[],"programme pages only after an authorised read");
 assert.deepEqual(ids({},"programmes",{"programmes-coverage":{phase:"denied"}}),[]);
 const coverage=ids({},"programmes",{"programmes-coverage":{phase:"empty"}});
 assert.ok(coverage.length===3&&coverage.every(t=>t.startsWith("/workforce/programmes/universal-health-coverage/")));
 assert.ok(ids({},"programmes",{"programmes-remittances":{phase:"ready",count:1}}).every(t=>t.startsWith("/workforce/programmes/health-financing/")));
});
test("an empty work list is a quiet 'nothing waiting' on its own row, said once and never as an alarm",()=>{
 const cards=dash.DASHBOARD_CARDS.filter(c=>c.id==="mortuary-cases");
 const out=loaded=>renderToStaticMarkup(React.createElement(RoleWorklists,{lang:"en",data:{cards,refresh(){},tick:0,loaded}}));
 const empty=out({"mortuary-cases":{phase:"empty",count:0}});
 assert.match(empty,/data-dashboard-card="mortuary-cases" data-phase="empty"/);
 assert.equal((empty.match(/Nothing waiting\./g)||[]).length,1);
 assert.doesNotMatch(empty,/<strong>|data-alert|Needs attention|data-home-failed/);
 for(const phase of ["ready","unavailable","login"]){const html=out({"mortuary-cases":{phase,count:2}});assert.doesNotMatch(html,/Nothing waiting/,phase);}
 // Urgent lists that are all read and empty give one calm line in the attention strip.
 const urgent=dash.DASHBOARD_CARDS.filter(c=>c.id==="lab-critical");
 const calm=renderToStaticMarkup(React.createElement(RoleAlerts,{lang:"en",data:{cards:urgent,refresh(){},tick:0,loaded:{"lab-critical":{phase:"empty",count:0}}}}));
 assert.equal((calm.match(/Nothing needs your attention right now\./g)||[]).length,1);assert.doesNotMatch(calm,/data-urgent|data-dashboard-card/);
});
