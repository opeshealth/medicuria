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
  if(name.includes("lang-sync"))return {useShellLangSync(){},setShellLang(){}};
  if(name.includes("clinical-bff"))return {csrfHeader(){return {};}};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  return from(name);
 },module,module.exports);
 return renderToStaticMarkup(React.createElement(module.exports.AppShell,{shell,state:{signedIn:true,identityReady:true,user:"Synthetic reviewer",facility:"Synthetic facility",statuses}},React.createElement("h1",null,"Existing workspace")));
}
function sidebar(html){return html.match(/<aside[^>]*>([\s\S]*?)<\/aside>/)?.[1]||"";}
test("workspace navigation contains permitted module entry points instead of the screen directory",()=>{
 const statuses=Object.fromEntries(catalog.groups.flatMap(g=>g.modules).map(m=>[m.id,"available"]));
 const rail=sidebar(render({statuses}));
 const modules=catalog.groups.flatMap(g=>g.modules.filter(m=>g.id!=="platform"||m.id==="M28")).filter(m=>m.screens.some(s=>!s.route.startsWith("/portal/")));
 assert.equal((rail.match(/<a /g)||[]).length,modules.length+1);
 for(const module of modules){const screens=module.screens.filter(s=>!s.route.startsWith("/portal/"));assert.ok(rail.includes(`href="${screens[0].route.replaceAll("&","&amp;")}"`));for(const screen of screens.slice(1))assert.ok(!rail.includes(`href="${screen.route.replaceAll("&","&amp;")}"`));}
 assert.doesNotMatch(rail,/data-status=|aria-disabled=|M\d{2}-S\d{2}<|Needs setup|Needs access/);
 assert.ok((rail.match(/<details /g)||[]).length<=7);
});
test("denied, missing, disabled and unavailable statuses never create module links",()=>{
 for(const status of [undefined,"setup","role","off","unreachable","signin"]){const rail=sidebar(render({statuses:{M05:status}}));assert.doesNotMatch(rail,/href="\/workforce\/clinical\/M05-/);assert.doesNotMatch(rail,/Clinical notes and diagnoses/);}
 assert.match(sidebar(render({statuses:{M05:"check"}})),/Clinical notes and diagnoses/,"existing check status remains a server-gated navigation entry");
 const rail=sidebar(render({statuses:{M05:"available",M06:"role"}}));assert.match(rail,/Clinical notes and diagnoses/);assert.doesNotMatch(rail,/Observations and vitals/);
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
 const platform=sidebar(render({shell:"platform",statuses:{M28:"available",M05:"available"}}));assert.match(platform,/Operations and analytics/);assert.doesNotMatch(platform,/Clinical notes and diagnoses/);
 for(const contract of ["resolveScreenId(catalog,currentHref)","synqoria:navigation-intent","popstate","hashchange","csrfHeader()",'credentials:"same-origin"',"menuButton.current?.focus()","firstLink.current?.focus()"] )assert.ok(source.includes(contract),contract);
 assert.doesNotMatch(source,/STATUS_LABEL|data-status=|styles\.unavailable/);
});
test("main workarea and contextual navigation remain readable and responsive without decorative fills",()=>{
 assert.match(css,/\.shell\{font-size:20px/);assert.match(css,/\.sidebar a\{[^}]*font-size:20px/);assert.match(css,/\.workArea summary\{[^}]*font-size:20px/);assert.match(css,/\.taskNav a\{[^}]*font-size:20px/);
 assert.match(css,/@media\(max-width:1199px\)/);assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/\.sidebar svg\{[^}]*fill:none/);
 assert.doesNotMatch(css,/box-shadow|text-shadow|linear-gradient|radial-gradient|transform\s*:\s*scale|text-overflow\s*:\s*ellipsis/);
});

test("modified or already prevented link clicks never mutate the current workspace or emit task intent",()=>{
 const prior=globalThis.window;const eventWindow=new EventTarget();globalThis.window=eventWindow;
 const intents=[];eventWindow.addEventListener("synqoria:navigation-intent",event=>intents.push(event.detail));
 try{
  const observed={links:[],state:[]};render({route:"/workforce/clinical/M05-S01",statuses:{M05:"available"},observed});
  const targets=observed.links.filter(link=>link.onClick);assert.ok(targets.length>1);
  const primary={button:0,defaultPrevented:false,ctrlKey:false,metaKey:false,shiftKey:false,altKey:false};
  for(const target of targets){for(const modification of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{button:2},{defaultPrevented:true}])target.onClick({...primary,...modification});}
  assert.deepEqual(observed.state,[]);assert.deepEqual(intents,[]);
  targets[0].onClick(primary);assert.deepEqual(intents,[targets[0].href]);assert.deepEqual(observed.state,[targets[0].href,false]);
 }finally{globalThis.window=prior;}
});
test("existing HR, analytics and billing task navigation is not duplicated by the generic shell",()=>{
 for(const id of ["M19","M24","M28"]){
  const module=catalog.groups.flatMap(group=>group.modules).find(module=>module.id===id);
  const html=render({shell:id==="M28"?"platform":"workforce",route:module.screens[0].route,statuses:{[id]:"available"}});
  assert.doesNotMatch(html,/class="taskNav"/);assert.ok(sidebar(html).includes(module.en));
 }
 for(const [file,marker] of [["apps/web/components/hr/ui.tsx",'<nav aria-label={t("nav.label")}'],["apps/web/components/analytics/ui.tsx",'<nav aria-label={t("nav.label")}'],["apps/web/components/m19/BillingWorkbench.tsx",'role="tablist"']])assert.ok(readFileSync(path.join(root,file),"utf8").includes(marker));
 assert.match(css,/\.crumbs\{[^}]*font-size:20px/);
});
