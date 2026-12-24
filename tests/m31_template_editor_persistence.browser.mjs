/* Real React editor in Chrome with explicitly synthetic same-origin API fixtures.
 * This verifies client persistence/error/race behavior, not live hospital integration. */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:http";
import {once} from "node:events";
import {createHash} from "node:crypto";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const webpack=require("next/dist/compiled/webpack/webpack").webpack;
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core");
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m31-editor-"));
const source=path.join(root,"apps/web/components/forms-and-documents/TemplateDesigner.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");

let server,browser,assertions=0;
const pass=()=>assertions++;
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const item=id=>({id,recordType:"TEMPLATE",status:"DRAFT",version:1,fields:{title:"Synthetic "+id}});
const definition=id=>({schemaVersion:"1",layout:{columns:1},sections:[{key:"section",title:{en:id,fr:id},fields:[{key:"field",type:"select",label:{en:"Field",fr:"Champ"},options:[{value:id,label:{en:id,fr:id}}]}]}],strings:{en:{title:id},fr:{title:id}}});
const fresh=()=>({items:[item("A"),item("B")],definitions:{A:definition("A"),B:definition("B")},commands:[],hold:{},saveHold:null,status:0,invalid:false});
let fixture=fresh();
const receipt=id=>({itemId:id,definitionVersion:fixture.items.find(i=>i.id===id).version,definition:fixture.definitions[id],contentDigest:"a".repeat(64),fieldSchemaDigest:"b".repeat(64),renderVersion:"1",storageRef:`m31-template-definition:${id}:${fixture.items.find(i=>i.id===id).version}`});
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 // The page has no links of its own any more (the menu has them), so a plain link stands beside it as the menu does in the application.
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {TemplateDesigner} from ${JSON.stringify(source)};createRoot(document.getElementById("root")).render(<><a href="/elsewhere">Elsewhere</a><TemplateDesigner name="Synthetic templates" nameFr="Modèles synthétiques"/></>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M31 fixture</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
  if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
  if(url.pathname==="/api/operations/proxy/M31/items"&&req.method==="GET"){reply(res,200,fixture.items);return;}
  const match=url.pathname.match(/\/M31\/templates\/([AB])\/definition$/);
  if(match){const id=match[1];
   if(req.method==="GET"){const value=structuredClone(receipt(id));if(fixture.hold[id])await fixture.hold[id].promise;reply(res,200,value);return;}
   let raw="";for await(const chunk of req)raw+=chunk;const command=JSON.parse(raw);fixture.commands.push({id,...command});if(fixture.saveHold)await fixture.saveHold.promise;
   if(fixture.status){const status=fixture.status;fixture.status=0;reply(res,status,{error:"synthetic_failure"});return;}
   if(fixture.invalid){fixture.invalid=false;reply(res,200,{...fixture.items.find(i=>i.id===id),id:"wrong"});return;}
   const record=fixture.items.find(i=>i.id===id);if(command.expectedVersion!==record.version){reply(res,409,{error:"synthetic_conflict"});return;}
   record.version++;fixture.definitions[id]=command.definition;reply(res,200,record);return;
  }
  reply(res,404,{error:"synthetic_not_found"});
 }catch{reply(res,500,{error:"synthetic_fixture_error"});}});
 server.listen(0,"127.0.0.1");await once(server,"listening");const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on("pageerror",error=>console.error("M31_FIXTURE_CLIENT_ERROR",error.message));page.on("dialog",dialog=>dialog.dismiss());
 const button=name=>page.getByRole("button",{name,exact:true});
 const pick=id=>page.getByRole("button",{name:new RegExp(`Synthetic ${id}.*Draft`)}).click();
 const title=()=>page.getByLabel("Title (English)",{exact:true});
 const save=()=>button("Save template draft");
 const open=async()=>{fixture=fresh();await page.goto(origin);await page.getByRole("button",{name:/Synthetic A/}).waitFor();await pick("A");await title().waitFor();await title().isEnabled();};
 await open();assert.equal(await title().inputValue(),"A");pass();
 fixture.hold.B=defer();await pick("B");assert.equal(await save().count(),0);fixture.hold.A=defer();await pick("A");fixture.hold.B.resolve();await page.waitForTimeout(50);assert.equal(await title().count(),0);fixture.hold.A.resolve();await title().waitFor();assert.equal(await title().inputValue(),"A");pass();
 await pick("B");await page.waitForFunction(()=>document.querySelector('input[maxlength="200"]')!==null);await title().waitFor();await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(i=>i.value==='B'));
 assert.equal(await page.locator("textarea").nth(0).inputValue(),"B=B|B");assert.equal(await page.locator("textarea").nth(1).inputValue(),"title=B");pass();
 await title().fill("Synthetic persisted title");await page.locator("textarea").nth(1).fill("title=Changed\npartial");assert.equal(await save().isDisabled(),true);assert.equal(await page.locator("textarea").nth(1).inputValue(),"title=Changed\npartial");pass();
 await page.locator("textarea").nth(1).fill("title=Changed");await page.locator("textarea").nth(0).fill("new=New|Nouveau");
 fixture.saveHold=defer();await save().click();await button("Saving…").waitFor();assert.equal(await title().isDisabled(),true);await page.getByRole("link").click();assert.equal(page.url(),origin+"/");fixture.saveHold.resolve();fixture.saveHold=null;await page.getByText("Draft saved. Digests and storage reference were recorded by the server.",{exact:true}).waitFor();assert.equal(fixture.definitions.B.sections[0].title.en,"Synthetic persisted title");assert.equal(fixture.definitions.B.strings.en.title,"Changed");pass();
 await page.reload();await pick("B");await title().waitFor();assert.equal(await title().inputValue(),"Synthetic persisted title");assert.equal(await page.locator("textarea").nth(0).inputValue(),"new=New|Nouveau");pass();
 await title().fill("Retryable edit");fixture.status=503;await save().click();await page.getByText(/save outcome could not be confirmed/).waitFor();assert.equal(await title().inputValue(),"Retryable edit");const commandId=fixture.commands.at(-1).commandId;await save().click();await page.getByText("Draft saved. Digests and storage reference were recorded by the server.",{exact:true}).waitFor();assert.equal(fixture.commands.at(-1).commandId,commandId);pass();
 await title().fill("Invalid acknowledgement edit");fixture.invalid=true;await save().click();await page.getByText(/could not be read back/).waitFor();assert.equal(await title().inputValue(),"Invalid acknowledgement edit");assert.equal(await page.getByText("Draft saved. Digests and storage reference were recorded by the server.",{exact:true}).count(),0);pass();
 await pick("A");await page.getByRole("dialog").waitFor();await button("Cancel").click();assert.equal(await title().inputValue(),"Invalid acknowledgement edit");await pick("A");await button("Discard changes").click();await title().waitFor();await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(i=>i.value==='A'));pass();
 await page.getByLabel("New template title",{exact:true}).fill("Synthetic unfinished title");await pick("B");await page.getByRole("dialog").waitFor();assert.equal(await button("Save draft and continue").isDisabled(),true);await button("Cancel").click();assert.equal(await page.getByLabel("New template title",{exact:true}).inputValue(),"Synthetic unfinished title");pass();
 await page.getByLabel("New template title",{exact:true}).fill("");await title().fill("SYNTHETIC PRIVATE UNSAVED");fixture.status=403;await save().click();await page.getByRole("heading",{name:"You do not have access to this information."}).waitFor().catch(()=>page.getByText(/access|permission/i).first().waitFor());assert.equal(await title().count(),0);assert.equal((await page.locator("body").innerText()).includes("SYNTHETIC PRIVATE UNSAVED"),false);const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes("SYNTHETIC PRIVATE"),false);pass();
 console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome",assertions,reactVersion:JSON.parse(await readFile(path.join(reactRoot,"package.json"),"utf8")).version,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
