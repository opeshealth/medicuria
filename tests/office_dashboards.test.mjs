/**
 * Home pages of reception, finance, HR, stores, management and administration: only permitted lists are read, and a failed read is never
 * zero or "nothing waiting".
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync,readdirSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {dynamicSync} from "./fixtures/next_dynamic_sync.mjs";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const office=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/office.mjs")).href);
const {officeBodies,bodyFor}=await import(pathToFileURL(path.join(root,"tests/fixtures/office_dashboard_bodies.mjs")).href);
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const screens=new Set(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>s.id))));
const modules=new Set(catalog.groups.flatMap(g=>g.modules.map(m=>m.id)));

// TypeScript components are transpiled in memory; CSS modules become class-name proxies.
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="next/dynamic")return dynamicSync(React,localRequire);
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  // The reception home reads ?desk= (its drawn Arrivals and Check-in points pages); outside the router there is no query.
  if(name==="next/navigation")return {useSearchParams:()=>globalThis.__officeSearch??null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){}})};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("office.mjs"))return office;
  if(name.endsWith("catalog.json"))return catalog;
  if(name.includes("navigation-intent"))return {workspaceNavigationIntent(){}};
  if(name.startsWith(".")&&!path.extname(name)){const t=path.resolve(path.dirname(file),name);
   const f=[".ts",".tsx","/index.ts"].map(x=>t+x).find(existsSync);return load(path.relative(root,f));}
  if(name.startsWith("."))return from(name);
  return appRequire(name);
 };
 new Function("require","module","exports",out)(localRequire,module,module.exports);return module.exports;
}
const {OfficeDashboardView}=load("apps/web/components/dashboards/office/OfficeDashboard.tsx");

const NOW=new Date(2026,11,4,10,30,0);
const all=Object.fromEntries([...modules].map(m=>[m,"available"]));
/** Loads every planned source through readSource against a fake fetch, like the browser hook does. */
async function loadAll(board,statuses,respond){
 const sources=office.plannedSources(board,statuses),fake=async url=>respond(new URL(url,"https://x.invalid"));
 const out={},reads=new Map();
 for(const s of sources.filter(s=>!s.parent))reads.set(s.id,office.readSource(s,undefined,fake,undefined,NOW));
 for(const s of sources.filter(s=>s.parent))reads.set(s.id,(reads.get(s.parent)??Promise.resolve({phase:"denied"})).then(p=>office.readSource(s,p,fake,undefined,NOW)));
 for(const [id,p] of reads)out[id]=await p;
 return {sources,loaded:out};
}
const json=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
const fixtures=officeBodies(NOW);
const ok=u=>{const b=bodyFor(fixtures,u.pathname);return b===undefined?json(404,{error:"route_denied"}):json(200,b);};
const render=(board,statuses,loaded,lang="en",workArea=undefined)=>renderToStaticMarkup(React.createElement(OfficeDashboardView,{board,statuses,workArea,loaded,at:NOW,lang,connected:Object.keys(loaded).length>0,refresh(){}}));
const text=html=>html.replace(/<[^>]+>/g," ").replace(/\s+/g," ");

test("office areas map to their dashboards and clinical areas are left to sibling dashboards",()=>{
 for(const [area,role] of Object.entries({M01:"reception",M02:"reception",M19:"finance",M20:"finance",M24:"hr",M21:"stores",M22:"stores",M23:"stores",management:"management",M40:"sysadmin",M29:"sysadmin",M33:"sysadmin"}))
  assert.equal(office.officeRoleFor(area),role,area);
 for(const area of ["M05","M10","M11","M12","M13","M28","programmes",undefined,"__proto__","constructor"])assert.equal(office.officeRoleFor(area),null,String(area));
});

test("every source, target and action is a real module, catalogued screen and BFF route",()=>{
 for(const board of Object.values(office.OFFICE_DASHBOARDS)){
  const ids=new Set(board.sources.map(s=>s.id));
  for(const s of board.sources){assert.ok(modules.has(s.module),s.id);if(s.parent)assert.ok(ids.has(s.parent),s.id);else assert.match(s.url(NOW),/^\/api\//,s.id);}
  for(const item of [...board.urgent,...board.tiles,...board.panels]){
   for(const f of item.from)assert.ok(ids.has(f),board.id+"."+item.id+" reads "+f);
   if(item.target)assert.ok(screens.has(item.target),board.id+"."+item.id+" -> "+item.target);
  }
  for(const p of board.panels)for(const c of p.columns)assert.ok(c.label.en&&c.label.fr,board.id+"."+p.id+"."+c.key);
  for(const a of board.actions)assert.ok(screens.has(a.screen)&&a.en&&a.fr,a.screen);
  assert.equal(new Set(board.actions.map(a=>a.screen)).size,board.actions.length,board.id+" offers each screen once");
  for(const a of board.actions)for(const lang of ["en","fr"])assert.doesNotMatch(a[lang],/\bM\d\d\b|-S\d\d/,"no internal code in "+a.screen);
  for(const [area,lead] of Object.entries(board.lead??{})){
   assert.equal(office.officeRoleFor(area),board.id,area+" is a home of this board");assert.ok(lead.length<=office.ACTION_LIMIT,area);
   for(const s of lead)assert.ok(board.actions.some(a=>a.screen===s),area+" leads with a declared action "+s);
  }
  for(const x of [...board.urgent.map(u=>u.text),...board.tiles.map(t=>t.label),...board.panels.flatMap(p=>[p.title,p.empty])])assert.ok(x.en&&x.fr,JSON.stringify(x));
  assert.ok(board.title.en&&board.title.fr);
 }
 // The new reception day route is allow-listed with a bounded, required window; anything else is refused.
 const src=readFileSync(path.join(root,"apps/web/lib/scheduling/proxy-policy.ts"),"utf8");
 assert.match(src,/route==="appointments\/day"/);assert.match(src,/day:\["from","to"\]/);
});

test("the scheduling BFF allow-list accepts only a well-formed day window",()=>{
 const src=readFileSync(path.join(root,"apps/web/lib/scheduling/proxy-policy.ts"),"utf8");
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};new Function("module","exports",js)(m,m.exports);
 const {allowed,scopedQuery}=m.exports;
 assert.equal(allowed("GET","appointments/day"),true);assert.equal(allowed("POST","appointments/day"),false);
 const q=s=>scopedQuery("appointments/day",new URLSearchParams(s));
 assert.ok(q("from=2026-12-04T00:00:00Z&to=2026-12-05T00:00:00Z&limit=100"));
 assert.equal(q("from=2026-12-04T00:00:00Z"),null,"to is required");
 assert.equal(q("from=yesterday&to=2026-12-05T00:00:00Z"),null);
 assert.equal(q("from=2026-12-04T00:00:00Z&to=2026-12-05T00:00:00Z&limit=500"),null);
 assert.equal(q("from=2026-12-04T00:00:00Z&to=2026-12-05T00:00:00Z&patientRef=x"),null,"no patient filter");
 const w=office.dayWindow(NOW);assert.ok(q("from="+w.from+"&to="+w.to+"&limit=100"),"the dashboard's own request is accepted");
});

test("only modules the server lets this session open are read and shown",()=>{
 const board=office.OFFICE_DASHBOARDS.stores;
 const statuses={M22:"available",M21:"role",M23:"off"};
 assert.deepEqual(office.plannedSources(board,statuses).map(s=>s.module),["M22","M22"]);
 assert.ok(board.panels.filter(p=>office.visible(p,board,statuses)).every(p=>p.from.every(f=>["reorder","stock"].includes(f))));
 for(const s of [undefined,"role","off","setup","unreachable","signin"])assert.deepEqual(office.plannedSources(board,{M21:s,M22:s,M23:s}),[]);
 assert.equal(office.plannedSources(board,{M22:"check"}).length,2,"a server-gated check status is still read (the service decides)");
});

test("failed reads are never shown as zero or as nothing waiting",async()=>{
 for(const [status,phase] of [[401,"login"],[403,"denied"],[404,"denied"],[500,"unavailable"],[503,"unavailable"]])
  assert.equal(office.readPhase(status,null),phase);
 assert.equal(office.readPhase(200,null),"unavailable");
 const board=office.OFFICE_DASHBOARDS.finance;
 const {loaded}=await loadAll(board,all,()=>json(503,{error:"billing_unavailable"}));
 assert.ok(Object.values(loaded).every(s=>s.phase==="unavailable"));
 const html=render(board,all,loaded);
 assert.doesNotMatch(text(html),/Nothing waiting|Everyone booked|No issued invoice/);
 assert.match(html,/could not be read/);
 assert.match(html,/data-urgent-unavailable/);
 assert.doesNotMatch(html,/class="tileValue"/,"no figure is printed for a failed read");
 // A thrown network error and a non-JSON body are unavailable too.
 assert.equal((await office.readOne(async()=>{throw new Error("offline");},"/x")).phase,"unavailable");
 assert.equal((await office.readOne(async()=>({ok:true,status:200,json:async()=>{throw new SyntaxError("x");}}),"/x")).phase,"unavailable");
 // A body of an unexpected shape becomes unavailable, not zero.
 const weird=render(board,all,{...loaded,invoices:{phase:"ready",body:{unexpected:true}}});
 assert.doesNotMatch(text(weird),/Open invoices 0/);
});

test("reception home: only what the drawing draws; the day's lists live on the drawn Arrivals, Today's queue, Appointments and Tasks pages",async()=>{
 const board=office.OFFICE_DASHBOARDS.reception;
 const seen=[];
 const {loaded}=await loadAll(board,all,u=>{seen.push(u.pathname+u.search);return ok(u);});
 const day=seen.find(u=>u.startsWith("/api/scheduling/proxy/appointments/day?"));
 const w=office.dayWindow(NOW);assert.equal(day,"/api/scheduling/proxy/appointments/day?from="+encodeURIComponent(w.from)+"&to="+encodeURIComponent(w.to)+"&limit=100");
 const html=render(board,all,loaded),t=text(html);
 // The drawing's only yellow note is the handover one; the old late-appointment and provisional-identity notes are not drawn.
 assert.doesNotMatch(t,/past their appointment time|provisional identities to resolve/);
 assert.doesNotMatch(html,/data-reception-note=/);
 for(const w of [/Appointments today 7/,/Still expected/,/Did not attend/,/On the waiting list/,/Check-in queue/,/Nothing needs attention/])assert.doesNotMatch(t,w);
 assert.doesNotMatch(html,/data-office-urgent|data-office-queue|id="office-figures"/);
 assert.doesNotMatch(html,/data-reception-action="register"/,"Register patient is on the drawn menu, not repeated on the page");
 assert.match(t,/SYN-CLINIC-B/,"next appointments still read the day");
 assert.match(html,/data-reception-action="appointments"[^>]*|href="\/workforce\?desk=appointments"[^>]*data-reception-action="appointments"/);
 assert.match(html,/href="\/workforce\?desk=appointments"/,"View all opens the drawn Appointments page");
 assert.doesNotMatch(html,/00000000-0000-4000-8000-0000000000(2[123])/,"patient identifiers are not printed");
 const fr=text(render(board,all,loaded,"fr"));
 assert.match(fr,/Confirmé/);assert.doesNotMatch(fr,/File d’accueil/);
});

test("finance shows invoices, today's payments in configured currency digits, disputes, refunds, claims and authorisations",async()=>{
 const board=office.OFFICE_DASHBOARDS.finance;
 const {loaded}=await loadAll(board,all,ok);
 const t=text(render(board,all,loaded));
 assert.match(t,/1 payment has an unknown outcome/);assert.match(t,/1 invoice dispute is open/);assert.match(t,/1 prior authorisation is past/);
 assert.match(t,/Receipts today 2/,"yesterday's and unconfirmed payments are excluded");assert.match(t,/Collected: 42\s500 XAF/);
 const day={...loaded,totals:{...loaded.totals,body:{currencies:[{currency:"XAF",todayMinor:5000,todayReceipts:1,todayDepositsMinor:3000,todayDepositReceipts:2,todayGivenBackMinor:1000}]}}};
 assert.match(text(render(board,all,day)),/Receipts today 3 Collected: 8\s000 XAF · Given back: 1\s000 XAF/,"deposits are money received; what was paid back is said beside it");
 assert.match(t,/Open invoices 2/);assert.match(t,/Patient balance due: 135\s000 XAF/);
 assert.match(t,/Submitted 2 100\s000 XAF/,"claims grouped by status with their amount");
 assert.match(t,/SYN-INV-0032/);assert.match(t,/Disputed/);assert.match(t,/Overdue/);
 assert.equal(office.formatMinor(123456,2,"EUR","fr"),"1 234,56 EUR");
 assert.deepEqual(office.sumByCurrency([{a:1,currency:"XAF"},{a:2,currency:"EUR"},{a:3,currency:"XAF"},{a:1.5,currency:"XAF"}],"a"),[{currency:"EUR",minor:2},{currency:"XAF",minor:4}],"currencies are never added together");
});

test("HR reads roster checks for current rosters only and shows payment account changes masked",async()=>{
 const board=office.OFFICE_DASHBOARDS.hr;
 const seen=[];
 const {loaded}=await loadAll(board,all,u=>{seen.push(u.pathname);return ok(u);});
 const checks=seen.filter(p=>p.endsWith("/check"));
 assert.equal(checks.length,2,"the past roster is not checked");
 const t=text(render(board,all,loaded));
 assert.match(t,/1 payment account change needs a second person/);assert.match(t,/2 unfilled shifts in current rosters/);
 assert.doesNotMatch(t,/overlapping attendance/,"zero overlaps raise no alert");
 // UI rules 2.2: a count appears once. A list shown on the page carries its count on its tab; only figures with no list keep a tile.
 assert.match(t,/\*\*\*\*4321/);assert.match(t,/Leave requests \(1\)/);assert.doesNotMatch(t,/Leave requests to decide/);assert.match(t,/Rosters awaiting review 1/);
 // An officer without compensation access gets a denied panel, not an empty one.
 const {loaded:denied}=await loadAll(board,all,u=>u.pathname.includes("payment-account")?json(403,{error:"permission_denied"}):ok(u));
 const d=text(render(board,all,denied));
 assert.match(d,/Your role cannot view this list/);assert.doesNotMatch(d,/No payment account change is waiting/);
 // A roster check that fails is reported as partial, not as zero gaps.
 const {loaded:partial}=await loadAll(board,all,u=>u.pathname.endsWith(fixtures["/api/hr/proxy/rosters"].items[0].id+"/check")?json(503,{}):ok(u));
 assert.equal(partial.checks.body.partial,true);assert.match(text(render(board,all,partial)),/Not read/);
});

test("stores, management and system administration render their real rows",async()=>{
 const stores=office.OFFICE_DASHBOARDS.stores,{loaded:s}=await loadAll(stores,all,ok),st=text(render(stores,all,s));
 assert.match(st,/2 stock items are at or below their reorder point/);assert.match(st,/Synthetic gauze/);assert.match(st,/Requisitions to approve 1/);
 // Lists on the page carry their own count on the tab instead of a second tile (UI rules 2.2).
 assert.match(st,/Purchasing in progress \(3\)/);assert.match(st,/Purchasing pipeline Submitted 1 Approved 0 Ordered 1 Received, to match 1/);assert.match(st,/Work orders \(2\)/);assert.match(st,/SYN-ASSET-INFUSION-04/);
 assert.doesNotMatch(st,/Purchase orders awaiting delivery|Open work orders/);
 const mgmt=office.OFFICE_DASHBOARDS.management,{loaded:m}=await loadAll(mgmt,all,ok),mt=text(render(mgmt,all,m));
 assert.match(mt,/1 ward has no free bed/);assert.match(mt,/Bed occupancy 78.6 %/);assert.match(mt,/Admissions, last 24 hours 6/);
 assert.match(mt,/Deaths: 1/);assert.match(mt,/Average length of stay/);assert.match(mt,/Stale/);assert.match(mt,/SYN-INC-7/);assert.doesNotMatch(mt,/SYN-INC-5/,"resolved incidents are not listed");
 const sys=office.OFFICE_DASHBOARDS.sysadmin,{loaded:y}=await loadAll(sys,all,ok),yt=text(render(sys,all,y));
 assert.match(yt,/Backup posture needs attention/);assert.match(yt,/1 emergency access grant is past its review deadline/);
 assert.match(yt,/Settings changes awaiting a second person \(2\)/);assert.match(yt,/Synthetic physiotherapy service/);assert.match(yt,/Access request/);
});

test("a role with no connected module gets an honest not-connected state",()=>{
 const html=render(office.OFFICE_DASHBOARDS.management,{},{});
 assert.match(html,/Not connected/);assert.doesNotMatch(html,/tileValue/);
});

test("office dashboard CSS uses tokens only: no hex colours, shadows, gradients or text under 20px",()=>{
 const dir=path.join(root,"apps/web/components/dashboards/office");
 for(const f of readdirSync(dir).filter(f=>f.endsWith(".css"))){
  const css=readFileSync(path.join(dir,f),"utf8");
  assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b/,f);assert.doesNotMatch(css,/shadow|gradient/i,f);
  for(const [,px] of css.matchAll(/font-size:\s*(\d+)px/g))assert.ok(Number(px)>=20,f+" font-size "+px);
 }
 const src=readFileSync(path.join(root,"apps/web/lib/dashboards/office.mjs"),"utf8");
 assert.doesNotMatch(src,/\b(?:XAF|XOF|EUR|USD|GBP|NGN|KES)\b/,"no hospital currency is hardcoded");
});

test("v2.4 quick actions: the work area's own actions lead one row of at most five, each gated on its module (the home frame shows three)",async()=>{
 const row=(role,area,statuses=all)=>office.officeActions(office.OFFICE_DASHBOARDS[role],statuses,area).slice(0,office.ACTION_LIMIT).map(a=>a.screen);
 assert.equal(office.ACTION_LIMIT,5);
 // Reception's old quick actions are deleted (owner order 13 December 2026): its only home is the drawn one.
 assert.deepEqual(row("reception","M01"),[]);assert.deepEqual(row("reception","M02"),[]);
 assert.deepEqual(row("finance","M19"),["M19-S07","M20-S06","M28-S04","M19-S04","M19-S03"]);
 assert.deepEqual(row("finance","M20"),["M20-S01","M20-S04","M20-S06","M20-S02","M19-S04"]);
 assert.deepEqual(row("hr","M24"),["M24-S01","M24-S03","M24-S05","M24-S04","M24-S02"]);
 assert.deepEqual(row("stores","M21"),["M21-S02","M21-S03","M21-S04","M22-S03","M22-S02"]);
 assert.deepEqual(row("stores","M22"),["M22-S02","M22-S03","M22-S05","M21-S02","M23-S03"]);
 assert.deepEqual(row("stores","M23"),["M23-S03","M23-S04","M23-S05","M22-S03","M22-S02"]);
 assert.deepEqual(row("management","management"),["M28-S01","M28-S02","M28-S04","M04-S04","M28-S03"]);
 assert.deepEqual(row("sysadmin","M29"),["M29-S01","M29-S04","M29-S03","M40-S02","M40-S03"]);
 assert.deepEqual(row("sysadmin","M33"),["M33-S03","M33-S02","M33-S06","M33-S05","M40-S02"]);
 assert.deepEqual(row("sysadmin","M39"),["M40-S01","M39-S03","M40-S02","M39-S04","M40-S03"]);
 assert.deepEqual(row("sysadmin","M40"),["M40-S02","M40-S03","M39-S04","M40-S01","M33-S05"]);
 // Without a work area the declared order holds, so the earlier actions keep their places.
 assert.deepEqual(row("finance",undefined).slice(0,4),["M19-S04","M19-S03","M20-S04","M20-S02"]);
 // The gate is the screen's own module status: nothing is offered for a module the server does not let the session open.
 assert.deepEqual(row("finance","M19",{M19:"available"}),["M19-S07","M19-S04","M19-S03"]);
 assert.deepEqual(row("finance","M19",{M19:"available",M20:"unavailable",M28:"check"}),["M19-S07","M28-S04","M19-S04","M19-S03"]);
 // An inherited key is never a work area: the declared order holds.
 assert.ok(row("finance","__proto__",{M19:"check"}).every(s=>s.startsWith("M19-")));
 assert.deepEqual(row("sysadmin","M33",{}),[]);
 const board=office.OFFICE_DASHBOARDS.finance,{loaded}=await loadAll(board,all,ok);
 // The role home frame shows at most three page actions (RoleDashboard HOME_ACTION_LIMIT), in the order chosen here.
 const nav=html=>{const from=html.indexOf("data-home-actions");return from<0?"":html.slice(from,html.indexOf("</nav>",from));};
 const en=nav(render(board,all,loaded,"en","M19")),fr=nav(render(board,all,loaded,"fr","M19"));
 assert.equal((en.match(/<li/g)||[]).length,3,"one compact row of three");
 assert.match(en,/href="\/workforce\/billing\/cashier-shift-reconciliation"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Review unreconciled transactions/);
 assert.ok(en.indexOf("Review unreconciled transactions")<en.indexOf("Review denials and settlements")&&en.indexOf("Review denials and settlements")<en.indexOf("Run a report"));
 assert.match(fr,/Examiner les transactions non rapprochées/);assert.match(fr,/Lancer un rapport/);assert.doesNotMatch(fr,/Review unreconciled/);
 const cashOnly=nav(render(board,{M19:"available"},loaded,"en","M19"));
 assert.doesNotMatch(cashOnly,/Run a report|Review denials|Check eligibility|Prepare a claim/,"actions of modules the session cannot open are not rendered");
});

test("the role home hook is one small switch in ModuleHome",()=>{
 const src=readFileSync(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
 // Updated 2026-12-09: the owner's 8 December ModuleHome (restored after a211e72fa) sends a clerk or admissions officer on the
 // admissions area (M04) to the reception office home, so the office board is chosen from effectiveOfficeArea, not workArea.
 assert.match(src,/const effectiveOfficeArea=clerkOffice\?"M01":workArea;/);
 assert.match(src,/officeRoleFor\(effectiveOfficeArea\)/);assert.match(src,/<OfficeDashboard state=\{state\} workArea=\{effectiveOfficeArea\} lang=\{lang\}\/>/);
 assert.match(src,/office\?<OfficeDashboard/);assert.match(src,/useRoleDashboard\(state,workArea,scope==="workforce"&&allowed&&!roleHome\)/,"generic cards are not also fetched");
});


test("without an area (where staff ID and PIN sign-in lands) a confirmed office job or role opens its own office home",()=>{
 const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
 const open=Object.fromEntries([...modules].map(id=>[id,"available"]));
 const signIn=(roleProfile,statuses=open)=>renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state:{signedIn:true,identityReady:true,user:"u",facility:"f",statuses,roleProfile}}));
 for(const [profile,board] of [["JOB-RECEPTIONIST","reception"],["R09","reception"],["JOB-CASHIER","finance"],["R25","finance"],["JOB-BILLINGANDINSURANCEOFFICER","finance"],
  ])
  assert.match(signIn(profile),new RegExp('data-office-dashboard="'+board+'"'),profile);
 // Drawing 15 (administration and IT): these jobs open the drawn My work on the role home address (G-S04), not the sysadmin office board.
 for(const profile of ["JOB-ITADMINISTRATOR"])
  assert.match(signIn(profile),/data-own-home="\/workforce\/workspace\/role-home-and-task-hub"/,profile);
 // 2026-12-19 (drawing 12): the hospital director (R38, acting R38A, deputy R38D) opens the drawn director workspace, which replaced the
 // management office board on purpose. It renders inside a Suspense boundary (client address), so the server markup holds no office board.
 assert.doesNotMatch(signIn("JOB-HOSPITALDIRECTOR"),/data-office-dashboard=/,"JOB-HOSPITALDIRECTOR");
 const mh=readFileSync(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
 assert.match(mh,/const director=home&&\(profile==="R38"\|\|profile==="R38A"\|\|profile==="R38D"\);/);
 assert.match(mh,/:director\?<DirectorWorkspace state=\{state\}\/>/);
 // 2026-12-18 (drawing 21, records and corrections): the medical records officer opens its own records home.
 assert.match(signIn("JOB-MEDICALRECORDSOFFICER"),/data-own-home="\/workforce\/records/,"JOB-MEDICALRECORDSOFFICER");
 // 2026-12-18: HR and payroll open their own My work pages (checked in unified_workspace_home), so they are no office boards here. // 2026-12-13: stores (M22) and buying (M21) open the owner's stock office drawing instead of the office stores board.
 for(const [profile,home] of [["JOB-STOREKEEPER","storekeeper"],["JOB-PROCUREMENTOFFICER","procurement"]])assert.match(signIn(profile),new RegExp('data-stock-home="'+home+'"'),profile);
 // Unknown role or the role's own area closed: the general home stays.
 for(const html of [signIn(undefined),signIn("JOB-RECEPTIONIST",{...open,M01:"role"}),signIn("JOB-CASHIER",{...open,M19:"unreachable"})])assert.doesNotMatch(html,/data-office-dashboard/);
});
test("office homes read in one order: page actions, needs attention, the work lists; figures once",async()=>{
 // Reception is the owner's drawing alone: the emergency rule and the handover note under the page actions, and no lists or figures.
 {const board=office.OFFICE_DASHBOARDS.reception,{loaded}=await loadAll(board,all,ok),html=render(board,all,loaded);
  const actions=html.indexOf("data-home-actions"),emergency=html.indexOf("data-reception-emergency"),counts=html.indexOf("data-reception-counts");
  assert.ok(actions>=0&&emergency>actions&&counts>emergency,"reception: actions, emergency rule, counts");
  // The handover note is the count of notes to read: nothing is printed before that read answers. Its place is between the emergency rule and the counts.
  assert.doesNotMatch(html,/data-reception-handover/);
  const src=readFileSync(path.join(root,"apps/web/components/dashboards/office/ReceptionDesk.tsx"),"utf8"),home=src.slice(src.indexOf("data-reception-emergency>"));
  assert.ok(home.indexOf("data-reception-handover")>0&&home.lastIndexOf("data-reception-handover>")<home.indexOf("data-reception-counts"),"reception: the handover note stands above the counts");
  assert.doesNotMatch(html,/data-office-urgent|data-office-queue|id="office-figures"/);assert.equal((html.match(/<h1[ >]/g)||[]).length,1);}
 for(const role of ["finance","hr","stores","management","sysadmin"]){
  const board=office.OFFICE_DASHBOARDS[role];
  const {loaded}=await loadAll(board,all,ok);
  const html=render(board,all,loaded);
  const title=html.indexOf('<h1 id="my-work"'),actions=html.indexOf("data-home-actions"),urgent=html.indexOf("data-office-urgent"),queue=html.indexOf("data-office-queue"),figures=html.indexOf('id="office-figures"');
  assert.ok(title>=0&&urgent>title&&queue>urgent,role);
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1,role);
  // Page actions belong to the page header: after the title, before the attention strip, at most three with one primary.
  if(actions>=0){assert.ok(actions>title&&actions<urgent,role);const nav=html.slice(actions,html.indexOf("</nav>",actions));
   assert.ok((nav.match(/<a /g)||[]).length<=3,role);assert.equal((nav.match(/data-primary="true"/g)||[]).length,1,role);}
  // Management and system administration lead with their figures; the other roles keep them beside the work lists. Never twice.
  assert.ok((html.match(/id="office-figures"/g)||[]).length<=1,role);
  if(figures>=0)assert.ok(figures>urgent&&(role==="management"||role==="sysadmin"?figures<queue:queue<figures),role);
 }
});

test("backup posture with nothing on record reads as not yet known, neutral, never urgent",()=>{
 const b=office.OFFICE_DASHBOARDS.sysadmin,tile=b.tiles.find(t=>t.id==="posture"),u=b.urgent.find(t=>t.id==="posture"),pa=b.panels.find(t=>t.id==="posture");
 for(const lang of ["en","fr"])for(const p of [{overall:"UNKNOWN"},{}]){const ctx={lang,now:NOW,digits:{}},d={posture:p,alarms:{items:[]}};
  const v=office.derive(tile.value,d,ctx);assert.equal(v.value,lang==="en"?"Not yet known":"Pas encore connue");assert.equal(v.tone,"info");assert.ok(v.hint[lang]);assert.equal(v.badge,undefined);
  assert.equal(office.derive(u.count,d,ctx).n,0);
  for(const r of office.derive(pa.rows,d,ctx))assert.equal(pa.columns[1].cell(r,ctx).tone,"info");}
 const ctx={lang:"en",now:NOW,digits:{}};
 assert.equal(office.derive(u.count,{posture:{overall:"ATTENTION"}},ctx).n,1);assert.equal(office.derive(tile.value,{posture:{overall:"OK"}},ctx).tone,"good");
});

test("an untranslated code is shown as plain words and dates follow the hospital format when given",()=>{
 assert.equal(office.statusText("NOT_CONFIGURED","en"),"Not configured");assert.equal(office.statusText("OK","fr"),"Conforme");assert.equal(office.statusText(null,"en"),"");
 const ctx={lang:"en",now:NOW,digits:{},when:(v,k)=>k==="day"?"05/12/2026":k==="time"?"09:30":"05/12/2026 09:30"};
 assert.equal(office.showDate(ctx,"2026-12-05"),"05/12/2026");assert.equal(office.showTime(ctx,"2026-12-05T09:30:00Z"),"09:30");assert.equal(office.showDateTime(ctx,"2026-12-05T09:30:00Z"),"05/12/2026 09:30");
 assert.equal(office.showDate({lang:"en",now:NOW,digits:{}},"2026-12-05"),"5 Dec 2026");
});

test("reception home follows the final drawing: three actions, emergency rule, five counts, desk, appointments, check-in, charts, activity",async()=>{
 const board=office.OFFICE_DASHBOARDS.reception;
 const {loaded}=await loadAll(board,all,ok);
 const html=render(board,all,loaded),t=text(html);
 for(const w of ["Take next arrival","Find patient","Resume","Alert emergency nurse","To confirm","At cashier","In the queue","Appointments left","Arrivals today",
  "Waiting at the desk","Next appointments","Self check-in","Arrivals by hour","How they came","Queue by service","Arrivals, last 7 days","Latest activity"])assert.ok(t.includes(w),w);
 // Every drawn block has its read now, the handover notes included (nursing handover inbox): nothing on the home says "not available".
 assert.equal((html.match(/data-not-available/g)||[]).length,0);
 // The handover note says how many notes wait; while it is read nothing is said, and a read that failed says so and never "none".
 assert.doesNotMatch(t,/handover notes to read|Handover notes could not be read/);
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/office/ReceptionDesk.tsx"),"utf8");
 assert.match(src,/const n=r\.ok&&Array\.isArray\(r\.data\.notes\)\?r\.data\.notes\.length:null;lastNotes=n;setHoCount\(n\?\?"failed"\)/);
 assert.match(src,/!canHandover\|\|hoCount===null\?null:hoCount==="failed"\?/);
 for(const w of ['handoverFailed:"Handover notes could not be read."','handoverToRead:"handover notes to read."','handoverFailed:"Les notes de transmission n’ont pas pu être lues."','handoverToRead:"notes de transmission à lire."'])assert.ok(src.includes(w),w);
 // Before the arrivals read answers, no count is printed as zero.
 assert.doesNotMatch(html,/data-reception-count="1"[^>]*>(?:(?!<\/(?:a|div|button|li)>).)*<b>0<\/b>/s);
 assert.match(html,/href="\/workforce\?desk=patients"[^>]*data-reception-action="find"|data-reception-action="find"[^>]*href="\/workforce\?desk=patients"/,"Find patient opens the drawn Patients search");
 // Both forms of the note (count, failed read) open Handover.
 assert.equal([...src.matchAll(/data-reception-handover(?: data-not-available)?>(?:(?!<\/div>).)*href=\{receptionViewHref\("handover"\)\}(?:(?!<\/div>).)*\{t\.openHandover\}/gs)].length,2,"the drawn yellow note opens Handover");
 assert.match(html,/href="\/workforce\?desk=points"/,"Self check-in opens the drawn check-in points page");
 const fr=text(render(board,all,loaded,"fr"));
 for(const w of ["Prendre l’arrivée suivante","Chercher un patient","En attente au guichet","Prochains rendez-vous","Arrivées par heure","Activité récente"])assert.ok(fr.includes(w),w);
});

test("reception menu pages: ?desk=arrivals, ?desk=points, ?desk=phone and ?desk=screen are the drawn pages; the home is hidden under them",async()=>{
 const board=office.OFFICE_DASHBOARDS.reception;
 const {loaded}=await loadAll(board,all,ok);
 try{
  globalThis.__officeSearch=new URLSearchParams("desk=arrivals");
  const a=render(board,all,loaded);
  assert.match(a,/data-reception-view="arrivals"/);assert.doesNotMatch(a,/data-reception-counts/);
  // As drawn, one card replaces the page until the day is read: it says Loading, offers Retry, and never reads as an empty day.
  assert.match(a,/role="status" data-reception-day-state="loading"/);assert.doesNotMatch(a,/data-reception-walk-in|data-reception-print/);
  const kit=load("apps/web/components/dashboards/office/ReceptionPages.tsx");
  const arrivalsPage=(day,lang="en")=>renderToStaticMarkup(React.createElement(kit.ReceptionPage,{page:"arrivals",ctx:{lang,day,read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:NOW,
   can:()=>true,href:()=>undefined,appts:{phase:"loading",rows:[],left:null},params:{get:()=>null},go(){},charts:{}}}));
  const ready=arrivalsPage({kind:"ready",day:{arrivals:[],canIdentify:true,canRegister:true,points:[]}});
  assert.match(text(ready),/Add walk-in/);assert.match(ready,/data-reception-print[^>]*>(?:(?!<\/button>).)*Print arrivals register/s,"printed from the rows read");
  assert.match(arrivalsPage({kind:"ready",day:{arrivals:[],canIdentify:false,canRegister:false,points:[]}}),/<button[^>]*disabled=""[^>]*data-reception-walk-in/,"no walk-in without the right to register");
  for(const kind of ["failed","denied","signedout"]){const p=arrivalsPage({kind});assert.match(p,new RegExp('role="alert" data-reception-day-state="'+kind+'"'));assert.doesNotMatch(p,/data-reception-walk-in|data-reception-print/,kind);}
  globalThis.__officeSearch=new URLSearchParams("desk=points");
  const p=render(board,all,loaded);
  assert.match(p,/data-reception-view="points"/);assert.match(text(p),/Check-in points/);
  globalThis.__officeSearch=new URLSearchParams("desk=phone");
  const ph=render(board,all,loaded);
  assert.match(ph,/data-reception-view="phone"/);assert.match(text(ph),/What the patient sees after scanning\. No account, no password\./);assert.doesNotMatch(ph,/data-reception-counts/);
  globalThis.__officeSearch=new URLSearchParams("desk=screen");
  const sc=render(board,all,loaded,"fr");
  assert.match(sc,/data-reception-view="screen"/);assert.match(text(sc),/Numéros et salles seulement : ni noms ni motifs\./);
  globalThis.__officeSearch=new URLSearchParams("desk=other");
  assert.match(render(board,all,loaded),/data-reception-counts/,"an unknown page is the home");
 }finally{delete globalThis.__officeSearch;}
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/office/office.module.css"),"utf8");
  assert.match(css,/\.rxPage:has\(> :global\(\.dw-4\) \[data-reception-view\]\) > :not\(:global\(\.dw-4\)\)\{display:none\}/);
  // Fluid as drawn (the drawing's own sheet, through Dw4): fr columns, never a fixed 1382px frame.
  const sheet=readFileSync(path.join(root,"apps/web/styles/drawn/4-reception.css"),"utf8");
  assert.match(sheet,/\.dw-4 \.cx-grid3\{display:grid;grid-template-columns:minmax\(0,1\.6fr\) minmax\(0,1fr\)/);
  assert.doesNotMatch(css,/1382px/);
 const desk=load("apps/web/components/dashboards/office/ReceptionDesk.tsx");
 assert.deepEqual(desk.pointLinks({pointId:"p 1",qrToken:"a".repeat(43)},"fr"),{screen:"/queue-display?point=p%201&lang=fr",phone:"/check-in?point="+"a".repeat(43)+"&lang=fr"});
 assert.equal(desk.pointLinks({pointId:"p",qrToken:"short"},"en").phone,null,"no usable QR token, no phone link");
 assert.deepEqual(desk.arrivalsByHour([]).map(x=>x[0]),["07:00","08:00","09:00","10:00","11:00","12:00"]);
 assert.deepEqual(desk.arrivalsByHour([6,8,8,null,14]).map(x=>x.join(" ")),["06:00 1","07:00 0","08:00 2","09:00 0","10:00 0","11:00 0","12:00 0","13:00 0","14:00 1"]);
});

test("reception drawn pages: every menu page opens as drawn in English and French, from real reads only",async()=>{
 const board=office.OFFICE_DASHBOARDS.reception;
 const {loaded}=await loadAll(board,all,ok);
 const pages={identify:["Confirm identity","Confirmer l’identité"],register:["Who is the patient?","Qui est le patient ?"],appointments:["Book, move, cancel, remind and check in","Réserver, déplacer, annuler, rappeler et enregistrer"],queue:["Today's queue","File du jour"],patients:["Patients","Patients"],documents:["Patient documents","Documents du patient"],
  messages:["Messages","Messages"],workday:["My workday","Ma journée"],tasks:["Tasks","Tâches"],handover:["Handover","Transmission"],incidents:["Incidents","Incidents"],
  team:["Team & roster","Équipe et planning"],reports:["Reports","Rapports"],help:["Help","Aide"],stock:["Stock requests","Demandes de stock"]};
 try{
  for(const [page,[en,fr]] of Object.entries(pages)){
   globalThis.__officeSearch=new URLSearchParams("desk="+page);
   const e=render(board,all,loaded),f=render(board,all,loaded,"fr");
   assert.match(e,new RegExp('data-reception-view="'+page+'"'),page);assert.doesNotMatch(e,/data-reception-counts/,page+": the home is not under it");
   // One page name; it is kept for screen readers alone while the one state card replaces the page.
   assert.equal((e.match(/<h1(?: class="visually-hidden")?>[^<]+<\/h1>/g)||[]).length,1,page+" h1");const dec=h=>text(h).replace(/&#x27;/g,"'").replace(/&amp;/g,"&");assert.ok(dec(e).includes(en),page+" en");assert.ok(dec(f).includes(fr),page+" fr");
   // Nothing invented: no fixture name or count is printed before a read answers.
   assert.doesNotMatch(e,/>0 unread</);
  }
  globalThis.__officeSearch=new URLSearchParams("desk=handover");
  assert.match(text(render(board,all,loaded)),/Read what the last shift left, and write for the next one\./);
  assert.match(text(render(board,all,loaded)),/Add note/);
  globalThis.__officeSearch=new URLSearchParams("desk=incidents");
  assert.match(text(render(board,all,loaded,"fr")),/Signalez tout ce qui s’est mal passé ou a failli\./);
  globalThis.__officeSearch=new URLSearchParams("desk=patients");
  // Round 2: with no search the page reads the recent patients list first, so the first render shows Loading (the
  // "Search by name…" hint is the fallback when that read fails); nothing is printed before a read answers.
  const pt=text(render(board,all,loaded));assert.match(pt,/Loading/);assert.doesNotMatch(pt,/No patient found/);
  globalThis.__officeSearch=new URLSearchParams("desk=help");
  const h=render(board,all,loaded);assert.match(text(h),/Register patient\. Search first; never register the same person twice/);assert.match(h,/href="\/workforce\?desk=register"/);
  globalThis.__officeSearch=new URLSearchParams("desk=tasks");
  assert.match(text(render(board,all,loaded)),/Confirm the identity of people who scanned the QR code/);
  // Register patient: the drawing's three cards, fields and buttons, in order; sex is Female or Male only; the Health ID note.
  globalThis.__officeSearch=new URLSearchParams("desk=register");
  const rg=render(board,all,loaded),rt=text(rg);
  const order=["Who is the patient?","Family name *","Given names *","Also known as","Date of birth is *","Date of birth (day/month/year)","Sex *","Language *",
   "Contact and next of kin","Phone","Town and quarter","Next of kin","Next of kin phone","Identity document and consent","ID document","Document number","Issued by","Consent to keep this record",
   "The Health ID comes from OHN. Medicuria links it later and never invents one.","Clear","Save patient"];
  let at=-1;for(const w of order){const k=rt.indexOf(w,at+1);assert.ok(k>at,w);at=k;}
  // Launch test R8 (28 December 2026): only the box that applies is shown; the age is asked when "Age only" is chosen.
  assert.doesNotMatch(rt,/Age in years, if the date is not known/);
  const sex=rg.slice(rg.indexOf("Sex *"),rg.indexOf("</select>",rg.indexOf("Sex *")));
  assert.deepEqual([...sex.matchAll(/<option value="([^"]*)"/g)].map(m=>m[1]),["","female","male"],"Choose (nothing recorded yet, required), Female, Male");
  assert.match(text(render(board,all,loaded,"fr")),/L’identifiant santé vient de l’OHN\. Medicuria le lie et n’en invente jamais\./);
  // Appointments: the drawn tabs, head actions and the M02 reads behind them.
  globalThis.__officeSearch=new URLSearchParams("desk=appointments");
  const ap=text(render(board,all,loaded));
  for(const w of ["Calendar","Waiting list","Clinic slots","New appointment","Print today's list"])assert.ok(ap.replace(/&#x27;/g,"'").includes(w),w);
 }finally{delete globalThis.__officeSearch;}
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/office/ReceptionPages.tsx"),"utf8");
 // Confirm identity is the arrivals desk's own command with the ticket's revision; sex is shown only when recorded (male or female).
 // The arrival, the link and the way of payment are one piece of work, shared by every page that sends a patient on (visit-job.ts).
 assert.match(src,/sendVisit\(visit\.job\(linked,/);
 assert.match(readFileSync(path.join(root,"apps/web/components/dashboards/office/visit-job.ts"),"utf8"),/\+"\/identify",\{expectedRevision:at\.revision,patientId:job\.patientId/);
 assert.match(readFileSync(path.join(root,"apps/web/components/dashboards/office/visit-job.ts"),"utf8"),/visitType:job\.type/);
 // Calling and removing a ticket are the consultation queue's own commands (one command key kept across a retry); removal needs a reason.
 assert.match(src,/sendQueueCommand\(command as unknown as QueueCommand,body=>postDeskAction\(e\.entryId,body as unknown as DeskBody\)\)/);
 // The desk calls and reads through the front-desk queue (consultation:arrival), never the clinical queue that needs triage:read / triage:queue.
 assert.match(src,/useRead<\{entries:Entry\[\]\}>\(RECEPTION_QUEUE_API,/);assert.doesNotMatch(src,/\bQUEUE_API\b|postQueueAction/);assert.match(src,/q\.act\(a,"REMOVE",why\)/);
 // The duplicate check reads the register before a record is made; a failed read stops the save.
 assert.match(src,/if\(found===null&&!unchecked\)\{setError\(limited\?t\.searchLimited:t\.searchFailed\);return;\}/);
 // The limit per minute: asked again for a few seconds, never for an emergency, which is registered whatever the limit says.
 assert.match(src,/why!=="rate_limited"\)return found;/);assert.match(src,/if\(emergency\|\|!here\.current\|\|Date\.now\(\)>=until\)\{limited=true;return null;\}/);
 assert.match(src,/unchecked=found===null&&limited&&emergency;/);assert.match(src,/if\(typed\.current!==v\)\{setError\(t\.changedWhileChecking\);return;\}/);
 assert.equal((src.match(/searchWaiting:"/g)??[]).length,2);assert.equal((src.match(/notChecked:" (?:The check|La recherche)/g)??[]).length,2);
 assert.match(src,/nearRead\.includes\(null\)\?null:/,"a refused near-name search stops the save too");
 assert.match(src,/map\(w=>\[nameWords\(w\),w\] as const\)\.filter\(/,"the same words are searched once: the service limits searches per minute");
 // Row buttons follow AGENTS §6: the row height on the desk, the bedside height on a phone.
  const css=readFileSync(path.join(root,"apps/web/components/dashboards/office/reception-overrides.css"),"utf8");
  assert.match(css,/\.dw-4 \.cx-tb td \.button-primary, \.dw-4 \.cx-tb td \.button-secondary \{\s*--control-height: 32px;\s*min-height: var\(--control-height\)/);
  assert.match(css,/@media \(max-width:767px\) \{[\s\S]*\.dw-4 \.cx-tb td \.button-primary, \.dw-4 \.cx-tb td \.button-secondary \{\s*--control-height: 48px/);
 assert.match(src,/sexShort\(/);assert.doesNotMatch(src,/"other"|"unknown"|intersex/);
 // Health IDs are read from OHN links only, never created here.
 assert.match(src,/\/api\/programmes\/proxy\/identity\/health-id-links\?patientRef=/);assert.doesNotMatch(src,/(?:identity|health-id)-links[^\n]*POST/);
});

test("registration: a failed or missing duplicate check can never be ticked past",()=>{
 const src=readFileSync(path.join(root,"apps/web/components/registry/RegistrationForm.tsx"),"utf8");
 assert.match(src,/\{Array\.isArray\(dup\)&&<CheckField id="rg-cleared"/,"the box appears only after a check that read the register");
 assert.match(src,/setDup\("checking"\);\s*\/\/[^\n]*\n\s*setV\(s=>\(\{\.\.\.s,cleared:false\}\)\);/,"a new check withdraws the earlier answer");
 assert.match(src,/if\(!v\.cleared\|\|!Array\.isArray\(dup\)\)\{setDone\(null\);setFailure\(t\.dupFirst\);return;\}/,"Enter cannot submit past the check");
});

test("reception is a total replacement: drawn workflows on the real services, no old screen linked, nothing the drawing lacks",()=>{
 const src=f=>readFileSync(new URL("../apps/web/components/dashboards/office/"+f,import.meta.url),"utf8");
 const pages=src("ReceptionPages.tsx"),desk=src("ReceptionDesk.tsx"),flows=src("ReceptionWorkflows.tsx");
 // No old registry, scheduling or point administration screen is linked from any reception page.
 for(const [name,code] of [["pages",pages],["desk",desk]])assert.doesNotMatch(code,/ctx\.href\("M0[12]-S0\d"\)|href\("M29-S01"\)|setPatientHandoff/,name);
 // Stock requests is a drawn menu item; the per-point full-screen links are not in the drawing.
 assert.ok(/"help","stock"\]/.test(src("reception-views.ts")),"stock is a reception page");assert.doesNotMatch(desk,/fullScreen\}/);
 // The drawn forms call the services' own commands.
 for(const route of ['"appointments"','"/reschedule"','"/cancel"','"waitlist"','"/offer"','"slots"','"/block"','"patient-proofs"','"demographics/"','"verify/"','"candidates/"','"/points"','"/door"','"/staff"'])
  assert.ok(flows.includes(route),route);
 // Every drawn form is in both languages, sex is female or male only, and identity proof is what the desk checked.
 assert.match(flows,/correctTitle:"Correct details"/);assert.match(flows,/correctTitle:"Corriger les informations"/);
 assert.match(flows,/options=\{\[\["female",t\.female\],\["male",t\.male\]\]\}/);assert.match(flows,/PROOF_KINDS=\["DOCUMENT","MRN","GUARDIAN","DEMOGRAPHICS"\]/);assert.match(flows,/proofBody\(purpose,kind,\{name,dob:input\.dob/,"the birth date is what the patient said, never the record's");
 for(const route of ['"merge-request"','"recurrence-rules"','"/questions"'])assert.ok(flows.includes(route),route);
 // Commands carry one key per intent.
 assert.match(flows,/idempotencyKey:key/);assert.match(flows,/"Idempotency-Key":k/);
});

test("reception reaches no old page: every catalogued page of the receptionist opens its drawn page, and All my pages is not offered",()=>{
 const nav=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/role-nav.json"),"utf8")),jobs=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/job-nav.json"),"utf8"));
 const plan=nav.drawn.R08;assert.equal(plan.allAreas,false);
 const find=o=>o&&typeof o==="object"?(o["JOB-RECEPTIONIST"]??Object.values(o).map(find).find(Boolean)):undefined;
 const ids=[...nav.roles.R08.groups,...find(jobs).groups].flatMap(g=>g.ids??[]).filter(id=>id!=="G-S04");
 for(const id of ids)assert.match(plan.replaces[id]??"",/^\/workforce(\?desk=[a-z]+)?$/,id);
 const shell=readFileSync(path.join(root,"apps/web/components/app-shell/AppShell.tsx"),"utf8");
 // The search (?search=, a number, never the words) goes along; without them the drawn page opens as it is.
 assert.match(shell,/router\.replace\(q\?drawnReplacement\+\(drawnReplacement\.includes\("\?"\)\?"&":"\?"\)\+"search="\+encodeURIComponent\(q\):drawnReplacement\)/);assert.match(shell,/drawn\?\.allAreas!==false\|\|state\.severalJobs===true\)[\s\S]*\{canListAreas&&<li>/);
});

// The reception appointments-day read uses the hospital's day (facility zone), not the browser's.
test("reception day source builds its window in the facility time zone",async()=>{
 const day=office.OFFICE_DASHBOARDS.reception.sources.find(s=>s.id==="day");
 assert.ok(day,"reception has a day source");
 const now=new Date("2026-12-04T23:30:00Z");   // already 5 December in Douala (UTC+1)
 let seen="";
 await office.readSource(day,undefined,async url=>{seen=url;return new Response("{}",{status:200});},undefined,now,"Africa/Douala");
 const q=new URL(seen,"https://x.invalid").searchParams;
 assert.equal(q.get("from"),"2026-12-04T23:00:00Z");
 assert.equal(q.get("to"),"2026-12-05T23:00:00Z");
});

// Unsaved mark (m01.reception.unsavedChangesWarning): a save button no longer clears the mark on click; markSaved() does, after a 2xx answer.
test("reception forms stay edited after a failed save and are cleared only by markSaved after a 2xx",()=>{
 const dir=path.join(root,"apps/web/components/dashboards/office");
 const kit=readFileSync(path.join(dir,"reception-kit.tsx"),"utf8");
 assert.match(kit,/export function markSaved\(\)/);
 const scope=kit.slice(kit.indexOf("export function UnsavedScope"));
 // Cancel clears at once; a save button only waits for its answer.
 assert.match(scope,/data-reception-form-cancel\]"\)\)\{awaitingSave\.delete\(clear\);setDirty\(false\);\}/);
 assert.match(scope,/closest\(SAVE_BUTTONS\)\)awaitingSave\.add\(clear\)/);
 assert.doesNotMatch(scope,/closest\("\[data-reception-run\]/);
 // Every reception save calls markSaved only on its success path.
 const pages=readFileSync(path.join(dir,"ReceptionPages.tsx"),"utf8"),flows=readFileSync(path.join(dir,"ReceptionWorkflows.tsx"),"utf8"),stock=readFileSync(path.join(dir,"ReceptionStock.tsx"),"utf8");
 assert.match(pages,/if\(r\.ok\)\{\s*markSaved\(\);forgetHalfDone\(\);setDone\(true\)/);   // identify (and Resume has nothing left to reopen)
 assert.match(pages,/markSaved\(\);[^\n]*\n\s*setOk\(fill\(t\.saved/);                    // register
 assert.match(flows,/markSaved\(\);[^\n]*\n\s*onDone\(fill\(point\?t\.savedMsg/);         // check-in point wizard
 assert.equal((flows.match(/markSaved\(\);onDone\(true\)/g)??[]).length,8);               // FormCard saves
 // Stock requests: the shared department form asks before leaving, for the front desk's unit.
 assert.match(readFileSync(path.join(dir,"../../stock-requests/StockRequestForm.tsx"),"utf8"),/<LeaveWarning dirty=\{dirty&&!busy\}/);
 for(const src of [pages,flows,stock])assert.doesNotMatch(src,/if\(!\w+\.ok\)\{markSaved/);
});
