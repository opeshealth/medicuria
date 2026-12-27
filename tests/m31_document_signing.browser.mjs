/* Real React M31-S05 panel in Chrome with explicitly synthetic same-origin API fixtures.
 * Verifies that the stored bytes are shown before signing, tampered content cannot be signed, refusals and lost responses; not live hospital integration. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m31-sign-"));
const DRAFT="11111111-1111-4111-8111-111111111111",SIGNED="22222222-2222-4222-8222-222222222222";
const sha=t=>createHash("sha256").update(t,"utf8").digest("hex");
const bytes={[DRAFT]:'<article lang="fr"><h1>Résumé à signer</h1><script>parent.scriptRan=true</script></article>',[SIGNED]:'<article lang="en"><h1>Amended text</h1></article>'};
const state={[DRAFT]:"DOCUMENT_DRAFT",[SIGNED]:"DOCUMENT_SIGNED"},version={[DRAFT]:2,[SIGNED]:5};
const posts=[],views=[];let tamper=false,lose=false,refuse=null,prepared=false,saved=null,savedPrint=null,decided=null,server,browser,checks=0;const pass=()=>checks++;
const row=id=>({itemId:id,title:id===DRAFT?"Synthetic draft":"Synthetic letter",status:state[id],itemVersion:version[id],documentVersion:id===SIGNED?3:null,contentDigest:id===SIGNED?"a".repeat(64):null});
const versions=id=>id===SIGNED?[{documentVersion:3,disposition:"SIGNED",language:"en",contentDigest:"a".repeat(64),retentionCode:"RC-1",recordedAt:"2026-12-02T08:00:00Z"}]:[];
const handed=id=>({itemId:id,itemVersion:version[id],status:state[id],contentDigest:sha(bytes[id]),language:id===DRAFT?"fr":"en",title:"t",html:bytes[id]+(tamper?"<p>changed</p>":"")});
const reply=(res,status,value)=>{res.writeHead(status,{"content-type":"application/json"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {DocumentSigningPanel} from ${JSON.stringify(path.join(root,"apps/web/components/forms-and-documents/DocumentSigningPanel.tsx"))};createRoot(document.getElementById("root")).render(<DocumentSigningPanel/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},
  resolve:{extensions:[".tsx",".ts",".js"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},performance:{hints:false}},
  (error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString("errors-only"))):resolve()));
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://localhost"),p=url.pathname.replace("/api/operations/proxy/","");
  if(url.pathname==="/"){res.setHeader("content-type","text/html");res.setHeader("set-cookie","ops=1; HttpOnly; SameSite=Strict");res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Synthetic M31-S05</title><body><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
  if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
  const v=/^\/api\/operations\/forms-and-documents\/documents\/([0-9a-f-]{36})\/renditions\/([0-9a-f]{64})$/.exec(url.pathname);
  if(v){if(!req.headers.cookie?.includes("ops=1")){reply(res,401,{error:"identity_denied"});return;}views.push(req.headers["sec-fetch-dest"]);res.writeHead(200,viewHeaders("renditions"));res.end(bytes[v[1]]+(tamper?"<p>changed</p>":""));return;}
  if(url.pathname==="/api/diagnoses/proxy/attestation/self"){reply(res,200,{attestation:"synthetic.attestation"});return;}
  if(p==="M31/print-settings"){let raw="";for await(const c of req)raw+=c;savedPrint=JSON.parse(raw);reply(res,200,{});return;}
  if(p==="M31/signing-settings/1/decision"){let raw="";for await(const c of req)raw+=c;decided=JSON.parse(raw);reply(res,200,{});return;}
  if(p==="M31/signing-settings"){
   if(req.method==="POST"){let raw="";for await(const c of req)raw+=c;saved=JSON.parse(raw);}
   reply(res,200,{version:saved?1:0,canEdit:true,configured:true,templates:[],pending:saved&&!decided?{version:1,settings:saved.settings,mine:false,proposedBy:SIGNED,proposedAt:"2026-12-03T08:00:00Z"}:null,printVersion:0,print:savedPrint?.settings??{reopenMinutes:10,branding:{nameEn:"",nameFr:"",address:"",contact:"",footerEn:"",footerFr:""}},settings:{nativeProvider:true,externalProvider:true,keyDaysMax:365,operativePrivileges:["SURGEON","CHIEF"],
    documentRules:[{templateRef:null,authorPrivileges:[],countersignPrivileges:[],countersignatures:0}]}});return;
  }
  if(p==="M31/documents"){reply(res,200,[row(DRAFT),row(SIGNED)]);return;}
  const m=/^M31\/documents\/([0-9a-f-]{36})(\/[a-z-]+)?$/.exec(p);
  if(m&&!m[2]){reply(res,200,{...row(m[1]),versions:versions(m[1]),prints:[]});return;}
  if(m&&m[2]==="/content"){reply(res,200,prepared?handed(m[1]):{...handed(m[1]),contentDigest:"a".repeat(64)});return;}
  if(m&&req.method==="POST"){
   let raw="";for await(const c of req)raw+=c;const body=JSON.parse(raw);posts.push({path:m[2],body});
   if(refuse){const [status,error]=refuse;refuse=null;reply(res,status,{error});return;}
   if(lose){req.socket.destroy();return;}
   if(m[2]==="/signing-reviews"){reply(res,200,handed(m[1]));return;}
   state[m[1]]=m[2].endsWith("signatures")?"DOCUMENT_SIGNED":"DOCUMENT_AMENDED";version[m[1]]++;
   reply(res,200,{itemId:m[1],itemVersion:version[m[1]],status:state[m[1]],contentDigest:sha(bytes[m[1]])});return;
  }
  reply(res,404,{error:"not_found"});
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext({locale:"en-GB"}),page=await context.newPage();page.setDefaultTimeout(8000);
 const button=name=>page.getByRole("button",{name,exact:true});
 // By keyboard: right after a scroll Chrome can still deliver a synthetic click to the sandboxed frame that was at that point.
 const confirmRead=async()=>{await page.getByRole("checkbox",{name:/I have read/,disabled:false}).press("Space");assert.equal(await page.getByRole("checkbox",{name:/I have read/}).isChecked(),true);};
 const sent=p=>posts.filter(x=>x.path===p);
 await page.goto(`http://127.0.0.1:${server.address().port}/`);
 const documents=page.getByLabel("Documents"),sign=button("Sign reviewed document"),open=button("Open the document for signature");
 await documents.locator("option",{hasText:"Synthetic draft"}).waitFor({state:"attached"});
 // nothing can be signed before the stored document is open
 await documents.selectOption(DRAFT);await open.waitFor();assert.equal(await sign.count(),0);assert.equal(posts.length,0);pass();
 // bytes that do not match the server's digest cannot be signed
 tamper=true;await open.click();await page.getByRole("alert").filter({hasText:"could not be checked against its SHA-256"}).waitFor();assert.equal(await sign.count(),0);tamper=false;pass();
 // the signer sees the stored bytes, then confirms reading them
 await open.click();await page.frameLocator("iframe").getByRole("heading",{name:"Résumé à signer"}).waitFor();
 assert.equal(await page.evaluate(()=>window.scriptRan),undefined);assert.equal(await page.locator("iframe").getAttribute("srcdoc"),null);assert.ok(views.includes("iframe")&&views.includes("empty"));
 assert.deepEqual(sent("/signing-reviews").map(x=>x.body.expectedVersion),[2,2]);
 await page.getByLabel(/Verified signature reference/).fill("SIG-1");assert.equal(await sign.isDisabled(),true);
 await confirmRead();assert.equal(await sign.isDisabled(),false);assert.equal(await page.locator("input[name*=igest]").count(),0);pass();
 // missing evidence keeps the form; a lost response repeats the same command
 refuse=[403,"trusted_evidence_required"];await sign.press("Enter");await page.getByText(/Nothing was recorded: no valid independent evidence/).waitFor();
 lose=true;await sign.press("Enter");await page.getByText(/will not be recorded twice/).waitFor();lose=false;await sign.press("Enter");await page.getByText("The document is signed.").waitFor();
 const signatures=sent("/signatures");
 assert.equal(new Set(signatures.map(x=>x.body.commandId)).size,1);assert.deepEqual(Object.keys(signatures[0].body).sort(),["commandId","contentDigest","expectedVersion","signatureRef"]);
 assert.equal(signatures.at(-1).body.contentDigest,sha(bytes[DRAFT]));assert.equal(await page.locator("iframe").count(),0);pass();
 // amendment: only stored amended content, and no digest leaves the browser
 await documents.selectOption(SIGNED);await button("Open the stored amended content").click();await page.getByText("No amended content is stored. Save it in the document workbench first.").waitFor();
 assert.equal(await button("Record amendment").count(),0);prepared=true;
 await button("Open the stored amended content").click();await page.frameLocator("iframe").getByRole("heading",{name:"Amended text"}).waitFor();
 await page.getByLabel("Amendment reason").fill("Correction");await page.getByLabel(/Amendment evidence reference/).fill("LIN-1");await confirmRead();
 await button("Record amendment").click();await page.getByText(/The amendment is recorded/).waitFor();
 assert.deepEqual(Object.keys(sent("/amendments")[0].body).sort(),["amendmentReason","commandId","expectedVersion","previousRef"]);pass();
 // a conflict sends the signer back to a new review
 await open.click();await page.getByLabel(/Verified signature reference/).fill("SIG-2");await confirmRead();refuse=[409,"document_content_changed"];await sign.press("Enter");
 await page.getByText(/Nothing was recorded: the content is not the one that was shown to you/).waitFor();assert.equal(await sign.count(),0);await open.waitFor();
 pass();
 // internal signature: the attestation goes along with that one command, and the server's refusal is shown
 state[DRAFT]="DOCUMENT_DRAFT";await page.reload();await documents.locator("option",{hasText:"Synthetic draft"}).waitFor({state:"attached"});await documents.selectOption(DRAFT);
 await open.click();await page.frameLocator("iframe").getByRole("heading",{name:"Résumé à signer"}).waitFor();const native=button("Sign with my signing key");assert.equal(await native.isDisabled(),true);
 await confirmRead();refuse=[403,"signing_privilege_missing"];await native.press("Enter");await page.getByText(/Nothing was recorded: you hold no current privilege/).waitFor();
 await native.press("Enter");await page.getByText("The document is signed with your key.").waitFor();
 const internal=sent("/native-signatures");assert.deepEqual(Object.keys(internal[1].body).sort(),["attestation","commandId","contentDigest","expectedVersion"]);assert.equal(internal[1].body.attestation,"synthetic.attestation");
 // the approving officer edits the settings of the facility; no secret is shown
 await page.getByLabel("Countersignatures needed before printing (0 to 5)").fill("2");const signers=page.getByRole("group",{name:"Privileges that sign",exact:true});for(const x of [1,0])await signers.getByRole("checkbox").nth(x).check();
 await button("Propose these signing settings").press("Enter");await page.getByText("The proposal is stored. Another person must approve it.").waitFor();
 assert.equal(saved.expectedVersion,0);assert.deepEqual(saved.settings.documentRules[0],{templateRef:null,authorPrivileges:["SURGEON","CHIEF"],countersignPrivileges:[],countersignatures:2});
 await button("Approve this version").press("Enter");await page.getByText("The settings are saved and apply now.").waitFor();await button("Approve this version").waitFor({state:"detached"});assert.equal(decided.approve,true);
 await page.getByLabel("Hospital name (English)").fill("Synthetic Hospital");await page.getByLabel(/can be shown again/).fill("5");await button("Save print settings").press("Enter");
 for(let i=0;i<50&&!savedPrint;i++)await page.waitForTimeout(100);
 assert.equal(savedPrint.settings.branding.nameEn,"Synthetic Hospital");assert.equal(savedPrint.settings.reopenMinutes,5);pass();
 console.log(`M31-S05 browser checks passed: ${checks}`);
}finally{await browser?.close();server?.closeAllConnections?.();server?.close();await rm(temporary,{recursive:true,force:true});}
