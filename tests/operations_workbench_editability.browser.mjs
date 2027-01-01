/**
 * Which fields and buttons of the operations workbench can be used, in a real browser with invented answers: a read-only person cannot
 * save, and a running command never replaces another record.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const playwright=require(process.env.PLAYWRIGHT_CORE_PATH||"playwright-core"),webpack=require("next/dist/compiled/webpack/webpack").webpack;
const temporary=await mkdtemp(path.join(tmpdir(),"medicuria-operations-editability-"));
const reactRoot=path.dirname(require.resolve("react/package.json",{paths:[path.join(root,"apps/web")]})),reactDomRoot=path.dirname(require.resolve("react-dom/package.json",{paths:[path.join(root,"apps/web")]}));
let browser,assertions=0;const errors=[];
try{
 const loader=path.join(temporary,"loader.cjs"),css=path.join(temporary,"css.cjs"),link=path.join(temporary,"link.cjs"),navigation=path.join(temporary,"navigation.cjs"),entry=path.join(temporary,"entry.tsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
 // As in the application, a class of a module sheet belongs to its own file: "panel" of the record window is not "panel" of the settings.
 // The classes of the workbench itself (ops...) keep their name, because this script looks for them.
 await writeFile(css,`const path=require("node:path");module.exports=function(source){const own=this.resourcePath.endsWith(".module.css")?"_"+path.basename(this.resourcePath,".module.css").replace(/[^a-z0-9]/gi,""):"";
  const text=own?source.split(/(:global\\([^)]*\\))/).map(part=>part.startsWith(":global(")?part.slice(8,-1):part.replace(/\\.([A-Za-z_][\\w-]*)/g,(all,name)=>/^ops/.test(name)?all:all+own)).join(""):source;
  return "const style=document.createElement('style');style.textContent="+JSON.stringify(text)+";document.head.append(style);export default new Proxy({}, {get:(_,key)=>/^ops/.test(String(key))?String(key):String(key)+"+JSON.stringify(own)+"});";};`);

 // Only framework navigation is substituted; the real OperationsWorkbench,
 // specialized panels, language synchronization and existing CSS are compiled.
 await writeFile(link,`const React=require(${JSON.stringify(reactRoot)});module.exports=React.forwardRef(function Link({children,onClick,...props},ref){return React.createElement("a",{...props,ref,onClick:event=>{onClick?.(event);event.preventDefault();}},children);});`);
 await writeFile(navigation,'exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useParams=()=>({});const router={refresh(){},push(){},replace(){},prefetch(){}};exports.useRouter=()=>router;');
 await writeFile(entry,`import React,{useState} from "react";import {createRoot} from "react-dom/client";import {OperationsWorkbench} from ${JSON.stringify(path.join(root,"apps/web/components/OperationsWorkbench.tsx"))};import ops from ${JSON.stringify(path.join(root,"apps/web/lib/operations-screen-catalog.json"))};function Fixture(){const [id,setId]=useState("M22-S01");window.__screen=setId;const moduleId=id.slice(0,3),screen=ops.modules.find(m=>m.id===moduleId).screens.find(s=>s.id===id);return <OperationsWorkbench key={id} moduleId={moduleId} screenId={id} name={screen.name} nameFr={screen.nameFr} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
 await new Promise((resolve,reject)=>webpack({mode:"development",entry,output:{path:temporary,filename:"bundle.js"},plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},resolve:{extensions:[".tsx",".ts",".mjs",".js"],modules:[path.join(root,"node_modules"),"node_modules"],alias:{react:reactRoot,"react-dom":reactDomRoot,"next/link$":link,"next/navigation$":navigation}},optimization:{minimize:false},devtool:false,performance:{hints:false}},(error,stats)=>error||stats.hasErrors()?reject(error||Error(stats.toString({all:false,errors:true}))):resolve()));
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"})});

 const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
 const records=[A,B].map((id,i)=>({id,cell:A,facility:B,module:"M22",recordType:"STOCK_ITEM",status:"REGISTERED",version:1,createdBy:A,lastActor:A,fields:{title:i?"SYNTHETIC B":"SYNTHETIC A",sku:i?"SKU_B":"SKU_A",stockClass:"GENERAL",unit:"UNIT"}}));
 const balancesByItem=new Map();
 let refusal=false,postHold=null,loseNext=false,invalidReceipt="",failRefresh=false,createRefusal=0;const createReceipts=new Map();let createAudits=0,refreshFailures=0;const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};const posts=[];const context=await browser.newContext();const page=await context.newPage();page.setDefaultTimeout(5000);page.on("pageerror",error=>errors.push(error.message));
 const answer=(route,status,body)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
 await page.route("https://fixture.invalid/**",async route=>{
  const request=route.request(),url=new URL(request.url()),rel=url.pathname.replace("/api/operations/proxy/","");
  if(url.pathname==="/"){await route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>'});return;}
  if(!url.pathname.startsWith("/api/operations/proxy/")){await answer(route,404,{error:"fixture_missing"});return;}
  if(request.method()!=="GET"){
   posts.push({path:rel,body:request.postDataJSON()});if(postHold)await postHold.promise;if(refusal){await answer(route,409,{error:"stale_version"});return;}
   if(rel==="M22/items"){if(createRefusal){await answer(route,createRefusal,{error:"synthetic_validation_refused"});return;}const body=request.postDataJSON();let created=createReceipts.get(body.commandId);if(!created){created={...records[0],id:String(3+createAudits).padStart(8,"0")+"-3333-4333-8333-333333333333",status:"REGISTERED",version:1,recordType:body.recordType,fields:body.fields};records.push(created);createReceipts.set(body.commandId,created);createAudits++;}if(loseNext){loseNext=false;await route.abort("failed");return;}if(failRefresh)refreshFailures=1;
   const receipt=invalidReceipt==="module"?{...created,module:"M23"}:invalidReceipt==="facility"?{...created,facility:A}:invalidReceipt==="malformed"?{...created,fields:null}:invalidReceipt==="version"?{...created,version:2}:created;await answer(route,200,receipt);return;}
   const id=rel.split("/")[2],item=records.find(row=>row.id===id),body=request.postDataJSON();
   if(!item){await answer(route,404,{error:"item_not_found"});return;}
   if(item.version!==body.expectedVersion){await answer(route,409,{error:"stale_version"});return;}
   if(rel.endsWith("/movements")){
    const balances=balancesByItem.get(id)??[];
    const previous=balances.find(row=>row.lot===body.lot&&row.bin===body.bin);
    const onHand=(previous?.onHand??0)+body.quantity;
    const balance={lot:body.lot,bin:body.bin,onHand,reserved:0,held:0,available:onHand,version:(previous?.version??0)+1};
    balancesByItem.set(id,[...balances.filter(row=>row!==previous),balance]);
    records[records.indexOf(item)]={...item,version:item.version+1};
    await answer(route,200,balance);
    return;
   }
   const updated={...item,status:"RELEASED",version:item.version+1,fields:{...item.fields,...body.fields}};
   records[records.indexOf(item)]=updated;await answer(route,200,updated);return;
  }
  if(rel==="catalog"&&refreshFailures){refreshFailures--;await answer(route,503,{error:"synthetic_refresh_unavailable"});return;}
  if(rel==="catalog"){await answer(route,200,[{id:"M22",steps:[{from:"REGISTERED",action:"RELEASE",to:"RELEASED",permission:"synthetic_fixture",makerChecker:false,evidence:""}]},{id:"M23",steps:[{from:"REGISTERED",action:"COMMISSION",to:"COMMISSIONED",permission:"synthetic_fixture",makerChecker:false,evidence:""}]}]);return;}
  if(rel==="M22/items"){await answer(route,200,records);return;}
  if(rel==="M23/items"){await answer(route,200,[{...records[0],module:"M23",recordType:"ASSET",status:"REGISTERED",fields:{title:"SYNTHETIC ASSET",serial:"SYNTHETIC_SERIAL",locationRef:"SYNTHETIC_LOCATION"}}]);return;}
  if(rel.endsWith("/details")){await answer(route,200,{module:"M22",itemId:rel.split("/")[2],aggregateVersion:1,rows:[]});return;}
  if(rel.endsWith("/balances")){await answer(route,200,balancesByItem.get(rel.split("/")[2])??[]);return;}
  if(/^M22\/items\/[^/]+$/.test(rel)){
   const item=records.find(row=>row.id===rel.split("/")[2]);
   await answer(route,item?200:404,item??{error:"item_not_found"});return;
  }
  if(rel.startsWith("M22/")){await answer(route,200,[]);return;}
  await answer(route,403,{error:"synthetic_auxiliary_not_authorized"});
 });
 await page.goto("https://fixture.invalid/");await page.addScriptTag({content:await readFile(path.join(temporary,"bundle.js"),"utf8")});
 // Staff header: real component, existing CSS and language controls at both widths.
 const headerStates=[];
 for(const width of [320,1440])for(const language of ["en","fr"]){
  await page.setViewportSize({width,height:1000});
  await page.locator('.ops-lang button[lang="'+language+'"]').click();
  const header=page.locator('.opsHeader').first();
  await header.getByRole("heading",{name:language==="en"?"Stores inventory":"Inventaire des stocks",exact:true}).waitFor();
  // The page head holds the one page action (Create a record) once the list is read: it is waited for, then counted.
  await header.locator("[data-open-create]").waitFor();
  const measured=await header.evaluate(element=>{
   const text=element.innerText;
   const controls=[...element.querySelectorAll("button")].map(button=>({text:button.innerText,disabled:button.disabled}));
   return {text,controls,headings:[...element.querySelectorAll("h1")].map(heading=>({text:heading.innerText,language:heading.getAttribute("lang")})),clientWidth:element.clientWidth,scrollWidth:element.scrollWidth};
  });
  const opposite=language==="en"?"Inventaire des stocks":"Stores inventory";
  const result={width,language,title:measured.headings[0]?.text,oppositeLanguageVisible:measured.text.includes(opposite),screenMetadataVisible:/M22(?:-S01)?/.test(measured.text),registryCaptionVisible:/Canonical action:|Action canonique|Required information:|Informations requises/.test(measured.text),safetyVisible:language==="en"?/staff assigned to this work area/.test(measured.text)&&/permissions/.test(measured.text)&&/required independent verification/.test(measured.text):/personnel affecté à cet espace/.test(measured.text)&&/Vos droits/.test(measured.text)&&/vérifications indépendantes requises/.test(measured.text),headingCount:measured.headings.length,headingLanguage:measured.headings[0]?.language,controls:measured.controls,overflow:measured.scrollWidth>measured.clientWidth+1};
  headerStates.push(result);
  if(process.env.MEDICURIA_OPERATIONS_HEADER_OUTPUT){const output=process.env.MEDICURIA_OPERATIONS_HEADER_OUTPUT;await header.screenshot({path:path.join(path.dirname(output),path.basename(output,".json")+"-"+width+"-"+language+".png")});}
  if(process.env.MEDICURIA_OPERATIONS_HEADER_BASELINE!=="1"){
   assert.equal(result.headingCount,1);assert.equal(result.headingLanguage,language);
   assert.equal(result.oppositeLanguageVisible,false);assert.equal(result.screenMetadataVisible,false);assert.equal(result.registryCaptionVisible,false);
   assert.equal(result.safetyVisible,true);assert.equal(result.controls.length,5);assert.equal(await header.locator("button.button-primary").count(),1,"one main action in the page head");assert.equal(result.overflow,false);
   assert.equal(await page.locator('[data-module-id="M22"][data-screen-id="M22-S01"]').count(),1);
   assertions++;
  }
 }
 if(process.env.MEDICURIA_OPERATIONS_HEADER_OUTPUT)await writeFile(process.env.MEDICURIA_OPERATIONS_HEADER_OUTPUT,JSON.stringify(headerStates,null,2));
 if(process.env.MEDICURIA_OPERATIONS_HEADER_BASELINE==="1"){
  console.log(JSON.stringify({scope:"controlled_React_Chrome_staff_header_baseline",states:headerStates,syntheticPOSTs:posts.length}));
  throw new Error("EXPECTED_BASELINE_VISIBLE_TECHNICAL_AND_DUPLICATE_HEADER");
 }
 await page.locator('.ops-lang button[lang="en"]').click();
 await page.setViewportSize({width:1440,height:1000});
 const record=name=>page.getByRole("button",{name:new RegExp(name)});
 // An open record stands in its own window in front of the list and the create form, so a person closes it first. The guards of what lies behind
 // it are still checked: with a window open the press goes straight to the control.
 const press = async control => {
   if (!await page.locator("dialog[open]").count() && await control.isVisible()) return control.click();
   for (let i = 0; i < 100 && await control.isDisabled(); i++) await page.waitForTimeout(20);
   await control.dispatchEvent("click");
 };
 // What lies behind an open window cannot take the keyboard, so there the value is set as the browser would report it.
 const write = async (control, value) => {
   if (!await page.locator("dialog[open]").count() && await control.isVisible()) return control.fill(value);
   await control.evaluate((node, text) => {
     Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value").set.call(node, text);
     node.dispatchEvent(new Event("input", { bubbles: true }));
   }, value);
 };
 // The create form stands in a window that the "Create a record" button of the page head opens. While that window is closed its fields are
 // not shown: the helpers above then set and press them directly, which checks the same guards.
 const choose = async (control, option) => {
   if (await control.isVisible()) return control.selectOption(option);
   await control.evaluate((node, wanted) => {node.selectedIndex = typeof wanted === "string" ? [...node.options].findIndex(o => o.value === wanted) : wanted.index;node.dispatchEvent(new Event("change", { bubbles: true }));}, option);
 };
 const createSubmit = () => page.locator('section[aria-labelledby="create-record-heading"] form button[type="submit"]');
 // The create form exists only while its window is open; what was typed in it stays with the page when the window closes. With a record open
 // in front a person closes the record first: here the button of the page head is pressed directly, so the guards between the two forms are
 // still checked. The create window is closed again before the test works in the record behind it.
 const createShown = () => page.locator("#create-record-heading").count();
 const openCreate = async () => {
   if (await createShown()) return;
   const head = page.locator("[data-open-create]");
   await head.waitFor({ state: "attached" });
   for (let i = 0; i < 250 && await head.isDisabled(); i++) await page.waitForTimeout(20);
   if (await page.locator("dialog[open]").count()) await head.dispatchEvent("click"); else await head.click();
   await page.locator("dialog[open] #create-M22-title").waitFor();
 };
 const closeCreate = async () => {
   if (!await createShown()) return;
   await page.locator("dialog[open]").filter({ has: page.locator("#create-record-heading") }).getByRole("button", { name: /^(?:Close|Fermer)$/ }).click();
   await page.waitForFunction(() => !document.querySelector("#create-record-heading"));
 };
 const draftCreate = async title => { await openCreate(); await page.locator("#create-M22-title").fill(title); };
 const createTitle = async () => { await openCreate(); return page.locator("#create-M22-title").inputValue(); };
 // A confirmed create closes its window and empties the form: the window is opened again to read the empty title.
 const createCleared = async () => { await page.waitForFunction(() => !document.querySelector("#create-record-heading")); assert.equal(await createTitle(), ""); };
 const createRetry = () => page.locator("[data-create-retry]");
 // The record that is open: its own heading (the bar of its window repeats the name).
 const opened=name=>page.locator("#record-detail-heading").filter({hasText:new RegExp("^"+name+"$")});
 async function switchDirtyRecord(name,discard){
  // The application asks in its own dialog, never in a dialog of the browser.
  await press(record(name));const question=page.getByRole("dialog",{name:"Unsaved changes"});
  assert.match(await question.innerText(),/Unsent fields will be discarded/);
  await question.getByRole("button",{name:discard?"Discard and continue":"Keep editing",exact:true}).click();
 }
 await press(record("SYNTHETIC A"));await page.getByText("No further transition is defined for this record state.",{exact:true}).waitFor();
 assert.equal(await page.locator('[id^="change-M22-"]').count(),0,"read-only M22-S01 offers editable fields with no committing action");assert.equal(await page.getByText("SKU_A",{exact:true}).count(),1);assertions++;
 await page.evaluate(()=>window.__screen("M22-S02"));await press(record("SYNTHETIC A"));await draftCreate("UNRELATED_NEW_DRAFT");await closeCreate();await page.locator("#change-M22-sku").fill("DRAFT_SKU_A");await press(record("SYNTHETIC A"));assert.equal(await page.locator("#change-M22-sku").inputValue(),"DRAFT_SKU_A");assertions++;refusal=true;
 const denied=page.waitForResponse(response=>response.request().method()==="POST"&&response.status()===409);await page.getByRole("button",{name:"Release",exact:true}).click();await denied;await page.getByRole("alert").filter({hasText:/Someone else changed this record/}).last().waitFor();assert.equal(await page.locator("#change-M22-sku").inputValue(),"DRAFT_SKU_A");assert.equal(posts[0].body.fields.sku,"DRAFT_SKU_A");assertions++;
 // The way a person takes: the window's own close button asks before the typed fields are lost.
 await page.getByRole("button",{name:"Close detail",exact:true}).click();const leaving=page.getByRole("dialog",{name:"Unsaved changes"});
 await leaving.getByRole("button",{name:"Keep editing",exact:true}).click();assert.equal(await page.locator("#change-M22-sku").inputValue(),"DRAFT_SKU_A");assertions++;
 await switchDirtyRecord("SYNTHETIC B",false);
 assert.equal(await record("SYNTHETIC A").getAttribute("aria-pressed"),"true");
 assert.equal(await page.locator("#change-M22-sku").inputValue(),"DRAFT_SKU_A");
 await switchDirtyRecord("SYNTHETIC B",true);
 assert.equal(await record("SYNTHETIC B").getAttribute("aria-pressed"),"true");
 assert.equal(await page.locator("#change-M22-sku").inputValue(),"");assertions++;
 await page.locator("#change-M22-sku").fill("SAVED_SKU_B");refusal=false;await page.getByRole("button",{name:"Release",exact:true}).click();await page.getByText("SAVED_SKU_B",{exact:true}).waitFor();assert.equal(posts[1].path,`M22/items/${B}/transitions`);assert.equal(posts[1].body.fields.sku,"SAVED_SKU_B");assert.equal(await createTitle(),"UNRELATED_NEW_DRAFT");await closeCreate();assert.equal(await page.locator('[id^="change-M22-"]').count(),0);await page.getByText("No further transition is defined for this record state.",{exact:true}).waitFor();assertions++;
 await press(page.locator('.ops-lang button[lang="fr"]'));await page.getByText("Aucune autre transition n'est définie pour cet état d'enregistrement.",{exact:true}).waitFor();assert.equal(await page.locator('[id^="change-M22-"]').count(),0);assertions++;
 // A pending command must not allow a different record's draft to be erased.
 await press(page.locator('.ops-lang button[lang="en"]'));records[1]={...records[1],status:"REGISTERED"};await page.evaluate(()=>window.__screen("M22-S01"));await page.evaluate(()=>window.__screen("M22-S02"));await press(record("SYNTHETIC A"));await page.locator("#change-M22-sku").fill("PENDING_A");postHold=defer();
 const sent=page.waitForRequest(request=>request.method()==="POST");await page.getByRole("button",{name:"Release",exact:true}).click();await sent;
 const protectedSelection=await record("SYNTHETIC B").isDisabled();
 // The create form is closed; while the command waits, the button that opens it is locked as well.
 assert.equal(await page.locator("[data-open-create]").isDisabled(),true);
 for(const control of await page.locator(':is(input,select,textarea):is([id^="create-M22-"],[id^="change-M22-"]),.opsStock input,.opsStock select').all())assert.equal(await control.isDisabled(),true,await control.evaluate(node=>node.outerHTML.slice(0,300)));
 if(!protectedSelection){await press(record("SYNTHETIC B"));await page.locator("#change-M22-sku").fill("UNRELATED_DRAFT_B");}
 const completed=page.waitForResponse(response=>response.request().method()==="POST");postHold.resolve();await completed;await page.getByText("PENDING_A",{exact:true}).waitFor();postHold=null;
 assert.equal(protectedSelection,true,"pending A command allowed B selection; its successful response replaced B and erased B draft");assertions++;
 // Existing stock movement commands lock their own submitted fields and context.
 const stock=page.locator(".opsStock");for(const [i,value] of ["SYNTHETIC_LOT","SYNTHETIC_BIN","2","SYNTHETIC_REFERENCE"].entries())await stock.locator("input").nth(i).fill(value);
 await draftCreate("UNRELATED_CREATE_DRAFT");await closeCreate();postHold=defer();const movementSent=page.waitForRequest(request=>new URL(request.url()).pathname.endsWith("/movements")&&request.method()==="POST");await stock.locator('button[type="submit"]').click();await movementSent;assert.equal(await record("SYNTHETIC B").isDisabled(),true);for(const control of await stock.locator("input,select").all())assert.equal(await control.isDisabled(),true);
 const movementDone=page.waitForResponse(response=>response.request().method()==="POST");postHold.resolve();await movementDone;await page.waitForFunction(()=>!document.querySelector(".opsStock input").disabled);assert.equal(await stock.locator("input").first().inputValue(),"");assert.equal(await createTitle(),"UNRELATED_CREATE_DRAFT");await closeCreate();postHold=null;assertions++;
 // A failed movement retains its record-bound draft; switching record clears it.
 for(const [i,value] of ["RETRY_LOT","RETRY_BIN","3","RETRY_REFERENCE"].entries())await stock.locator("input").nth(i).fill(value);refusal=true;const movementRefused=page.waitForResponse(response=>response.status()===409);await stock.locator('button[type="submit"]').click();await movementRefused;await page.getByRole("alert").filter({hasText:/Someone else changed this record/}).last().waitFor();assert.equal(await stock.locator("input").first().inputValue(),"RETRY_LOT");await switchDirtyRecord("SYNTHETIC B",true);assert.equal(await record("SYNTHETIC B").getAttribute("aria-pressed"),"true");assert.equal(await stock.locator("input").first().inputValue(),"");assert.equal(await createTitle(),"UNRELATED_CREATE_DRAFT");refusal=false;assertions++;
 // Creating a record uses the existing command and locks generic create fields.
 await choose(page.locator("#create-M22-stockClass"),{index:1});postHold=defer();const createSent=page.waitForRequest(request=>new URL(request.url()).pathname.endsWith("/M22/items")&&request.method()==="POST");await press(page.locator("#create-record-heading").locator("..").locator('form button[type="submit"]'));await createSent;assert.equal(await page.locator("#create-M22-title").isDisabled(),true);assert.equal(await record("SYNTHETIC A").isDisabled(),true);const createDone=page.waitForResponse(response=>response.request().method()==="POST");postHold.resolve();await createDone;await opened("UNRELATED_CREATE_DRAFT").waitFor();await createCleared();postHold=null;assertions++;
 // A committed create with a lost response must replay the identical command.
 const auditsBefore=createAudits,postsBefore=posts.length;await draftCreate("LOST_RECEIPT_DRAFT");await choose(page.locator("#create-M22-stockClass"),{index:1});loseNext=true;const createButton=()=>page.locator("#create-record-heading").locator("..").locator('form button[type="submit"]');await press(createButton());await page.getByRole("alert").last().waitFor();await page.waitForFunction(()=>document.querySelector("#create-M22-title")?.disabled===false);assert.equal(await page.locator("#create-M22-title").inputValue(),"LOST_RECEIPT_DRAFT");await press(createButton());await opened("LOST_RECEIPT_DRAFT").waitFor();assert.equal(createAudits-auditsBefore,1,"unchanged create retry duplicated simulated item/audit");assert.deepEqual(posts[postsBefore].body,posts[postsBefore+1].body);assertions++;
 // Invalid, wrong-module and wrong-facility success envelopes do not confirm saves.
 for(const kind of ["module","facility","malformed","version"]){
  const auditCount=createAudits,start=posts.length,title="UNCONFIRMED_"+kind;await draftCreate(title);await choose(page.locator("#create-M22-stockClass"),{index:1});invalidReceipt=kind;await press(createButton());await page.getByRole("alert").filter({hasText:/Save not confirmed/}).last().waitFor();assert.equal(await page.locator("#create-M22-title").inputValue(),title);assert.equal(await opened(title).count(),0);
  invalidReceipt="";await press(createButton());await opened(title).waitFor();assert.equal(createAudits-auditCount,1);assert.deepEqual(posts[start].body,posts[start+1].body);assertions++;
 }
 // An initial definite validation refusal permits a corrected new command.
 for(const status of [400,422]){
  const auditCount=createAudits,start=posts.length,title="VALIDATION_"+status;await draftCreate(title);await choose(page.locator("#create-M22-stockClass"),{index:1});createRefusal=status;await press(createButton());await page.getByRole("alert").filter({hasText:/Request not completed/}).last().waitFor();assert.equal(await page.locator("#create-M22-title").inputValue(),title);assert.equal(await createRetry().count(),0);
  createRefusal=0;await draftCreate(title+"_CORRECTED");await press(createButton());await opened(title+"_CORRECTED").waitFor();assert.equal(createAudits-auditCount,1);assert.notEqual(posts[start].body.commandId,posts[start+1].body.commandId);assertions++;
 }
 // Original uncertain commands remain reachable without discarding newer edits.
 const uncertainAudits=createAudits,uncertainPosts=posts.length;await draftCreate("ORIGINAL_UNCERTAIN");await choose(page.locator("#create-M22-stockClass"),{index:1});loseNext=true;await press(createButton());await page.getByRole("alert").filter({hasText:/Save not confirmed/}).last().waitFor();await draftCreate("NEWER_UNSENT");const countBeforeBlocked=posts.length;await press(createButton());await page.getByRole("alert").filter({hasText:/keep your newer edits/}).last().waitFor();assert.equal(posts.length,countBeforeBlocked);
 const retryOriginal=()=>createRetry();createRefusal=400;await press(retryOriginal());await page.getByRole("alert").filter({hasText:/Save not confirmed/}).last().waitFor();assert.equal(await page.locator("#create-M22-title").inputValue(),"NEWER_UNSENT");assert.equal(await retryOriginal().count(),1);createRefusal=0;loseNext=true;await press(retryOriginal());await page.getByRole("alert").filter({hasText:/Save not confirmed/}).last().waitFor();
 await press(retryOriginal());await opened("ORIGINAL_UNCERTAIN").waitFor();assert.equal(await createTitle(),"NEWER_UNSENT");assert.equal(createAudits-uncertainAudits,1);for(const request of posts.slice(uncertainPosts))assert.deepEqual(request.body,posts[uncertainPosts].body);assertions++;
 await press(createButton());await opened("NEWER_UNSENT").waitFor();assert.equal(createAudits-uncertainAudits,2);assert.notEqual(posts.at(-1).body.commandId,posts[uncertainPosts].body.commandId);assertions++;
 // French recovery text names the actual localized create and retry controls.
 await press(page.locator('.ops-lang button[lang="fr"]'));await draftCreate("FRENCH_UNCERTAIN");await choose(page.locator("#create-M22-stockClass"),{index:1});loseNext=true;await press(createButton());const frenchNotice=page.getByRole("alert").filter({hasText:/Enregistrement non confirmé/}).last();await frenchNotice.waitFor();assert.ok((await frenchNotice.innerText()).includes(await createButton().innerText()));const frenchRetry=createRetry();assert.ok((await frenchNotice.innerText()).includes(await frenchRetry.innerText()));await press(frenchRetry);await opened("FRENCH_UNCERTAIN").waitFor();await press(page.locator('.ops-lang button[lang="en"]'));assertions++;
 // A confirmed receipt remains confirmed when its following list refresh fails.
 const beforeConfirmed=createAudits;await draftCreate("CONFIRMED_REFRESH_FAILURE");await choose(page.locator("#create-M22-stockClass"),{index:1});failRefresh=true;await press(createButton());await page.getByRole("alert").filter({hasText:/Record saved\. Use Refresh/}).last().waitFor();await createCleared();assert.equal(await opened("CONFIRMED_REFRESH_FAILURE").count(),1);failRefresh=false;assertions++;
 // After confirmation an intentional identical create gets a new command identity.
 await draftCreate("CONFIRMED_REFRESH_FAILURE");await choose(page.locator("#create-M22-stockClass"),{index:1});await press(createButton());await createCleared();await closeCreate();assert.equal(createAudits-beforeConfirmed,2);assert.notEqual(posts.at(-1).body.commandId,posts.at(-2).body.commandId);assertions++;
 // A separate create cannot move dirty current-record inputs to the new item.
 await page.locator("#change-M22-sku").fill("UNSENT_CURRENT_RECORD");await page.locator(".opsStock input").first().fill("UNSENT_CURRENT_LOT");await draftCreate("SEPARATE_NEW_RECORD");await choose(page.locator("#create-M22-stockClass"),{index:1});await press(createButton());await createCleared();await closeCreate();
 assert.equal(await opened("CONFIRMED_REFRESH_FAILURE").count(),1,"separate create moved dirty current-record inputs to its new item");assert.equal(await page.locator("#change-M22-sku").inputValue(),"UNSENT_CURRENT_RECORD");assert.equal(await page.locator(".opsStock input").first().inputValue(),"UNSENT_CURRENT_LOT");await switchDirtyRecord("SEPARATE_NEW_RECORD",true);await opened("SEPARATE_NEW_RECORD").waitFor();assert.equal(await page.locator("#change-M22-sku").inputValue(),"");assert.equal(await page.locator(".opsStock input").first().inputValue(),"");assertions++;
 await page.evaluate(()=>window.__screen("M23-S02"));await press(record("SYNTHETIC ASSET"));await press(page.locator('.ops-lang button[lang="en"]'));
 await page.locator("#m23d-decision").waitFor();assert.equal(await page.locator('[id^="change-M23-"]').count(),0);assert.equal(await page.locator('section[aria-labelledby="m23d-decision"] input').count()>0,true);assert.equal(await page.locator('section[aria-labelledby="m23d-decision"] form button[type="submit"]').count(),1);assertions++;
 // The common staff wording must not replace distinct screen requirements.
 for(const [id,en,fr] of [["M23-S05","biomedical inspection mandatory","inspection biomédicale obligatoire"],["M25-S03","approved driver roster required","liste de conducteurs approuvée requise"],["M31-S04","a document covered by the patient's consent is required","un document couvert par le consentement du patient est requis"]]){
  await page.evaluate(id=>window.__screen(id),id);
  await page.locator('[data-screen-id="'+id+'"]').waitFor();
  for(const language of ["en","fr"]){
   await press(page.locator('.ops-lang button[lang="'+language+'"]'));
   const text=await page.locator('.opsHeader').first().innerText();
   const requirement=language==="en"?en:fr;
   assert.ok(text.includes(requirement.charAt(0).toLocaleUpperCase(language)+requirement.slice(1)),id+" "+language+": "+text);
   assert.equal(/Workflow gate:|Verrou du flux|For this task:|Pour cette tâche :/.test(text),false);
   assert.ok(text.includes(language==="en"?"required independent verification":"vérifications indépendantes requises"));
   assertions++;
  }
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:"real_React_StrictMode_Chrome_controlled_operations_API",assertionGroups:assertions,syntheticPOSTs:posts.length,livePersistenceOrAuthority:false}));await context.close();
}finally{await browser?.close();await rm(temporary,{recursive:true,force:true});}
