/**
 * The menu of every job: home is the person's own, the open page does not change it, a refused module is not linked, and nothing is shown
 * twice.
 * Needs the installed npm packages; no database, browser or running service.
 */
import {screenPath,homePath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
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
const localCache=new Map();
const localFile=(from,n)=>[".tsx",".ts","/index.ts","/index.tsx"].map(x=>path.resolve(path.dirname(from),n)+x).find(x=>existsSync(x));
/** A shell sibling component, transpiled like AppShell; CSS modules become class-name proxies and React comes from apps/web. */
function localTsx(file){
 if(localCache.has(file))return localCache.get(file).exports;
 const mod={exports:{}};localCache.set(file,mod);const req=createRequire(file);
 const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",js)(n=>n.endsWith(".css")?{__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})}:n==="react"||n.startsWith("react/")?appRequire(n):n.includes("clinical-bff")?{csrfHeader(){return {};},uuid:/^[0-9a-f-]{36}$/i}:n.includes("lang-sync")?{useShellLanguage:()=>["en",()=>{}],useShellLangSync(){},setShellLang(){}}:n==="next/link"?{__esModule:true,default:({children,...p})=>appRequire("react").createElement("a",p,children)}:n==="next/navigation"?{usePathname:()=>"/workforce",useRouter:()=>({push(){},refresh(){}})}:n.startsWith(".")&&localFile(file,n)?localTsx(localFile(file,n)):req(n),mod,mod.exports);
 return mod.exports;
}
// The shell is transpiled once for all renders of this file.
let shellJs=null;
function render({route="/workforce",language="en",statuses={},shell="workforce",observed,extra={}}={}){
 const file=path.join(root,"apps/web/components/app-shell/AppShell.tsx");
 const from=createRequire(file),module={exports:{}};
 const compiled=shellJs??=ts.transpileModule(source,{fileName:file,reportDiagnostics:true,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 assert.deepEqual((compiled.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
 const Link=React.forwardRef(function Link({href,children,...props},ref){observed?.links.push({href,onClick:props.onClick});return React.createElement("a",{...props,href,ref},children);});
 new Function("require","module","exports",compiled.outputText)(name=>{
  if(name.endsWith("forget-on-new-person"))return {newPerson(){},samePersonReset(){return false;},useForgetOnNewPerson(){}};
  if(name==="react")return {...React,useState:initial=>{const [value,set]=React.useState(initial==="en"?language:initial);return [value,next=>{observed?.state.push(next);set(next);}];}};
  if(name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:Link};
  if(name==="next/navigation")return {usePathname:()=>route.split(/[?#]/)[0],useSearchParams:()=>new URLSearchParams(route.split("#")[0].split("?")[1]??""),useRouter:()=>({refresh(){}})};
  if(name.includes("facility-profile"))return {useFacilityProfile:()=>({values:{hospitalName:"Synthetic facility"}})};
  if(name.includes("lang-sync"))return {useShellLanguage:()=>[language,next=>observed?.state.push(next)],useShellLangSync(){},setShellLang(){}};
  if(name.includes("clinical-bff"))return {csrfHeader(){return {};}};
  if(name.endsWith("/viewer-access"))return localTsx(path.join(root,"apps/web/lib/app-shell/viewer-access.ts"));
  if(name.endsWith("/service-names"))return localTsx(path.join(root,"apps/web/lib/service-names.ts"));
  if(name.endsWith("/hospital-name"))return {useHospitalName:()=>"Synthetic facility"};
  if(name==="../brand/Brand"){
   const brandFile=path.join(root,"apps/web/components/brand/Brand.tsx"),brand={exports:{}};
   const js=ts.transpileModule(readFileSync(brandFile,"utf8"),{fileName:brandFile,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
   new Function("require","module","exports",js)(createRequire(brandFile),brand,brand.exports);return brand.exports;
  }
  if(name==="./ShellControls"){
   const controlsFile=path.join(root,"apps/web/components/app-shell/ShellControls.tsx"),controls={exports:{}},controlsRequire=createRequire(controlsFile);
   const js=ts.transpileModule(readFileSync(controlsFile,"utf8"),{fileName:controlsFile,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
   new Function("require","module","exports",js)(n=>n.endsWith(".css")?{__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})}:controlsRequire(n),controls,controls.exports);return controls.exports;
  }
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  // Sibling shell components (search dialog, shortcuts, bell) are TypeScript too: transpiled the same way, with the same stubs.
  if(name.startsWith("./")&&existsSync(path.join(root,"apps/web/components/app-shell",name+".tsx")))return localTsx(path.join(root,"apps/web/components/app-shell",name+".tsx"));
  return from(name);
 },module,module.exports);
 return renderToStaticMarkup(React.createElement(module.exports.AppShell,{shell,state:{signedIn:true,identityReady:true,user:"Synthetic reviewer",facility:"Synthetic facility",statuses,...extra}},React.createElement("h1",null,"Existing workspace")));
}
function sidebar(html){return html.match(/<aside[^>]*>([\s\S]*?)<\/aside>/)?.[1]||"";}
// Updated 2026-12-22 (owner: one shell, the old one removed): Home belongs to the person, never to the page that is open. A confirmed profile has its
// own home on every page and in both spaces; an account without a job opens the general home.
test("Home is the person's own home, the same on every page",()=>{
 for(const id of ["M05","M09","M11","M13"]){
  const route=screenPath(id+"-S01");
  assert.ok(sidebar(render({route,statuses:{[id]:"check"}})).includes('href="/workforce"'),id);
  const own=sidebar(render({route,statuses:{[id]:"check"},extra:{roleProfile:"R59"}}));
  assert.ok(own.includes('href="'+homePath("M37")+'#app-content"'),id+": the communications officer's home");
  assert.ok(!own.includes("?area="));
 }
 const platform=sidebar(render({route:"/workforce/reliability/service-health-and-capacity",shell:"platform",statuses:{M40:"available"},extra:{roleProfile:"R59"}}));
 assert.ok(platform.includes('href="'+homePath("M37")+'#app-content"'));
});
// Added 2026-12-22: the same person has the same menu and bar on every page, in both spaces.
test("the page that is open never changes the menu or the bar",()=>{
 const frame=(html)=>[html.match(/<div class="shell"[^>]*>/)[0],html.match(/<header[\s\S]*?<\/header>/)[0],sidebar(html)].join("").replace(/ aria-current="page"/g,"");
 const statuses=allAvailable();
 for(const extra of [{roleProfile:"JOB-DOCTOR"},{roleProfile:"JOB-NURSE"},{roleProfile:"R15"},{roleProfile:"JOB-PHARMACIST"},{roleProfile:"R59"},{user:"Hospital administrator"},{user:"Synthetic reviewer"}]){
  const first=frame(render({route:"/workforce",statuses,extra}));
  for(const id of ["M01-S03","M05-S01","M13-S01"])assert.equal(frame(render({route:screenPath(id),statuses,extra})),first,JSON.stringify(extra)+" "+id);
  assert.equal(frame(render({route:"/platform",shell:"platform",statuses,extra})).replace(/<nav class="spaces"[\s\S]*?<\/nav>/,""),first.replace(/<nav class="spaces"[\s\S]*?<\/nav>/,""),JSON.stringify(extra)+" platform");
 }
});
// Added 2026-12-22: every job account and every designed profile of the staff has a drawn menu; the old general menu is gone from the code.
test("every job has a drawn menu and nothing of the old shell is left",()=>{
 for(const card of JSON.parse(readFileSync(path.join(root,"apps/web/lib/job-cards.json"),"utf8")))assert.ok(resolveDrawn(card.menu),card.menu+" has a drawn menu");
 for(const profile of ["R12","R13","R14","R16","R50","R59","R61"]){
  assert.ok(resolveDrawn(profile),profile);
  // Every page of the role's list is on its drawn menu.
  const items=resolveDrawn(profile).sections.flatMap(x=>x.items),ids=new Set(items.flatMap(i=>i.ids??[])),hrefs=new Set(items.map(i=>i.href));
  for(const group of nav.roles[profile].groups){for(const id of group.ids)if(id!=="G-S04")assert.ok(ids.has(id),profile+": "+id);for(const link of group.links??[])assert.ok(hrefs.has(link.href),profile+": "+link.href);}
 }
 // Staff records need a right the gate does not hold: its menu has the roster only, never a line that opens a refusal (26 December 2026).
 for(const profile of ["R50","JOB-GATEATTENDANT"]){const ids=resolveDrawn(profile).sections.flatMap(x=>x.items).flatMap(i=>i.ids??[]);assert.ok(ids.includes("M24-S03"),profile);assert.ok(!ids.includes("M24-S01"),profile);}
 assert.doesNotMatch(source,/workspaceTabs|allAreasToggle|railToggle|wordmark|crumbs|roleHint|ROLE_HINT_COOKIE/);
 assert.doesNotMatch(css,/workspaceTabs|allAreasToggle|railToggle|wordmark|crumbs|rail-expanded|backdrop-filter/);
});
test("the sidebar contains primary work areas while existing module choices remain in the right workspace",()=>{
 const statuses=Object.fromEntries(catalog.groups.flatMap(g=>g.modules).map(m=>[m.id,"available"]));
 // Updated 2026-12-13: jobs with a drawing get exactly the drawn sidebar (tested below); this pins a designed menu without one.
 // Updated 2026-12-18: the appointment officer now has a drawing (21-records-corrections), so the communications officer stands in.
 const rail=sidebar(render({statuses,extra:{roleProfile:"R59"}}));
 const modules=catalog.groups.flatMap(g=>g.modules.filter(m=>g.id!=="platform"||m.id==="M28")).filter(m=>m.screens.some(s=>!s.route.startsWith("/portal/")));
 assert.ok((rail.match(/<a /g)||[]).length<=8,"home and at most seven rows");
 // The menu is the signed-in profile's and has no buttons (2026-12-22); it never lists every module as a <details> tree or catalogue labels.
 assert.match(rail,/data-role-menu="R\d{2}[A-Z]?"/);
 assert.doesNotMatch(rail,/<button/);
 assert.doesNotMatch(rail,/<details|<summary|Clinical notes and diagnoses|Nursing care|Observations and vitals/);
 for(const module of modules){
  // 2026-12-08: the rail is the profile menu, so a module is reachable from the menu of someone who holds it (only that
  // module available), on its staff page (M18's first page is the patient portal, which has its own shell).
  const screen=module.screens.find(s=>!s.route.startsWith("/portal/"));
  const page=render({route:screen.route,statuses:{[module.id]:"available"}}),own=sidebar(page);
  // A drawn sidebar lists only what the owner drew (e.g. no allergies on the nurse's); its other work areas open from All my pages in the account menu.
  // Reception (owner order 13 December 2026, total replacement): its drawing replaces every old page and it has no All my pages.
  const drawnRole=own.match(/data-role-menu="([^"]+)" data-drawn-menu/)?.[1];
  if(drawnRole&&nav.drawn[drawnRole==="JOB-RECEPTIONIST"?"R08":drawnRole]?.allAreas===false){assert.doesNotMatch(page,/data-shell-all-areas/,module.id);continue;}
  // 2026-12-13 (owner: total replacement for the nurse): the nurse's drawn menu has no All my pages; an undrawn area is not reachable for her.
  if(/data-drawn-menu/.test(own)&&/>(Triage queue|Medication round|My workday)</.test(own)){continue;}
  if(/data-drawn-menu/.test(own)&&!module.screens.some(s=>own.includes(`href="${s.route.replaceAll("&","&amp;")}"`))){assert.match(page.match(/<header[\s\S]*?<\/header>/)[0],/data-shell-all-areas/,module.id+" remains reachable from All my pages");continue;}
  assert.ok(module.screens.some(s=>own.includes(`href="${s.route.replaceAll("&","&amp;")}"`)),module.id+" remains reachable");
 }
 assert.doesNotMatch(rail,/data-status=|aria-disabled=|M\d{2}-S\d{2}<|Needs setup|Needs access/);
});
test("denied, missing, disabled and unavailable statuses never create module links",()=>{
 for(const status of [undefined,"setup","role","off","unreachable","signin"]){const rail=sidebar(render({statuses:{M05:status}}));for(const id of ["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05"])assert.ok(!rail.includes('href="'+screenPath(id)+'"'));assert.doesNotMatch(rail,/Clinical notes and diagnoses/);}
 assert.match(sidebar(render({statuses:{M05:"check"}})),/Clinical/,"existing check status remains a server-gated navigation entry");
 // PR #545: the sidebar is one level deep; an available module is a sidebar entry and its pages are tabs above the content.
 const html=render({route:"/workforce/clinical-notes/clinical-workspace",statuses:{M05:"available",M06:"role"}});assert.ok(sidebar(html).includes('href="'+screenPath("M05-S01")+'"'));assert.doesNotMatch(html,/Observations and vitals/);
});
// 2026-12-05: the frame no longer repeats the sidebar. The "Tasks in this work area" strip and the
// "Change workspace" chooser were removed; the sidebar WORKSPACE section is the only navigation.
test("the page frame does not repeat sidebar navigation with a task strip or workspace chooser",()=>{
 const module=catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M05");
 for(const language of ["en","fr"]){
  const html=render({language,route:module.screens[1].route,statuses:{M05:"available",M06:"available"}});
  assert.doesNotMatch(html,/class="taskNav"|class="areaNav"[^>]*aria-label="(?:Workspaces|Espaces) in|Tasks in this work area|Tâches de cet espace|Change workspace|Changer d’espace/);
  assert.match(html,/id="app-content"/);
 }
});
test("French labels, platform scoping, route intent and security controls survive the presentation change",()=>{
 assert.match(render({language:"fr",statuses:{M05:"available"}}),/Menu principal/);
 const platform=sidebar(render({shell:"platform",statuses:{M28:"available",M05:"available",M39:"available"}}));assert.match(platform,/data-role-menu="own"/);assert.ok(platform.includes('href="'+screenPath("M39-S01")+'"'));assert.ok(platform.includes('href="'+screenPath("M05-S01")+'"'),"the same menu as on the staff pages");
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

test("no workspace chooser is rendered beside the content (sidebar is the navigation)",()=>{
 const modules=catalog.groups.find(group=>group.id==="clinical").modules;
 const html=render({route:"/workforce/clinical-notes/clinical-workspace",statuses:Object.fromEntries(modules.map(module=>[module.id,"available"]))});
 assert.doesNotMatch(html,/Change workspace/);
});

test("an existing uniquely registered module hub retains its current work area without inventing a screen for ambiguous hubs",()=>{
 const html=render({route:screenPath("M40-S01"),statuses:{M40:"available",M05:"role"}});
 const rail=sidebar(html);assert.match(rail,/data-role-menu="own"/);assert.match(rail,/<a(?=[^>]*href="\/workforce\/reliability\/service-health-and-capacity")(?=[^>]*aria-current="page")/);assert.doesNotMatch(rail,/Clinical notes and diagnoses/);
 const ambiguous=render({route:"/workforce/clinical",statuses:{M04:"available",M05:"available"}});assert.doesNotMatch(ambiguous,/class="taskNav"/);
});

test("large task sets no longer render a duplicate task selector in the frame",()=>{
 const module=catalog.groups.flatMap(group=>group.modules).find(module=>module.id==="M17");
 assert.doesNotMatch(render({route:module.screens[0].route,statuses:{M17:"available"}}),/class="taskNav"/);
});

test("the former clinical directory opens the working app without removing registered screen routes",()=>{
 const index=readFileSync(path.join(root,"apps/web/app/workforce/clinical/page.tsx"),"utf8");assert.match(index,/redirect\("\/workforce"\)/);assert.doesNotMatch(index,/<CanonicalRouteDirectory/);
 // 261 canonical screens plus the later registered ones (M19-S08, M20-S07 and the ward round M04-S08 and others the registers added): 273.
 assert.equal(catalog.shared.screens.length+catalog.groups.flatMap(group=>group.modules).flatMap(module=>module.screens).length,273);
});
test("main workarea and contextual navigation remain readable and responsive without decorative fills",()=>{
 // The controlling v2.2 design uses a 16px body and retains readable navigation and touch targets.
 // 2026-12-08: sizes come from the shared tokens in app/globals.css (body 1rem = 16px, helper .875rem = 14px/20px, control 44px).
 const globals=readFileSync(path.join(root,"apps/web/app/globals.css"),"utf8");
 assert.match(globals,/--type-body:1rem;--lh-body:1\.5rem/);assert.match(globals,/--type-helper:\.875rem;--lh-helper:1\.25rem/);assert.match(globals,/--control-height:44px/);
 assert.match(css,/\.shell\{[^}]*font-size:var\(--type-body\)/);assert.match(css,/\.sidebar a\{[^}]*height:36px[^}]*font-size:15\.5px;font-weight:500;line-height:19px/);
 assert.match(css,/@media\(min-width:1024px\)/);assert.match(css,/@media\(max-width:1023px\)/);assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/\.sidebar svg\{[^}]*fill:none/);
 // Flat: no shadows, gradients, scaling or clipped labels anywhere in the shell.
 assert.doesNotMatch(css,/(?:box|text)-shadow:(?!none\b)|linear-gradient|radial-gradient|transform\s*:\s*scale|text-overflow\s*:\s*ellipsis/);
});

test("modified or already prevented link clicks never mutate the current workspace or emit task intent",()=>{
 const prior=globalThis.window;const eventWindow=Object.assign(new EventTarget(),{location:new URL("https://hospital.test/workforce/clinical-notes/clinical-workspace")});globalThis.window=eventWindow;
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
  const html=render({shell:id==="M28"?"platform":"workforce",route:module.screens[0].route,statuses:{[id]:"available"},extra:{roleProfile:{M19:"R26",M24:"R31",M28:"R38S"}[id]}});
  // 2026-12-08: the rail is the profile menu (home, at most seven entries, the open entry's own tasks); no frame task strip.
  assert.doesNotMatch(html,/class="taskNav"/);assert.match(sidebar(html),/data-role-menu=/);assert.doesNotMatch(html,/data-workspace-tabs/);
 }
 for(const [file,marker] of [["apps/web/components/hr/ui.tsx",'<h1 id="hr-heading">{screenLabel(screen,lang)}</h1>'],["apps/web/components/analytics/ui.tsx",'<h1>{screenLabel(SCREEN[active],lang)}</h1>'],["apps/web/components/billing-and-cashier/BillingWorkbench.tsx",'const Page=PAGE[tab];']])assert.ok(readFileSync(path.join(root,file),"utf8").includes(marker));
 // Billing has no strip of its own: the drawn menu opens its pages (page actions never duplicate the sidebar).
 assert.doesNotMatch(readFileSync(path.join(root,"apps/web/components/billing-and-cashier/BillingWorkbench.tsx"),"utf8"),/role="tablist"/);
});

test("workarea entry prefers confirmed destinations and retains active task context",()=>{
 const cases=[{statuses:{M11:"check",M12:"check",M13:"available"},expected:"/workforce/pharmacy/dispensing-queue"},{statuses:{M05:"check",M10:"available"},expected:screenPath("M10-S01")},{statuses:{M11:"available",M13:"check"},expected:"/workforce/laboratory/laboratory-orders"}];
 for(const item of cases){const rail=sidebar(render(item));assert.ok(rail.includes('href="'+item.expected.replaceAll("&","&amp;")+'"'),item.expected);}
 // The menu follows the profile: for the pharmacist (pharmacy available) the open pharmacy page is the current entry.
 const rail=sidebar(render({route:"/workforce/pharmacy/clinical-release-review",statuses:{M13:"available"}}));assert.match(rail,/<a(?=[^>]*href="\/workforce\/pharmacy\/clinical-release-review")(?=[^>]*aria-current="page")/);
});

test("identity and bed workbenches keep their own task menus now that the frame strip is gone",()=>{
 for(const file of ["registry/RegistryWorkbench.tsx","beds/BedBoard.tsx"]){
  assert.match(readFileSync(path.join(root,"apps/web/components",file),"utf8"),/<nav[^>]*data-workspace-peer-navigation/);
 }
 for(const id of ["M01","M04"])assert.doesNotMatch(render({route:screenPath(id+"-S04"),statuses:{[id]:"available"}}),/class="taskNav"/)
});

// Owner 2026-12-12: personal settings and accessibility appear under the user profile. Rendered shell, English and French.
// Updated 2026-12-22: the account menu alone holds My profile, Preferences and Help; the breadcrumb and the row of page links are gone with the old shell.
test("My profile, Preferences and Help are in the account menu, with no row of links over the page",()=>{
 for(const [language,profile,prefs,help] of [["en","My profile","Preferences","Help"],["fr","Mon profil","Préférences","Aide"]]){
  for(const route of [screenPath("G-S06"),screenPath("G-S11"),"/workforce/my-profile"]){
   const html=render({language,route,statuses:{M05:"available"},extra:{roleProfile:"R59"}});
   const menu=html.match(/<div class="profileMenu">[\s\S]*?<\/details>/)?.[0]??"";
   for(const [label,href] of [[profile,"/workforce/my-profile"],[prefs,screenPath("G-S06")],[help,screenPath("G-S11")]])assert.match(menu,new RegExp('<a[^>]*href="'+href+'"[^>]*>[\\s\\S]*?</svg>'+label+'</a>'),route+" "+language+": "+label);
   assert.doesNotMatch(html,/data-workspace-tabs|Breadcrumb|Fil d’Ariane/);
   const rail=sidebar(html);
   assert.ok(!rail.includes('href="'+screenPath("G-S06")+'"'),route+": no sidebar link to Preferences");
   assert.equal(rail.split('href="'+screenPath("G-S11")+'"').length-1,1,route+": Help once on the sidebar");
  }
 }
});

test("the clinical workspace opens clean: no row of sibling screen links above the patient's page, and the sidebar still holds them",()=>{
 for(const language of ["en","fr"]){
  const route=screenPath("M05-S01");
  const html=render({language,route,statuses:{M04:"available",M05:"available",M06:"available",M07:"available"}});
  assert.ok(!/data-workspace-tabs/.test(html),language+": no screen-link row on "+route);
  const other=render({language,route:screenPath("M05-S02"),statuses:{M04:"available",M05:"available",M06:"available",M07:"available"},extra:{roleProfile:"R59"}});
  assert.doesNotMatch(other,/data-workspace-tabs/,language+": nor on any other screen");
 }
});

// 2026-12-13: the staff shell of the doctor and nurse drawings. Section labels over the menu groups, the lock-screen button,
// the person's name over the job title, Help at the foot. Sections are labels only: every group of the menu is still listed.
const nav=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/role-nav.json"),"utf8"));
const jobNav=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/job-nav.json"),"utf8"));
// Lines added on 24 December 2026 because a job had a step to do and no way to it: the right each one needs, and the menus that have it.
const RIGHT_LINES={"M25.request":["Transport requests",["R01","R02","R03","R04","R05","R06","R07","R08","R20","R57"]],"M03.emergency":["Emergency",["R01","R02","R06","R07","R20","R40"]],
 "M06.limits":["Alert limits",["R40"]],"M18.read":["Patient portal",["R37"]],"M23.report":["Report a fault",["R06","R07","R57"]]};
const allAvailable=()=>Object.fromEntries([...catalog.groups.flatMap(g=>g.modules).map(m=>[m.id,"available"]),["programmes","available"],
 // Finer rights a drawn line can name as its area (module-status.mjs).
 ...["M34.exports","M34.holds","pharmacy.adminRequests","gov.confirmEntry","M10.maternity","M22.request",...Object.keys(RIGHT_LINES)].map(id=>[id,"available"])]);
const sectionLabels=rail=>[...rail.matchAll(/<div data-menu-section="[^"]*"[^>]*><p class="sideLabel">([^<]*)<\/p>/g)].map(m=>m[1]);
const menuLabels=rail=>[...(rail.match(/<div data-role-menu[\s\S]*$/)?.[0]??"").matchAll(/<li><a[^>]*><svg[\s\S]*?<\/svg><span(?: data-text="[^"]*")?>([^<]*)/g)].map(m=>m[1].replaceAll("&#x27;","'").replaceAll("&amp;","&"));
// Updated 2026-12-13 (owner: sidebars "exactly as drawn"): a job with a drawing shows only the drawn sections, items and order (role-nav.json "drawn");
// a job menu uses the drawing of the designed menu it behaves as. Undrawn pages stay reachable through All my pages (account menu) and search.
const drawnItems=rail=>[...(rail.match(/<div data-role-menu[\s\S]*$/)?.[0]??"").matchAll(/<li[^>]*><a[^>]*><svg[\s\S]*?<\/svg><span(?: data-text="[^"]*")?>([^<]*)/g)].map(m=>m[1].replaceAll("&#x27;","'").replaceAll("&quot;","\"").replaceAll("&amp;","&"));
test("doctor, nurse, reception, laboratory, pharmacy, cashier, billing and finance sidebars are exactly as drawn, in English and French",()=>{
 for(const [profile,drawing] of [["R01","R01"],["JOB-DOCTOR","R01"],["JOB-DOCTOR-2","R01"],["R06","R06"],["JOB-NURSE","R06"],["R08","R08"],["JOB-RECEPTIONIST","R08"],["R15","R15"],["JOB-LABORATORYSCIENTIST","R15"],["R11","R11"],["JOB-PHARMACIST","JOB-PHARMACIST"],
  ["R25","R25"],["JOB-CASHIER","R25"],["R26","R26"],["JOB-BILLINGANDINSURANCEOFFICER","JOB-BILLINGANDINSURANCEOFFICER"],["JOB-FINANCEMANAGER","JOB-FINANCEMANAGER"]]){
  const plan=nav.drawn[drawing];
  for(const language of ["en","fr"]){
   const rail=sidebar(render({language,statuses:allAvailable(),extra:{roleProfile:profile}}));
   assert.match(rail,new RegExp('data-role-menu="'+profile+'" data-drawn-menu'));
   assert.deepEqual(sectionLabels(rail),plan.sections.filter(s=>s.en).map(s=>s[language]),profile+" "+language+": drawn section titles");
   assert.deepEqual(drawnItems(rail),[...plan.sections.flatMap(s=>s.items.filter(i=>!i.setting?.showWhen).map(i=>i[language])),...(plan.after??[]).map(i=>i[language])],profile+" "+language+": drawn items in the drawn order, then those drawn below Help");
   assert.ok(rail.includes("<span>"+plan.home[language]+"</span>"),profile+" "+language+": drawn home label");
   assert.equal(/data-shell-help/.test(rail),plan.help,profile+": Help at the foot only where drawn");
   assert.doesNotMatch(rail,/<button(?![^>]*>[\s\S]*data-phone-tools)[^>]*data-shell-all-areas/,"All my pages is in the account menu, not on the sidebar");
  }
 }
 // The owner's nurse drawing, word for word: Reports in My department, Help, then Stock requests below Help.
 const nurseRail=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R06"}}));
 assert.deepEqual(drawnItems(nurseRail),["Triage queue","Vital signs","Doctor's orders","Samples","Inpatients","Medication round","Ward round","Antenatal care","Labour ward","Births and newborns","Newborn records","Patients","Clinical documents","Emergency","Transport requests","My workday","Tasks","Handover","Incidents","Team & roster","Reports","Report a fault","Stock requests"]);
 assert.ok(nurseRail.indexOf("data-shell-help")<nurseRail.indexOf("data-drawn-after"),"Stock requests is drawn below Help");
 assert.match(nurseRail,/href="\/workforce\/patients\/patient-search"/,"drawn Patients opens patient search");
 // The owner's doctor drawing, word for word.
 const doctorRail=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R01"}}));
 assert.deepEqual(sectionLabels(doctorRail),["OPD · Outpatients","IPD · Inpatients","All patients","My department"]);
 assert.deepEqual(drawnItems(doctorRail),["Patient queue","Consultations","Appointments","Follow-ups","Inpatients","Ward & beds","Results inbox","Patients","Orders & prescriptions","Referrals","Clinical documents","Emergency","Transport requests","Health programmes","My workday","Tasks","Team & roster","Reports","Handover","Incidents","Stock requests"]);
 // The owner's cashier, billing officer and finance manager drawing (1-cashier-billing-finance.html), word for word; Help sits in the drawn list
 // and Stock requests is drawn below it.
 assert.deepEqual(drawnItems(sidebar(render({statuses:allAvailable(),extra:{roleProfile:"JOB-CASHIER"}}))),["Cashier desk","Receipts & refunds","My shift","Check a document","Price list","Reports","Help","Stock requests"]);
 const financeRail=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"JOB-FINANCEMANAGER"}}));
 assert.deepEqual(sectionLabels(financeRail),["Finance","Insurance","Books"]);
 assert.deepEqual(drawnItems(financeRail),["Approvals","Cover & permission","My shift","Receipts & refunds","Price list","Invoices","Claims","Insurers & rules","Ledger","Expenses","Bank reconciliation","Reports","Former system records","Billing setup","Help","Stock requests","Approval queue","Recall and quarantine"]);
 // The finance manager holds no right to ask the stores for goods: the line is not offered, because its page would refuse (27 December 2026).
 const {"M22.request":asks,...noRequests}=allAvailable();
 assert.ok(!drawnItems(sidebar(render({statuses:noRequests,extra:{roleProfile:"JOB-FINANCEMANAGER"}}))).includes("Stock requests")&&asks==="available");
 // Without insurance switched on, its drawn items are not shown (a menu grants nothing).
 const noInsurance=drawnItems(sidebar(render({statuses:{M19:"available"},extra:{roleProfile:"JOB-BILLINGANDINSURANCEOFFICER"}})));
 assert.ok(noInsurance.includes("Charges")&&!noInsurance.includes("Claims"),noInsurance.join());
 // Owner decision, 16 Dec 2026: the billing officer has no claims work even when insurance is on; the insurance officer has it.
 const billingRail=drawnItems(sidebar(render({statuses:allAvailable(),extra:{roleProfile:"JOB-BILLINGANDINSURANCEOFFICER"}})));
 // Billing setup is not in the officer's drawing: the job proposes prices and set-up (m19:config) and had no other way to the page (22 December 2026).
 assert.deepEqual(billingRail,["Patient accounts","Charges","Invoices","Price list","Reports","Billing setup","Help","Stock requests"]);
 // A drawn item this session may not open is not shown (a menu grants nothing).
 const narrow=drawnItems(sidebar(render({statuses:{M05:"available"},extra:{roleProfile:"R01"}})));
 assert.ok(narrow.includes("Consultations")&&!narrow.includes("Ward & beds"),narrow.join());
 // All my pages, from the account menu, lists every permitted work area under the drawn menu.
 assert.match(render({statuses:allAvailable(),extra:{roleProfile:"R06"}}).match(/<header[\s\S]*?<\/header>/)[0],/data-shell-all-areas/);
 // The doctor's drawing is the doctor's whole UI (owner, 13 Dec 2026: "a total swap"): no All my pages.
 assert.doesNotMatch(render({statuses:allAvailable(),extra:{roleProfile:"R01"}}).match(/<header[\s\S]*?<\/header>/)[0],/data-shell-all-areas/);
 // With a second job (26 December 2026) the pages of that job are found there, whatever the menu of the first one.
 for(const roleProfile of ["R01","R08","R11","R15"])assert.match(render({statuses:allAvailable(),extra:{roleProfile,severalJobs:true}}).match(/<header[\s\S]*?<\/header>/)[0],/data-shell-all-areas/,roleProfile);
 // Ward nursing tasks are no longer on the doctor's designed menu; they stay on the nurse's.
 const ids=role=>nav.roles[role].groups.flatMap(g=>g.ids);
 assert.ok(!ids("R01").includes("M10-S01")&&ids("R06").includes("M10-S01"));
});
// Added 2026-12-18 (drawings 9 to 21: HR, emergency, payroll, director, theatre, wards and maternity, administration and IT, blood bank and mortuary,
// insurance, referrals and transport, support services and clinics, health programmes, patient portal administration, records and corrections):
// every profile that has a drawing shows exactly that drawing's menu for its role (the "Roles and menus" table of the drawing's INTEGRATION.md), in the
// drawn order, in English and French; a drawn item with no page yet is kept in the data and not shown. "@R31" in role-nav.json "drawn" is another profile's menu.
const jobLike=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/job-nav.json"),"utf8")).like;
const resolveDrawn=profile=>{let plan=nav.drawn[profile]??nav.drawn[jobLike[profile]];if(typeof plan==="string"&&plan.startsWith("@"))plan=nav.drawn[plan.slice(1)];return plan;};
const DRAWN_9_21=[["R31","9-hr","HR officer"],["R31R","9-hr","HR officer"],["JOB-HROFFICER","9-hr","HR officer"],["R58","9-hr","Staff self-service"],
 ["R04","10-emergency","Emergency doctor"],["R05","10-emergency","Triage nurse"],["JOB-TRIAGENURSE","10-emergency","Triage nurse"],
 ["R32","11-payroll","Payroll officer"],["JOB-PAYROLLOFFICER","11-payroll","Payroll officer"],
 ["R38","12-director","Hospital director"],["JOB-HOSPITALDIRECTOR","12-director","Hospital director"],
 ["R22","13-theatre","Theatre nurse"],["JOB-THEATRENURSE","13-theatre","Theatre nurse"],["R20","13-theatre","Surgeon"],["JOB-SURGEON","13-theatre","Surgeon"],["JOB-SURGEON-2","13-theatre","Surgeon"],["R20C","13-theatre","Surgeon"],["R21","13-theatre","Anaesthetist"],["JOB-ANAESTHETIST","13-theatre","Anaesthetist"],["R20B","13-theatre","Ward manager"],["R20E","13-theatre","Ward manager"],
 ["R07","14-wards-maternity","Ward manager"],["JOB-WARDMANAGER","14-wards-maternity","Ward manager"],["R03","14-wards-maternity","Ward doctor"],["R57","14-wards-maternity","Midwife"],["R10","14-wards-maternity","Admissions clerk"],
 ["R39","15-administration-it","System administrator"],["R43","15-administration-it","System administrator"],["R43C","15-administration-it","System administrator"],
 ["R41","15-administration-it","Security and privacy officer"],["R42","15-administration-it","Security and privacy officer"],["JOB-PRIVACYANDAUDITOFFICER","15-administration-it","Security and privacy officer"],
 ["R40","15-administration-it","Clinical content lead"],["JOB-MEDICALDIRECTOR","15-administration-it","Clinical content lead"],
 ["R44","15-administration-it","IT engineer"],["R45","15-administration-it","IT engineer"],["R47","15-administration-it","IT engineer"],["R48","15-administration-it","IT engineer"],["R60","15-administration-it","IT engineer"],
 ["R23","16-blood-bank-mortuary","Blood bank technician"],["JOB-BLOODBANKSCIENTIST","16-blood-bank-mortuary","Blood bank technician"],["R36","16-blood-bank-mortuary","Mortuary attendant"],["JOB-MORTUARYATTENDANT","16-blood-bank-mortuary","Mortuary attendant"],
 ["R27","17-insurance-referrals-transport","Insurance officer"],["JOB-INSURANCEOFFICER","17-insurance-referrals-transport","Insurance officer"],["R24","17-insurance-referrals-transport","Referral coordinator"],
 ["R33","17-insurance-referrals-transport","Transport dispatcher"],["JOB-TRANSPORTOFFICER","17-insurance-referrals-transport","Transport dispatcher"],["R49","17-insurance-referrals-transport","Ambulance crew"],["JOB-DRIVERAMBULANCECREW","17-insurance-referrals-transport","Ambulance crew"],
 ["R34","18-support-services-clinics","Dietitian"],["JOB-DIETITIAN","18-support-services-clinics","Dietitian"],["R35","18-support-services-clinics","Kitchen lead"],["JOB-KITCHENSTAFF","18-support-services-clinics","Kitchen lead"],
 ["R30","18-support-services-clinics","Biomedical technician"],["JOB-BIOMEDICALANDFACILITIESTECHNICIAN","18-support-services-clinics","Biomedical technician"],
 ["R02","18-support-services-clinics","Specialist doctor"],["JOB-SPECIALISTDOCTOR","18-support-services-clinics","Specialist doctor"],["JOB-SPECIALISTDOCTOR-2","18-support-services-clinics","Specialist doctor"],
 ["R38S","18-support-services-clinics","Statistician"],["JOB-STATISTICIAN","18-support-services-clinics","Statistician"],["R38E","18-support-services-clinics","Statistician"],
 ["R52","19-health-programmes","Clinician"],["R51","19-health-programmes","Surveillance officer"],["R53","19-health-programmes","Coverage officer"],["R54","19-health-programmes","Finance officer"],["R55","19-health-programmes","Hospital director"],
 ["R18P","20-patient-portal-staff-phone","Administrator"],
 ["R37","21-records-corrections","Medical records officer"],["JOB-MEDICALRECORDSOFFICER","21-records-corrections","Medical records officer"],["R09","21-records-corrections","Appointments clerk"]];
// A ward manager is drawn in two drawings: 14 (the wards) and 13 (theatre). The one menu holds both, so theatre's three pages follow the ward pages; the
// hospital setting theatre_ward_manager_menu can hide them.
const DRAWN_EXTRA={"14-wards-maternity|Ward manager":["Theatre schedule","Book a procedure","Readiness"],
 "15-administration-it|System administrator":["Module competency"],"15-administration-it|Security and privacy officer":["Data erasure requests"],
 "17-insurance-referrals-transport|Transport dispatcher":["Trip costs"],"17-insurance-referrals-transport|Ambulance crew":["Trip costs","Dispatch assignment"],
 "18-support-services-clinics|Dietitian":["Meal substitutions","Kitchen incidents"],"18-support-services-clinics|Kitchen lead":["Meal substitutions","Kitchen incidents"],
 "18-support-services-clinics|Statistician":["Indicators","Report schedules","Health programmes"],"18-support-services-clinics|Specialist doctor":["Health programmes"],"19-health-programmes|Finance officer":["Cover tariffs"],"19-health-programmes|Hospital director":["Cover tariffs"]};
// Not in the drawing: the owner decided on 22 December 2026 that the administrator adds staff and Human Resources approve.
// The director and the administrators see all staff and beds (owner, 22 December 2026).
const SEE_ALL=["Staff list","Beds and wards","Former system records"],// 24 December 2026: the eight registers drawing 15 gives the director, with the two pages where something waits for them; and a line for every page the
// administrator's rights already opened.
 DIRECTOR_REGISTERS=["Configuration changes","Access reviews","Data erasure requests","Module competency","Audit evidence exports","Retention, holds and disposal","Recovery","IT incidents"],
 ADMIN_ADDED=["Requests from the pharmacy","Employment record","Audit search","Prices","Insurance payers and plans","Hospital catalogues"],
 IT_ADDED=["Message templates","System checks before opening","Move a site to another system","System settings","System activity log"],
 OWNER_EXTRA={R38:[...SEE_ALL,"All registers",...DIRECTOR_REGISTERS,"Document template approval","New hospital set-up"],R39:[...SEE_ALL,...ADMIN_ADDED],R47:["Staff accounts","Add staff"]}; // several jobs share these two menus
test("the IT administrator has the drawn System administrator menu, then the IT engineer lines: no access administrator job (owner, 22 December 2026)",()=>{
 const labels=plan=>plan.sections.flatMap(s=>s.items.map(i=>i.en)),foot=["Reports","Control panel","Settings","Notifications","Help"];
 const admin=labels(nav.drawn.R39),engineer=labels(nav.drawn.R47).filter(l=>!foot.includes(l)&&!["Staff accounts","Add staff","Staff list","Beds and wards"].includes(l));
 const job=labels(nav.drawn["JOB-ITADMINISTRATOR"]);
 assert.deepEqual(job,[...admin.filter(l=>!foot.includes(l)),...engineer,...IT_ADDED,...foot.filter(l=>l!=="Settings")]);
 assert.equal(new Set(job).size,job.length,"no line twice");
 for(const language of ["en","fr"])assert.deepEqual(drawnItems(sidebar(render({language,statuses:allAvailable(),extra:{roleProfile:"JOB-ITADMINISTRATOR"}}))),nav.drawn["JOB-ITADMINISTRATOR"].sections.flatMap(s=>s.items.map(i=>i[language])),language);
});
test("the administrator's menus have headings and lose no line; the director has the drawn registers as one group (24 December 2026)",()=>{
 const heads=key=>nav.drawn[key].sections.map(s=>s.en),items=(key,head)=>nav.drawn[key].sections.find(s=>s.en===head).items.map(i=>i.en);
 assert.deepEqual(heads("R39"),["People and access","Hospital set-up","Documents",null]);
 assert.deepEqual(heads("JOB-ITADMINISTRATOR"),["People and access","Hospital set-up","Documents","Systems and devices",null]);
 assert.deepEqual(items("R38","Administration registers").slice(0,8),DIRECTOR_REGISTERS);
 for(const key of ["R38","R39","JOB-ITADMINISTRATOR"])for(const s of nav.drawn[key].sections){
  assert.equal(!!s.en,!!s.fr);
  for(const i of s.items){assert.ok(i.en&&i.fr&&i.icon,key+" "+i.en);assert.ok(source.includes(i.icon)||readFileSync(path.join(root,"apps/web/components/app-shell/drawn-icons.mjs"),"utf8").includes(i.icon),key+": icon "+i.icon);}
 }
 // A register the director has no right for is not offered.
 const closed=drawnItems(sidebar(render({statuses:{...allAvailable(),M33:"role",M32:"role","M34.exports":"role","M34.holds":"role"},extra:{roleProfile:"R38"}})));
 for(const l of ["Access reviews","Data erasure requests","Module competency","Audit evidence exports","Retention, holds and disposal"])assert.ok(!closed.includes(l),l);
 for(const l of ["Configuration changes","Recovery","IT incidents"])assert.ok(closed.includes(l),l);
 // The deputy is offered the account only with the right to confirm an entry.
 const deputy=s=>drawnItems(sidebar(render({statuses:s,extra:{roleProfile:"R38D"}})));
 assert.ok(deputy(allAvailable()).includes("Director’s account"));assert.ok(!deputy({...allAvailable(),"gov.confirmEntry":"role"}).includes("Director’s account"));
});
test("with the statistics module off the director loses the statistics line only (26 December 2026)",()=>{
 for(const profile of ["R38","R38A","R38D"]){
  const shown=s=>drawnItems(sidebar(render({statuses:s,extra:{roleProfile:profile}}))),all=shown(allAvailable());
  assert.deepEqual(shown({...allAvailable(),M28:"off"}),all.filter(l=>l!=="Hospital activity"),profile);
 }
});
test("the director's addresses are one workspace: the open view lights its line, on the board's address too and on an opened record",()=>{
 const lit=(route,profile="R38")=>[...sidebar(render({route,statuses:allAvailable(),extra:{roleProfile:profile}})).matchAll(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?<\/svg><span(?: data-text="[^"]*")?>([^<]*)/g)].map(m=>m[1]);
 for(const base of ["/workforce","/workforce/management","/workforce/analytics/director"])for(const profile of ["R38","JOB-HOSPITALDIRECTOR","R38A"]){
  assert.deepEqual(lit(base,profile),["My work"],profile+" "+base);
  assert.deepEqual(lit(base+"?view=approvals",profile),["Approvals"],profile+" "+base);
  assert.deepEqual(lit(base+"?view=money&key=x&lang=fr",profile),["Money"],profile+" "+base);
 }
});
test("the bell and the search box fit the job",()=>{
 const word=(profile,statuses={})=>render({statuses:{...allAvailable(),"read.patientSearch":"role",...statuses},extra:{roleProfile:profile}});
 assert.match(word("R38"),/data-shell-search[^>]*title="Find a request or a page"/);
 assert.match(word("R39"),/data-shell-search[^>]*title="Find staff \(name or staff ID\) or a page"/);
 assert.match(word("R39",{M33:"role"}),/data-shell-search[^>]*title="Find a page"/);
 assert.match(source,/allHref=\{noticesHref\}/);
});
test("a line added for a missing step shows only with its right, once, and changes nothing else (24 December 2026)",()=>{
 const flat=key=>nav.drawn[key].sections.flatMap(s=>s.items);
 for(const [area,[label,menus]] of Object.entries(RIGHT_LINES)){
  assert.deepEqual(Object.keys(nav.drawn).filter(k=>nav.drawn[k].sections&&flat(k).some(i=>i.area===area)).sort(),[...menus].sort(),label);
  for(const key of menus)for(const language of ["en","fr"]){
   const line=flat(key).filter(i=>i.en===label);assert.equal(line.length,1,key+" "+label);assert.ok(line[0].icon&&line[0].fr&&line[0].href);
   const shown=s=>drawnItems(sidebar(render({language,statuses:s,extra:{roleProfile:key}})));
   const all=shown(allAvailable()),without=shown({...allAvailable(),[area]:"role"});
   assert.ok(all.includes(line[0][language]),key+" "+label);
   assert.deepEqual(without,all.filter(l=>l!==line[0][language]),key+" without "+label+": every other line stays");
  }
 }
 // Maternity on the nurse's menu: a whole section, for nurses who record maternity care only.
 const maternity=nav.drawn.R06.sections.find(s=>s.en==="Maternity");
 assert.deepEqual(maternity.items.map(i=>i.href),["/workforce/wards/maternity?view=anc","/workforce/wards/maternity?view=labour","/workforce/wards/maternity?view=births","/workforce/wards/views/newborn"]);
 for(const language of ["en","fr"]){
  const rail=s=>sidebar(render({language,statuses:s,extra:{roleProfile:"R06"}})),words=maternity.items.map(i=>i[language]);
  const all=rail(allAvailable()),without=rail({...allAvailable(),"M10.maternity":"role"});
  assert.ok(sectionLabels(all).includes(maternity[language])&&!sectionLabels(without).includes(maternity[language]),"no empty heading");
  assert.deepEqual(drawnItems(without),drawnItems(all).filter(l=>!words.includes(l)),"every other line stays");
 }
 const held=permissions=>featureStatuses({clinical:{ok:true,permissions}})["M10.maternity"];
 assert.equal(held(["maternity:write"]),"available");assert.equal(held(["maternity:read"]),"role");assert.equal(featureStatuses({})["M10.maternity"],"role");
 // The reception menu is pinned word for word nowhere else.
 assert.deepEqual(flat("R08").filter(i=>!RIGHT_LINES[i.area]).map(i=>i.en),["Arrivals","Register patient","Appointments","Today's queue","Check-in points","Patient phone","Waiting room screen","Patients","Patient documents","Messages","My workday","Tasks","Handover","Incidents","Team & roster","Reports","Help"]);
 assert.equal(nav.drawn.R08.sections.find(s=>s.en==="Records").items.at(-1).en,"Transport requests");
 const crew=flat("R49").find(i=>i.en==="Dispatch assignment"),desk=flat("R33").find(i=>i.en==="Dispatch assignment");
 assert.deepEqual(crew,desk,"the crew's line is the dispatcher's line");
});
test("sidebars of drawings 9 to 21 are exactly as drawn, in English and French",()=>{
 const screenIds=new Set([...catalog.shared.screens.map(s=>s.id),...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>s.id)))]);
 const shown=item=>!!item.href||(item.ids??[]).some(id=>screenIds.has(id));
 const tables=new Map();
 for(const [profile,file,role] of DRAWN_9_21){
  const plan=resolveDrawn(profile);
  assert.ok(plan&&typeof plan==="object",profile+" has a drawn menu");
  assert.equal(plan.set,"b",profile+": drawings 9 to 21 use the shell set b");
  if(!tables.has(file))tables.set(file,readFileSync(path.join(root,"docs/drawings",file+".INTEGRATION.md"),"utf8").split(/\r?\n/));
  const prefix="| "+role+" | ",row=tables.get(file).find(line=>line.startsWith(prefix));
  assert.ok(row,file+": role "+role+" is in the drawing's menu table");
  const drawing=row.slice(prefix.length).replace(/\s*\|\s*$/,"").replace(/ \(\d+\)/g,"");
  // The drawing as it opens (the .html) wins over its INTEGRATION.md where they differ (INTEGRATOR-GUIDE.md): the table of 15 lacks one item the drawing has.
  const extra=[...plan.sections.flatMap(x=>x.items.filter(i=>RIGHT_LINES[i.area]).map(i=>i.en)),...(DRAWN_EXTRA[file+"|"+role]??[]),...(OWNER_EXTRA[profile]??OWNER_EXTRA[Object.keys(OWNER_EXTRA).find(k=>nav.drawn[k]===plan)]??[]),...SEE_ALL.filter(l=>plan.sections.some(x=>x.items.some(i=>i.en===l)))];
  // One control panel for the director and the administrators (owner, 26 December 2026, drawing 23): the drawn settings line keeps its place and has the new name.
  const drawnName=l=>l==="Control panel"?(file==="12-director"?"Hospital settings":"Settings"):l;
  assert.equal([plan.home.en,...plan.sections.flatMap(s=>s.items.map(i=>drawnName(i.en)))].filter(label=>!extra.includes(label)).join(", "),drawing,profile+": the menu is the drawing's, in order");
  for(const label of extra)assert.ok(plan.sections.some(s=>s.items.some(i=>i.en===label)),profile+": "+label+" is drawn");
  assert.equal(plan.help,false,profile+": Help is a drawn item of the list");
  for(const language of ["en","fr"]){
   const html=render({language,statuses:allAvailable(),extra:{roleProfile:profile}}),rail=sidebar(html);
   assert.match(rail,new RegExp('data-role-menu="'+profile+'" data-drawn-menu'),profile);
   assert.match(html,/<div class="shell"[^>]*data-drawn-set="b"/,profile+": the shell carries the drawn set");
   assert.deepEqual(drawnItems(rail),plan.sections.flatMap(s=>s.items.filter(shown).map(i=>i[language])),profile+" "+language+": drawn items in the drawn order");
   assert.ok(rail.includes("<span>"+plan.home[language]+"</span>"),profile+" "+language+": drawn home label");
   assert.doesNotMatch(rail,/data-shell-help|data-shell-all-areas/,profile);
  }
 }
 // Items whose pages other work built open the drawn addresses; the drawn views and pages are reached by their own address.
 const director=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R38"}}));
 for(const view of ["approvals","money","activity","departments","staff","supplies","quality","followup","announce","delegation","reports","account","notices","help"])assert.ok(director.includes('href="/workforce/analytics/director?view='+view+'"'),"director "+view);
 assert.ok(director.includes('href="/workforce/facility/facility-hierarchy?view=settings"'),"director: the control panel");
 const emergency=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R04"}}));
 for(const view of ["patients","resus","obs","leaving","handover","mass","help"])assert.ok(emergency.includes('href="/workforce/emergency?view='+view+'"'),"emergency doctor "+view);
 const triage=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R05"}}));
 for(const view of ["arrival","patients","handover","mass","help"])assert.ok(triage.includes('href="/workforce/emergency?view='+view+'"'),"emergency triage "+view);
 const blood=sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R23"}}));
 for(const page of ["donors-and-collection","blood-requests","transfusion-reactions","discard-register"])assert.ok(blood.includes('href="/workforce/blood-bank/'+page+'"'),"blood bank "+page);
 assert.ok(sidebar(render({statuses:allAvailable(),extra:{roleProfile:"R03"}})).includes('href="/workforce/wards/maternity?view=labour"'),"labour ward");
 // A drawn item this session may not open is not shown (a menu grants nothing): without the programmes area the programme menus show only their shared items.
 const noProgrammes=drawnItems(sidebar(render({statuses:{M37:"available"},extra:{roleProfile:"R52"}})));
 assert.ok(!noProgrammes.includes("Fever screening"),noProgrammes.join());
 // The shell of these drawings (12-director.theme.css header.top and nav#side): 68px bar, 254px sidebar, rows 34px, 14.5px labels, 20px icons.
 assert.match(css,/\.shell\[data-drawn-set="b"\] \.sidebar a\{[^}]*min-height:34px;padding:0 12px;gap:14px;font-size:14\.5px/);
 assert.match(css,/\.shell\[data-drawn-set="b"\] \.sidebar svg\{width:20px;height:20px\}/);
 assert.match(css,/\.shell\[data-drawn-set="b"\] \.sidebar\{padding:6px 11px 10px\}/);
 assert.match(css,/\.shell\[data-drawn-set="b"\] \.search\{[^}]*max-width:470px;height:44px;margin-left:30px/);
});
// Added 2026-12-18 (wiring of the pages the frontend agents drew): every drawn item of drawings 9 to 21 opens a real route, and the profiles below open the exact addresses.
const hrefsOf=profile=>[...sidebar(render({statuses:allAvailable(),extra:{roleProfile:profile}})).matchAll(/<a[^>]*href="([^"]+)"/g)].map(m=>m[1].replaceAll("&amp;","&"));
const appDir=path.join(root,"apps/web/app");
const pageRoutes=[];
(function walk(dir,segments){for(const entry of readdirSync(dir,{withFileTypes:true})){if(entry.isDirectory())walk(path.join(dir,entry.name),[...segments,entry.name]);else if(entry.name==="page.tsx")pageRoutes.push(segments.filter(s=>!/^\(.*\)$/.test(s)));}})(appDir,[]);
const catalogRoutes=new Set([...catalog.shared.screens,...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens))].map(s=>s.route));
const roleHomeRoutes=new Set([...catalog.groups.flatMap(g=>g.modules.map(m=>m.home)),...Object.values(catalog.extraHomes)]);
const routeExists=pathname=>catalogRoutes.has(pathname)||roleHomeRoutes.has(pathname)||pageRoutes.some(segments=>{
 const parts=pathname.split("/").filter(Boolean);
 for(let i=0;i<segments.length;i++){const s=segments[i];
  if(/^\[\[\.\.\..+\]\]$/.test(s))return true;
  if(/^\[\.\.\..+\]$/.test(s))return parts.length>i;
  if(i>=parts.length)return false;
  if(!(/^\[.+\]$/.test(s)||s===parts[i]))return false;}
 return segments.length===parts.length;});
test("drawn items of drawings 9 to 21 open real routes, and the wired profiles open their drawn addresses",()=>{
 for(const [profile] of DRAWN_9_21){
  for(const href of hrefsOf(profile)){
   const pathname=href.split(/[?#]/)[0];
   if(pathname==="/workforce"||pathname.startsWith("/workforce/")||pathname.startsWith("/portal/"))assert.ok(routeExists(pathname),profile+": "+href+" is a route of the application");
  }
 }
 const has=(profile,expected)=>{const found=hrefsOf(profile);for(const href of expected)assert.ok(found.includes(href),profile+" opens "+href);};
 const hrArea=["people","recruit","contracts","time","leave","pay","develop","conduct","health","exit","access"].map(id=>"/workforce/hr/area/"+id);
 has("R31",["/workforce/hr/waiting",...hrArea,"/workforce/hr/reports"]);
 has("R31R",["/workforce/hr/waiting",...hrArea,"/workforce/hr/reports"]);
 has("R58",["/workforce/hr/waiting",...hrArea.filter(h=>!h.endsWith("/recruit")),"/workforce/hr/reports"]);
 has("R32",["runs","approvals","staff","structures","allowances","overtime","changes","advances","deductions","payments","accounts","payslips","declarations","reports","settings","questions","part-month","settlement","bank-layouts","notifications","help"].map(slug=>"/workforce/hr/payroll/"+slug));
 has("R39",["/workforce/access/clinical-privilege-review?view=competency","/workforce/access/account-onboarding-and-verification?view=requests","/workforce/facility/facility-hierarchy?view=settings"]);
 has("R41",["/workforce/privacy/privacy-requests-and-incidents?view=erasure"]);
 has("R23",["/workforce/blood-bank/reports","/workforce/blood-bank/help"]);
 has("R36",["/workforce/mortuary/reports","/workforce/mortuary/help"]);
 has("R27",["payers-and-plans","eligibility","authorisation-requests","authorisation-tracking","claim-preparation","submission-and-answers","appeals-and-settlement","reports","settings","help"].map(slug=>"/workforce/insurance/desk/"+slug));
 has("R24",["/workforce/transport/transport-requests","/workforce/referrals/desk/reports","/workforce/referrals/desk/help"]);
 has("R33",["dispatch-board","transport-requests","dispatch-assignment","trips-and-handover","delays-and-exceptions","fleet","trip-costs","reports","help"].map(slug=>"/workforce/transport/"+slug));
 has("R49",["dispatch-board","trips-and-handover","delays-and-exceptions","vehicle-checks","trip-costs","reports","help"].map(slug=>"/workforce/transport/"+slug));
 // Drawings 18 and 21 pass the drawing's own role key, so a page draws the menu of the role that opened it.
 for(const [profile,key] of [["R34","diet"],["R35","kitchen"],["R30","biomed"],["R02","specialist"],["R38S","stat"],["R37","records"],["R09","clerk"]]){
  const found=hrefsOf(profile).filter(h=>h.includes("role="));
  assert.ok(found.length>=5,profile+" has role-keyed items");
  for(const href of found)assert.ok(href.endsWith("?role="+key),profile+": "+href);
 }
 has("R07",["/workforce/wards/views/handover","/workforce/wards/views/orders","/workforce/wards/views/registers","/workforce/wards/views/newborn"]);
 has("R57",["/workforce/wards/maternity?view=anc","/workforce/wards/maternity?view=labour","/workforce/wards/maternity?view=births","/workforce/wards/views/newborn"]);
 has("R22",["/workforce/surgery/instrument-sets","/workforce/surgery/steriliser-cycles","/workforce/surgery/registers"]);
 has("R20",["/workforce/surgery/registers"]);
 // The wired items open a page without any permission: with the area closed they are not shown.
 const closed=sidebar(render({statuses:{...allAvailable(),M24:"denied"},extra:{roleProfile:"R31"}}));
 assert.doesNotMatch(closed,/href="\/workforce\/hr\//,"HR items are hidden when the HR area is closed");
});
test("top bar: lock-screen button (PIN screen lock, session-lock fallback), seal and work area, name over job title; Help at the sidebar foot",()=>{
 for(const [language,lock,title] of [["en","Lock screen","Doctor"],["fr","Verrouiller l’écran","Médecin"]]){
  const html=render({language,statuses:allAvailable(),extra:{roleProfile:"JOB-DOCTOR",user:"Synthetic Clinician"}});
  const bar=html.match(/<header[\s\S]*?<\/header>/)[0];
  // The lock button covers the screen and keeps the sign-in (PIN screen lock); the session-lock screen is its fallback where that is not configured.
  assert.match(bar,new RegExp('<button type="button" class="barIcon"(?=[^>]*aria-label="'+lock+'")(?=[^>]*data-lock-fallback="'+screenPath("G-S07")+'")[^>]*data-shell-lock'));
  assert.match(bar,/data-shell-place="true"><img class="placeSeal"/);
  assert.match(bar,/data-shell-department="true">/);
  assert.match(bar,new RegExp('<span class="profileName">Synthetic Clinician</span><span class="profileTitle" data-shell-job-title="true">'+title+'</span>'));
  assert.match(bar,/data-shell-lock-menu/);
  assert.match(sidebar(html),/class="sideFoot"[^>]*><a[^>]*data-shell-help/);
  // The drawn bar: logo, divider, search text and shortcut, server state, language menu, lock, notifications, the person; sign-out in the account menu.
  assert.match(bar,/<a class="brand"(?=[^>]*aria-label="Medicuria")[^>]*><img class="drawnLogo"[^>]*\/><\/a><span class="barRule"/);
  assert.match(bar,language==="en"?/>Search patient \(name, MRN, phone, or visit\)<[\s\S]*<kbd>Ctrl \+ K<\/kbd>/:/>Rechercher un patient \(nom, n° de dossier, téléphone ou visite\)</);
  assert.match(bar,language==="en"?/<span class="onlineWord">Server: Online<\/span>/:/<span class="onlineWord">Serveur : En ligne<\/span>/);
  assert.match(bar,new RegExp('<details class="langMenu" data-bar-lang="true"><summary[^>]*>'+language.toUpperCase()+'<svg'));
  assert.match(bar,/<span class="avatar" aria-hidden="true"><svg/);
  assert.match(bar,/data-shell-signout-menu/);assert.doesNotMatch(bar,/data-shell-signout[ >=]/);
 }
 // The name is not repeated as a title when the sign-in name already is the job title.
 assert.doesNotMatch(render({statuses:allAvailable(),extra:{roleProfile:"JOB-DOCTOR",user:"Doctor"}}),/data-shell-job-title/);
});
// Added 2026-12-13 (side-by-side check against 1-cashier-billing-finance.html): under the hospital and its seal the bar shows the drawn line of each finance job.
test("cashier, billing officer and finance manager bars: the hospital seal and name over the drawn line, in English and French",()=>{
 for(const [profile,en,fr] of [["R25","Cashier","Caisse"],["JOB-CASHIER","Cashier","Caisse"],["R26","Billing","Facturation"],["JOB-BILLINGANDINSURANCEOFFICER","Billing","Facturation"],["JOB-FINANCEMANAGER","Finance","Finances"]]){
  for(const [language,line] of [["en",en],["fr",fr]]){
   const bar=render({language,statuses:allAvailable(),extra:{roleProfile:profile}}).match(/<header[\s\S]*?<\/header>/)[0];
   assert.match(bar,new RegExp('data-shell-place="true"><img class="placeSeal"[^>]*><span><strong>Synthetic facility</strong><span data-shell-department="true">'+line+'</span>'),profile+" "+language);
   assert.doesNotMatch(bar,/>Revenue<|>Recettes</,profile+": not the work area");
  }
 }
 // The hospital comes from the facility profile only: nothing in the menus names a hospital.
 assert.doesNotMatch(JSON.stringify(nav.drawn),/Padre Pio/);
});
// Added 2026-12-13 (side-by-side check against 5-pharmacy.html): the pharmacist's own drawn shell; nothing of the common bar is lost.
test("pharmacy bar as drawn: logo on the sidebar, wide search with a barcode button, bell, hospital button, the person; language and lock in the bar, server in the menu",()=>{
 for(const [language,words,scan,lang,lock] of [["en","Search patient, prescription, medicine, or scan barcode...","Scan barcode. Not available yet: no barcode scanner is connected","EN, show this page in English","Lock screen"],
  ["fr","Rechercher un patient, une ordonnance, un médicament ou scanner un code-barres...","Scanner un code-barres. Pas encore disponible : aucun lecteur de codes-barres n’est connecté","EN, afficher cette page en anglais","Verrouiller l’écran"]]){
  for(const profile of ["R11","JOB-PHARMACIST"]){
   const html=render({language,statuses:allAvailable(),extra:{roleProfile:profile,user:"Synthetic Pharmacist"}}),bar=html.match(/<header[\s\S]*?<\/header>/)[0];
   assert.match(html,/<div class="shell"[^>]*data-drawn-bar=""/,profile);
   assert.match(sidebar(html),/<div class="sideBrand" aria-hidden="true" data-drawn-logo=""><img[^>]*height="44"/,"the white logo at the top of the sidebar");
   assert.doesNotMatch(bar,/data-shell-place|class="onlineWord"/,"the drawn bar has no place or server chip");
   // KB-02, 22 December 2026: the same language menu as every other job, before the lock button.
   assert.match(bar,new RegExp('<details class="langMenu" data-bar-lang="true"><summary[^>]*>'+language.toUpperCase()+'<svg[\\s\\S]*?data-shell-lock[ >=]'));
   // 22 December 2026: every bar can be locked in one press; the logo is in the bar only where the sidebar is closed (phones and small tablets).
   assert.match(bar,/data-shell-lock[ >=]/);assert.match(bar,/class="brand brandPhone"/);
   assert.match(bar,new RegExp('<div class="barSearch" data-drawn-search="true"><button type="button" class="barSearchOpen"[^>]*data-shell-search="true"[^>]*><svg[\\s\\S]*?</svg><span>'+words.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+'</span></button>'));
   assert.match(bar,new RegExp('<button type="button" class="barScan" aria-disabled="true" aria-label="'+scan+'"'),"the barcode button says why it does nothing");
   assert.match(bar,/<button type="button" class="hospitalPick" aria-disabled="true" aria-label="(?:Hospital|Hôpital): Synthetic facility\. [^"]+"[^>]*data-shell-hospital="true"><svg[\s\S]*?<\/svg><span>Synthetic facility<\/span><svg/);
   assert.match(bar,/<span class="avatar" aria-hidden="true"><svg/);
   assert.match(bar,/<span class="profileName">Synthetic Pharmacist<\/span><span class="profileTitle" data-shell-job-title="true">/);
   // Still reachable from the account menu: language, lock, the server state and sign-out.
   assert.match(bar,new RegExp('data-menu-lang[\\s\\S]*aria-label="'+lang+'"'));
   assert.match(bar,/data-shell-lock-menu/);assert.match(bar,/data-shell-signout-menu/);
   assert.match(bar,language==="en"?/class="menuConnection"[^>]*><svg[\s\S]*?<\/svg><span>Server: (?:<!-- -->)?Online<\/span>/:/class="menuConnection"[^>]*><svg[\s\S]*?<\/svg><span>Serveur : (?:<!-- -->)?En ligne<\/span>/);
   assert.ok(bar.includes(lock));
  }
 }
 // The menu, CSS and layout: the bar sits right of a full-height sidebar on a desktop; other drawn jobs keep the common bar.
 assert.match(css,/@media\(min-width:1280px\)\{\r?\n \.shell\[data-drawn-bar\]::before\{grid-row:1\/-1\}\r?\n \.shell\[data-drawn-bar\] \.top\{grid-column:2;grid-row:1\}\r?\n \.shell\[data-drawn-bar\] \.sidebar\{grid-row:1\/-1;top:0;height:var\(--window-h\)\}/);
 assert.match(css,/\.shell\[data-drawn-bar\] \.menuOnlySmall>\[data-menu-lang\]\{display:inline-flex\}/);
 // The laboratory has its own drawn bar now (role-nav.json drawn.R15.bar: search, scan barcode); the doctor and cashier keep the standard bar.
 for(const profile of ["R01","R25"])assert.doesNotMatch(render({statuses:allAvailable(),extra:{roleProfile:profile}}),/data-drawn-bar|data-drawn-search/,profile);
});
test("the critical-results count is read only when its page is on the menu, and a failed read never shows zero",()=>{
 assert.match(source,/const CRITICAL_RESULTS_SCREEN="M11-S08",CRITICAL_RESULTS_API="\/api\/lab\/proxy\/critical\/open",CRITICAL_IMAGING_API="\/api\/imaging\/proxy\/critical-alerts\?state=open";/);
 // The page behind the line holds the critical imaging findings too: read only by a session that may open imaging, and a failed read of them leaves the laboratory's count.
 assert.match(source,/criticalImaging=canOpen\("M12"\)/);
 assert.match(source,/criticalImaging\?cachedGetJson\(CRITICAL_IMAGING_API,\{[^}]*\}\)\.catch\(\(\)=>null\):null\]/);
 assert.match(source,/if\(!criticalGroup\)\{setCriticalCount\(null\);return;\}/);
 assert.match(source,/\.catch\(\(\)=>\{if\(live\)setCriticalCount\(null\);\}\)/);
 assert.match(source,/count>0&&<b className=\{item\.queue\?styles\.navBadge\+" "\+styles\.navBadgePill:styles\.navBadge\} aria-hidden="true" data-nav-count>/);
 assert.match(source,/<span className="visually-hidden">, \{shown\} \{notices\?t\.noticesWaiting:item\.queue\?t\.queueWaiting:t\.criticalWaiting\}<\/span>/);
 // Server-side render: no count before the read, never a zero badge.
 assert.doesNotMatch(render({statuses:allAvailable(),extra:{roleProfile:"R01"}}),/data-nav-count/);
 // Lucide only: no other icon set in the shell.
 assert.doesNotMatch(source,/@tabler\//);
});
// Added 2026-12-13 (pharmacy drawing 5-pharmacy.html): the Prescription Queue count, and each drawn pharmacy item lights up only its own page.
test("pharmacy sidebar: the queue count is read only when its item is on the menu, and Settings and Counselling light up their own pages",()=>{
 assert.match(source,/const PHARMACY_QUEUE_API="\/api\/pharmacy\/proxy\/queue",PHARMACY_QUEUE_CAP=200;/);
 assert.match(source,/if\(!queueGroup\)\{setQueueCount\(null\);return;\}/);
 assert.match(source,/\.catch\(\(\)=>\{if\(live\)setQueueCount\(null\);\}\)/);
 assert.equal(nav.drawn.R11.sections[0].items[0].count,"pharmacyQueue");
 assert.doesNotMatch(render({statuses:allAvailable(),extra:{roleProfile:"R11"}}),/data-nav-count/,"no count before the read, never a zero badge");
 const current=route=>[...sidebar(render({route,statuses:allAvailable(),extra:{roleProfile:"R11"}})).matchAll(/<a[^>]*aria-current="page"[^>]*><svg[\s\S]*?<\/svg><span(?: data-text="[^"]*")?>([^<]*)/g)].map(m=>m[1].replaceAll("&amp;","&"));
 assert.deepEqual(current("/workforce/pharmacy/clinical-release-review"),["Medication Review"]);
 assert.deepEqual(current("/workforce/pharmacy/clinical-release-review?view=settings"),["Settings"],"Settings, not Medication Review");
 assert.deepEqual(current(screenPath("M13-S04")),["Counselling"],"Counselling, not Dispensing");
 assert.deepEqual(current(screenPath("M13-S02")),["Dispensing"]);
 assert.deepEqual(current("/workforce/pharmacy/medication-stock-and-expiry?view=stock"),["Inventory"]);
 assert.deepEqual(current("/workforce/pharmacy/medication-stock-and-expiry"),["Stock & Expiry"]);
 // Only items marked "match":"exact" take precedence by their query: the laboratory Settings item keeps its current behaviour.
 // The pharmacist's own job menu has the same Settings line as the drawn pharmacy menu (25 December 2026): the pharmacist retires and approves the pharmacy rules there.
 const pharmacist=route=>[...sidebar(render({route,statuses:allAvailable(),extra:{roleProfile:"JOB-PHARMACIST"}})).matchAll(/<a[^>]*aria-current="page"[^>]*><svg[\s\S]*?<\/svg><span(?: data-text="[^"]*")?>([^<]*)/g)].map(m=>m[1].replaceAll("&amp;","&"));
 assert.deepEqual(pharmacist("/workforce/pharmacy/clinical-release-review?view=settings"),["Settings"]);
 assert.deepEqual(pharmacist("/workforce/pharmacy/clinical-release-review"),["Medication Review"]);
 assert.ok(Object.entries(nav.drawn).every(([role,menu])=>role==="R11"||role==="JOB-PHARMACIST"||["R39","JOB-ITADMINISTRATOR","R41","R38","R38D"].includes(role)||!JSON.stringify(menu).includes('"match"')));
 // The administration drawing (15) shares four screens between two pages each; those items choose their page with ?view= and are the only ones that match exactly.
 for(const role of ["R39","R41","R38","R38D"])for(const item of nav.drawn[role].sections.flatMap(s=>s.items))if(item.match==="exact")assert.match(item.href,/\?view=(competency|requests|erasure|settings|pharmacy)$/,role+": "+item.en);
});
// Updated 2026-12-13: widths and heights copied from the owner's drawings (sidebar 254, bar 68). 2026-12-22: no icon rail; between 1024 and 1279 px every menu keeps its labels at 204.
test("shell widths follow the drawings: sidebar 254 (204 on a small desktop), bar 68, the bar across the full width above the sidebar",()=>{
 assert.match(css,/--side-width:254px;/);assert.match(css,/@media\(min-width:1024px\) and \(max-width:1279px\)\{\s*\.shell\{--side-width:204px;/);
 assert.match(css,/\.top\{min-height:68px;/);
 assert.match(css,/@media\(min-width:1280px\)\{[^@]*\.top\{grid-column:1\/-1;grid-row:1\}/);
 assert.match(css,/\.sideFoot\{margin-top:auto;/);assert.match(css,/\.sideFoot\[data-drawn-foot\]\{margin-top:calc\(1px \+ var\(--item-gap,0px\)\);/);
 assert.match(css,/@media\(max-width:479px\)\{\.tools>\[data-shell-lock\]\{display:none\}\}/);
});
// Added 2026-12-20 (3-nurse.html): the nurse's bar has the drawn logo and avatar icon; on a phone its bar is at the top, like reception's.
test("the nurse's top bar is the drawn one, with the phone bar at the top",()=>{
 const html=render({statuses:allAvailable(),extra:{roleProfile:"R06"}}),bar=html.match(/<header[\s\S]*?<\/header>/)[0];
 assert.match(bar,/<img class="drawnLogo"/);assert.doesNotMatch(bar,/class="wordmark"|data-initials/);
 assert.doesNotMatch(html,/data-shell-mbar/);assert.match(html,/data-phone-tools/);assert.match(bar,/data-shell-search/);
});
// Added 2026-12-18 (drawings #mbar): a drawn menu gets the phone menu bar: My work, the menu's first page, and a Menu button that opens the sidebar.
test("drawn menus carry the phone menu bar of the drawings",()=>{
 const html=render({statuses:allAvailable(),extra:{roleProfile:"R11"}});
 const bar=html.match(/<nav[^>]*data-shell-mbar[^>]*>([\s\S]*?)<\/nav>/);
 assert.ok(bar,"phone menu bar rendered");
 assert.equal([...bar[1].matchAll(/<a /g)].length,2);
 assert.match(bar[1],/<button[^>]*aria-controls="app-sidebar"/);
 assert.match(css,/\.mbar\{display:none\}/);
});
// Added 2026-12-22 (audit of the training accounts): on a job's own home exactly one line of the page is the current one, and it is "My work".
// (The switch between the two spaces in the account menu is not a menu line and keeps its own mark.)
// HR, triage, payroll, the programmes and the gate marked none (their home is a page of its own); the administrator and the midwife marked two (the phone bar repeated it).
const {ownHomePage}=localTsx(path.join(root,"apps/web/lib/app-shell/own-home.ts"));
const lines=html=>[...html.replace(/<nav class="spaces"[\s\S]*?<\/nav>/g,"").matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)].map(m=>({tag:m[1],href:m[1].match(/href="([^"]*)"/)?.[1].replaceAll("&amp;","&")??"",label:m[2].replace(/<[^>]*>/g,"")}));
const currentLines=html=>lines(html).filter(x=>x.tag.includes('aria-current="page"'));
const homeLine=html=>lines(html).find(x=>x.tag.includes('class="homeLink"'));
test("every job's home marks exactly one menu line, My work, in English and in French",()=>{
 const statuses=allAvailable(),jobs=[...new Set([...Object.keys(nav.roles),...Object.keys(nav.drawn)])];
 assert.ok(jobs.length>60,"all jobs: "+jobs.length);
 const wrong=[],own=new Set();
 for(const roleProfile of jobs){
  const homePage=ownHomePage(roleProfile,statuses),extra={roleProfile,homePage};
  if(homePage)own.add(homePage);
  // The home as the person reaches it: the address the menu's own first line carries (the same from every page), and the job's own page where it has one.
  const link=homeLine(render({statuses,extra})).href;
  for(const language of ["en","fr"])for(const route of new Set([homePage??link,link])){
   const html=render({route:route.replace(/#.*$/,""),statuses,language,extra}),marked=currentLines(html);
   // "My work" is named "Dashboard" in the laboratory and pharmacy drawings; a menu line that is this very address may stand for it. Accounts without a drawn menu mark their area.
   if(marked.length!==1||marked[0].label!==homeLine(html).label&&marked[0].href.replace(/#.*$/,"")!==route.replace(/#.*$/,"")&&resolveDrawn(roleProfile))wrong.push([roleProfile,language,route,marked.map(x=>x.label+" "+x.href).join(" + ")||"none"].join(" "));
  }
 }
 assert.deepEqual(wrong,[]);
 for(const page of ["/workforce/hr/work","/workforce/emergency","/workforce/hr/payroll","/workforce/programmes","/workforce/gate"])assert.ok(own.has(page),page+" is a job's own home");
});
test("a view of the emergency page is not My work, and the phone bar never adds a second current line",()=>{
 const statuses=allAvailable(),extra={roleProfile:"R05",homePage:"/workforce/emergency"};
 assert.deepEqual(currentLines(render({route:"/workforce/emergency?view=patients",statuses,extra})).map(x=>x.label),["Emergency patients"]);
 assert.deepEqual(currentLines(render({route:"/workforce/emergency?view=stock",statuses,extra})),[]);
 const bar=language=>render({route:"/workforce/emergency",statuses,extra,language}).match(/<nav[^>]*data-shell-mbar[^>]*>([\s\S]*?)<\/nav>/)[1];
 for(const [language,words] of [["en","Current page"],["fr","Page actuelle"]]){assert.doesNotMatch(bar(language),/aria-current/);assert.equal([...bar(language).matchAll(new RegExp('data-current="" aria-description="'+words+'"',"g"))].length,1);}
 assert.match(css,/\.mbar>a\[data-current\]\{/);
});
// Added 2026-12-22: the drawn homes have no visible title, so each names itself "My work" once for a screen reader.
test("every drawn home without a visible title has one h1, in English and in French",()=>{
 for(const [file,times] of [["wards-maternity/WardsHome",1],["surgery-and-theatre/TheatreHome",1],["dashboards/triage/emergency/EmergencyWorkspace",1],["programmes/drawn/Pages",1],["analytics/director/Home",1]]){
  const text=readFileSync(path.join(root,"apps/web/components",file+".tsx"),"utf8");
  assert.equal([...text.matchAll(/<h1 id="my-work" className="visually-hidden">\{[^}]*"My work"[^}]*\}<\/h1>|<h1 id="my-work" className="visually-hidden">\{lang==="fr"\?"Mon travail":"My work"\}<\/h1>/g)].length,times,file);
  assert.match(text,/Mon travail/);
 }
});
// Added 2026-12-23: the server marked "My work" on a page with a query (/workforce?desk=documents) until the scripts ran.
test("every drawn menu marks the opened page in the very first render, in English and French",()=>{
 const wrong=[];let seen=0;
 for(const [role,menu] of Object.entries(nav.drawn)){
  if(typeof menu==="string")continue;
  for(const item of [...menu.sections.flatMap(s=>s.items),...(menu.after??[])]){
   if(!item.href?.includes("?"))continue;
   for(const lang of ["en","fr"]){
    const side=sidebar(render({route:item.href,language:lang,statuses:allAvailable(),extra:{roleProfile:role}}));
    const links=[...side.matchAll(/<a([^>]*)>([\s\S]*?)<\/a>/g)].map(m=>({on:m[1].includes('aria-current="page"'),href:/href="([^"]*)"/.exec(m[1])?.[1].replaceAll("&amp;","&")}));
    if(!links.some(l=>l.href===item.href))continue;
    seen++;const on=links.filter(l=>l.on).map(l=>l.href);
    if(on.length!==1||on[0]!==item.href)wrong.push(role+" "+lang+" "+item.en+": "+on.join());
   }
  }
 }
 assert.ok(seen>100,"menus rendered: "+seen);
 assert.deepEqual(wrong,[]);
});
test("the programmes' Notifications line is left out for a job without the right to an inbox",()=>{
 const menu=inbox=>sidebar(render({statuses:{programmes:"available","read.inbox":inbox},extra:{roleProfile:"R51"}}));
 for(const known of ["available","check"])assert.match(menu(known),/href="\/workforce\/programmes\/notifications"/);
 assert.doesNotMatch(menu("role"),/programmes\/notifications/);assert.match(menu("role"),/href="\/workforce\/programmes\/help"/);
});
