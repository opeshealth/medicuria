// The document previews in a real browser (owner, 27 December 2026: "the preview on the platform has lost its styling and formatting and is ugly").
// The real components are bundled into one page. The window opened from an emergency, maternity or director page (another drawing's wrapper) or from a
// page without a wrapper is the same window of the one print engine (components/print) with the same A4 sheet: no wrapper changes it, the sheet is made
// smaller as a whole on a phone, table lines are there, and the paper stays white in the dark theme. A paper shown on a page is no wider than A4, and the
// rules of the screen never reach the print. What the engine itself does is proved in one_print_engine.browser.mjs.
// Pictures go to MEDICURIA_UI_ARTIFACT_DIR (or are not kept).
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,mkdir,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(path.join(root,"package.json"));
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-previews-"));
const where=name=>path.dirname(require.resolve(name+"/package.json",{paths:[path.join(root,"apps/web")]}));
const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),entry=path.join(temporary,"entry.tsx");
await writeFile(loader,'const ts=require('+JSON.stringify(require.resolve("typescript"))+');module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};');
await writeFile(css,`module.exports=function(source){
 let text=source;const names={};
 if(this.resourcePath.endsWith(".module.css")){
  text=text.replace(/:global\\(((?:[^()]|\\([^()]*\\))*)\\)/g,(m,g)=>g.replace(/\\./g,"\\u0001"));
  text=text.replace(/\\.([A-Za-z_][\\w-]*)/g,(m,n)=>{names[n]="m_"+n;return "."+names[n];}).replace(/\\u0001/g,".");
 }
 return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy("+JSON.stringify(names)+",{get:(o,k)=>o[k]??String(k)});";
};`);
const at=p=>JSON.stringify(path.join(root,"apps/web",p));
await writeFile(entry,[
 'import{useEffect}from"react";import{createRoot}from"react-dom/client";',
 'import '+at("app/globals.css")+';',
 'import{Dw3}from '+at("components/drawn/Dw3.tsx")+';import{Dw4}from '+at("components/drawn/Dw4.tsx")+';import{Dw10}from '+at("components/drawn/Dw10.tsx")+';import{Dw12}from '+at("components/drawn/Dw12.tsx")+';import{Dw14}from '+at("components/drawn/Dw14.tsx")+';',
 'import '+at("components/dashboards/office/reception-overrides.css")+';',
 'import{printNurseList}from '+at("components/nursing/NursePrintSheet.tsx")+';import{SheetDialog}from '+at("components/dashboards/office/ReceptionOutputs.tsx")+';',
 '',
 'import{PrintFooter,PrintLetterhead,PrintPatient,PrintSigns,PrintTitle,PrintWatermark,usePrintLetterhead}from '+at("components/print/Letterhead.tsx")+';',
 'const q=new URLSearchParams(location.search),lang=q.get("lang")==="fr"?"fr":"en",say=(en,fr)=>lang==="fr"?fr:en;',
 'const cols=[say("Patient","Patient"),say("Reason","Motif"),say("Waiting","Attente"),say("State","État")],rows=[["SYNTHETIC Patient A","Chest pain","12 min","Arrived"],["SYNTHETIC Patient B","Burn, left hand","25 min","In care"],["SYNTHETIC Patient C","Fever","41 min","Waiting"]];',
 'const Table=()=><table className="list-rows"><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r[0]}>{r.map((c,i)=><td key={i} data-label={cols[i]}>{c}</td>)}</tr>)}</tbody></table>;',
 'function Nurse(){useEffect(()=>printNurseList(say("Emergency patients","Patients aux urgences"),cols,rows,lang),[]);return <div style={{height:1400}}>THE PAGE BEHIND</div>;}',
 'const Desk=()=><SheetDialog lang={lang} paper="A4" onClose={()=>{}} make={l=>({title:l==="fr"?"File d’attente":"Queue list",number:"Q-27",file:"queue",head:cols,rows,facts:[["Total","3"]],signs:[l==="fr"?"Établi par":"Prepared by","Cachet"]})}/>;',
 'function Paper({kind="a4"}){const m=usePrintLetterhead(lang);return <><PrintWatermark model={m}/><PrintLetterhead model={m} lang={lang} paper={kind}/><PrintTitle title={say("Laboratory report","Compte rendu d’analyses")} number="LAB-1" date="27/12/2026" lang={lang} paper={kind}/><PrintPatient lang={lang} paper={kind} rows={[["Patient","SYNTHETIC Patient A"],[say("Record no.","N° dossier"),"SPH-0000001"]]}/><Table/><PrintSigns lang={lang} paper={kind}/><PrintFooter model={m} lang={lang} paper={kind} printedAt="27/12/2026 09:00"/></>;}',
 'const Page=()=><article className="mc-lh-paper"><Paper/></article>;',
 'const Wrap={dw3:Dw3,dw4:Dw4,dw10:Dw10,dw12:Dw12,dw14:Dw14}[q.get("in")]??(({children})=><>{children}</>),What={nurse:Nurse,desk:Desk,page:Page}[q.get("what")];',
 'document.documentElement.lang=lang;if(q.has("dark"))document.documentElement.dataset.medicuriaTheme="dark";',
 'createRoot(document.getElementById("root")).render(<main style={{padding:16}}><Wrap><What/></Wrap></main>);',
].join("\n"));
await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css},{test:/\.m?js$/,resolve:{fullySpecified:false}}]},
 resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),path.join(root,"apps/web/node_modules"),"node_modules"],alias:{react:where("react"),"react-dom":where("react-dom")}},devtool:false,performance:{hints:false}},
 (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
const bundle=await readFile(path.join(temporary,"bundle.js"),"utf8");
const PAGE='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Previews</title></head><body style="margin:0"><div id="root"></div><script>process={env:{NODE_ENV:"development"}}</script><script src="bundle.js"></script></body></html>';
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const shots=process.env.MEDICURIA_UI_ARTIFACT_DIR?path.join(process.env.MEDICURIA_UI_ARTIFACT_DIR,"document-preview"):null;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
try{
 const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.route("https://previews.fixture/**",r=>{const p=new URL(r.request().url()).pathname;
  return p.endsWith("bundle.js")?r.fulfill({contentType:"text/javascript",body:bundle}):p.startsWith("/api/")?r.fulfill({status:404,contentType:"application/json",body:"{}"}):r.fulfill({contentType:"text/html",body:PAGE});});
 const open=async(query,width,name)=>{await page.setViewportSize({width,height:width<500?844:900});await page.goto("https://previews.fixture/?"+query);await page.waitForTimeout(500);if(shots)await page.screenshot({path:path.join(shots,name+"-"+width+".png")});};
 const box=(sel)=>page.locator(sel).first().evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {left:r.left,right:r.right,top:r.top,width:r.width,height:r.height,position:s.position,background:s.backgroundColor};});
 /** The first sheet in the frame of the open preview. */
 const sheet=()=>page.frameLocator("dialog[data-print-preview] iframe").locator(".mp-page").first();
 for(const [width,lang] of [[1366,"en"],[390,"fr"]]){
  for(const where of ["dw3","dw10","dw12","dw14","none"]){
   await open(`what=nurse&in=${where}&lang=${lang}`,width,"window-"+where);await sheet().waitFor({timeout:15000});await page.waitForTimeout(250);
   const name=where+" "+width,win=await box("dialog[data-print-preview] div:has(> header):has(iframe)"),paper=await sheet().boundingBox();
   ok(win.position==="fixed"&&win.left>=0&&win.right<=width&&win.width>=width-60/* 2 x 16 px edge and a scroll bar of the page */,name+": the window covers the screen "+JSON.stringify(win));
   ok(paper.x>=0&&paper.x+paper.width<=width+1,name+": the paper fits the window "+JSON.stringify(paper));
   ok(width<500?paper.width>330:paper.width>=780,name+": the paper is as wide as A4 or a little more, or as the phone: "+paper.width);
   ok(Math.abs(paper.height/paper.width-1123/794)<.03,name+": the paper has the shape of A4 "+paper.height/paper.width);
   const cell=await sheet().locator(".mp-body tbody td").first().evaluate(e=>{const s=getComputedStyle(e),t=getComputedStyle(e.closest("tr"));return [s.display,Math.max(...[s.borderBottomWidth,s.borderTopWidth,t.borderBottomWidth].map(parseFloat))];});
   ok(cell[0]==="table-cell"&&cell[1]>0,name+": the table keeps its lines "+cell);
   ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+": nothing is wider than the screen");
  }
  await open(`what=desk&in=dw4&lang=${lang}`,width,"desk");await sheet().waitFor({timeout:15000});await page.waitForTimeout(250);const desk=await sheet().boundingBox();ok(desk.x>=0&&desk.x+desk.width<=width+1,"reception sheet fits "+width);
  await open(`what=page&lang=${lang}`,width,"on-a-page");const shown=await box("article.mc-lh-paper");ok(shown.width<=794.5&&shown.right<=width,"a paper on a page is no wider than A4 "+width+" "+shown.width);
 }
 await open("what=nurse&in=dw10&dark",1366,"dark");await sheet().waitFor({timeout:15000});assert.equal(await sheet().evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(255, 255, 255)","paper is white in the dark theme");
 // Printing: none of these rules reach the paper.
 await open("what=page",1366,"print-check");await page.emulateMedia({media:"print"});
 const printed=await page.locator("article.mc-lh-paper").evaluate(e=>{const s=getComputedStyle(e);return [s.paddingTop,s.borderTopWidth,s.minHeight,s.maxWidth];});
 assert.deepEqual(printed,["0px","0px","0px","none"],"the screen's page has no part in the print");
 assert.deepEqual(errors,[]);console.log("document previews: "+checks+" checks passed"+(shots?", pictures in "+shots:""));
}finally{await browser.close();await rm(temporary,{recursive:true,force:true});}
