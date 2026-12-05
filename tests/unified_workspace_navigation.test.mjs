import {screenPath,homePath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server");
const ts=appRequire("typescript");
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const source=readFileSync(path.join(root,"apps/web/components/app-shell/AppShell.tsx"),"utf8");
const css=readFileSync(path.join(root,"apps/web/components/app-shell/app-shell.module.css"),"utf8");
function render({route="/workforce",language="en",statuses={},shell="workforce",observed}={}){
 const file=path.join(root,"apps/web/components/app-shell/AppShell.tsx");
 const from=createRequire(file),module={exports:{}};
 const compiled=ts.transpileModule(source,{fileName:file,reportDiagnostics:true,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 assert.deepEqual((compiled.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
 const Link=React.forwardRef(function Link({href,children,...props},ref){observed?.links.push({href,onClick:props.onClick});return React.createElement("a",{...props,href,ref},children);});
 new Function("require","module","exports",compiled.outputText)(name=>{
  if(name==="react")return {...React,useState:initial=>{const [value,set]=React.useState(initial==="en"?language:initial);return [value,next=>{observed?.state.push(next);set(next);}];}};
  if(name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:Link};
  if(name==="next/navigation")return {usePathname:()=>route,useRouter:()=>({refresh(){}})};
  if(name.includes("facility-profile"))return {useFacilityProfile:()=>({values:{hospitalName:"Synthetic facility"}})};
  if(name.includes("lang-sync"))return {useShellLanguage:()=>[language,next=>observed?.state.push(next)],useShellLangSync(){},setShellLang(){}};
  if(name.includes("clinical-bff"))return {csrfHeader(){return {};}};
  if(name==="../brand/Brand"){
   const brandFile=path.join(root,"apps/web/components/brand/Brand.tsx"),brand={exports:{}};
   const js=ts.transpileModule(readFileSync(brandFile,"utf8"),{fileName:brandFile,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
   new Function("require","module","exports",js)(createRequire(brandFile),brand,brand.exports);return brand.exports;
  }
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  return from(name);
 },module,module.exports);
 return renderToStaticMarkup(React.createElement(module.exports.AppShell,{shell,state:{signedIn:true,identityReady:true,user:"Synthetic reviewer",facility:"Synthetic facility",statuses}},React.createElement("h1",null,"Existing workspace")));
}
function sidebar(html){return html.match(/<aside[^>]*>([\s\S]*?)<\/aside>/)?.[1]||"";}
test("Home returns with only the current navigable work area",()=>{
 for(const id of ["M05","M09","M11","M13"]){
  const route=screenPath(id+"-S01");
  const rail=sidebar(render({route,statuses:{[id]:"check"}}));
  assert.ok(rail.includes('href="'+homePath(id)+'#app-content"'));
  const denied=sidebar(render({route,statuses:{[id]:"role"}}));
  assert.ok(denied.includes('href="/workforce"'));
  assert.ok(!denied.includes("?area="));
 }
 const platform=sidebar(render({route:"/workforce/reliability/service-health-and-capacity",shell:"platform",statuses:{M40:"available"}}));
 assert.ok(platform.includes('href="/platform"'));
 assert.ok(!platform.includes("?area="));
});
test("the sidebar contains primary work areas while existing module choices remain in the right workspace",()=>{
 const statuses=Object.fromEntries(catalog.groups.flatMap(g=>g.modules).map(m=>[m.id,"available"]));
 const rail=sidebar(render({statuses}));
 const modules=catalog.groups.flatMap(g=>g.modules.filter(m=>g.id!=="platform"||m.id==="M28")).filter(m=>m.screens.some(s=>!s.route.startsWith("/portal/")));
 assert.ok((rail.match(/<a /g)||[]).length<=8,"home plus at most seven primary areas");
 assert.doesNotMatch(rail,/<details|<summary|<button|Clinical notes and diagnoses|Nursing care|Observations and vitals/);
 for(const module of modules){
  const html=render({route:module.screens[0].route,statuses});
  assert.ok(html.includes(`href="${module.screens[0].route.replaceAll("&","&amp;")}"`),module.id+" remains reachable");
 }
 assert.doesNotMatch(rail,/data-status=|aria-disabled=|M\d{2}-S\d{2}<|Needs setup|Needs access/);
 assert.match(rail,/Clinical/);
});
test("denied, missing, disabled and unavailable statuses never create module links",()=>{
 for(const status of [undefined,"setup","role","off","unreachable","signin"]){const rail=sidebar(render({statuses:{M05:status}}));for(const id of ["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05"])assert.ok(!rail.includes('href="'+screenPath(id)+'"'));assert.doesNotMatch(rail,/Clinical notes and diagnoses/);}
 assert.match(sidebar(render({statuses:{M05:"check"}})),/Clinical/,"existing check status remains a server-gated navigation entry");
 const html=render({route:"/workforce/clinical-notes/clinical-workspace",statuses:{M05:"available",M06:"role"}});assert.match(sidebar(html),/Clinical/);assert.doesNotMatch(html,/Observations and vitals/);
});
test("only the current permitted module exposes all existing contextual task routes",()=>{
 const module=catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M05");
 const html=render({route:module.screens[1].route,statuses:{M05:"available",M06:"available"}});
 const tasks=html.match(/<nav class="taskNav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];assert.ok(tasks);
 for(const screen of module.screens)assert.ok(tasks.includes(`href="${screen.route}"`));
 assert.match(tasks,new RegExp(`<a(?=[^>]*href="${module.screens[1].route}")(?=[^>]*aria-current="page")`));
 assert.doesNotMatch(tasks,/Observations and vitals/);
 assert.doesNotMatch(render({route:module.screens[1].route,statuses:{M05:"role"}}),/class="taskNav"/);
});
test("French labels, platform scoping, route intent and security controls survive the presentation change",()=>{
 assert.match(render({language:"fr",statuses:{M05:"available"}}),/Espaces de travail/);
 const platform=sidebar(render({shell:"platform",statuses:{M28:"available",M05:"available"}}));assert.match(platform,/Platform/);assert.doesNotMatch(platform,/Clinical notes and diagnoses/);
 for(const contract of ["resolveScreenId(catalog,currentHref)","medicuria:navigation-intent","popstate","hashchange","csrfHeader()",'credentials:"same-origin"',"menuButton.current?.focus()","firstLink.current?.focus()"] )assert.ok(source.includes(contract),contract);
 assert.doesNotMatch(source,/STATUS_LABEL|data-status=|styles\.unavailable/);
});

test("all forty module icons match the authoritative UIUX register and exist in the pinned Lucide package",()=>{
 const specification=readFileSync(path.join(root,"docs/authority/MEDICURIA_UIUX_Master_v1.1.md"),"utf8");
 const {MODULE_ICONS}=appRequire(path.join(root,"apps/web/components/app-shell/module-icons.mjs"));
 const icons=appRequire("lucide-react");let count=0;
 for(const section of specification.split(/^### /m)){
  const id=section.match(/^(M\d{2})\b/)?.[1],icon=section.match(/Navigation icon: \*\*(\w+)\*\*/)?.[1];
  if(!id||!icon)continue;count++;assert.ok(icons[icon],icon+" is exported");assert.equal(MODULE_ICONS[id],icons[icon],id+" uses "+icon);
 }
 assert.equal(count,40);
});

test("related workspaces are on the right and preserve every allowed module destination",()=>{
 const modules=catalog.groups.find(group=>group.id==="clinical").modules;
 const statuses=Object.fromEntries(modules.map(module=>[module.id,"available"]));
 const html=render({route:"/workforce/clinical-notes/clinical-workspace",statuses});
 const right=html.match(/<nav class="areaNav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];assert.ok(right);
 for(const module of modules)assert.ok(right.includes('href="'+module.screens[0].route+'"'),module.id);
 assert.match(right,/Change workspace/);assert.doesNotMatch(sidebar(html),/class="areaNav"|Change workspace/);
});

test("an existing uniquely registered module hub retains its current work area without inventing a screen for ambiguous hubs",()=>{
 const html=render({route:screenPath("M40-S01"),statuses:{M40:"available",M05:"role"}});
 const rail=sidebar(html);assert.match(rail,/Platform/);assert.match(rail,/<a(?=[^>]*href="\/workforce\/reliability\/service-health-and-capacity")(?=[^>]*aria-current="page")/);assert.doesNotMatch(rail,/Clinical notes and diagnoses/);
 const ambiguous=render({route:"/workforce/clinical",statuses:{M04:"available",M05:"available"}});assert.doesNotMatch(ambiguous,/class="taskNav"/);
});

test("large task sets remain complete in a labelled right-side selector",()=>{
 const module=catalog.groups.flatMap(group=>group.modules).find(module=>module.id==="M17");
 const html=render({route:module.screens[0].route,statuses:{M17:"available"}});
 const tasks=html.match(/<nav class="taskNav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];assert.ok(tasks);assert.match(tasks,/<details><summary>/);
 for(const screen of module.screens)assert.ok(tasks.includes('href="'+screen.route+'"'),screen.id);
});

test("the former clinical directory opens the working app without removing registered screen routes",()=>{
 const index=readFileSync(path.join(root,"apps/web/app/workforce/clinical/page.tsx"),"utf8");assert.match(index,/redirect\("\/workforce"\)/);assert.doesNotMatch(index,/<CanonicalRouteDirectory/);
 assert.equal(catalog.shared.screens.length+catalog.groups.flatMap(group=>group.modules).flatMap(module=>module.screens).length,261);
});
test("main workarea and contextual navigation remain readable and responsive without decorative fills",()=>{
 // The controlling v2.2 design uses a 16px body and retains readable navigation and touch targets.
 assert.match(css,/\.shell\{font-size:16px/);assert.match(css,/\.sidebar a\{[^}]*font-size:\.875rem/);assert.match(css,/\.workArea summary\{[^}]*font-size:\.875rem/);assert.match(css,/\.taskNav a\{[^}]*font-size:16px/);
 assert.match(css,/\.taskNav a\{[^}]*min-height:48px/);
 assert.match(css,/@media\(max-width:1199px\)/);assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/\.sidebar svg\{[^}]*fill:none/);
 assert.doesNotMatch(css,/(?:box|text)-shadow:(?!none\b)|linear-gradient|radial-gradient|transform\s*:\s*scale|text-overflow\s*:\s*ellipsis/);
 assert.match(css,/box-shadow:none;transform:none;filter:none;transition:none/);
});

test("modified or already prevented link clicks never mutate the current workspace or emit task intent",()=>{
 const prior=globalThis.window;const eventWindow=new EventTarget();globalThis.window=eventWindow;
 const intents=[];eventWindow.addEventListener("medicuria:navigation-intent",event=>intents.push(event.detail));
 try{
  const observed={links:[],state:[]};render({route:"/workforce/clinical-notes/clinical-workspace",statuses:{M05:"available"},observed});
  const targets=observed.links.filter(link=>link.onClick);assert.ok(targets.length>1);
  const primary={button:0,defaultPrevented:false,ctrlKey:false,metaKey:false,shiftKey:false,altKey:false};
  for(const target of targets){for(const modification of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{button:2},{defaultPrevented:true}])target.onClick({...primary,...modification});}
  assert.deepEqual(observed.state,[]);assert.deepEqual(intents,[]);
  targets[0].onClick(primary);assert.deepEqual(intents,[targets[0].href]);assert.deepEqual(observed.state,[targets[0].href,false,false]);
 }finally{globalThis.window=prior;}
});
test("existing HR, analytics and billing task navigation is not duplicated by the generic shell",()=>{
 for(const id of ["M19","M24","M28"]){
  const module=catalog.groups.flatMap(group=>group.modules).find(module=>module.id===id);
  const html=render({shell:id==="M28"?"platform":"workforce",route:module.screens[0].route,statuses:{[id]:"available"}});
  assert.doesNotMatch(html,/class="taskNav"/);assert.ok(html.includes(module.en));assert.ok((sidebar(html).match(/<a /g)||[]).length<=2);
 }
 for(const [file,marker] of [["apps/web/components/hr/ui.tsx",'<nav aria-label={t("nav.label")}'],["apps/web/components/analytics/ui.tsx",'<nav aria-label={t("nav.label")}'],["apps/web/components/m19/BillingWorkbench.tsx",'role="tablist"']])assert.ok(readFileSync(path.join(root,file),"utf8").includes(marker));
 assert.match(css,/\.crumbs\{[^}]*font-size:16px/);
});

test("workarea entry prefers confirmed destinations and retains active task context",()=>{
 const cases=[{statuses:{M11:"check",M12:"check",M13:"available"},expected:"/workforce/pharmacy/dispensing-queue"},{statuses:{M05:"check",M10:"available"},expected:"/workforce/nursing/ward-nursing-worklist"},{statuses:{M11:"available",M13:"check"},expected:"/workforce/laboratory/laboratory-orders"}];
 for(const item of cases){const rail=sidebar(render(item));assert.ok(rail.includes('href="'+item.expected+'"'),item.expected);}
 const rail=sidebar(render({route:"/workforce/pharmacy/clinical-release-review",statuses:{M11:"available",M13:"check"}}));assert.match(rail,/<a(?=[^>]*href="\/workforce\/pharmacy\/clinical-release-review")(?=[^>]*aria-current="page")/);
});
test("the chooser retains every check destination after confirmed and active workspaces",()=>{
 const html=render({route:"/workforce/pharmacy/clinical-release-review",statuses:{M11:"available",M12:"check",M13:"check"}});const menu=html.match(/<nav class="areaNav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];assert.ok(menu);
 for(const id of ["M11","M12","M13"])assert.ok(menu.includes('href="'+screenPath(id+(id==="M13"?"-S03":"-S01"))+'"'));
 assert.ok(menu.indexOf('href="/workforce/pharmacy/clinical-release-review"')<menu.indexOf('href="/workforce/laboratory/laboratory-orders"'));assert.ok(menu.indexOf('href="/workforce/laboratory/laboratory-orders"')<menu.indexOf('href="/workforce/radiology/imaging-requests"'));
});

test("the full identity and bed task menus supersede their local subset in either language",()=>{
 const cases=[
  {id:"M01",file:"registry/RegistryWorkbench.tsx"},
  {id:"M04",file:"beds/BedBoard.tsx"}
 ];
 for(const {id,file} of cases){
  const module=catalog.groups.flatMap(group=>group.modules).find(entry=>entry.id===id);
  const component=readFileSync(path.join(root,"apps/web/components",file),"utf8");
  assert.match(component,/<nav[^>]*data-workspace-peer-navigation/);
  for(const language of ["en","fr"]){
   const html=render({language,route:screenPath(id+"-S04"),statuses:{[id]:"available"}});
   const tasks=html.match(/<nav class="taskNav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
   assert.ok(tasks, id+" "+language);
   for(const screen of module.screens) assert.ok(tasks.includes('href="'+screen.route+'"'));
  }
 }
 assert.ok(css.includes(".content:has(>.taskNav) :global(nav[data-workspace-peer-navigation]){display:none}"));
});
