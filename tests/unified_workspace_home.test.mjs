import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),appRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=require("typescript");
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const cache=new Map();
function load(relative){
 const file=path.join(repository,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const compiled=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...props})=>React.createElement("a",props,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")&&!path.extname(name)){const target=path.resolve(path.dirname(file),name);return load(path.relative(repository,target+(existsSync(target+".ts")?".ts":".tsx")));}
  return from(name);
 };
 new Function("require","module","exports",compiled)(localRequire,module,module.exports);return module.exports;
}
const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
const catalog=JSON.parse(readFileSync(path.join(repository,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const css=readFileSync(path.join(repository,"apps/web/components/app-shell/workspace-home.module.css"),"utf8");
const source=readFileSync(path.join(repository,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
const base={signedIn:true,identityReady:true,user:"Synthetic staff",facility:null,statuses:{}};
const render=(statuses={},extra={},scope="workforce",workArea)=>renderToStaticMarkup(React.createElement(ModuleHome,{scope,workArea,state:{...base,statuses,...extra}}));
const primaryMarkup=html=>html.replace(/<details class="moreStarts"[\s\S]*?<\/details>/g,"");
test("task workspace replaces the module directory",()=>{
 const html=render(Object.fromEntries(catalog.groups.flatMap(g=>g.modules).map(m=>[m.id,"available"])));
 assert.match(html,/<h1>Your workspace<\/h1>/);assert.match(html,/Start a task/);assert.match(html,/Patient care/);assert.match(html,/Care coordination/);assert.match(html,/Hospital operations/);
 assert.doesNotMatch(html,/All screens|Module status summary|data-module=|M\d{2}-S\d{2}<|[0-9]+ screens/);assert.ok((html.split('<details class="moreStarts"')[0].match(/class="task"/g)||[]).length<=6);
});
test("only server-visible module task starts appear",()=>{
 const html=render({M10:"available",M24:"role",M28:"off",M19:"setup",M04:"unreachable"});assert.match(html,/Review ward nursing tasks/);assert.doesNotMatch(html,/View the staff roster|Review hospital analytics|Open cashier payments|Find an encounter/);
});
test("check status stays honest and uses the existing canonical destination",()=>{
 const html=render({M24:"check"});assert.match(html,/Access is decided when you open a task/);
 const route=catalog.groups.flatMap(g=>g.modules).flatMap(m=>m.screens).find(s=>s.id==="M24-S03").route;assert.ok(html.includes('href="'+route+'"'));assert.doesNotMatch(html,/Clock in|Checked in|attendance complete/i);
});
test("identity setup and signed-out refusals hide task links",()=>{
 const setup=render({M10:"available"},{identityReady:false});assert.match(setup,/Hospital sign-in needs to be configured/);assert.doesNotMatch(setup,/Review ward nursing tasks|Synthetic staff/);
 const out=render({M10:"available"},{signedIn:false});assert.match(out,/Sign in to your workspace/);assert.ok(out.includes('href="/login"'));assert.doesNotMatch(out,/Review ward nursing tasks/);
});
test("missing access and outages have an honest empty state",()=>{
 for(const statuses of [{},{M24:"unreachable"},{M24:"role"},{M24:"setup"}]){const html=render(statuses);assert.match(html,/No suggested starting tasks/);assert.doesNotMatch(html,/class="task"/);assert.match(html,/work areas in the main navigation/);}
});
test("platform and workforce starts remain scoped",()=>{
 const statuses={M04:"available",M39:"available",M40:"available"};const a=render(statuses);assert.match(a,/Find an encounter/);assert.doesNotMatch(a,/Manage hospital cells/);const b=render(statuses,{},"platform");assert.match(b,/Manage hospital cells/);assert.doesNotMatch(b,/Find an encounter/);
});
test("no invented workload or identity-metadata clinical API",()=>{
 assert.doesNotMatch(source,/verified-session|fetch\(|localStorage|sessionStorage|Math\.random|patients waiting|appointments today/);assert.match(render({M28:"available"}),/Review hospital analytics/);
});
test("flat responsive v2.2 reading surfaces retain outline icons",()=>{
 assert.match(css,/font-size:1rem/);assert.match(css,/font-size:1\.75rem/);assert.match(css,/@media\(max-width:600px\)/);assert.match(css,/@media \(min-width: 1200px\)/);assert.doesNotMatch(css,/box-shadow|gradient|glow|font-size:1[0-9]px/);assert.match(css,/fill:none/);assert.match(source,/Votre espace de travail/);assert.match(source,/useShellLanguage/);
});

const {OverviewContent,readWorkspaceOverview,validDashboard,validRegistryPage,visibleOverviewData}=load("apps/web/components/app-shell/WorkspaceOverview.tsx");
const tile={metricKey:"synthetic.metric",nameEn:"Synthetic indicator",nameFr:"Indicateur synthétique",unit:"COUNT",state:"OK",value:"12",numerator:"12",stale:false,periodStart:"2026-11-01",periodEnd:"2026-11-28",computedAt:"2026-11-28T12:00:00Z"};
const patient={patientId:"11111111-1111-4111-8111-111111111111",identityStatus:"VERIFIED"};
const overview=(data,lang="en")=>renderToStaticMarkup(React.createElement(OverviewContent,{lang,registry:true,analytics:true,data}));
test("overview validates actual DTOs and rejects malformed success data",()=>{
 assert.equal(validDashboard({tiles:[tile]}),true);assert.equal(validRegistryPage({items:[patient]}),true);
 for(const value of [null,{}, {tiles:[{...tile,state:"invented"}]},{tiles:[{...tile,value:"secret text"}]},{tiles:[{...tile,computedAt:"not a date"}]}])assert.equal(validDashboard(value),false);
 assert.equal(validRegistryPage({items:[{...patient,patientId:"wrong"}]}),false);assert.equal(validRegistryPage({items:Array(26).fill(patient)}),false);
});
test("overview renders real page scope and preserves suppression/no-data/stale in both languages",()=>{
 const data={registry:{phase:"ready",count:2,verified:1,provisional:1},analytics:{phase:"ready",tiles:[{...tile,state:"SUPPRESSED",value:"987654321",numerator:"987654321",stale:true},{...tile,metricKey:"none",state:"NO_DATA",value:null,numerator:null}]}};
 const en=overview(data);assert.match(en,/Current authorised page/);assert.match(en,/up to 25 records/);assert.match(en,/Hidden: group too small/);assert.match(en,/No data/);assert.match(en,/Out of date/);assert.doesNotMatch(en,/987654321|11111111/);
 const fr=overview(data,"fr");assert.match(fr,/Page autorisée actuelle/);assert.match(fr,/Indicateur synthétique/);assert.match(fr,/Données anciennes/);
 assert.ok(en.includes('href="/workforce/patients/patient-search">Find a patient record</a>'));
 assert.ok(fr.includes('href="/workforce/patients/patient-search">Rechercher un dossier patient</a>'));
});
test("overview denied/unavailable/loading states never render default zero or stale values",()=>{
 for(const phase of ["denied","login","unavailable","loading"]){const html=overview({registry:{phase},analytics:{phase}});assert.doesNotMatch(html,/<dd>0|Synthetic indicator|class="figure"/);assert.match(html,/role="status"/);}
});
test("existing API reads use authorised cookies and redact denied or suppressed results",async()=>{
 const original=globalThis.fetch;const requests=[];const onlineDescriptor=Object.getOwnPropertyDescriptor(globalThis.navigator,"onLine");Object.defineProperty(globalThis.navigator,"onLine",{value:true,configurable:true});
 try{
 globalThis.fetch=async(url,opts)=>{requests.push({url,opts});return new Response(JSON.stringify(String(url).includes("registry")?{items:[patient,{...patient,patientId:"22222222-2222-4222-8222-222222222222",identityStatus:"PROVISIONAL"}]}:{tiles:[{...tile,state:"SUPPRESSED",value:"987654321",numerator:"987654321"}]}),{status:200});};
 let result=await readWorkspaceOverview(true,true,new AbortController().signal);assert.equal(result.registry.count,2);assert.equal(result.registry.verified,1);assert.equal(result.registry.provisional,1);assert.equal(result.analytics.tiles[0].value,null);assert.equal(result.analytics.tiles[0].numerator,null);assert.doesNotMatch(JSON.stringify(result),/11111111|987654321/);
 assert.equal(requests.length,2);for(const request of requests){assert.equal(request.opts.method,"GET");assert.equal(request.opts.credentials,"same-origin");assert.equal(request.opts.cache,"no-store");}
 globalThis.fetch=async url=>new Response(JSON.stringify(String(url).includes("registry")?{error:"denied"}:{tiles:[tile]}),{status:String(url).includes("registry")?401:200});
 result=await readWorkspaceOverview(true,true,new AbortController().signal);assert.equal(result.registry.phase,"login");assert.equal(result.analytics.phase,"login");assert.doesNotMatch(JSON.stringify(result),/Synthetic indicator/);
 globalThis.fetch=async()=>new Response("not-json",{status:200});result=await readWorkspaceOverview(true,true,new AbortController().signal);assert.equal(result.registry.phase,"unavailable");assert.equal(result.analytics.phase,"unavailable");
 globalThis.fetch=async()=>new Response(JSON.stringify({error:"denied"}),{status:403});result=await readWorkspaceOverview(true,true,new AbortController().signal);assert.equal(result.registry.phase,"denied");assert.equal(result.analytics.phase,"denied");
 }finally{globalThis.fetch=original;if(onlineDescriptor)Object.defineProperty(globalThis.navigator,"onLine",onlineDescriptor);else delete globalThis.navigator.onLine;}
});

test("a new server context hides previous figures even when module flags and labels are unchanged",()=>{
 const previous={...base,statuses:{M01:"available",M28:"available"}},next={...previous,statuses:{...previous.statuses}};
 const value={registry:{phase:"ready",count:17,verified:17,provisional:0},analytics:{phase:"ready",tiles:[tile]}};
 const snapshot={context:previous,value};assert.equal(visibleOverviewData(snapshot,previous),value);
 const hidden=visibleOverviewData(snapshot,next);assert.equal(hidden.registry.phase,"loading");assert.equal(hidden.analytics.phase,"loading");const html=overview(hidden);assert.doesNotMatch(html,/Synthetic indicator|<dd>17/);
 const overviewSource=readFileSync(path.join(repository,"apps/web/components/app-shell/WorkspaceOverview.tsx"),"utf8");
 assert.ok(overviewSource.includes("[context,registry,analytics,refresh]"));assert.ok(overviewSource.includes("epoch.current===current&&!controller.signal.aborted"));assert.ok(overviewSource.includes("epoch.current++;controller.abort()"));assert.ok(source.includes("context={state}"));
});

test("each confirmed workforce or platform module has a registered, scoped starting task",()=>{
 for(const area of catalog.groups)for(const module of area.modules){
  const scope=area.id==="platform"&&!["M28","M31"].includes(module.id)?"platform":"workforce";
  const markup=primaryMarkup(render({[module.id]:"available"},{},scope));
  if(module.id==="M18"){assert.doesNotMatch(markup,/href="\/portal\//);continue;}
  assert.ok(module.screens.some(screen=>markup.includes('href="'+screen.route.replaceAll("&","&amp;")+'"')),module.id+" has a task");
  assert.doesNotMatch(markup,/No suggested starting tasks/);
 }
 const html=render({M17:"available"});
 assert.match(html,/Specialty service worklist/);
 assert.equal((html.match(/Access is decided when you open a task/g)||[]).length,0);
 for(const state of ["check","role","off","setup","unreachable","signin"])
  assert.doesNotMatch(render({M17:state}),/Specialty service worklist/);
 assert.doesNotMatch(render({M17:"available"},{signedIn:false}),/Specialty service worklist/);
});
test("workforce actions precede secondary data and the platform home never opens patient statistics",()=>{
 const staff=render({M05:"check",M01:"check",M28:"check"});
 assert.ok(staff.indexOf('id="workspace-tasks"')<staff.indexOf('id="workspace-overview"'));
 const platform=render({M39:"available",M01:"available",M28:"available"},{},"platform");
 assert.match(platform,/Manage hospital cells/);assert.doesNotMatch(platform,/id="workspace-overview"|Patient records/);
});
test("the signed-in workspace presents its tasks and scoped overview before help",()=>{
 const html=render({M04:"available",M01:"available"});
 const tasks=html.indexOf('id="workspace-tasks"');
 const overview=html.indexOf('id="workspace-overview"');
 const help=html.indexOf('aria-label="Workspace help"');
 assert.ok(tasks>=0&&tasks<overview&&overview<help);
 assert.ok(html.includes('href="/workforce/workspace/help-and-support"'));
 assert.ok(html.includes('href="/workforce/workspace/personal-settings-and-accessibility"'));
 assert.match(html,/Keep patient information private/);
 const pharmacy=render({M13:"available",M01:"role",M28:"setup"});
 assert.match(pharmacy,/Open the dispensing queue/);
 assert.doesNotMatch(pharmacy,/id="workspace-overview"|data-overview=/);
});

test("returning staff see their current work area first when the service decides access at entry",()=>{
 const statuses={M01:"check",M04:"check",M05:"check",M09:"check",M10:"check",M11:"check"};
 // These areas now own full dashboards; the old generic starting cards must not reappear beneath them.
 for(const [area,heading,target] of [
  ["M05","doctor-home","/workforce/clinical-notes/note-editor"],
  ["M09","nurse-home","/workforce/medication-administration/medication-administration-record"],
  ["M10","nurse-home","/workforce/nursing/ward-nursing-worklist"],
  ["M11","diag-title","/workforce/laboratory/laboratory-orders"]
 ]){
  const html=render(statuses,{},"workforce",area);
  assert.ok(html.includes('id="'+heading+'"'),area);
  assert.ok(html.includes('href="'+target+'"'),area);
  assert.doesNotMatch(html,/id="workspace-tasks"|id="workspace-overview"|class="task"/);
  assert.doesNotMatch(html,/>M[0-9]{2}(?:-S[0-9]{2})?</);
 }
 const fallback=render(statuses);
 for(const area of ["unknown","M28",undefined]){
  assert.equal(render(statuses,{},"workforce",area),fallback);
 }
 const confirmed={M11:"check",M13:"available",M01:"check"};
 // The area may swap the role dashboard (M11 has its own diagnostics home) but never promotes an unconfirmed starting task.
 const starts=html=>(html.match(/<section class="taskGroup"[\s\S]*?<\/section>/g)||[]).join("");
 // A role dashboard is the whole home: no second list of starting tasks under it.
 assert.equal(starts(render(confirmed,{},"workforce","M11")),"");assert.ok(starts(render(confirmed)).includes("Open the dispensing queue"));
 const denied=render({...statuses,M11:"role"},{},"workforce","M11");
 assert.doesNotMatch(denied,/Review laboratory orders/);
 assert.doesNotMatch(render(statuses,{signedIn:false},"workforce","M11"),/Review laboratory orders/);
});

test("cashier start opens the canonical cashier screen rather than invoice review",()=>{
 const html=render({M19:"available"});const screens=catalog.groups.flatMap(g=>g.modules).flatMap(m=>m.screens),cashier=screens.find(s=>s.id==="M19-S04"),invoice=screens.find(s=>s.id==="M19-S03");
 assert.ok(html.includes('href="'+cashier.route+'"'));assert.ok(!html.includes('href="'+invoice.route+'"'));assert.match(html,/Open cashier payments/);
});
test("an authorised medication administration nurse has a canonical starting task",()=>{
 const html=render({M09:"available"});assert.match(html,/Review medication administration/);assert.match(html,/href="\/workforce\/medication-administration\/medication-administration-record"/);assert.doesNotMatch(html,/No suggested starting tasks/);
});

for(const [name,id,label] of [["pharmacist","M13","Open the dispensing queue"],["nurse","M10","Review ward nursing tasks"],["laboratory","M11","Review laboratory orders"]])test(name+" confirmed task wins over earlier unconfirmed starts without persona inference",()=>{
 const html=render({M05:"check",M04:"check",M02:"check",M19:"check",[id]:"available"},{user:"Arbitrary label"});
 assert.match(primaryMarkup(html),new RegExp(label));assert.doesNotMatch(primaryMarkup(html),/Review the patient chart|Find an encounter|Plan appointments|Open cashier payments|Access is decided when you open a task/);
 assert.equal((primaryMarkup(html).match(/class="task"/g)||[]).length,1);
});
test("check-only starts remain usable and honestly labelled once",()=>{const html=render({M05:"check",M13:"check"});assert.match(html,/Review the patient chart/);assert.match(html,/Open the dispensing queue/);assert.equal((html.match(/Access is decided when you open a task/g)||[]).length,1);});
test("platform recommendations prefer confirmed tasks while preserving boundary",()=>{const html=render({M39:"check",M40:"available",M13:"available"},{},"platform");assert.match(html,/Review service reliability/);assert.doesNotMatch(primaryMarkup(html),/Manage hospital cells/);assert.doesNotMatch(html,/Open the dispensing queue/);});

test("confirmed specialist home suppresses unrelated check-only overview and recommendations",()=>{const html=render({M13:"available",M01:"check",M28:"check",M05:"check"});assert.match(html,/Open the dispensing queue/);assert.doesNotMatch(html,/At a glance|Patient records|Hospital indicators/);assert.doesNotMatch(primaryMarkup(html),/Review the patient chart/);});
test("clinical homes keep unconfirmed reports in the chooser without requesting indicators",()=>{
 const html=render({M01:"check",M28:"check",M05:"check"});
 assert.match(html,/Patient records/);
 assert.match(primaryMarkup(html),/Review the patient chart/);
 assert.doesNotMatch(primaryMarkup(html),/Review hospital analytics|Hospital indicators/);
 assert.match(html,/<details class="moreStarts"[\s\S]*?Review hospital analytics[\s\S]*?<\/details>/);
 const reportsOnly=render({M28:"check"});
 assert.match(primaryMarkup(reportsOnly),/Review hospital analytics/);
 assert.doesNotMatch(reportsOnly,/Hospital indicators/);
});
test("confirmed reporting access enables the analytics overview and its primary task",()=>{
 const html=render({M01:"check",M28:"available"});
 assert.match(primaryMarkup(html),/Review hospital analytics/);
 assert.match(html,/Hospital indicators/);
 assert.doesNotMatch(html,/Patient records/);
});
test("confirmed platform users entering workforce home have an explicit platform destination",()=>{const html=render({M39:"available",M05:"check",M01:"check",M28:"check"});assert.match(html,/href="\/platform"/);assert.match(html,/Open platform workspace/);assert.doesNotMatch(primaryMarkup(html),/Review the patient chart/);assert.doesNotMatch(html,/At a glance|Manage hospital cells/);});

test("omitted curated starts remain keyboard-discoverable without inventing role permissions",()=>{
 const html=render({M04:"check",M05:"check",M09:"check",M10:"check",M01:"check",M28:"check"});
 const disclosure=html.match(/<details class="moreStarts"[\s\S]*?<\/details>/)?.[0];assert.ok(disclosure);assert.doesNotMatch(disclosure,/<details[^>]* open/);
 assert.match(disclosure,/More starting tasks|Access is decided when you open a task/);
 assert.ok(disclosure.includes('href="/workforce/medication-administration/medication-administration-record"'));assert.match(disclosure,/Review medication administration/);
 const denied=render({M04:"check",M05:"check",M09:"role",M10:"off",M01:"check"});assert.doesNotMatch(denied,/Review medication administration|Review ward nursing tasks/);
 assert.doesNotMatch(render({M09:"available"}),/<details class="moreStarts"/);
});

test("generic role home leads with the role's quick actions and moves general starts under the disclosure",()=>{
 const html=render({M27:"available",M28:"available"},{},"workforce","M27");
 const quick=html.match(/<div class="quick" data-role-actions="true">[\s\S]*?<\/div>/)?.[0];assert.ok(quick);
 for(const id of ["M27-S02","M27-S03","M27-S04","M27-S01"]){const r=catalog.groups.flatMap(g=>g.modules).flatMap(m=>m.screens).find(s=>s.id===id).route;assert.ok(quick.includes('href="'+r+'"'),id);}
 assert.match(quick,/Record intake/);assert.doesNotMatch(quick,/Review hospital analytics/);
 assert.match(html,/<details class="moreStarts"[\s\S]*?Review hospital analytics[\s\S]*?<\/details>/);
 assert.doesNotMatch(html,/No suggested starting tasks/);
 assert.doesNotMatch(render({M27:"role"},{},"workforce","M27"),/data-role-actions/);
 assert.doesNotMatch(render({M27:"available"}),/data-role-actions/,"no work area, no role actions");
});
