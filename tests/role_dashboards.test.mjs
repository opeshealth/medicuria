import test from "node:test";
import assert from "node:assert/strict";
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
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith(".mjs"))return dash;
  if(name.startsWith(".")&&!path.extname(name)){const t=path.resolve(path.dirname(file),name);return load(path.relative(root,t+(existsSync(t+".ts")?".ts":".tsx")));}
  return from(name);
 },module,module.exports);return module.exports;
}
const {RoleDashboard,RoleDashboardCards}=load("apps/web/components/app-shell/RoleDashboard.tsx");
// Each demo staff role and the modules its seeded persona can open (the server derives these statuses from grants).
const ROLE_MODULES={doctor:["M05","M01","M11","M02"],nurse:["M10","M09","M11"],pharmacist:["M13"],"lab-technician":["M11"],radiographer:["M12"],receptionist:["M01","M02"],
 "ward-manager":["M04","M10"],accountant:["M19","M20"],"hr-manager":["M24"],procurement:["M21"],stores:["M22"],facilities:["M23"],driver:["M25"],dietitian:["M26"],mortuary:["M27"],"it-admin":["M40"],auditor:["M34"]};
const area=role=>new URL(DEMO_ROLES.find(r=>r.id===role).home,"https://x.invalid").searchParams.get("area");

test("every staff role lands on the role home, ordered by its own work area",()=>{
 for(const role of DEMO_ROLES){
  if(role.portal){assert.match(role.home,/^\/portal\//);continue;}
  assert.match(role.home,/^\/workforce\?area=M\d{2}$/,role.id);assert.ok(modules.has(area(role.id)),role.id);
  assert.ok(ROLE_MODULES[role.id],"role covered by dashboard test: "+role.id);
 }
});
test("each role's dashboard shows its own work first and only modules it may open",()=>{
 for(const [role,granted] of Object.entries(ROLE_MODULES)){
  const statuses=Object.fromEntries([...modules].map(m=>[m,granted.includes(m)?"available":"role"]));
  const cards=dash.selectCards(statuses,area(role));
  const own=cards.filter(c=>c.module!=="probe");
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
  assert.match(c.api,/^\/api\/[a-z0-9-]+\/proxy\//,c.id);
  assert.ok(c.en&&c.fr&&c.en!==c.fr,c.id);
  assert.ok(c.module==="probe"||modules.has(c.module),c.id);
 }
 assert.deepEqual(Object.keys(dash.DASHBOARD_TEXT.en).sort(),Object.keys(dash.DASHBOARD_TEXT.fr).sort());
});
test("only a successful readable list may say nothing is waiting",()=>{
 assert.deepEqual(dash.cardPhase(200,{items:[]}),{phase:"empty",count:0});
 assert.deepEqual(dash.cardPhase(200,{items:[1,2],nextCursor:"x"}),{phase:"ready",count:2,more:true});
 assert.deepEqual(dash.cardPhase(200,{total:7,items:[1]}),{phase:"ready",count:7,more:false});
 assert.deepEqual(dash.cardPhase(200,{wards:[1]},"wards"),{phase:"ready",count:1,more:false});
 assert.deepEqual(dash.cardPhase(200,{unexpected:true}),{phase:"unavailable"});
 assert.deepEqual(dash.cardPhase(200,null),{phase:"unavailable"});
 assert.equal(dash.cardPhase(401).phase,"login");
 for(const s of [403,404])assert.equal(dash.cardPhase(s).phase,"denied");
 for(const s of [0,500,502,503,400])assert.equal(dash.cardPhase(s).phase,"unavailable");
});
const html=(lang,loaded,ids)=>renderToStaticMarkup(React.createElement(RoleDashboardCards,{lang,loaded,cards:dash.DASHBOARD_CARDS.filter(c=>ids.includes(c.id))}));
test("cards render counts, alerts, empty and unavailable states in EN and FR",()=>{
 const loaded={"lab-critical":{phase:"ready",count:3},"lab-worklist":{phase:"empty",count:0},"pharmacy-queue":{phase:"unavailable"},"hr-leave":{phase:"denied"}};
 const en=html("en",loaded,Object.keys(loaded));
 assert.match(en,/data-dashboard-card="lab-critical"[^>]*data-alert="true"/);assert.match(en,/<strong>3<\/strong>/);assert.match(en,/Needs attention/);
 assert.match(en,/Nothing waiting\./);assert.match(en,/Unavailable\. This list could not be read/);
 assert.match(en,/href="\/workforce\/clinical\/M11-S01"/);
 assert.doesNotMatch(en.split('data-dashboard-card="hr-leave"')[1],/href=/,"denied card offers no link");
 const fr=html("fr",loaded,Object.keys(loaded));
 assert.match(fr,/Résultats critiques à acquitter/);assert.match(fr,/Rien en attente\./);assert.match(fr,/Indisponible\./);assert.match(fr,/À traiter/);
 assert.match(html("en",{"pharmacy-queue":{phase:"ready",count:25,more:true}},["pharmacy-queue"]),/more than 25/);
});
test("programme cards appear only after an authorised read",()=>{
 assert.doesNotMatch(html("en",{"programmes-inbox":{phase:"denied"}},["programmes-inbox"]),/data-dashboard-card/);
 assert.doesNotMatch(html("en",{},["programmes-inbox"]),/data-dashboard-card/);
 assert.match(html("en",{"programmes-inbox":{phase:"ready",count:2}},["programmes-inbox"]),/Programme feedback inbox/);
});
test("loading state and the no-work-list fallback are explicit",()=>{
 const state={signedIn:true,identityReady:true,user:"u",facility:null,statuses:{M11:"available"}};
 const out=renderToStaticMarkup(React.createElement(RoleDashboard,{state,lang:"en",workArea:"M11"}));
 assert.match(out,/Your work today/);assert.match(out,/Loading…/);
 const none=renderToStaticMarkup(React.createElement(RoleDashboard,{state:{...state,statuses:{}},lang:"fr"}));
 assert.match(none,/Votre travail du jour/);assert.match(none,/Aucune liste de travail/);assert.doesNotMatch(none,/data-dashboard-card/);
});
test("dashboard layout adapts to desktop, tablet and phone widths without hardcoded hospital values",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/app-shell/workspace-home.module.css"),"utf8");
 assert.match(css,/\.dashGrid\{[^}]*repeat\(auto-fill,minmax\(min\(100%,260px\),1fr\)\)/);
 assert.match(css,/@media\(max-width:600px\)\{\.dashGrid/);
 const src=readFileSync(path.join(root,"apps/web/lib/app-shell/role-dashboard.mjs"),"utf8")+readFileSync(path.join(root,"apps/web/components/app-shell/RoleDashboard.tsx"),"utf8");
 assert.doesNotMatch(src,/Hospital (?:General|Central)|XAF|FCFA|Yaound|Douala|\+237/);
 assert.match(readFileSync(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8"),/scope==="workforce"&&<RoleDashboard/);
});
