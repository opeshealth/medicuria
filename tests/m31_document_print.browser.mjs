/* Real React M31-S06 archive in Chrome with explicitly synthetic same-origin API fixtures.
 * Verifies the selected fields, the authorized print of the released page, lost-response retry and refusals; not live hospital integration. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:http";
import {once} from "node:events";
import {viewHeaders} from "../apps/web/lib/forms-and-documents/stored-view.mjs";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const reactRoot=path.dirname(require.resolve("react/package.json")),reactDomRoot=path.dirname(require.resolve("react-dom/package.json"));
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m31-print-"));
const ID="11111111-1111-4111-8111-111111111111",DRAFT="22222222-2222-4222-8222-222222222222",digest="a".repeat(64);
const releases=new Map(),commands=[];let lose=false,refuse=null,canPrint=true,server,browser,checks=0;
const pass=()=>checks++;
const row=id=>({itemId:id,title:id===ID?"Synthetic letter":"Synthetic draft",status:id===ID?"DOCUMENT_SIGNED":"DOCUMENT_DRAFT",itemVersion:3+releases.size,
 documentVersion:id===ID?3:null,language:id===ID?"en":null,contentDigest:id===ID?digest:null,signatureRef:id===ID?"SIG-1":null,signedAt:id===ID?"2026-12-02T08:00:00Z":null,
 accessScope:{facilityId:"f",readPermission:"m31:read",printPermission:"m31:print",canPrint},retentionCode:id===ID?"RC-1":null,retentionPeriodMonths:id===ID?12:null,
 retentionCodeStatus:"ACTIVE",retentionBasisRef:"BASIS-1",retentionReviewAt:null,printCount:releases.size,lastPrintedAt:null,printRefusal:id===ID?null:"document_not_signed"});
const detail=id=>({...row(id),versions:id===ID?[{documentVersion:3,disposition:"SIGNED",language:"en",contentDigest:digest,retentionCode:"RC-1",recordedAt:"2026-12-02T08:00:00Z"}]:[],
 prints:id===ID?[...releases.values()].map(r=>({...r,purpose:"Chart",printedBy:"staff"})).reverse():[]});
const reply=(res,status,value)=>{res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 await writeFile(navigation,"exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useRouter=()=>({push(){},replace(){},refresh(){}});");
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {DocumentArchive} from ${JSON.stringify(path.join(root,"apps/web/components/forms-and-documents/DocumentArchive.tsx"))};createRoot(document.getElementById("root")).render(<DocumentArchive name="Document archive and print" nameFr="Archives et impression"/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},
  resolve:{extensions:[".tsx",".ts",".js"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},performance:{hints:false}},
  (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString("errors-only"))):resolve()));
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://localhost"),p=url.pathname.replace("/api/operations/proxy/","");
  if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Synthetic M31-S06</title><body><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
  if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
  const v=/^\/api\/operations\/forms-and-documents\/documents\/[0-9a-f-]{36}\/print-releases\/([a-z0-9-]+)$/.exec(url.pathname);
  if(v){res.writeHead(200,viewHeaders("print-releases"));res.end([...releases.values()].find(r=>r.printId===v[1]).html);return;}
  if(p==="M31/documents"){reply(res,200,url.searchParams.get("status")?[row(ID)]:[row(ID),row(DRAFT)]);return;}
  const m=/^M31\/documents\/([0-9a-f-]{36})(\/print-releases)?$/.exec(p);
  if(m&&!m[2]){reply(res,200,detail(m[1]));return;}
  if(m&&req.method==="POST"){
   let raw="";for await(const c of req)raw+=c;const body=JSON.parse(raw);commands.push(body);
   if(refuse){const code=refuse;refuse=null;reply(res,409,{error:code});return;}
   if(!releases.has(body.commandId)){const n=releases.size+1;releases.set(body.commandId,{printId:"print-"+n,itemId:ID,documentVersion:3,contentDigest:digest,printSequence:n,printKind:body.printKind,copyNumber:n,printedAt:"2026-12-02T09:00:00Z",
    html:`<!doctype html><html lang="en"><body data-print-release="print-${n}"><h1>Signed content</h1><script>parent.scriptRan=true</script></body></html>`});}
   if(lose){req.socket.destroy();return;}
   reply(res,200,releases.get(body.commandId));return;
  }
  reply(res,404,{error:"not_found"});
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext({locale:"en-GB"}),page=await context.newPage();page.setDefaultTimeout(8000);
 // Count print dialogs of the released frame without opening one.
 await page.addInitScript(()=>{if(window===top)window.printed=[];window.print=()=>top.printed.push(document.body.dataset.printRelease||"page");});
 const button=name=>page.getByRole("button",{name,exact:true});
 const body=()=>page.locator("body").innerText();
 await page.goto(`http://127.0.0.1:${server.address().port}/`);
 await page.getByRole("button",{name:/Synthetic letter/}).click();
 await page.getByRole("heading",{name:"Synthetic letter"}).waitFor();
 for(const text of ["Document version","Status","Access scope","This facility only","RC-1 · 12 months · Basis BASIS-1","SIG-1",digest,"No prints recorded yet."])assert.ok((await body()).includes(text),text);pass();
 const printButton=button("Print authorized document");
 assert.equal(await printButton.isDisabled(),true);
 const purpose=page.getByLabel("Print purpose (required)");
 await purpose.fill("Chart");await printButton.click();assert.equal(commands.length,0);await button("Cancel").click();assert.equal(commands.length,0);pass();
 await printButton.click();await button("Confirm and print").click();await page.getByText("Print no. 1 (copy 1) is recorded and the print window was opened.").waitFor();
 assert.deepEqual(await page.evaluate(()=>window.printed),["print-1"]);assert.equal(await page.evaluate(()=>window.scriptRan),undefined);
 assert.equal(await page.frameLocator("iframe").getByRole("heading").innerText(),"Signed content");assert.equal(commands[0].printKind,"ORIGINAL");pass();
 // no control prints again without a new copy: closing the print window takes the released page away
 const closePrint=()=>page.locator("iframe").evaluate(f=>{f.contentWindow.dispatchEvent(new Event("afterprint"));});
 assert.equal(await page.getByRole("button",{name:/print window/i}).count(),0);await closePrint();await page.locator("iframe").waitFor({state:"detached"});
 assert.equal((await page.evaluate(()=>window.printed)).length,1);assert.equal(releases.size,1);
 await purpose.fill("Second paper");await printButton.click();assert.equal(releases.size,1);await button("Cancel").click();pass();
 // lost response (Chrome itself resends on a reused connection, so the outage lasts until cleared): the same command is retried and one print exists
 lose=true;await page.getByLabel("Print type").selectOption("REPRINT");await purpose.fill("Damaged");await printButton.click();await button("Confirm and print").click();
 await page.getByText(/The print may already be recorded/).waitFor();assert.equal(await printButton.count(),0);lose=false;
 await page.getByRole("checkbox").uncheck();await page.getByRole("button",{name:/Synthetic draft/}).click();
 // An unsigned document opens at its next step, the signature; its printing page is one press away.
 await button("Print and history").click();
 await page.getByText("This document cannot be printed: no signed version is in force.").waitFor();assert.equal(await printButton.count(),0);pass();
 await page.getByRole("button",{name:/Synthetic letter/}).click();await button("Retry the same print").click();await page.getByText("Print no. 2 (copy 2) is recorded and the print window was opened.").waitFor();
 assert.equal(commands.at(-1).commandId,commands.at(-2).commandId);assert.equal(releases.size,2);assert.ok((await body()).includes("Reprint (replaces a lost or damaged print) · copy 2"));pass();
 assert.deepEqual(await page.evaluate(()=>window.printed),["print-1","print-2"]);await closePrint();refuse="document_signature_revoked";await purpose.fill("Again");await printButton.click();await button("Confirm and print").click();
 await page.getByText("Nothing was printed: its signature has been revoked.").waitFor();assert.equal(releases.size,2);assert.equal(await page.locator("iframe").count(),0);pass();
 canPrint=false;await page.getByLabel("Language / Langue").selectOption("fr");await page.getByRole("button",{name:/Synthetic draft/}).click();await button("Impression et historique").click();await page.getByText(/aucune version signée/).waitFor();
 await page.getByRole("button",{name:/Synthetic letter/}).click();await page.getByText(/Vous n'avez pas l'autorisation d'imprimer/).waitFor();
 assert.equal(await button("Imprimer le document autorisé").count(),0);assert.ok((await body()).includes("Périmètre d'accès"));pass();
 console.log(`M31-S06 browser checks passed: ${checks}`);
}finally{await browser?.close();server?.closeAllConnections?.();server?.close();await rm(temporary,{recursive:true,force:true});}
