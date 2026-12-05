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
  if(name==="next/navigation")return {usePathname:()=>screenPath("G-S01"),useRouter:()=>({refresh(){}})};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")){
   const resolved=path.resolve(path.dirname(file),name);
   if(!path.extname(name))return load(path.relative(repository,resolved+(existsSync(resolved+".tsx")?".tsx":".ts")));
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
 for(const [language,heading,skip] of [["fr","Connexion du personnel vérifiée","Aller au contenu"],["en","Verified staff sign-in","Skip to content"]]){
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
  assert.match(html,/<details class="ops001-task-nav">/);
  assert.equal((html.match(/<h1\b/g)||[]).length,1,screenId);
 }
});

test("scoped task navigation preserves canonical peer destinations and current task",()=>{
 const html=render("G-S01");
 const taskNav=html.match(/<details class="ops001-task-nav">([\s\S]*?)<\/details>/)?.[1];
 assert.ok(taskNav);
 for(const id of ["G-S01","G-S02","G-S04","G-S05","G-S07","G-S08","G-S09","M01-S02"]){
  assert.ok(taskNav.includes(`href="${screenPath(id)}"`),id);
 }
 assert.match(taskNav,/<a(?=[^>]*href="\/workforce\/workspace\/sign-in")(?=[^>]*aria-current="page")[^>]*>/);
 assert.doesNotMatch(html,/<aside[^>]*>[\s\S]*?<details class="module"/);
});

test("unavailable modules remain non-navigable after visual cleanup",()=>{
 const html=render("G-S01");
 const rail=html.match(/<aside[^>]*>([\s\S]*?)<\/aside>/)?.[1]||"";
 assert.doesNotMatch(rail,/Clinical notes and diagnoses|data-status=/);
 assert.ok(!html.includes('href="'+screenPath("M05-S01")+'"'));
 assert.match(html,/Clinical release not approved/);
 assert.match(html,/data-acceptance="partial-not-certified"/);
});

test("navigation styles preserve spacing, selected marker, outline icons and wrapping",()=>{
 assert.match(css,/grid-template-columns:248px minmax\(0,1fr\)/);
 assert.match(css,/border-inline-start:3px solid transparent/);
 assert.match(css,/border-inline-start-color:var\(--surface\)/);
 assert.match(css,/@media\(max-width:1199px\)/);
 assert.match(workspaceCss,/\.ops001-page svg\{fill:none;/);
 assert.match(workspaceCss,/grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,240px\),1fr\)\)/);
 assert.doesNotMatch(workspaceCss,/grid-template-columns:(260|214)px/);
 for(const styles of [css,workspaceCss]){
  assert.doesNotMatch(styles,/(?:box|text)-shadow:(?!none\b)|linear-gradient\(|radial-gradient\(|transform\s*:\s*scale\(|text-overflow\s*:\s*ellipsis|overflow-x\s*:\s*hidden/);
 }
});

test("shared language controls reuse the persistent shell language preference",()=>{
 assert.ok(source.includes('onClick={()=>changeLocale("en")}'));
 assert.ok(source.includes('onClick={()=>changeLocale("fr")}'));
 assert.doesNotMatch(source,/localStorage|sessionStorage/);
 assert.doesNotMatch(source,/\uFFFD|\u00C3/i);
 assert.ok(source.includes("T\u00e2ches de l\u2019espace partag\u00e9"));
 assert.ok(source.includes("T\u00e2ches cliniques partag\u00e9es"));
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
   if(name==="./display-language")return load("apps/web/lib/app-shell/display-language.ts");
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
