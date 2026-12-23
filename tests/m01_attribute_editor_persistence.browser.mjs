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
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-m01-attributes-"));
const source=path.join(root,"apps/web/components/registry/PatientIdentityPanel.tsx");
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]}));
const reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
const ts=require.resolve("typescript");


let server,browser,assertions=0;
const pass=()=>assertions++;
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333";
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
/** Two patients the search tells apart by name; the hospital number is what the page shows beside it. */
const NAMES={[A]:"SYNTHETIC FIRST",[B]:"SYNTHETIC SECOND"},NUMBERS={[A]:"SPH-0000001",[B]:"SPH-0000002"};
const detail=id=>({patientId:id,patientNumber:NUMBERS[id],identityStatus:"PROVISIONAL",revision:1,mergedInto:null,legalName:NAMES[id],dateOfBirth:null,estimatedAgeYears:null,birthInformation:"UNKNOWN",language:"en",history:[]});
const attribute=(id,value)=>({attributeId:id,kind:"ALIAS",code:null,fields:{value},createdAt:"2026-11-28T00:00:00Z"});
const fresh=()=>({attributes:{[A]:[attribute(C,"Synthetic A alias")],[B]:[]},commands:[],status:0,invalid:false,saveHold:null,readHold:{}});
let fixture=fresh();
const reply=(res,status,value)=>{if(res.destroyed)return;res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(value));};
try{
 const loader=path.join(temporary,"loader.cjs"),empty=path.join(temporary,"empty.cjs"),link=path.join(temporary,"link.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(ts)});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 await writeFile(empty,'module.exports=function(){return "";};');
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=function Link({children,...props}){return React.createElement("a",props,children);};`);
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";import {PatientIdentityPanel} from ${JSON.stringify(source)};createRoot(document.getElementById("root")).render(<PatientIdentityPanel screen="M01-S03"/>);`);
 await new Promise((resolve,reject)=>webpack({mode:"production",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:empty}]},resolve:{extensions:[".tsx",".ts",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||new Error(stats.toString({all:false,errors:true}))):resolve()));
 server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,"http://localhost"),base="/api/registry/proxy/";
  if(url.pathname==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><html><head><meta charset="utf-8"><title>Synthetic M01 fixture</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');return;}
  if(url.pathname==="/bundle.js"){res.setHeader("content-type","application/javascript");res.end(await readFile(path.join(temporary,"bundle.js")));return;}
  if(url.pathname===base+"search"){reply(res,200,{items:[A,B].map(patientId=>({patientId,identityStatus:"PROVISIONAL",revision:1,basis:"NAME"}))});return;}
  if(url.pathname.startsWith(base+"read/")){reply(res,200,detail(url.pathname.split('/').at(-1)));return;}
  if(url.pathname.startsWith(base+"candidates/")){reply(res,200,{items:[]});return;}
  if(url.pathname===base+"attribute-codes"){reply(res,200,{items:[]});return;}
  if(url.pathname.startsWith(base+"attributes/")){
   const id=url.pathname.split('/').at(-1);
   if(req.method==="GET"){const value=structuredClone(fixture.attributes[id]);if(fixture.readHold[id])await fixture.readHold[id].promise;reply(res,200,{items:value});return;}
   let raw="";for await(const chunk of req)raw+=chunk;const command=JSON.parse(raw);fixture.commands.push({id,...command});if(fixture.saveHold)await fixture.saveHold.promise;
   if(fixture.status){const status=fixture.status;fixture.status=0;reply(res,status,{error:"synthetic_failure"});return;}
   if(fixture.invalid){fixture.invalid=false;reply(res,200,{});return;}
   const prior=fixture.commands.slice(0,-1).find(c=>c.commandId===command.commandId&&c.savedId);const savedId=prior?.savedId||"44444444-4444-4444-8444-"+String(fixture.commands.length).padStart(12,'0');command.savedId=savedId;fixture.commands.at(-1).savedId=savedId;
   if(!prior)fixture.attributes[id].push(attribute(savedId,command.value));reply(res,201,{attributeId:savedId,replay:!!prior});return;
  }
  if(url.pathname.startsWith(base+"attribute-retire/")){let raw="";for await(const chunk of req)raw+=chunk;const command=JSON.parse(raw),id=url.pathname.split('/').at(-1);fixture.commands.push({id,...command});for(const patient of [A,B])fixture.attributes[patient]=fixture.attributes[patient].filter(a=>a.attributeId!==id);reply(res,200,{status:"RETIRED",replay:false});return;}
  reply(res,404,{error:"synthetic_not_found"});
 }catch{reply(res,500,{error:"synthetic_fixture_error"});}});
 server.listen(0,"127.0.0.1");await once(server,"listening");const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});
 const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(5000);page.on("pageerror",error=>console.error("M01_FIXTURE_CLIENT_ERROR",error.message));page.on("dialog",dialog=>dialog.dismiss());
 const button=name=>page.getByRole("button",{name,exact:true}),value=()=>page.locator('#at-value');
 // As staff do it: search, then select the patient; "Change patient" goes back to the search and asks first when something is typed.
 const pick=async id=>{await page.locator('#m01-q').fill('SYNTHETIC');await button('Search').click();await button('Select: '+NAMES[id]).click();await page.getByText(NUMBERS[id]).first().waitFor();};
 const change=()=>button('Change patient').click();
 const ready=()=>page.waitForFunction(()=>{const input=document.querySelector('#at-kind');return input&&!input.disabled&&!input.closest('fieldset').disabled;});
 const open=async()=>{fixture=fresh();await page.goto(origin);await pick(A);await ready();};
 await open();await page.locator('#at-kind').selectOption('ALIAS');await value().fill('SYNTHETIC UNSAVED A');await change();await page.getByRole('dialog').waitFor();await button('Keep editing').click();assert.equal(await value().inputValue(),'SYNTHETIC UNSAVED A');assert.equal(fixture.commands.length,0);pass();
 await change();await button('Discard changes').click();await pick(B);await ready();assert.equal(await value().inputValue(),'');assert.equal((await page.locator('[data-m01-attributes]').innerText()).includes('Synthetic A alias'),false);pass();
 await page.locator('#at-kind').selectOption('ALIAS');await value().fill('SYNTHETIC SAVED B');fixture.saveHold=defer();await button('Add').click();assert.equal(await value().isDisabled(),true);await change();assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.locator('#m01-q').count(),0);assert.equal(await value().inputValue(),'SYNTHETIC SAVED B');assert.equal(fixture.commands.at(-1).id,B);fixture.saveHold.resolve();fixture.saveHold=null;await page.getByText('Saved.',{exact:true}).waitFor();assert.equal(await value().inputValue(),'');pass();
 await page.reload();await pick(B);await ready();assert.equal((await page.locator('[data-m01-attributes]').innerText()).includes('SYNTHETIC SAVED B'),true);pass();
 await page.locator('#at-kind').selectOption('ALIAS');await value().fill('SYNTHETIC RETRY B');fixture.status=503;await button('Add').click();await page.getByText(/Refused: The request was not accepted\..*support code: synthetic_failure/).waitFor();assert.equal(await value().inputValue(),'SYNTHETIC RETRY B');const commandId=fixture.commands.at(-1).commandId;await button('Add').click();await page.getByText('Saved.',{exact:true}).waitFor();assert.equal(fixture.commands.at(-1).commandId,commandId);pass();
 await value().fill('SYNTHETIC INVALID ACK');fixture.invalid=true;await button('Add').click();await page.getByText('Save not confirmed. Keep these values and retry.',{exact:true}).waitFor();assert.equal(await value().inputValue(),'SYNTHETIC INVALID ACK');assert.equal(await page.getByText('Saved.',{exact:true}).count(),0);pass();
 await change();await button('Save attribute and continue').click();await pick(A);await ready();assert.equal(fixture.commands.at(-1).id,B);assert.equal((await page.locator('[data-m01-attributes]').innerText()).includes('SYNTHETIC INVALID ACK'),false);pass();
 await open();fixture.readHold[B]=defer();await change();await pick(B);assert.equal((await page.locator('[data-m01-attributes]').innerText()).includes('Synthetic A alias'),false);await change();await pick(A);await ready();fixture.readHold[B].resolve();await page.waitForTimeout(50);assert.equal((await page.locator('[data-m01-attributes]').innerText()).includes('Synthetic A alias'),true);pass();
 await page.locator('#at-why').fill('ENTERED_IN_ERROR');await button('Retire').click();await page.getByText('Saved.',{exact:true}).waitFor();assert.equal(fixture.attributes[A].length,0);assert.equal(await page.locator('#at-why').inputValue(),'');pass();
 // A sign-in that ended: what was typed stays for the same person, unsaved; it is gone as soon as another person takes the screen.
 await open();await page.locator('#at-kind').selectOption('ALIAS');await value().fill('SYNTHETIC PRIVATE 401');fixture.status=401;await button('Add').click();await page.getByText(/Your sign-in has ended/).first().waitFor();
 assert.equal(await value().inputValue(),'SYNTHETIC PRIVATE 401');assert.equal(await page.getByText('Saved.',{exact:true}).count(),0);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('medicuria:session-reset',{detail:{samePerson:false}})));await page.waitForFunction(()=>!Array.from(document.querySelectorAll('input,textarea')).some(field=>field.value.includes('SYNTHETIC PRIVATE')));
 assert.equal((await page.locator('body').innerText()).includes('SYNTHETIC PRIVATE'),false);pass();
 for(const status of [403,404]){await open();await page.locator('#at-kind').selectOption('ALIAS');await value().fill('SYNTHETIC PRIVATE '+status);fixture.status=status;await button('Add').click();await page.waitForFunction(()=>!document.querySelector('#at-value'));assert.equal((await page.locator('body').innerText()).includes('SYNTHETIC PRIVATE'),false);pass();}
 const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.equal(storage.includes('SYNTHETIC PRIVATE'),false);pass();
 console.log(JSON.stringify({scope:"synthetic_api_fixture_real_react_chrome",assertions,reactVersion:JSON.parse(await readFile(path.join(reactRoot,"package.json"),"utf8")).version,sourceSHA256:createHash("sha256").update(await readFile(source)).digest("hex"),liveHospitalIntegration:false}));await context.close();
}finally{await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(temporary,{recursive:true,force:true});}
