// "All registers" of the hospital director and the acting director (owner, 24 December 2026): one page that leads to every register of the hospital.
// Every line leads to a page that exists and that the director's own rights open; no other job's menu changes; and where the director may only
// look, the registers offer no step that the service would refuse.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {featureStatuses,moduleStatus} from "../apps/web/lib/app-shell/module-status.mjs";
import {isNavigableStatus} from "../apps/web/lib/app-shell/navigation-contract.mjs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import nav from "../apps/web/lib/app-shell/role-nav.json" with {type:"json"};
import catalog from "../apps/web/lib/app-shell/catalog.json" with {type:"json"};

// The web sources name their neighbours without the ending, as the web build reads them.
registerHooks({resolve(name,from,next){try{return next(name,from);}catch(e){if(!name.startsWith("."))throw e;return next(name+".ts",from);}}});
const {GROUPS,REGISTERS,find,visible}=await import("../apps/web/lib/registers/all-registers.ts");
const {personaOf}=await import("../apps/web/lib/hr/people/routes.ts");
const {byKey,areaById,listed}=await import("../apps/web/lib/hr/people/model.ts");
const {slugsOf}=await import("../apps/web/lib/programmes/drawn/routes.ts");
const {idOfSlug}=await import("../apps/web/components/drawn-support/register/routes.ts");

const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const modules=catalog.groups.flatMap(g=>g.modules);
const LINE="/workforce/registers";

/** The rights each service would list for this account, from the synthetic grants the live catalog is written from. */
function exchangeOf(...accounts){
 const out={};
 for(const l of read("deploy/synthetic/init/pilot-roles.catalog").split("\n")){
  const [key,audience,,rights=""]=l.split("|");if(!accounts.includes(key))continue;
  const service=audience==="integration"?"integrations":audience;
  out[service]??={ok:true,permissions:[]};out[service].permissions.push(...rights.split(",").filter(Boolean));
 }
 return out;
}
/** The statuses the shell works out for these rights with every module switched on. */
function statusesOf(...accounts){
 const exchange=exchangeOf(...accounts),env=Object.fromEntries(modules.map(m=>[m.originEnv,"http://service"]));
 return {...featureStatuses(exchange),...Object.fromEntries(modules.map(m=>[m.id,moduleStatus({...m,gated:false},env,{signedIn:true,identityReady:true},exchange)]))};
}
const director=statusesOf("hospitaldirector"),acting=statusesOf("actingdirector");

/** Does a page answer at this address? The dynamic pages are asked for the segment they accept. */
const page=p=>existsSync(new URL("apps/web/app"+p+"/page.tsx",root));
const catalogue=new Set(modules.flatMap(m=>m.screens??[]).map(s=>typeof s==="string"?s:s.id).filter(Boolean).flatMap(id=>{try{return [screenPath(id)];}catch{return [];}}));
function answers(href){
 const path=href.split("?")[0],[,,area,a,b]=path.split("/");
 if(page(path)||catalogue.has(path))return true;
 if(area==="hr"&&a==="list")return byKey.has(b);
 if(area==="hr"&&a==="area")return !!areaById(b);
 if(area==="programmes")return slugsOf(a).includes(b);
 if(area==="transport")return !!idOfSlug("transport",a);
 if(area==="insurance"&&a==="desk")return !!idOfSlug("insurance",b);
 if(["nutrition","maintenance","specialties"].includes(area))return read("apps/web/components/support-clinics/routes.ts").includes(a);
 return false;
}

test("every line leads to a page that exists, once, with its words in both languages",()=>{
 assert.ok(REGISTERS.length>40);
 assert.equal(new Set(REGISTERS.map(r=>r.href)).size,REGISTERS.length,"no page twice");
 for(const r of REGISTERS){
  assert.match(r.href,/^\/workforce\/[a-z0-9/-]+$/,r.href+" is a plain address");
  assert.ok(answers(r.href),r.href+" has no page");
  assert.ok(GROUPS.some(g=>g.id===r.group),r.href+" has a department");
  for(const [en,fr] of [r.name,r.line]){assert.ok(en&&fr&&en!==fr||en==="Patients",r.href+" says "+en+" in both languages");assert.doesNotMatch(en+fr,/\bM\d\d\b|demo|synthetic|—/i);}
  assert.ok(r.icon,r.href+" has an icon");
 }
 for(const g of GROUPS)assert.ok(REGISTERS.some(r=>r.group===g.id),g.id+" is not empty");
});
test("the rights of the director and of the acting director open every line",()=>{
 for(const [who,statuses] of [["director",director],["acting director",acting]])
  for(const r of REGISTERS)assert.equal(statuses[r.area],"available",who+": "+r.href+" ("+r.area+")");
 // A module that is switched off takes its lines away; nothing leads to a closed page.
 assert.ok(!visible({...director,M15:"off"},isNavigableStatus).some(r=>r.area==="M15"));
 assert.deepEqual(visible({},isNavigableStatus),[]);
});
test("the staff registers open for the acting director as for the director",()=>{
 for(const profile of ["R38","R38A"]){
  assert.equal(personaOf(profile,{}),"director");
  for(const r of REGISTERS.filter(x=>x.href.startsWith("/workforce/hr/list/")))assert.ok(listed(byKey.get(r.href.split("/").pop()),"director"),r.href);
 }
});
test("the search reads names, sentences and departments, with or without accents, in the language on screen",()=>{
 assert.ok(find(REGISTERS,"mortuary","en").some(r=>r.href.includes("/mortuary/")));
 assert.ok(find(REGISTERS,"equipement","fr").some(r=>r.href.includes("/maintenance/")));
 assert.equal(find(REGISTERS,"  ","en").length,REGISTERS.length);
 assert.equal(find(REGISTERS,"zzzz","en").length,0);
});
test("one line in the director's and the acting director's menu, none elsewhere, and no other menu changed",()=>{
 const holders=Object.entries(nav.drawn).filter(([,m])=>JSON.stringify(m).includes('"'+LINE+'"')).map(([k])=>k);
 assert.deepEqual(holders.sort(),["R38","R38A"]);
 assert.ok(!JSON.stringify(nav.roles).includes(LINE)&&!JSON.stringify(nav.sections).includes(LINE));
 for(const k of holders){
  const lines=nav.drawn[k].sections.flatMap(s=>s.items).filter(i=>i.href===LINE);
  // No area: the line stays when the statistics module is off (26 December 2026).
  assert.equal(lines.length,1);assert.deepEqual([lines[0].en,lines[0].fr,lines[0].area],["All registers","Tous les registres",undefined]);assert.ok(lines[0].icon);
 }
});
test("the page is for the two directors, asks no service, and any other job is sent back with the reason",()=>{
 const src=read("apps/web/app/workforce/registers/page.tsx"),ui=read("apps/web/components/registers/AllRegisters.tsx");
 assert.match(src,/R38/);assert.match(src,/R38A/);assert.match(src,/refused=1/);
 assert.doesNotMatch(src+ui,/fetch\(|\/api\//);
 assert.match(ui,/type="search"/);assert.match(ui,/list-rows/);
});

test("a director who holds only reading rights in a module is told apart; one right to act, an unknown answer or another job is not",()=>{
 const ops=permissions=>featureStatuses({operations:{ok:true,permissions:["gov:director",...permissions]}});
 assert.equal(featureStatuses({operations:{ok:true,permissions:["m25:read"]}})["acts.M25"],"check","the pages of the other jobs stay as they are");
 assert.equal(ops(["m25:read"])["acts.M25"],"role");
 assert.equal(ops(["m25:read","m25:request"])["acts.M25"],"check");
 assert.equal(ops([])["acts.M25"],"check","no right at all is the module's own refusal");
 assert.equal(featureStatuses({operations:{ok:false,status:503}})["acts.M25"],"check");
 assert.equal(ops(["m15:read","m15:audit"])["acts.M15"],"role");
 for(const s of [director,acting])for(const k of ["M15","M16","M17","M18","M20","M23","M25","M26","M27","M36","M38","terminology","formulary","programmes.surveillance","programmes.coverage","programmes.finance","programmes.exchange"])
  assert.equal(s["acts."+k],"role",k);
});
test("the registers offer no step to a person who may only look",()=>{
 const uses=[["drawn-support/register/RegisterApp.tsx",/useLooksOnly\(LOOKS\[/],["support-clinics/register/Workspace.tsx",/useLooksOnly\(p\.looks/],["programmes/drawn/Register.tsx",/useLooksOnly\(looksOf\(/],
  ["devices-and-gateways/M36Workbench.tsx",/<Steps of="M36">/],["patient-portal/PortalStaffDesk.tsx",/<Steps of="M18">/],["patient-portal/ProxyAccessWorkbench.tsx",/useLooksOnly\("M18"\)/],
  ["patient-portal/ProxyRequestsPanel.tsx",/<Steps of="M18">/],["patient-portal/ProfileRequestsPanel.tsx",/<Steps of="M18">/],
  ["offline/StatusBoard.tsx",/useLooksOnly\("M38"\)/],["content/Terminology.tsx",/<Steps of="terminology">/],["content/Formulary.tsx",/<Steps of="formulary">/]];
 for(const [f,re] of uses)assert.match(read("apps/web/components/"+f),re,f);
 // Every form of the device pages is a step.
 const m36=read("apps/web/components/devices-and-gateways/M36Workbench.tsx");
 assert.equal([...m36.matchAll(/<form /g)].length,[...m36.matchAll(/<Steps of="M36"><form /g)].length);
});

// ---- drawn on the page ----
const {createRequire}=await import("node:module"),{fileURLToPath}=await import("node:url"),path=(await import("node:path")).default;
const base=fileURLToPath(root),app=createRequire(path.join(base,"apps/web/package.json")),ts=app("typescript"),React=app("react"),{renderToStaticMarkup}=app("react-dom/server");
let lang="en";
const loaded=new Map();
/** Runs a web component as the build would, with the language and the link of the shell replaced. */
function load(file){
 if(loaded.has(file))return loaded.get(file).exports;
 const mod={exports:{}};loaded.set(file,mod);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>{
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/lang-sync"))return {useShellLanguage:()=>[lang,()=>{}]};
  if(name.endsWith("/hospital-areas/drawn"))return {Dw:p=>React.createElement("div",null,p.children),DwHead:p=>React.createElement("h1",null,p.title),
   DwCard:p=>React.createElement("section",{"aria-label":p.title},React.createElement(p.icon),p.children),Msg:p=>React.createElement("p",{role:"status"},p.message)};
  if(!name.startsWith("."))return app(name);
  const at=path.resolve(path.dirname(file),name),ext=["",".ts",".tsx"].find(e=>existsSync(at+e));
  return load(at+ext);
 },mod,mod.exports);
 return mod.exports;
}
const draw=open=>renderToStaticMarkup(React.createElement(load(path.join(base,"apps/web/components/registers/AllRegisters.tsx")).AllRegisters,{open}));
test("the page draws each open register once with its icon and a link, in English and in French",()=>{
 const all=REGISTERS.map(r=>r.href);
 for(const [l,i] of [["en",0],["fr",1]]){
  lang=l;const html=draw(all),text=html.replace(/&#x27;/g,"'").replace(/&amp;/g,"&");
  for(const r of REGISTERS){assert.equal(html.split('href="'+r.href+'"').length,2,r.href);assert.ok(text.includes(r.name[i])&&text.includes(r.line[i]),r.href);}
  assert.equal([...html.matchAll(/<tr><td[^>]*><div><b><svg/g)].length,REGISTERS.length,"every line has its icon");
 }
 lang="en";
 assert.doesNotMatch(draw(["/workforce/surgery/registers"]),/blood-bank/,"a closed page is not offered");
 assert.match(draw([]),/No register can be opened now/);
});
test("steps are drawn for the people who do the work and left out for a director who only looks",()=>{
 const {Steps}=load(path.join(base,"apps/web/components/ui/Steps.tsx")),{ViewerAccess}=load(path.join(base,"apps/web/lib/app-shell/viewer-access.ts"));
 const shown=statuses=>renderToStaticMarkup(React.createElement(ViewerAccess.Provider,{value:statuses},React.createElement(Steps,{of:"M36"},"Retire")));
 assert.equal(shown(director),"");assert.equal(shown({"acts.M36":"check"}),"Retire");assert.equal(shown(null),"Retire");
});
