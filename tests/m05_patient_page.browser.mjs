// Mounts the real clinical workspace chart (ConsultationOverview with its summary card, action row and eight tabs) and its real style sheets
// in a browser, in front of a synthetic hospital served by this process. Synthetic data only. It checks the owner's patient page layout
// (owner design 2026-12-12) at phone, tablet and desktop widths in English and French, and saves a screenshot of each when SHOTS_DIR is set.
// Run: node tests/m05_patient_page.browser.mjs   (CHROME_PATH selects a local Chrome; playwright-core must be resolvable)
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm,writeFile,mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const PATIENT="03bcdac6-2222-4222-8222-222222222222",VISIT="44444444-4444-4444-8444-444444444444",OLD="55555555-5555-4555-8555-555555555555";
const ORDER="66666666-6666-4666-8666-666666666666",LAB="77777777-7777-4777-8777-777777777777",DOCTOR="dddddddd-dddd-4ddd-8ddd-dddddddddddd";

async function build(){
 const {webpack}=require("next/dist/compiled/webpack/webpack");
 const temp=await mkdtemp(path.join(tmpdir(),"m05-patient-page-"));
 const loader=path.join(temp,"tsx.cjs"),css=path.join(temp,"css.cjs"),entry=path.join(temp,"entry.jsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;};`);
 await writeFile(css,`const fs=require("fs"),path=require("path");let n=0;
module.exports=function(text){
 const file=this.resourcePath;
 const inline=(source,from)=>source.replace(/@import\\s+"([^"]+)";/g,(m,rel)=>{const p=path.resolve(path.dirname(from),rel);return inline(fs.readFileSync(p,"utf8"),p);});
 let sheet=inline(text,file);const names={};
 if(/\\.module\\.css$/.test(file)){const prefix="m"+(++n)+"_";sheet=sheet.replace(/(^|[^0-9A-Za-z_-])\\.([A-Za-z_][A-Za-z0-9_-]*)/g,(m,before,name)=>{names[name]=prefix+name;return before+"."+prefix+name;});}
 return "const s=document.createElement('style');s.textContent="+JSON.stringify(sheet)+";document.head.appendChild(s);export default "+JSON.stringify(names)+";";
};`);
 const web=p=>JSON.stringify(path.join(root,"apps/web",p));
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";
 import ${web("app/globals.css")};
 import Chart from ${web("components/consultation/ConsultationOverview.tsx")};
 const lang=new URLSearchParams(location.search).get("lang")==="fr"?"fr":"en";
 document.documentElement.lang=lang;
 const triage=React.createElement("p",null,lang==="fr"?"Fièvre et maux de tête depuis 3 jours.":"Fever and headache for 3 days.");
 createRoot(document.getElementById("root")).render(React.createElement("main",{style:{padding:"16px",maxWidth:"1280px",margin:"0 auto"}},
  React.createElement(Chart,{patientId:${JSON.stringify(PATIENT)},encounterId:${JSON.stringify(VISIT)},locale:lang,triageSummary:triage})));`);
 const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"page.js"},
  plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
  module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  resolve:{extensions:[".tsx",".ts",".mjs",".js",".json"],modules:[path.join(root,"node_modules"),path.dirname(path.dirname(require.resolve("next/package.json"))),"node_modules"]}});
 try{
  await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
   if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
  })));
 }catch(error){await rm(temp,{recursive:true,force:true});throw error;}
 return {script:await readFile(path.join(temp,"page.js")),dispose:()=>rm(temp,{recursive:true,force:true})};
}

/** What each service answers for one synthetic patient. Unknown routes answer 404, which the page shows as "not read", never as "none". */
function api(req,res){
 const url=new URL(req.url,"http://x"),p=url.pathname;
 const json=(status,body)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(body));};
 const obs=(code,value,unit)=>({id:code,code,value,unit,measuredAt:"2026-12-12T07:58:00Z",status:"VERIFIED"});
 const VITALS={BODY_TEMPERATURE:obs("BODY_TEMPERATURE","38.4","°C"),HEART_RATE:obs("HEART_RATE","96","/min"),BP_SYSTOLIC:obs("BP_SYSTOLIC","148","mmHg"),BP_DIASTOLIC:obs("BP_DIASTOLIC","92","mmHg"),SPO2_ROOM_AIR:obs("SPO2_ROOM_AIR","96","%")};
 if(p===`/api/clinical/longitudinal/${PATIENT}/${VISIT}/observations`){const o=VITALS[url.searchParams.get("code")];return json(200,{data:{observations:o?[o]:[]}});}
 if(p===`/api/clinical/longitudinal/${PATIENT}/${VISIT}/note-index`)return json(200,{data:{notes:[]}});
 if(p===`/api/allergies/proxy/summary/${PATIENT}`)return json(200,{assessmentState:"HAS_ALLERGIES",entries:[{clinicalStatus:"active",verificationStatus:"confirmed",criticality:"high",substance:{display:"Penicillin",text:null}}]});
 if(p===`/api/diagnoses/proxy/lineage/${VISIT}`)return json(200,{diagnoses:[{diagnosisId:"d1",code:"I10",display:"Essential hypertension",status:"ACTIVE",certainty:"CONFIRMED"}]});
 if(p===`/api/medication/proxy/patientOrders/${PATIENT}`)return json(200,{items:[{orderId:ORDER,patientId:PATIENT,medication:"Amlodipine 5 mg tablet",dose:5,doseUnit:"mg",frequency:"once daily",status:"ACTIVE"}]});
 if(p===`/api/pharmacy/proxy/orders/${ORDER}/dispenses`)return json(200,{dispenses:[]});
 if(p===`/api/lab/proxy/patients/${PATIENT}/orders`)return json(200,{orders:[{orderId:LAB,patientId:PATIENT,encounterId:VISIT,requestedAt:"2026-12-12T08:10:00Z",status:"COLLECTED",tests:[{code:"MALARIA_RDT",name:"Malaria rapid test"}]}]});
 if(p===`/api/lab/proxy/orders/${LAB}/results`)return json(200,{results:[]});
 if(p===`/api/beds/proxy/encounter-worklist-patient/${PATIENT}`)return json(200,{items:[
  {patientId:PATIENT,encounterId:VISIT,stage:"ACTIVE",revision:3,startedAt:"2026-12-12T07:50:00Z",updatedAt:"2026-12-12T08:10:00Z"},
  {patientId:PATIENT,encounterId:OLD,stage:"FINISHED",revision:9,startedAt:"2026-10-12T09:00:00Z",updatedAt:"2026-10-12T11:00:00Z"}]});
 if(p===`/api/clinical/triage/consultation-patient/encounter/${VISIT}`)return json(200,{patientId:PATIENT,
  demographics:{legalName:"Hervé Fotsing",dateOfBirth:"1970-07-01",ageYears:56,ageEstimated:false,administrativeSex:"male",language:"fr",identityStatus:"VERIFIED"},
  attributesStatus:"available",identifiers:[{type:"OHN_HEALTH_ID",labelEn:"Health ID",labelFr:"Identifiant santé",value:"CM-OHN-4471-208",issuer:"OHN"}],
  contacts:[{use:"MOBILE",labelEn:"Mobile phone",labelFr:"Téléphone mobile",value:"+237 677 123 412"}],occupations:[],addresses:["Bonapriso, Douala"],aliases:[]});
 if(p==="/api/insurance/proxy/coverages")return json(200,[]);
 if(p==="/api/insurance/proxy/payers")return json(200,[]);
 if(p==="/api/blood-bank/proxy/lab-results")return json(200,[]);
 if(p==="/api/clinical/triage/consultation/queue")return json(200,{entries:[{entryId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",patientId:PATIENT,encounterId:VISIT,
  pointNameEn:"General consultation room 1",pointNameFr:"Salle de consultation générale 1",queuedAt:"2026-12-12T06:50:00Z",priorityLabelEn:"Urgent",priorityLabelFr:"Urgent",emergency:false,startedBy:DOCTOR}]});
 return json(404,{status:404,code:"not_found"});
}

const {chromium}=require(process.env.PLAYWRIGHT_CORE??"playwright-core");
const {script,dispose}=await build();
const server=createServer((req,res)=>{
 res.setHeader("Connection","close");
 if(req.url.startsWith("/api/"))return api(req,res);
 if(req.url==="/page.js"){res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});res.end(script);return;}
 res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
 res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/page.js"></script></body></html>');
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
const shots=process.env.SHOTS_DIR;if(shots)await mkdir(shots,{recursive:true});
let failed=0;
try{
 for(const [lang,width,height] of [["en",1440,1000],["en",1024,900],["fr",768,1000],["en",375,812],["fr",375,812]]){
  const page=await browser.newPage({viewport:{width,height}});
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  try{
   await page.goto(origin+"/?lang="+lang,{waitUntil:"domcontentloaded"});
   const card=page.locator("[data-patient-summary-card]");
   await card.getByText(lang==="fr"?"Salle de consultation générale 1":"General consultation room 1").waitFor({timeout:15000});
   await page.getByText(lang==="fr"?"Dernières consultations":"Last visits").waitFor();
   const t=await card.innerText();
   for(const fact of ["Hervé Fotsing","56","CM-OHN-4471-208","+237 6•• ••• 412",lang==="fr"?"Non déterminé":"Not typed",lang==="fr"?"Pénicilline|Penicillin":"Penicillin","Urgent"])
    assert.match(t,new RegExp(fact.replace(/[+•]/g,m=>"\\"+m)),lang+" "+width+": card shows "+fact);
   assert.ok(!/\+237 677 123 412/.test(t),"phone is masked");
   assert.equal(await card.locator('img[alt]').count(),1,"QR code with alt text");
   const tabs=await page.getByRole("tab").allInnerTexts();
   assert.equal(tabs.length,8,lang+" "+width+": eight tabs");
   assert.equal(await page.getByRole("tab",{selected:true}).count(),1);
   assert.match((await page.getByRole("tab",{selected:true}).innerText()),lang==="fr"?/Vue d’ensemble/:/Overview/,"opens on Overview");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
   assert.ok(overflow<=0,lang+" "+width+": no sideways scroll ("+overflow+"px)");
   // Every action keeps a usable target: 32px on a desktop, 44px or more on a phone.
   const small=await page.evaluate(min=>[...document.querySelectorAll(".cvw-actions a,.cvw-actions button")].filter(b=>b.getBoundingClientRect().height<min).map(b=>b.textContent),width<768?44:32);
   assert.deepEqual(small,[],lang+" "+width+": action targets");
   assert.deepEqual(errors,[],"no page errors");
   if(shots)await page.screenshot({path:path.join(shots,`patient-page-${lang}-${width}.png`),fullPage:true});
   console.log("ok",lang,width);
  }catch(e){failed++;console.log("not ok",lang,width,e.message);if(shots)await page.screenshot({path:path.join(shots,`FAILED-${lang}-${width}.png`),fullPage:true}).catch(()=>{});}
  finally{await page.close();}
 }
}finally{await browser.close();server.close();await dispose();}
if(failed)process.exit(1);
