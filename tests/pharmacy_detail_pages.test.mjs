// Pharmacy v2 drawing (FINAL-pharmacy-v2.html, approved 13 December 2026): the prescription detail and drug detail pages open inside
// the pharmacist's existing screens (?order= on the dispensing queue, ?medicine= on stock), and what no service gives says so.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url),appRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=require("typescript");
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),cache=new Map();
let address=null;
function load(relative){
 const file=path.join(repository,relative);if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);
 const compiled=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);const localRequire=name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...props})=>React.createElement("a",props,children)};
  if(name==="next/navigation")return {__esModule:true,useSearchParams:()=>address};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")&&!path.extname(name)){const target=path.resolve(path.dirname(file),name);const found=[".ts",".tsx","/index.ts","/index.tsx"].map(x=>target+x).find(x=>existsSync(x))??target+".tsx";return load(path.relative(repository,found));}
  return from(name);};
 new Function("require","module","exports",compiled)(localRequire,module,module.exports);return module.exports;
}
const {PharmacyWorkbench}=load("apps/web/components/pharmacy/PharmacyWorkbench.tsx");
const links=load("apps/web/components/pharmacy/detail-links.ts");
const ORDER="11111111-1111-4111-8111-111111111111";
const render=(screen,query)=>{address=query?new URLSearchParams(query):null;try{return renderToStaticMarkup(React.createElement(PharmacyWorkbench,{screen}));}finally{address=null;}};
const read=p=>readFileSync(path.join(repository,p),"utf8");

test("record page addresses: a valid reference only, under the existing pharmacy screens",()=>{
 assert.equal(links.prescriptionHref(ORDER.toUpperCase()),screenPath("M13-S01")+"?order="+ORDER);
 assert.equal(links.prescriptionHref("o1"),undefined);assert.equal(links.prescriptionHref(null),undefined);
 assert.equal(links.medicineHref(ORDER),screenPath("M13-S06")+"?medicine="+ORDER);
 assert.equal(links.medicineHref("AMOX-500"),screenPath("M13-S06")+"?medicine=AMOX-500");
 for(const bad of ["../x","a b","",undefined,"x".repeat(65)])assert.equal(links.medicineHref(bad),undefined,String(bad));
 assert.doesNotMatch(screenPath("M13-S01")+screenPath("M13-S06"),/M13|S0\d/,"plain-word addresses");
});

test("?order= on the queue opens the prescription detail page instead of the queue; anything else keeps the queue",()=>{
 const html=render("M13-S01","order="+ORDER);
 assert.match(html,/data-pharmacy-page="prescription"/);assert.match(html,/<h1>Prescription detail<\/h1>/);assert.match(html,/Back to the queue/);
 assert.doesNotMatch(html,/Loading the dispensing queue/,"the queue list is not drawn under the page");
 assert.equal((html.match(/<h1/g)||[]).length,1,"one page title");
 for(const q of ["order=o1","order=","medicine="+ORDER,null]){const h=render("M13-S01",q);assert.doesNotMatch(h,/data-pharmacy-page/);assert.match(h,/Loading the dispensing queue/);}
 assert.doesNotMatch(render("M13-S02","order="+ORDER),/data-pharmacy-page/,"only the queue opens it");
});

test("?medicine= on stock opens the drug detail page with the drawing's blocks, honest where no service gives the value",()=>{
 const html=render("M13-S06","medicine="+ORDER);
 assert.match(html,/data-pharmacy-page="medicine"/);assert.match(html,/<h1>Drug detail<\/h1>/);
 assert.ok(html.includes('href="'+screenPath("M30-S02")+'"'),"back to Drug Information");
 for(const block of ["Receive delivery","Adjust stock","Register batch","Request from stores","Print medicine sheet","Generic name","Brand","Form","Strength","Code","Group","Formulary","Controlled","Price",
  "Stock","Reorder level","Dosing information","Usual adult dose","Caution","Batches and expiry","Movements","Safety and documents"])assert.ok(html.includes(block),block);
 // Drawing 5: interactions, substitutes and documents sit in the "Safety and documents" tab (?tab=safety opens it); recent dispensing sits in the Dispensing tab.
 {const safety=render("M13-S06","medicine="+ORDER+"&tab=safety");for(const block of ["Interactions","Substitutes","Documents"])assert.ok(safety.includes(block),"safety tab: "+block);assert.ok(render("M13-S06","medicine="+ORDER+"&tab=disp").includes("Recent dispensing"),"dispensing tab");}
 assert.ok((html.match(/Not available yet/g)||[]).length>=8,"each block with no service says it is not available yet");
 assert.doesNotMatch(render("M13-S06","medicine=../x"),/data-pharmacy-page/);
});

test("the record pages carry no sample data or dosing text from the drawing, in English and French",()=>{
 const src=read("apps/web/components/pharmacy/PharmacyDetailPages.tsx");
 assert.doesNotMatch(src,/FCFA|XAF|CNPS|Padre Pio|Penicillin|Amoxicillin|capsule 3 times|3 times a day|Twice a day|\d+ kg|26 Dec/i,"sample values stay in the drawing");
 const {PHARMACY_DETAIL_TEXT:t}=load("apps/web/components/pharmacy/PharmacyDetailPages.tsx");
 const keys=o=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==="object"&&!Array.isArray(v)?keys(v).map(x=>k+"."+x):[k]);
 assert.deepEqual(keys(t.fr).sort(),keys(t.en).sort(),"every English text has its French");
 assert.equal(t.en.cols.length,t.fr.cols.length);assert.equal(t.en.cols.length,10,"the drawn medicines table has ten columns");
 const css=read("apps/web/components/pharmacy/drawn/pharmacy-drawn-overrides.module.css");
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/shadow|gradient/i);assert.match(css,/\.host:global\(\.dw-5\) :global\(\.page\)\{position:static;width:auto;height:auto;overflow:visible/,"the drawn page card is the drawing's .page, placed in the flow");
 assert.match(css,/\.host:global\(\.dw-5\) :global\(\.b\)\.row\{height:32px\}/,"row controls are 32px");
});

test("the task screens are drawn as the drawing's pages: white page card, drawn bars, drawn actions with no service say so",()=>{
 const src=read("apps/web/components/pharmacy/PharmacyWorkbench.tsx"),css=read("apps/web/components/pharmacy/pharmacy-drawn.module.css");
 assert.match(src,/<section className=\{styles\.root\+\(detail\?"":" "\+drawn\.page\)\}/,"the screen is the drawing's page card");
 assert.match(css,/\.page\.page\{background:var\(--surface\);border:1px solid var\(--border\);border-radius:10px;padding:20px 24px/);
 assert.match(css,/\.b\.b\.b\.b,[^{]*\{height:var\(--control-height\);min-height:0;padding:0 14px;border:1px solid var\(--border-strong\);border-radius:var\(--radius-control\);font-size:13px;font-weight:600/,"the drawing's .b at the one button height and radius (docs/spec/styling.md)");
 assert.match(css,/\.page\.page td \.b\.b\.b\.b\{height:32px\}/,"row controls 32px");
 assert.match(css,/th\{text-align:left;background:var\(--surface-subtle\);padding:10px;font-size:12\.5px/,"the drawing's table head");
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/#[0-9a-fA-F]{3,8}\b|shadow|gradient/i);
 for(const [screen,words] of [["M13-S06",["Receive delivery","Adjust stock","Move between stores","Register batch"]]]){
  const html=render(screen,null);for(const w of words)assert.ok(html.includes(w),screen+": "+w);
  assert.match(html,/Move between stores<\/span><\/button><span[^>]*>Not available yet/,"no service: disabled with the drawing's tag");
 }
 for(const words of [["Take next prescription","Scan barcode","Check for overdue releases","Daily dispensing report"],["Ask the doctor","Put on hold","Patient instructions"],["Stock movement report"],["Expiry and recall list","Controlled register"]])
  for(const w of words)assert.ok(src.includes(w),w);
 assert.match(src,/fr:"Prendre l’ordonnance suivante"/);
});
