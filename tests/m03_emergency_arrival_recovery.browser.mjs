// Exercises the real queue and intake components with synthetic, controlled HTTP replies.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const {webpack}=require("next/dist/compiled/webpack/webpack");
const temp=await mkdtemp(path.join(tmpdir(),"medicuria-m03-intake-"));
let server, browser;
try {
  const loader=path.join(temp,"tsx.cjs");
  await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText}`);
  const css=path.join(temp,"css.cjs");
  await writeFile(css,'module.exports=()=> "export default {}"');
  const entry=path.join(temp,"entry.jsx");
  const intake=JSON.stringify(path.join(root,"apps/web/components/triage/EmergencyIntakeWorkbench.tsx"));
  const queue=JSON.stringify(path.join(root,"apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx"));
  await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {EmergencyIntakeWorkbench} from ${intake};import Queue from ${queue};createRoot(document.getElementById("root")).render(React.createElement(location.pathname.endsWith("M03-S01")?Queue:EmergencyIntakeWorkbench));`);
  const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"bundle.js"},
    plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
    module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
    resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules")]}});
  await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
    if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
  })));
  const bundle=await readFile(path.join(temp,"bundle.js"));
  server=createServer((req,res)=>{
    if(req.url==="/bundle.js"){res.setHeader("Content-Type","application/javascript; charset=utf-8");res.end(bundle);return;}
    res.setHeader("Content-Type","text/html; charset=utf-8");res.end('<!doctype html><html><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  for(const lang of ["en","fr"]){
    const context=await browser.newContext({viewport:{width:lang==="fr"?320:1280,height:900}});
    await context.addInitScript(language=>window.localStorage.setItem("synq_lang",language),lang);
    const page=await context.newPage();page.setDefaultTimeout(7000);
    const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
    await page.goto(origin+"/workforce/clinical/M03-S01");
    await page.getByRole("link",{name:lang==="fr"?"Ouvrir une admission en urgence":"Open emergency intake"}).click();
    const receipt={patientId:"81111111-1111-4111-8111-111111111111",caseId:"82222222-2222-4222-8222-222222222222",identityStatus:"PROVISIONAL",stage:"ARRIVED",revision:1,replay:true};
    const bodies=[];const commits=new Set();
    await page.route("**/api/clinical/triage/emergency-intake",async route=>{
      const body=route.request().postData();bodies.push(body);commits.add(JSON.parse(body).commandId);
      if(bodies.length===1)return route.abort("connectionreset");
      return route.fulfill({json:receipt});
    });
    const submit=page.locator('button[type="submit"]');
    await submit.click();
    await page.getByRole("status").filter({hasText:lang==="fr"?"reste à confirmer":"unconfirmed"}).waitFor();
    assert.equal(await page.locator("#ei-name").isDisabled(),true);
    assert.equal(JSON.parse(bodies[0]).birthInformation,"UNKNOWN");
    assert.deepEqual(Object.keys(JSON.parse(bodies[0])).sort(),["arrivalMode","birthInformation","commandId","language"]);
    await page.getByRole("button",{name:lang==="fr"?"Renvoyer la demande initiale":"Retry the original registration"}).click();
    const assessment=page.getByRole("link",{name:lang==="fr"?"Commencer l’évaluation de triage":"Start triage assessment"});
    await assessment.waitFor();
    const href=new URL(await assessment.getAttribute("href"),origin);
    assert.equal(href.searchParams.get("patient"),receipt.patientId);
    assert.equal(href.searchParams.get("case"),receipt.caseId);
    assert.equal(await page.getByText(receipt.caseId,{exact:true}).count(),0);
    assert.equal(bodies.length,2);assert.equal(bodies[0],bodies[1]);assert.equal(commits.size,1);
    assert.equal(await submit.count(),0);
    await page.getByRole("button",{name:lang==="fr"?"Enregistrer une autre arrivée":"Register another arrival"}).click();
    assert.equal(await assessment.count(),0);
    assert.equal(await page.locator("#ei-name").inputValue(),"");
    assert.equal(await page.getByText(receipt.caseId,{exact:true}).count(),0);
    await page.unroute("**/api/clinical/triage/emergency-intake");
    let malformedRequests=0;
    await page.route("**/api/clinical/triage/emergency-intake",route=>{
      malformedRequests++;
      return route.fulfill({json:{...receipt,caseId:"invalid"}});
    });
    await submit.click();
    await page.getByRole("status").filter({hasText:lang==="fr"?"reste à confirmer":"unconfirmed"}).waitFor();
    assert.equal(await page.locator("#ei-name").isDisabled(),true);
    await page.getByRole("button",{name:lang==="fr"?"Enregistrer un autre patient":"Register a different patient"}).click();
    await page.getByRole("dialog").getByText(lang==="fr"?"Annuler":"Cancel",{exact:true}).click();
    assert.equal(await page.locator("#ei-name").isDisabled(),true);
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=rotated-test-session; Path=/; Secure; SameSite=Strict";});
    await submit.click();
    await page.getByRole("status").filter({hasText:lang==="fr"?"Vérifiez l’arrivée précédente":"Check the previous arrival"}).waitFor();
    assert.equal(malformedRequests,1,"changing the session must not retransmit the previous arrival");
    assert.equal(await page.locator("#ei-name").isEnabled(),true);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(lang+" passed: queue entry, unknown identity, lost reply, exact replay, receipt, next arrival, malformed receipt, cancel, changed session.");
  }
} finally {
  await browser?.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  await rm(temp,{recursive:true,force:true});
}
