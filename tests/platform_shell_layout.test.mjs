/**
 * The page frame and its language: chosen on the server, kept in the browser, one menu only, and a module that is unavailable cannot be
 * opened.
 * Needs the installed npm packages; no database, browser or running service.
 */
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
const appRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const React=appRequire("react");
const {renderToStaticMarkup}=appRequire("react-dom/server");
const ts=require("typescript");
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const cache=new Map();
const Link=React.forwardRef(function FixtureLink({href,children,...props},ref){
 return React.createElement("a",{...props,href,ref},children);
});
let currentPath=screenPath("G-S01");
function load(relative){
 const file=path.join(repository,relative);
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};
 cache.set(file,module);
 const source=readFileSync(file,"utf8");
 const compiled=ts.transpileModule(source,{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:Link};
  if(name==="next/navigation")return {usePathname:()=>currentPath.split(/[?#]/)[0],useSearchParams:()=>new URLSearchParams(currentPath.split("#")[0].split("?")[1]??""),useRouter:()=>({refresh(){}})};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")){
   const resolved=path.resolve(path.dirname(file),name);
   if(!path.extname(name))return load(path.relative(repository,existsSync(resolved+".tsx")?resolved+".tsx":existsSync(resolved+".ts")?resolved+".ts":path.join(resolved,"index.ts")));
  }
  return from(name);
 };
 new Function("require","module","exports",compiled)(localRequire,module,module.exports);
 return module.exports;
}
const {AppShell}=load("apps/web/components/app-shell/AppShell.tsx");
const SharedWorkspace=load("apps/web/app/workforce/clinical/SharedOps001Workspace.tsx").default;
const css=readFileSync(path.join(repository,"apps/web/components/app-shell/app-shell.module.css"),"utf8");
const workspaceCss=readFileSync(path.join(repository,"apps/web/app/workforce/clinical/ops001-workspace.css"),"utf8");
const source=readFileSync(path.join(repository,"apps/web/app/workforce/clinical/SharedOps001Workspace.tsx"),"utf8");
const catalog=JSON.parse(readFileSync(path.join(repository,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const state={signedIn:false,identityReady:false,user:null,facility:null,statuses:Object.fromEntries(catalog.groups.flatMap(group=>group.modules).map(module=>[module.id,"setup"]))};
function render(screenId){return renderToStaticMarkup(React.createElement(AppShell,{shell:"workforce",state},React.createElement(SharedWorkspace,{screenId})));}

test("the server-rendered shell and sign-in workstation share the request language",()=>{
 const {InitialShellLanguage}=load("apps/web/lib/app-shell/lang-sync.ts");
 for(const [language,heading,skip] of [["fr","<h1>Connexion</h1>","Aller au contenu"],["en","<h1>Sign in</h1>","Skip to content"]]){
  const tree=React.createElement(AppShell,{shell:"workforce",state},React.createElement(SharedWorkspace,{screenId:"G-S01"}));
  const html=renderToStaticMarkup(React.createElement(InitialShellLanguage.Provider,{value:language},tree));
  assert.ok(html.includes(heading));
  assert.ok(html.includes(skip));
  assert.match(html,new RegExp('<main[^>]*lang="'+language+'"'));
  assert.match(html,new RegExp('<div class="shell" lang="'+language+'"'));
 }
});

test("browser language selection honors supported languages, quality values and original order",()=>{
 const {browserLanguage,displayLanguage,queryLanguage}=load("apps/web/lib/app-shell/display-language.ts");
 for(const [header,expected] of [[null,"en"],["fr-CM, en;q=0.8","fr"],["fr;q=0.2, en-GB;q=0.9","en"],["de, fr;q=0.7, en;q=0.7","fr"],["fr;q=0","en"],["fr;q=17, en;q=0.5","en"]])
  assert.equal(browserLanguage(header),expected,header??"missing header");
 for(const invalid of ["en-US","fr; Secure","",["fr"],null])assert.equal(displayLanguage(invalid),null);
 for(const [query,expected] of [["lang=fr","fr"],["lang=fr&lang=en",null],["lang=en&lang=en",null],["lang=unknown",null]])assert.equal(queryLanguage(new URLSearchParams(query)),expected);
});

test("workspace source and translations decode as UTF-8 before publication",()=>{
 const decoder=new TextDecoder("utf-8",{fatal:true});
 for(const directory of ["apps/web/app","apps/web/components","apps/web/lib","packages/ux-core/src"]){
  const root=path.join(repository,directory);
  for(const relative of readdirSync(root,{recursive:true})){
   if(!/\.(?:css|json|m?js|tsx?)$/.test(relative))continue;
   assert.doesNotThrow(()=>decoder.decode(readFileSync(path.join(root,relative))),path.join(directory,relative));
  }
 }
});

test("shared task surfaces retain one persistent global navigation rail",()=>{
 for(const screenId of ["G-S01","G-S02","G-S04","G-S05","G-S07","G-S08","G-S09"]){
  const html=render(screenId);
  assert.equal((html.match(/<aside\b/g)||[]).length,1,screenId);
  assert.match(html,/id="app-sidebar"/);
  assert.doesNotMatch(html,/class="ops001-sidebar"/);
  assert.doesNotMatch(html,/ops001-task-nav/,"the sidebar is the only navigation: the page has no task menu of its own");
  assert.equal((html.match(/<h1\b/g)||[]).length,1,screenId);
 }
});

test("the shared screens do not repeat the sidebar inside the page",()=>{
 const html=render("G-S01");
 const page=html.match(/<section class="ops001-page"[\s\S]*?<\/section>/)?.[0];
 assert.ok(page);
 assert.doesNotMatch(page,/<nav\b|<details\b/);
 assert.doesNotMatch(html,/<aside[^>]*>[\s\S]*?<details class="module"/);
});

test("unavailable modules remain non-navigable after visual cleanup",()=>{
 const html=render("G-S01");
 const rail=html.match(/<aside[^>]*>([\s\S]*?)<\/aside>/)?.[1]||"";
 assert.doesNotMatch(rail,/Clinical notes and diagnoses|data-status=/);
 assert.ok(!html.includes('href="'+screenPath("M05-S01")+'"'));
 // The visible release banner was removed from the shared screens (56979e4d4); the page still carries its not-certified marker.
 assert.match(html,/data-acceptance="partial-not-certified"/);
});

test("navigation styles preserve spacing, selected marker, outline icons and wrapping",()=>{
 // Widths are named once on .shell (--side-width); the grid uses the name, not a literal.
 assert.match(css,/--side-width:var\(--sidebar-width\)/);assert.match(css,/grid-template-columns:var\(--side-width\) minmax\(0,1fr\)/);
 // Updated 2026-12-13 (owner's drawings, copied exactly): the current row is the drawn #14667F fill with bold text (not colour alone), no side bar.
 // Updated 2026-12-28 (owner: one sidebar, the second blue named as a token): the same #14667F under its name --nav-active.
 assert.match(css,/\.sidebar a\[aria-current="page"\]\{background:var\(--nav-active\);font-weight:700\}/);
 assert.match(css,/@media\(min-width:768px\) and \(max-width:1199px\)/);
 assert.doesNotMatch(workspaceCss,/grid-template-columns:(260|214)px/);
 for(const styles of [css,workspaceCss]){
  // Updated 2026-12-28 (owner: one sidebar, every row one line): a menu name too long for the column ends in an ellipsis and is whole in the title of its link, so the ellipsis is no longer refused here.
  assert.doesNotMatch(styles,/(?:box|text)-shadow:(?!none\b)|linear-gradient\(|radial-gradient\(|transform\s*:\s*scale\(|overflow-x\s*:\s*hidden/);
 }
});

test("the shell owns the language switch: the shared screens only read the language",()=>{
 assert.ok(source.includes("const [locale]=useShellLanguage();"));
 assert.doesNotMatch(source,/changeLocale|aria-pressed/);
 assert.doesNotMatch(source,/localStorage|sessionStorage/);
 assert.doesNotMatch(source,/\uFFFD|\u00C3/i);
});


test("language events synchronize screens when preference storage is blocked",()=>{
 const previousWindow=globalThis.window;
 const previousDocument=globalThis.document;
 const browserWindow=new EventTarget();
 browserWindow.localStorage={getItem(){throw Error("blocked");},setItem(){throw Error("blocked");}};
 globalThis.window=browserWindow;
 globalThis.document={documentElement:{lang:"en"}};
 const cleanup=[];
 try{
  const file=path.join(repository,"apps/web/lib/app-shell/lang-sync.ts");
  const compiled=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const module={exports:{}};
  new Function("require","module","exports",compiled)(name=>{
   if(name==="./display-language"||name==="./display-language.ts")return load("apps/web/lib/app-shell/display-language.ts");
   assert.equal(name,"react");
   return {...React,useEffect(effect){cleanup.push(effect());}};
  },module,module.exports);
  const observed=[];
  module.exports.useShellLangSync(next=>observed.push(next));
  module.exports.setShellLang("fr");
  module.exports.setShellLang("not-a-language");
  module.exports.setShellLang("en");
  browserWindow.dispatchEvent(new CustomEvent(module.exports.SHELL_LANG_EVENT,{detail:"unknown"}));
  assert.deepEqual(observed,["fr","en"]);
  assert.equal(document.documentElement.lang,"en");
 }finally{
  for(const dispose of cleanup)dispose?.();
  if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
  if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
 }
});

test("referral subpages are deep links above the workspace and the sidebar stays flat",()=>{
 currentPath=screenPath("M16-S05");
 try{
  const auth={...state,signedIn:true,identityReady:true,user:"Referral coordinator",scopeKey:"synthetic-only",statuses:{M16:"available",M32:"role"}};
  const html=renderToStaticMarkup(React.createElement(AppShell,{shell:"workforce",state:auth,roleHint:"M16"},React.createElement("h1",null,"Follow-up")));
  const aside=html.match(/<aside\b[\s\S]*?<\/aside>/)?.[0]??"";
  const tabs=html.match(/<nav[^>]*data-workspace-pages[^>]*>([\s\S]*?)<\/nav>/)?.[1]??"";
  // Updated 2026-12-18: the referral coordinator has a drawing (17-insurance-referrals-transport), so the sidebar lists the drawn items, one level deep.
  assert.ok(aside.includes("Referral worklist")&&aside.includes("Transition handover")&&!aside.includes("sideTasks"));
  // Updated 2026-12-19: a drawn role shows only what its drawing shows. The drawing has no row of page tabs, so the drawn sidebar is the one
  // way to the referral pages (AppShell: workspace tabs only when the role is not drawn, or on an account page).
  assert.ok(isDrawnRole("M16"),"the referral coordinator is a drawn role");
  assert.equal(tabs,"","a drawn role has no page tabs");assert.doesNotMatch(html,/data-workspace-pages/);
  assert.ok(!html.includes(screenPath("M32-S04")));
 }finally{currentPath=screenPath("G-S01");}
});

/** Mirrors drawnMenu in AppShell.tsx: the area's role key (or its dashboard profile, or the profile it points to with "@") has a drawn menu. */
const roleNavModule=await import(new URL("../apps/web/lib/app-shell/role-nav.mjs",import.meta.url).href);
function isDrawnRole(area){
 const nav=roleNavModule.default,drawn=nav.drawn??{},key=nav.areas?.[area];if(!key)return false;
 let own=Object.hasOwn(drawn,key)?drawn[key]:drawn[roleNavModule.dashboardProfile(key)??""];
 if(typeof own==="string"&&own.startsWith("@"))own=drawn[own.slice(1)];
 return !!own&&typeof own==="object";
}
test("all configured workforce roles keep their task links out of the sidebar",()=>{
 const roles=JSON.parse(readFileSync(path.join(repository,"apps/web/lib/app-shell/role-nav.json"),"utf8"));
 const screens=new Map([...catalog.shared.screens,...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens))].map(s=>[s.id,s.route]));
 const statuses=Object.fromEntries(catalog.groups.flatMap(g=>g.modules.map(m=>[m.id,"available"])));
 let checked=0;
 try{
  for(const [area,key] of Object.entries(roles.areas)){
   const role=roles.roles[key];
   const auth={...state,signedIn:true,identityReady:true,user:role.name,scopeKey:"synthetic-only",statuses};
   for(const group of role.groups){
    if(group.ids.includes("G-S04"))continue;
    // The patient page (M05-S01) carries its own section tabs and shows no row of sibling links, so it is not the page opened here.
    const paths=group.ids.filter(id=>id!=="M05-S01").map(id=>screens.get(id)).filter(p=>p?.startsWith("/workforce/"));
    if(paths.length<2)continue;
    currentPath=paths[0];
    const html=renderToStaticMarkup(React.createElement(AppShell,{shell:"workforce",state:auth,roleHint:area},React.createElement("h1",null,"Work area")));
    const aside=html.match(/<aside\b[\s\S]*?<\/aside>/)?.[0]??"";
    const nav=html.match(/<nav[^>]*data-workspace-pages[^>]*>([\s\S]*?)<\/nav>/)?.[1]??"";
    assert.ok(!/<li(?=[ >])[^>]*>(?:(?!<\/li>)[\s\S])*<ul\b/.test(aside),role.name+" "+group.en);
    // A drawn role (2026-12-19: drawn UI replaces the role's whole UI) has no page tabs; every other role keeps its sibling page links.
    if(isDrawnRole(area))assert.doesNotMatch(html,/data-workspace-pages/,role.name+" "+group.en+" drawn role shows no page tabs");
    else assert.ok(nav.includes(paths[0]),role.name+" "+group.en+" workspace link");
    checked++;
   }
  }
  assert.ok(checked>30);
 }finally{currentPath=screenPath("G-S01");}
});
