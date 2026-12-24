/**
 * The pharmacy screens: the way between them, a dispense handed over once and for a short time, and a release whose answer was lost is
 * shown as unknown.
 * Needs the installed npm packages; no database, browser or running service.
 */
import {stashDispense,takeDispense} from "../apps/web/components/pharmacy/task-context.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {screenPath,screenIdForHref} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url),appRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=require("typescript");
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),cache=new Map();
function load(relative){
 const file=path.join(repository,relative);if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);
 const compiled=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);const localRequire=name=>{
 if(name==="react"||name.startsWith("react/"))return appRequire(name);
 if(name==="next/link")return {__esModule:true,default:({children,...props})=>React.createElement("a",props,children)};
 // Outside the app router there is no address: the screens render their lists, not a record page.
 if(name==="next/navigation")return {__esModule:true,useSearchParams:()=>null};
 if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
 if(name.startsWith(".")&&!path.extname(name)){const target=path.resolve(path.dirname(file),name);const found=[".ts",".tsx","/index.ts","/index.tsx"].map(x=>target+x).find(x=>existsSync(x))??target+".tsx";return load(path.relative(repository,found));}
 return from(name);};
 new Function("require","module","exports",compiled)(localRequire,module,module.exports);return module.exports;
}
const {PharmacyWorkbench}=load("apps/web/components/pharmacy/PharmacyWorkbench.tsx");
const read=p=>readFileSync(path.join(repository,p),"utf8"),source=read("apps/web/components/pharmacy/PharmacyWorkbench.tsx"),css=read("apps/web/components/pharmacy/pharmacy.module.css");
const render=id=>renderToStaticMarkup(React.createElement(PharmacyWorkbench,{screen:id}));
test("all existing pharmacy screens render readable task surfaces without a second rail or technical heading",()=>{
 for(let i=1;i<=7;i++){const id="M13-S0"+i,html=render(id);assert.ok(html.includes('data-testid="pharmacy-'+id+'"'));assert.doesNotMatch(html,/<nav|<aside|Medicuria · M13/);assert.match(html,/<fieldset/);assert.doesNotMatch(html,/not yet enabled/);}
 assert.match(render("M13-S01"),/Loading the dispensing queue/);assert.doesNotMatch(render("M13-S01"),/Refresh queue|Review stock|Receipts and returns/);
});
test("connected workflow destinations are exactly existing canonical pharmacy screens",()=>{
 const screens=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M13");
 const links=[...source.matchAll(/href=\{screenPath\("(M13-S\d+)"\)\}/g)].map(match=>screenPath(match[1]));
 assert.ok(links.length>0,"existing workflow links must be inspected");
 for(const href of links){assert.ok(screens.some(s=>s.id===screenIdForHref(href)),href);assert.doesNotMatch(href,/[?#]/);}
 assert.match(source,/stashDispense\(r\.dispenseId\)/);
 for(const id of ["M13-S03","M13-S04","M13-S05"])assert.ok(links.includes(screenPath(id)),id);
});
test("dispensing reference handoffs validate, expire and are consumed once without browser storage",()=>{
 const id="11111111-1111-4111-8111-111111111111";stashDispense(id);assert.equal(takeDispense(),id);assert.equal(takeDispense(),"");stashDispense("wrong");assert.equal(takeDispense(),"");
 const now=Date.now;try{Date.now=()=>1000;stashDispense(id);Date.now=()=>122000;assert.equal(takeDispense(),"");}finally{Date.now=now;}
 assert.doesNotMatch(source,/localStorage|sessionStorage/);
});
test("record reads and refusal rendering have explicit scope and pending protections",()=>{
 assert.match(source,/ticket===epoch\.current&&active\.current===requested/);assert.match(source,/s\(r\.dispenseId\)\.toLowerCase\(\)===requested/);assert.match(source,/setD\(null\);setRawId/);
 assert.match(source,/!blocked&&<fieldset key=\{screen\+":"\+person\} disabled=\{busy\}/);assert.match(source,/if\(status===403&&!\(action&&/);assert.match(source,/_must_be_independent/);assert.match(source,/admissionDenied\.current=true;clearPharmacySelection\(\)/);
 assert.match(source,/pending\.current\|\|admissionDenied\.current/);assert.match(source,/ask\(\{title:t\.dispense,message:t\.discard/);
});
test("release uncertainty and backend authorisation remain the action authority",()=>{
 assert.match(source,/d\.status==="CONSUME_PENDING"\?<button/);assert.match(source,/disabled=\{busy\|\|d\.status!=="AUTHORIZED"\|\|Boolean\(d\.stopRequested\)\}/);assert.match(source,/Outcome unknown: do not hand over/);assert.doesNotMatch(source,/MEDICURIA_M13_ENABLED\s*=|AUTHORIZATION_REF\s*=/);
});
test("pharmacy typography and responsive controls use v2.2 clinical typography",()=>{
 assert.match(css,/var\(--type-page-title\)/);assert.match(css,/var\(--type-label\)/);assert.match(css,/@media\(max-width:767px\)/);assert.match(css,/var\(--control-height-touch\)/);assert.match(css,/content:attr\(data-label\)/);
 // Breakpoints in @media conditions are layout widths, not sizes or colours: they are left out of the token check.
 assert.doesNotMatch(css.replace(/@media\([^)]*\)/g,""),/box-shadow|gradient|glow|#[0-9a-fA-F]{3,8}\b|[0-9]rem|[3-9]px|[0-9]{2}px(?!\))/,"flat, and sizes and colours only from the shared tokens");
 assert.match(source,/File de dispensation/);assert.match(source,/Continuer vers la remise/);
});
