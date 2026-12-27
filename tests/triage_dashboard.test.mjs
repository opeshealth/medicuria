import {homeArea} from "../apps/web/lib/app-shell/workforce-routes.mjs";
// Triage station home (R05): pure data rules (lib/dashboards/triage.mjs) and a server render of the component.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync,statSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const triage=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/triage.mjs")).href);
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const screens=new Set(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>s.id))));
const {DEMO_ROLES}=await import(pathToFileURL(path.join(root,"apps/web/lib/demo-login.mjs")).href);
const UUID=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// React is loaded lazily, inside the render test only.
function renderer(){
 const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
 const cache=new Map();
 const resolveLocal=(from,name)=>{const t=path.resolve(path.dirname(from),name);for(const c of [t+".ts",t+".tsx",path.join(t,"index.ts")])if(existsSync(c)&&statSync(c).isFile())return c;return null;};
 const load=file=>{
  if(cache.has(file))return cache.get(file).exports;
  const module={exports:{}};cache.set(file,module);
  const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const from=createRequire(file);
  new Function("require","module","exports",out)(name=>{
   if(name==="react"||name.startsWith("react/"))return appRequire(name);
   if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
   if(name==="next/navigation")return {__esModule:true,useRouter:()=>({push(){},replace(){},refresh(){},back(){},prefetch(){}}),usePathname:()=>"/workforce/triage",useSearchParams:()=>new URLSearchParams()};
   if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
   if(name.endsWith("dashboards/triage.mjs"))return triage;
   if(name.includes("facility-profile"))return {useFacilityProfile:()=>({timeZone:"Africa/Douala"}),showTime:v=>"04/12/2026 "+String(v).slice(11,16)};
   if(name.includes("navigation-intent"))return {workspaceNavigationIntent(){}};
   if(name.startsWith(".")){const r=resolveLocal(file,name);if(r)return load(r);}
   return from(name);
  },module,module.exports);return module.exports;
 };
 const {TriageDashboard}=load(path.join(root,"apps/web/components/dashboards/triage/TriageDashboard.tsx"));
 const {SidebarRoutes}=load(path.join(root,"apps/web/components/app-shell/ShellControls.tsx"));
 // sidebar: the routes the shell's role menu offers (the shell provides them; none by default).
 return (props,sidebar=[])=>renderToStaticMarkup(React.createElement(SidebarRoutes.Provider,{value:sidebar},React.createElement(TriageDashboard,props)));
}

const C1="11111111-1111-4111-8111-111111111111",C2="22222222-2222-4222-8222-222222222222",C3="33333333-3333-4333-8333-333333333333";
const P1="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",P2="bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const row=(caseId,patientId,stage,extra={})=>({caseId,patientId,stage,revision:1,station:null,assignee:null,arrivedAt:"2026-12-04T08:00:00Z",paused:false,safetyHold:false,manualEscalation:false,emergency:false,firstLook:null,paymentState:null,paymentCheckedAt:null,...extra});

test("area M03 and the triage-nurse demo role choose this home; other areas do not",()=>{
 assert.ok(triage.isTriageArea("M03"));
 for(const a of [undefined,"M04","M05","M10","programmes"])assert.equal(triage.isTriageArea(a),false,String(a));
 const r=DEMO_ROLES.find(x=>x.id==="triage-nurse");
 assert.ok(r,"triage-nurse demo role exists");
 assert.ok(triage.isTriageArea(homeArea(r.home)));
 const mh=readFileSync(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
 // The server-confirmed role picks the triage home (triage nurse menu R05); the work area decides only when the role is unknown.
 assert.equal(r.menu,"R05");
 assert.match(mh,/const triage=home&&\(profile\?profile==="R05":isTriageArea\(workArea\)/);
 assert.match(mh,/const doctor=home&&!triage&&!specialHome&&!nurse/);
});

test("every read is the existing facility-queue view and every link is a canonical M03 screen",()=>{
 const views=new Set(["FACILITY_QUEUE","PENDING_REASSESSMENTS","SAFETY_HOLDS","PENDING_HANDOVERS"]);
 for(const [k,s] of Object.entries(triage.SOURCES)){
  assert.equal(s.module,"M03",k);
  const m=s.url.match(/^\/api\/clinical\/triage\/facility-queue\?view=([A-Z_]+)$/);
  assert.ok(m&&views.has(m[1]),k);
  assert.ok(screens.has(s.screen),s.screen);
 }
 const cell=readFileSync(path.join(root,"apps/web/lib/clinical-cell.mjs"),"utf8");
 for(const v of views)assert.ok(cell.includes('"'+v+'"'),v);
 for(const id of Object.values(triage.SCREENS))assert.ok(screens.has(id),id);
 // No doctor-home endpoints (lab, beds, imaging, notes).
 const src=readFileSync(path.join(root,"apps/web/lib/dashboards/triage.mjs"),"utf8")+readFileSync(path.join(root,"apps/web/components/dashboards/triage/TriageDashboard.tsx"),"utf8");
 assert.doesNotMatch(src,/\/api\/(?:lab|beds|imaging|notes|clinical\/notes)/);
});

test("reads are made only when the server opens M03",()=>{
 assert.ok(triage.mayRead({M03:"available"},"queue"));assert.ok(triage.mayRead({M03:"check"},"queue"));
 for(const s of [undefined,"role","off","setup"])assert.equal(triage.mayRead({M03:s},"queue"),false);
});

test("main actions: arrival, assessment, reassess, handovers, whenever the session may open M03",()=>{
 const want=["M03-S02","M03-S03","M03-S04","M03-S05"];
 assert.deepEqual(triage.quickActions({M03:"available"}).map(a=>a.screen),want);
 assert.deepEqual(triage.quickActions({M03:"check"}).map(a=>a.screen),want,"'check' is navigable (same rule as the reads)");
 for(const s of [undefined,"denied","off","unavailable","hidden"])assert.deepEqual(triage.quickActions({M03:s}),[],String(s));
 assert.deepEqual(triage.quickActions({}),[]);
});

test("queue rows open the triage queue (no case query parameter exists on M03 screens yet)",()=>{
 assert.equal(triage.caseRoute(C1,C1),triage.screenRoute("M03-S03")+"?patient="+C1+"&case="+C1);
});

test("failed reads: only real failures, including a failure that kept the last good rows",()=>{
 assert.deepEqual(triage.failedReads({queue:{phase:"ready",rows:[]},reassess:{phase:"denied"},holds:{phase:"loading"},handovers:{phase:"empty",rows:[]}}),[]);
 assert.deepEqual(triage.failedReads({queue:{phase:"ready",rows:[],failed:"unavailable"},reassess:{phase:"login"},holds:{phase:"off"}}),["queue","reassess","holds"]);
 assert.deepEqual(triage.failedReads(undefined),[]);
});

test("read phases: failures and refusals are never shown as zero",()=>{
 assert.equal(triage.readPhase(401,null).phase,"login");
 assert.equal(triage.readPhase(403,null).phase,"denied");
 assert.equal(triage.readPhase(404,null).phase,"denied");
 assert.equal(triage.readPhase(503,{code:"module_not_authorized"}).phase,"off");
 assert.equal(triage.readPhase(503,null).phase,"unavailable");
 assert.equal(triage.readPhase(200,{items:"x",truncated:false}).phase,"unavailable");
 assert.equal(triage.readPhase(200,{items:[{caseId:"x"}],truncated:false}).phase,"unavailable");
 assert.equal(triage.readPhase(200,{items:[],truncated:false}).phase,"empty");
 const r=triage.readPhase(200,{items:[row(C2,P1,"WAITING"),row(C1,P2,"ARRIVED")],truncated:true});
 assert.equal(r.phase,"ready");assert.equal(r.more,true);
 assert.deepEqual(r.rows.map(x=>x.caseId),[C2,C1],"server order kept");
 const figs=triage.urgentFigures({queue:{phase:"unavailable"},reassess:{phase:"denied"}});
 assert.equal(figs[0].count,undefined);assert.equal(figs[0].phase,"unavailable");
 assert.equal(figs[2].phase,"loading");
 const v=triage.urgentView(figs);
 assert.ok(!v.shown.some(f=>f.key==="reassess"),"denied figure left out");
 assert.equal(v.hot,false);
 assert.ok(triage.urgentView(triage.urgentFigures({queue:{phase:"denied"},reassess:{phase:"denied"},holds:{phase:"denied"},handovers:{phase:"denied"}})).allLocked);
});

test("exceptions strip counts emergency-waiting, reassessment, holds and handovers from their own reads",()=>{
 const q=triage.readPhase(200,{items:[row(C1,P1,"WAITING",{emergency:true,firstLook:"EMERGENCY"}),row(C2,P2,"CALLED",{emergency:true}),row(C3,P2,"ARRIVED")],truncated:false});
 const f=triage.urgentFigures({queue:q,reassess:{phase:"empty",rows:[]},holds:triage.readPhase(200,{items:[row(C3,P2,"ARRIVED",{safetyHold:true})],truncated:false}),handovers:{phase:"empty",rows:[]}});
 assert.deepEqual(f.map(x=>[x.key,x.count]),[["emergency",1],["reassess",0],["holds",1],["handovers",0]]);
 assert.ok(triage.urgentView(f).hot);
 assert.deepEqual(triage.stageCounts(q),[{stage:"ARRIVED",count:1,more:false},{stage:"WAITING",count:1,more:false},{stage:"CALLED",count:1,more:false}]);
 assert.equal(triage.stageCounts({phase:"unavailable"}),null);
});

test("readiness: emergency never waits for payment; routine shows first look, then payment",()=>{
 assert.equal(triage.readinessKey({emergency:true,firstLook:null,paymentState:null}),"emergencyNoPayment");
 assert.equal(triage.readinessKey({emergency:false,firstLook:null,paymentState:null}),"firstLookNeeded");
 assert.equal(triage.readinessKey({emergency:false,firstLook:"NO_EMERGENCY_SIGNS",paymentState:null}),"paymentUnchecked");
 assert.equal(triage.readinessKey({emergency:false,firstLook:"NO_EMERGENCY_SIGNS",paymentState:"PAID"}),"pay_PAID");
 // A patient who goes on without the cashier (deferred at reception, or billing did not answer) is listed and said in words, never an unreadable list.
 for(const paymentState of ["PAY_LATER","EMERGENCY_PAYMENT_DEFERRED","TO_BE_PAID"]){
  const read=triage.readPhase(200,{items:[row(C1,P1,"WAITING",{firstLook:"NO_EMERGENCY_SIGNS",paymentState})],truncated:false});
  assert.equal(read.rows[0].paymentState,paymentState);
 }
});

test("refresh: 30 s cadence, stale after two missed refreshes, offline counts as a miss",()=>{
 assert.equal(triage.REFRESH_MS,30000);
 const ok={queue:{phase:"ready",rows:[]},reassess:{phase:"empty",rows:[]},holds:{phase:"denied"}};
 let s=triage.afterRefresh(undefined,ok,{now:1000});assert.deepEqual(s,{lastOk:1000,misses:0});
 s=triage.afterRefresh(s,{...ok,queue:{phase:"unavailable"}},{now:2000});assert.deepEqual(s,{lastOk:1000,misses:1});assert.equal(triage.isStale(s),false);
 s=triage.afterRefresh(s,ok,{online:false,now:3000});assert.equal(s.misses,2);assert.ok(triage.isStale(s));
 s=triage.afterRefresh(s,ok,{now:4000});assert.deepEqual(s,{lastOk:4000,misses:0});
});

test("every text key exists in English and French",()=>{
 const en=Object.keys(triage.TRIAGE_TEXT.en).sort(),fr=Object.keys(triage.TRIAGE_TEXT.fr).sort();
 assert.deepEqual(en,fr);
 for(const s of triage.STAGES)assert.ok(triage.TRIAGE_TEXT.en["stage_"+s]&&triage.TRIAGE_TEXT.fr["stage_"+s],s);
 for(const k of ["qIntake","qAssess","qReassess","qHandover","readFailed","u_emergency","u_reassess","u_holds","u_handovers"])assert.ok(triage.TRIAGE_TEXT.fr[k],k);
});

let hasReact=true;try{appRequire.resolve("react");appRequire.resolve("lucide-react");}catch{hasReact=false;}
test("server render: no UUIDs, no fake zero while loading, spec order, one primary action",{skip:hasReact?false:"apps/web dependencies are not installed"},()=>{
 const render=renderer();
 const state={signedIn:true,identityReady:true,user:"T",facility:"F",scopeKey:"k",statuses:{M03:"available"}};
 const html=render({state,lang:"en",workArea:"M03"});
 assert.doesNotMatch(html,UUID);
 assert.match(html,/data-triage-home/);
 const i=k=>html.indexOf(k);
 assert.ok(i("data-home-actions")>=0&&i("data-home-actions")<i("data-triage-urgent")&&i("data-triage-urgent")<i("data-triage-queue"),"action, strip, worklist order");
 assert.match(html,/Register emergency arrival/);
 // Page actions are the role home's (RoleHome): emergency intake first and primary, at most three. Inside the shell, RoleHome drops every action
 // the sidebar already offers; here the sidebar holds the assessment, reassessment and handover screens, so only intake is left.
 assert.match(html,/data-primary="true"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Register emergency arrival/);
 const withMenu=render({state,lang:"en",workArea:"M03"},[triage.screenRoute("M03-S03"),triage.screenRoute("M03-S04"),triage.screenRoute("M03-S05")]);
 assert.doesNotMatch(withMenu,/Start triage assessment|>Reassess<|>Handovers<|Queue by stage/,"sidebar items are not repeated on the page");
 // The real triage nurse menu (R05) lists the queue and arrivals (M03-S01, M03-S02) and the assessment, reassessment and handover
 // screens, so every quick action is already in the sidebar and the home shows none (UI rule: page actions never repeat the sidebar).
 const nav=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/role-nav.json"),"utf8"));
 const r05=nav.roles.R05.groups.flatMap(g=>g.ids??[]).filter(id=>/^M\d{2}-S\d{2}$/.test(id)).map(id=>triage.screenRoute(id));
 assert.ok(r05.includes(triage.screenRoute("M03-S02")),"emergency arrivals are in the triage nurse menu");
 assert.doesNotMatch(render({state,lang:"en",workArea:"M03"},r05),/data-home-actions/,"no page action repeats the R05 menu");
 assert.equal((html.match(/data-primary="true"/g)||[]).length,1,"one primary page action");assert.ok((html.match(/<li><a[^>]*class="homeButton"/g)||[]).length<=3,"at most three page actions");
 assert.doesNotMatch(html,/Service readiness|data-triage-read-failed/,"no readiness clutter while loading");
 const checked=render({state:{...state,statuses:{M03:"check"}},lang:"en",workArea:"M03"});
 assert.match(checked,/data-home-actions/,"actions shown for a 'check' session");
 assert.match(html,/Loading…/);
 assert.match(html,/Not updated yet/);
 const fr=render({state,lang:"fr",workArea:"M03"});
 assert.match(fr,/Poste de triage/);assert.match(fr,/Enregistrer une arrivée en urgence/);
 const none=render({state:{...state,statuses:{}},lang:"en",workArea:"M03"});
 assert.doesNotMatch(none,/data-home-actions/,"no quick actions without M03");
});
