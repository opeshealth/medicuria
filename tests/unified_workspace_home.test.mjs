import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import roleNav from "../apps/web/lib/app-shell/role-nav.mjs";
import {ownHomeArea,profileHome} from "../apps/web/lib/app-shell/role-profile.mjs";
// The home of the shell under docs/ui/UI_RULES.md section 2: one role home ("My work") per role; the platform keeps a short list of starting tasks.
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
  // The reception home reads ?desk= (its drawn Arrivals and Check-in points pages); outside the router there is no query.
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){}})};
  if(name==="next/link")return {__esModule:true,default:({children,...props})=>React.createElement("a",props,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")&&!path.extname(name)){const target=path.resolve(path.dirname(file),name);return load(path.relative(repository,[target+".ts",target+".tsx",path.join(target,"index.ts"),path.join(target,"index.tsx")].find(existsSync)??target+".tsx"));}
  return from(name);
 };
 new Function("require","module","exports",compiled)(localRequire,module,module.exports);return module.exports;
}
const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
const {HOME_ACTION_LIMIT}=load("apps/web/components/app-shell/RoleDashboard.tsx");
const {SidebarRoutes}=load("apps/web/components/app-shell/ShellControls.tsx");
const catalog=JSON.parse(readFileSync(path.join(repository,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const css=readFileSync(path.join(repository,"apps/web/components/app-shell/workspace-home.module.css"),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
const source=readFileSync(path.join(repository,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
const allModules=catalog.groups.flatMap(g=>g.modules),allScreens=allModules.flatMap(m=>m.screens);
const route=id=>allScreens.find(s=>s.id===id).route;
const base={signedIn:true,identityReady:true,user:"Synthetic staff",facility:null,statuses:{}};
const element=(statuses,extra,scope,workArea)=>React.createElement(ModuleHome,{scope,workArea,state:{...base,statuses,...extra}});
const render=(statuses={},extra={},scope="workforce",workArea)=>renderToStaticMarkup(element(statuses,extra,scope,workArea));
const count=(html,re)=>(html.match(re)||[]).length;
const pageActions=html=>html.match(/<nav aria-label="[^"]*" data-home-actions="true">[\s\S]*?<\/nav>/)?.[0]??"";

test("the workforce home is one role home, never a module directory or a list of menu links",()=>{
 const everything=Object.fromEntries(allModules.map(m=>[m.id,"available"]));
 for(const area of [undefined,"M27","M05","M10","M11","M01","M03","M19","M24"]){
  const html=render(everything,{},"workforce",area);
  assert.equal(count(html,/<h1[ >]/g),1,String(area)+" has one h1");
  // The laboratory home (the owner's approved drawing) keeps its one "My work" h1 visually hidden.
  assert.match(html,/<h1 id="my-work"(?: class="visually-hidden")?>My work<\/h1>/);assert.equal(count(html,/data-role-home="true"/g),1,String(area)+" has one home");
  assert.match(html,/data-shell-home="workforce" data-my-work="true"/);
  assert.doesNotMatch(html,/class="task"|id="workspace-tasks"|id="workspace-overview"|Start a task|More starting tasks/,String(area));
  assert.doesNotMatch(html,/All screens|Module status summary|data-module=|>M\d{2}(?:-S\d{2})?<|[0-9]+ screens/,String(area));
  assert.ok(count(pageActions(html),/<a /g)<=HOME_ACTION_LIMIT,String(area)+" has at most three page actions");
  assert.ok(count(pageActions(html),/data-primary="true"/g)<=1,String(area)+" has one primary action");
 }
 assert.equal(HOME_ACTION_LIMIT,3);
 assert.match(render({},{},"workforce",undefined).replace(/lang="en"/g,""),/My work/);
 assert.match(source,/title:"Administration de la plateforme"/);assert.match(source,/useShellLanguage/);
});
test("identity setup and signed-out refusals hide the home, its actions and its lists",()=>{
 for(const scope of ["workforce","platform"]){
  const setup=render({M27:"available",M39:"available"},{identityReady:false},scope,"M27");
  assert.match(setup,/Hospital sign-in needs to be configured/);
  const out=render({M27:"available",M39:"available"},{signedIn:false},scope,"M27");
  assert.match(out,/Sign in to your workspace/);assert.ok(out.includes('href="/login"'));
  for(const html of [setup,out]){
   assert.equal(count(html,/<h1[ >]/g),1);
   assert.doesNotMatch(html,/data-role-home|data-my-work|data-home-actions|data-role-alerts|data-role-dashboard|class="task"|Record intake|Manage hospital cells|Synthetic staff|href="\/(?:workforce|platform)/);
  }
 }
});
test("a role's page actions follow its own work area and the server's module status",()=>{
 const html=render({M27:"available",M28:"available"},{},"workforce","M27");
 const actions=pageActions(html);
 // The first three of the role's own actions, in order; the first is the one primary.
 for(const id of ["M27-S02","M27-S03","M27-S04"])assert.ok(actions.includes('href="'+route(id)+'"'),id);
 assert.match(actions,/<a href="[^"]*" class="homeButton" data-primary="true">(?:<svg[\s\S]*?<\/svg>)?Record intake<\/a>/);
 assert.equal(count(actions,/<a /g),3);assert.equal(count(actions,/<svg/g),3,"each action has one icon");
 assert.doesNotMatch(actions,/analytics/i,"another module's screens are not this role's actions");
 assert.match(html,/<p class="homeRole">Mortuary<\/p>/);
 for(const status of ["role","off","setup","unreachable","signin",undefined]){
  const closed=render({M27:status},{},"workforce","M27");
  assert.equal(pageActions(closed),"",String(status));assert.doesNotMatch(closed,/Record intake|class="homeRole"/,String(status));
 }
 assert.equal(pageActions(render({M27:"available"})),"","no work area, no role actions");
 assert.equal(pageActions(render({M27:"available"},{},"workforce","unknown")),"");
});
test("a page action the role menu already offers is not repeated on the home",()=>{
 const inShell=routes=>renderToStaticMarkup(React.createElement(SidebarRoutes.Provider,{value:routes},element({M27:"available"},{},"workforce","M27")));
 const one=pageActions(inShell([route("M27-S02")]));
 assert.ok(!one.includes('href="'+route("M27-S02")+'"'));
 for(const id of ["M27-S03","M27-S04","M27-S01"])assert.ok(one.includes('href="'+route(id)+'"'),id);
 assert.equal(pageActions(inShell(["M27-S01","M27-S02","M27-S03","M27-S04"].map(route))),"","nothing left to offer, no action bar");
});
test("each work area with a dedicated home opens that home, once, with links to its own canonical screens",()=>{
 const statuses={M01:"check",M03:"check",M04:"check",M05:"check",M09:"check",M10:"check",M11:"check"};
 for(const [area,marker,target] of [
  ["M05","data-doctor-dashboard","/workforce/prescriptions/medication-worklist"], // 13 Dec, doctor drawing: My patients and its Note link moved to the encounter worklist; the drawn home links to orders, results and the queue.
  ["M09","data-nurse-home",null],
  ["M10","data-nurse-home",null],
  ["M11","data-diagnostics-home","/workforce/laboratory/laboratory-bench-worklist"],
  ["M03","data-triage-home","/workforce/triage/emergency-intake"],
  ["M01","data-office-dashboard",null] // 13 Dec, reception drawing: Find patient opens the drawn Patients search (/workforce?desk=patients), checked below.
 ]){
  const html=render(statuses,{},"workforce",area);
  assert.equal(count(html,new RegExp(marker+"=","g")),1,area);
  if(target){assert.ok(html.includes('href="'+target+'"'),area);assert.ok(allScreens.some(s=>s.route===target),target);}
  // A dedicated home is the whole home: the generic status rows are not shown under it.
  assert.doesNotMatch(html,/data-role-dashboard|data-role-alerts/,area);
  if(area==="M01")assert.ok(html.includes('href="/workforce?desk=patients"'),area);
 }
 // A person whose role is unknown, without a work area or with one that has no home of its own, gets the same generic home.
 const generic=render(statuses);
 assert.match(generic,/data-role-dashboard/);assert.doesNotMatch(generic,/data-doctor-dashboard|data-nurse-home|data-diagnostics-home|data-triage-home|data-office-dashboard/);
 assert.equal(render(statuses,{},"workforce","unknown").replace(/ data-work-area="unknown"/,""),generic);
 // Signed out, a work area never opens its home.
 for(const area of ["M05","M10","M11","M03","M01"])assert.doesNotMatch(render(statuses,{signedIn:false},"workforce",area),/data-role-home|data-doctor-dashboard|data-nurse-home|data-diagnostics-home|data-triage-home|data-office-dashboard/);
});
test("without an area (where staff ID and PIN sign-in lands) a confirmed role gets its own area's home, exactly as the area page shows it",()=>{
 const everything={...Object.fromEntries(allModules.map(m=>[m.id,"available"])),programmes:"available"};
 const generic=render(everything);
 // Every designed role and hospital job: My work equals /workforce?area=<its home area>.
 for(const profile of Object.keys(roleNav.roles)){
  const area=profileHome(profile);
  assert.ok(allModules.some(m=>m.id===area)||area==="programmes"||area==="management",profile+" has a home area the server reports on, or the management board");
  assert.equal(render(everything,{roleProfile:profile}),render(everything,{roleProfile:profile},"workforce",area),profile);
 }
 for(const [profile,marker] of [["JOB-NURSE",'data-nurse-home="ward"'],["R06",'data-nurse-home="ward"'],["R57","data-ward-home"],["JOB-WARDMANAGER","data-ward-home"],["JOB-THEATRENURSE","data-theatre-home"],["JOB-ANAESTHETIST","data-theatre-home"],
  ["JOB-DOCTOR","data-doctor-dashboard"],["R03","data-ward-home"],["R04","data-doctor-dashboard"],["JOB-TRIAGENURSE","data-triage-home"],
  ["JOB-RECEPTIONIST",'data-office-dashboard="reception"'],["JOB-MEDICALRECORDSOFFICER",'data-office-dashboard="reception"'],["JOB-CASHIER",'data-office-dashboard="finance"'],
  ["JOB-HROFFICER",'data-own-home="/workforce/hr/work"'],["JOB-PAYROLLOFFICER",'data-own-home="/workforce/hr/payroll"'],["R58",'data-own-home="/workforce/hr/work"'],["JOB-STOREKEEPER",'data-stock-home="storekeeper"'],["JOB-RADIOGRAPHER",'data-imaging-home="radiographer"'],["JOB-RADIOLOGIST-2",'data-imaging-home="head"'],["JOB-HOSPITALDIRECTOR",'data-office-dashboard="management"'],["JOB-ITADMINISTRATOR",'data-office-dashboard="sysadmin"'],
  ["JOB-PHARMACIST",'data-diagnostics-home="pharmacy"']]){
  const html=render(everything,{roleProfile:profile});
  assert.equal(count(html,new RegExp(marker,"g")),1,profile);
  assert.doesNotMatch(html,/data-role-dashboard|data-role-alerts/,profile+": a dedicated home is the whole home");
 }
 // A role without a dedicated dashboard gets the generic home of its own area: its own worklist and page actions.
 const mortuary=render(everything,{roleProfile:"JOB-MORTUARYATTENDANT"});
 assert.match(mortuary,/data-work-area="M27"/);assert.match(mortuary,/<p class="homeRole">Mortuary<\/p>/);assert.match(pageActions(mortuary),/Record intake/);
 // The role's own area must be open to this session; otherwise the general home stays, as for a role that is unknown.
 for(const [profile,area] of [["JOB-NURSE","M10"],["JOB-DOCTOR","M05"],["JOB-RECEPTIONIST","M01"],["JOB-CASHIER","M19"],["JOB-MORTUARYATTENDANT","M27"],["R53","programmes"]])
  for(const status of ["role","off","setup","unreachable","signin",undefined]){
   const closed={...everything,[area]:status};
   assert.equal(ownHomeArea(profile,closed),null,profile+" "+status);
   assert.equal(render(closed,{roleProfile:profile}),render(closed),profile+" "+status);
  }
 assert.equal(render(everything,{roleProfile:null}),generic);assert.equal(render(everything,{roleProfile:"not-a-role"}),generic);
 // An area that was asked for still wins; signed out, identity not set up and the platform home never take the role's area.
 const asked=render(everything,{roleProfile:"JOB-NURSE"},"workforce","M27");
 assert.match(asked,/data-work-area="M27"/);assert.doesNotMatch(asked,/data-nurse-home/);
 for(const extra of [{signedIn:false},{identityReady:false}])assert.doesNotMatch(render(everything,{roleProfile:"JOB-NURSE",...extra}),/data-role-home|data-nurse-home|data-work-area/);
 assert.equal(render(everything,{roleProfile:"JOB-ITADMINISTRATOR"},"platform"),render(everything,{},"platform"));
});
test("the generic home orders attention before the role's lists and claims nothing before they answer",()=>{
 const html=render({M11:"available",M13:"available"});
 const alerts=html.indexOf("data-role-alerts"),lists=html.indexOf("data-role-dashboard");
 assert.ok(alerts>=0&&alerts<lists,"needs attention comes first");
 assert.match(html,/Needs attention now/);assert.match(html,/data-home-skeleton/);
 assert.doesNotMatch(html,/<strong>0<\/strong>|Nothing waiting|Nothing needs your attention|data-urgent/);
 const none=render({});
 assert.match(none,/No work lists are available for your role yet\./);assert.doesNotMatch(none,/data-dashboard-card|data-home-skeleton/);
});
test("platform and workforce homes remain scoped",()=>{
 const statuses={M04:"available",M39:"available",M40:"check",M34:"role",M35:"off",M13:"available"};
 const platform=render(statuses,{},"platform");
 assert.match(platform,/data-shell-home="platform"/);assert.equal(count(platform,/<h1[ >]/g),1);assert.match(platform,/<h1>Platform operations<\/h1>/);
 assert.match(platform,/Manage hospital cells/);assert.ok(platform.includes('href="'+route("M39-S01")+'"'));
 assert.match(platform,/Review service reliability/);assert.ok(platform.includes('href="'+route("M40-S01")+'"'));
 // Only starts the server reports as open; never a workforce list, action or count.
 assert.doesNotMatch(platform,/Review the audit trail|Review integrations/);
 assert.doesNotMatch(platform,/data-role-home|data-my-work|data-role-alerts|data-role-dashboard|data-home-actions|dispensing|Patient records/);
 assert.match(platform,/Keep patient information private/);
 const closed=render({M39:"role",M40:"unreachable",M34:"setup",M35:"signin"},{},"platform");
 assert.match(closed,/role="status"[\s\S]*No starting tasks/);assert.doesNotMatch(closed,/class="task"/);
 const staff=render(statuses);
 assert.doesNotMatch(staff,/Manage hospital cells|Review service reliability|class="task"|Platform operations/);
});
test("confirmed platform users entering the workforce home have one explicit platform destination",()=>{
 const html=render({M39:"available",M05:"check",M01:"check",M28:"check"});
 assert.equal(count(html,/href="\/platform"/g),1);assert.match(html,/Open platform workspace/);assert.doesNotMatch(html,/Manage hospital cells/);
 // It takes one of the three places, never a fourth.
 const full=pageActions(render({M39:"available",M27:"available"},{},"workforce","M27"));
 assert.equal(count(full,/<a /g),HOME_ACTION_LIMIT);assert.match(full,/href="\/platform"/);
 for(const statuses of [{M39:"check"},{M39:"role"},{M28:"available",M31:"available"},{}])assert.doesNotMatch(render(statuses),/href="\/platform"/);
});
test("no invented workload, browser storage or direct API read in the home switch",()=>{
 assert.doesNotMatch(source,/verified-session|fetch\(|localStorage|sessionStorage|Math\.random|patients waiting|appointments today/);
});
test("flat responsive home surfaces from tokens, with outline icons",()=>{
 assert.match(css,/\.workspace\{[^}]*font-size:var\(--type-body\)/);
 assert.match(css,/\.homeTitle h1,\.heading h1,\.refusal h1\{[^}]*font-size:var\(--type-page-title\)/);
 assert.match(css,/@media\(max-width:767px\)\{[\s\S]*?font-size:var\(--type-page-title-mobile\)/);
 assert.match(css,/@media\(max-width:600px\)/);
 assert.match(css,/\.taskList\{[^}]*grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,280px\),1fr\)\)/);
 assert.doesNotMatch(css,/box-shadow|text-shadow|gradient|glow|#[0-9a-fA-F]{3,8}\b|rgba?\(|font-size:\s*[0-9.]+(?:px|rem)/);
 assert.match(css,/fill:none/);
 assert.match(css,/:focus-visible\{outline:2px solid var\(--focus\)/);
});
