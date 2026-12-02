import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile,writeFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
const require=createRequire(import.meta.url),root=process.cwd();
const dir=await mkdtemp(path.join(tmpdir(),"m14-screen-"));
const react=path.dirname(require.resolve("react/package.json")),dom=path.dirname(require.resolve("react-dom/package.json")),ts=require.resolve("typescript");
const engine=require("next/dist/compiled/webpack/webpack");engine.init();const webpack=engine.webpack;
const {chromium}=require("playwright-core");
let browser;
try{
 const loader=path.join(dir,"loader.cjs"),empty=path.join(dir,"empty.cjs"),entry=path.join(dir,"entry.tsx");
 await writeFile(loader,"const t=require("+JSON.stringify(ts)+");module.exports=function(s){return t.transpileModule(s,{fileName:this.resourcePath,compilerOptions:{target:t.ScriptTarget.ES2022,module:t.ModuleKind.ESNext,jsx:t.JsxEmit.ReactJSX}}).outputText;};");
 await writeFile(empty,'module.exports=function(){return "module.exports={}";};');
 await writeFile(entry,'import React from "react";import {createRoot} from "react-dom/client";import {M14Workbench} from '+JSON.stringify(path.join(root,"apps/web/components/m14/M14Workbench.tsx"))+';createRoot(document.getElementById("root")).render(<M14Workbench screen="M14-S06" locale={location.search.includes("fr")?"fr":"en"}/>);');
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:dir,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],alias:{react,"react-dom":dom}},optimization:{minimize:false},devtool:false},(e,s)=>e||s.hasErrors()?reject(e||Error(s.toString({all:false,errors:true}))):resolve()));
 const js=await readFile(path.join(dir,"bundle.js"));
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",receiver="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",requestId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 for(const [lang,width] of [["en",1440],["fr",320]]){
  let pending=null,receipt=null;
  for(const role of ["sender","receiver"]){
   const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:'<div id="root"></div><script src="/bundle.js"></script>'});
    if(url.pathname==="/bundle.js")return route.fulfill({contentType:"text/javascript",body:js});
    const op=url.pathname.replace("/api/operations/proxy/M14/","");
    const c={caseId:id,state:receipt?"COMPLETED":"RECOVERY",version:receipt?6:5,procedureCode:"SYNTH",patientRef:"SYNTH"};
    let value;
    if(op==="config")value=[{kind:"RECOVERY_CRITERION",code:"RC1",labelEn:"Synthetic criterion",labelFr:"Critère synthétique",status:"ACTIVE"},{kind:"DESTINATION",code:"DEST1",labelEn:"Synthetic destination",labelFr:"Destination synthétique",status:"ACTIVE"}];
    else if(op==="config/status")value={RECOVERY_CRITERION:1,DESTINATION:1};
    else if(op==="cases")value=[c];
    else if(op==="cases/"+id)value={case:c,recovery:[],consentProofs:[],exceptions:[],audit:[],handoverRequest:pending&&{...pending,isReceiver:role==="receiver"},canRequestHandover:true,handover:receipt};
    else if(op.endsWith("/handover")){assert.equal(role,"sender");const b=req.postDataJSON();assert.equal(b.receiverId,receiver);assert.equal(b.destinationCode,"DEST1");pending={...b,requestId};value={requestId,state:"RECOVERY",version:5};}
    else if(op.endsWith("/acknowledge")){assert.equal(role,"receiver");const b=req.postDataJSON();assert.equal(b.requestId,requestId);receipt={...pending,acknowledgedBy:receiver,completedAt:new Date().toISOString()};value={caseId:id,state:"COMPLETED",version:6};}
    else return route.abort();
    return route.fulfill({json:value});
   });
   await page.goto("http://localhost/?"+lang);const select=page.locator('select').filter({has:page.locator('option[value="'+id+'"]')});await select.selectOption(id);
   const ack=page.getByRole("button",{name:lang==="fr"?"Terminer la transmission du réveil":"Complete recovery handover",exact:true});
   if(role==="sender"){
    await page.locator('select[name="dest"]').selectOption("DEST1");await page.locator('input[name="receiver"]').fill("SYNTH");await page.locator('input[name="rid"]').fill(receiver);
    await page.getByRole("button",{name:lang==="fr"?"Envoyer la demande de transmission":"Send handover request"}).click();
   }else await ack.click();
   await page.getByRole("alertdialog").getByRole("button").first().click();
   if(role==="sender"){await page.getByRole("heading",{name:lang==="fr"?"En attente de réception":"Awaiting receipt"}).waitFor();assert.equal(await ack.count(),0);}
   else {await page.getByText(receiver,{exact:false}).waitFor();assert.ok(receipt);}
   assert.equal(await page.locator("html").getAttribute("lang"),lang);await context.close();
  }
  console.log(lang,width,"sender submits, independent receiver accepts, confirmed");
 }
}finally{await browser?.close();await rm(dir,{recursive:true,force:true});}