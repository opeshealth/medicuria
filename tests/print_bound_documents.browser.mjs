/* P01, P02, P08 and P13: the real React preview in Chrome with explicitly synthetic same-origin API replies.
 * Prints each one to PDF in English and French and reads every physical page. Not a live hospital integration. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:http";
import {once} from "node:events";
import {resolveTemplate} from "../apps/web/app/documents/document-runtime.mjs";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");
const json=async p=>JSON.parse(await readFile(path.join(root,p),"utf8"));
const catalog=await json("registers/hospital-document-template-catalog-v1.json"),library=await json("registers/hospital-document-field-library.json");
const french=await json("apps/web/components/print-marks/print-fr.json");
const temporary=await mkdtemp(path.join(tmpdir(),"print-bound-"));
const R="11111111-1111-4111-8111-111111111111",P="22222222-2222-4222-8222-222222222222",N="44444444-4444-4444-8444-444444444444",STAFF="55555555-5555-4555-8555-555555555555";
const long=Array.from({length:150},(_,i)=>"Synthetic course line "+(i+1)).join("\n");
const person=id=>({patientId:id,identityStatus:"VERIFIED",revision:3,mergedInto:null,legalName:"SYNTHETIC PERSON",dateOfBirth:"1990-05-17",estimatedAgeYears:null,birthInformation:"KNOWN",language:"en",history:[]});
const wrap=data=>({resource:"x",patientId:P,encounterId:R,facilityId:N,data});
const L="/api/clinical/longitudinal/"+P+"/"+R;
const replies=()=>({
 ["/api/registry/proxy/read/"+R]:person(R),["/api/registry/proxy/read/"+P]:person(P),
 ["/api/scheduling/proxy/appointments/"+R]:{appointmentId:R,status:"CONFIRMED",version:2,patientRef:P,slotId:N,startsAt:"2026-12-10T08:00:00Z",endsAt:"2026-12-10T08:30:00Z",resourceId:N,resourceCode:"CARD-1",resourceType:"CLINIC"},
 "/api/scheduling/proxy/facility/settings":{configured:true,timeZone:"Africa/Douala",version:1},
 ["/api/beds/proxy/outcome/"+R]:{outcomeId:N,patientId:P,outcome:"DISCHARGED",status:"CONFIRMED",reason:"Synthetic reason",confirmedAt:"2026-12-01T11:00:00Z"},
 [L+"/summary"]:wrap({encounterId:R,revision:9,stage:"DISCHARGED"}),
 [L+"/note-index"]:wrap({notes:[{id:N,status:"SIGNED",title:"Discharge summary",confidential:false,parent:null}],nextId:null}),
 [L+"/notes/"+N]:wrap({id:N,status:"SIGNED",author:STAFF,title:"Discharge summary",body:long,confidential:false,signer:STAFF,signedAt:"2026-12-01T10:00:00Z",cosignPending:false,sections:{}}),
 ["/api/operations/proxy/M14/cases/"+R]:{case:{caseId:R,patientRef:P,procedureCode:"PROC1",laterality:"LEFT",surgeonId:STAFF,state:"RECOVERY",version:5},anaesthesia:[],intraop:[],outcome:{completedAt:"2026-12-01T09:10:00Z",summary:long,recordedBy:STAFF},handover:null,audit:[{action:"PROCEDURE_STARTED",occurredAt:"2026-12-01T07:20:00Z"}]}});
let fixture=replies(),server,browser,documents=0,templates;
const reply=(res,status,value)=>{res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "export default new Proxy({},{get:(_,k)=>String(k)});";};');
 templates=Object.fromEntries(["P01","P02","P08","P13"].map(c=>[c,resolveTemplate(catalog.templates.find(t=>t.id===c),library.fieldGroups)]));
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {BoundDocument} from ${JSON.stringify(path.join(root,"apps/web/components/print-bound/BoundDocument.tsx"))};const t=${JSON.stringify(templates)};const code=location.pathname.slice(1);createRoot(document.getElementById("root")).render(<React.StrictMode><BoundDocument code={code} tpl={t[code]} reference=${JSON.stringify(R)}/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://localhost");
  if(/^\/P\d\d$/.test(url.pathname)){res.setHeader("content-type","text/html");res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Synthetic print fixture</title><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script>process={env:{NODE_ENV:"development"}}</script><script src="/bundle.js"></script></body></html>');return;}
  if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
  if(url.pathname==="/styles.css"){res.setHeader("content-type","text/css");res.end(await readFile(path.join(root,"apps/web/app/documents/document-print.css"))+"\n"+await readFile(path.join(root,"apps/web/components/print-marks/print-marks.css")));return;}
  const body=fixture[url.pathname];reply(res,body?body.__status??200:404,body??{error:"not_found"});
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 const origin="http://127.0.0.1:"+server.address().port;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const page=await browser.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__prints=0;window.print=()=>{window.__prints++;};});
 const ready=()=>page.getByRole("button",{name:/Print preview|Imprimer l'aperçu/});
 const sheets=async name=>{
  // -raw reads the words in the order they are written: the slanted "NOT VALID" across the sheet must not be mixed into the lines under it.
  const file=path.join(temporary,name+".pdf");await page.pdf({path:file,preferCSSPageSize:true,printBackground:false,format:"A4"});
  return execFileSync(process.env.PDFTOTEXT||"pdftotext",["-raw","-enc","UTF-8",file,"-"],{encoding:"utf8"}).split("\f").slice(0,-1).map(s=>s.replace(/\s+/g," "));
 };
 for(const code of ["P01","P02","P08","P13"]){
  await page.goto(origin+"/"+code);await ready().waitFor();
  for(const lang of ["en","fr"]){
   if((await page.locator(".syn-doc-app").getAttribute("lang"))!==lang)await page.getByRole("button",{name:lang==="fr"?"Français":"English",exact:true}).click();
   await page.locator(`.syn-doc-app[lang=${lang}]`).waitFor();
   const pages=await sheets(code+"-"+lang),all=pages.join(" ");
   if(code==="P08"||code==="P13")assert.ok(pages.length>1,code+" overflows onto more sheets");
   // Staff never see template codes (formReference hides P01-P18): a sheet's identity is the printed title, or the code where one shows.
   const title=lang==="fr"?(french[templates[code].title]??templates[code].title):templates[code].title;
   pages.forEach((text,i)=>{
    assert.ok(new RegExp("\\b"+code+"\\b").test(text)||text.includes(title),`${code} ${lang} page ${i+1}: identity (${title})`);
    for(const mark of ["NOT VALID","NON VALIDE",R,`Page ${i+1} / ${pages.length}`])assert.ok(text.includes(mark),`${code} ${lang} page ${i+1}: ${mark}`);
   });
   assert.ok(all.includes("SYNTHETIC PERSON"),code+" "+lang+" content: the patient's name is missing in: "+all);
   assert.doesNotMatch(all,/____|undefined|null|\[object/,code+" "+lang+" content");
   assert.ok(all.includes(lang==="en"?"Release status: blocked":"Statut de délivrance : bloqué"));documents++;
  }
  await page.getByRole("button",{name:"English",exact:true}).click();
 }
 // an unchanged record prints; a rescheduled one does not, until its new time has been shown
 await page.goto(origin+"/P02");await ready().waitFor();await ready().click();await page.locator("[data-print-now]").waitFor();await page.locator("dialog[open]").press("Escape");await page.locator("[data-print-now]").waitFor({state:"detached"});
 Object.assign(fixture["/api/scheduling/proxy/appointments/"+R],{version:3,startsAt:"2026-12-11T08:00:00Z",endsAt:"2026-12-11T08:30:00Z"});
 await ready().click();await page.getByRole("alert").waitFor();
 assert.equal(await page.locator("[data-print-now]").count(),0,"no preview of a record that changed");assert.match(await page.locator("main").innerText(),/2026-12-11 09:00 Africa\/Douala/);
 // refusals show the reason, no print control and no field list
 for(const [status,wording] of [[401,/sign-in required/],[403,/cannot access/],[404,/not found/],[503,/unavailable/]]){
  fixture["/api/registry/proxy/read/"+R]={__status:status,error:"x"};
  await page.goto(origin+"/P01");await page.getByRole("alert").waitFor();
  assert.match(await page.getByRole("alert").innerText(),wording);assert.equal(await ready().count(),0);assert.equal(await page.locator(".syn-doc-section").count(),0);
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({qualification:"actual_React_component_real_Chrome_PDF_synthetic_HTTP",documents,refusals:4,liveClinicalIntegration:false}));
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await rm(temporary,{recursive:true,force:true});}
