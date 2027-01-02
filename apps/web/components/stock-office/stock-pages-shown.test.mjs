// Run: node --test apps/web/components/stock-office/stock-pages-shown.test.mjs
// Draws the stock pages with rows as the services send them and reads what a person sees: no blank row, no code, no internal number.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const web=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const app=createRequire(path.join(web,"package.json"));
const {JSDOM}=app("jsdom");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce/stores",pretendToBeVisual:true});
for(const k of ["window","document","HTMLElement","Element","Node","Event","CustomEvent","KeyboardEvent","MutationObserver","sessionStorage","localStorage","getComputedStyle"])globalThis[k]=k==="window"?dom.window:dom.window[k];
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
dom.window.HTMLElement.prototype.scrollIntoView=()=>{};
const React=app("react"),{createRoot}=app("react-dom/client"),ts=app("typescript");
const mjs=new Map(),cache=new Map();
const found=(from,name)=>{const t=path.resolve(path.dirname(from),name);return [t,t+".ts",t+".tsx",t+"/index.ts",t+"/index.tsx"].find(x=>/\.tsx?$/.test(x)&&existsSync(x));};
async function ready(file,seen=new Set()){
 if(seen.has(file)||!existsSync(file))return;seen.add(file);
 for(const [,name] of readFileSync(file,"utf8").matchAll(/(?:from\s*|import\s*\(\s*|import\s+)"(\.[^"]+)"/g)){
  if(/\.(css|json)$/.test(name))continue;
  if(name.endsWith(".mjs")){const t=path.resolve(path.dirname(file),name);if(!mjs.has(t))mjs.set(t,await import(pathToFileURL(t).href));continue;}
  const f=found(file,name);if(f)await ready(f,seen);
 }
}
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const req=name=>{
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){},prefetch(){}})};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  const t=path.resolve(path.dirname(file),name);if(mjs.has(t))return mjs.get(t);
  if(name.startsWith(".")&&!name.endsWith(".json")){const f=found(file,name);if(f)return load(f);}
  return name.startsWith(".")?from(name):app(name);
 };
 new Function("require","module","exports",out)(req,module,module.exports);return module.exports;
}
const id=n=>"0a1b2c3d-0000-4000-8000-00000000000"+n;
const rows={
 "office/loans":[{loanId:id(1),recordNo:"LN-0001",kind:"LEND",counterparty:"Clinique Test SYNTHETIC",itemTitle:"Oxygen cylinder",quantity:2,dueDate:"2027-01-10",status:"PENDING_APPROVAL"}],
 "office/disposals":[{disposalId:id(2),recordNo:"DSP-0001",title:"Gauze",lot:"L-9",bin:"A1",quantity:3,method:"INCINERATION",reason:"Expired",status:"REQUESTED"}],
 "office/complaints":[{complaintId:id(3),recordNo:"QC-0001",itemTitle:"Gloves",lot:"G-1",supplierName:"Depot SYNTHETIC",description:"Torn",status:"REPORTED"}],
 "office/supplier-returns-credit":[{returnId:id(4),itemId:id(9),returnRef:"RTS-1",supplierTitle:"Depot SYNTHETIC",title:"Gloves",lineNo:1,quantity:4,creditState:"EXPECTED",returnedAt:"2026-12-24T10:00:00Z"}],
 "office/orders":[{itemId:id(9),purchaseRef:"PO-1",title:"Requisition: Gloves",supplierTitle:"Depot SYNTHETIC",state:"ORDERED",status:"ORDERED",dueDeliveryOn:"2027-01-04",amountMinor:5000,currency:"XAF"}],
 "reconciliations/supplier-statements":{items:[{lineKey:id(1),supplierId:id(1),title:"Depot SYNTHETIC",a:15000,b:10000,difference:-5000,currency:"XAF",state:"DIFFERENCE"},
  {lineKey:id(2),supplierId:id(2),title:"New SYNTHETIC",a:0,b:null,difference:null,currency:null,state:"WAITING"}],total:2},
 "office/audit":[{occurredAt:"2026-12-24T10:00:00Z",actor:id(5),action:"DISPOSAL_REQUESTED",itemTitle:"Stock office registers (audit subject)",module:"M22"}],
 "office/ward-consumption":[{unitCode:"NURSING_WARD",kind:"ISSUE",issued:5,returned:0}],
 "office/batch-reconciliation":[{itemId:id(6),title:"Gauze",sku:"GZ",lot:"L-9",bin:"A1",onShelf:7,ledgerNet:7}],
 "stores/request-unit-directory":[{unitCode:"NURSING_WARD",en:"Nursing ward",fr:"Service de soins"}],
};
const sent=[];
globalThis.fetch=dom.window.fetch=async(u,o)=>{
 const url=String(u),key=Object.keys(rows).find(k=>url.split("?")[0].endsWith(k));
 if(o?.method==="POST"){sent.push({url,body:JSON.parse(o.body)});return answer({});}
 const body=url.includes("staff-directory")?{items:[{id:id(5),userRef:id(5),displayName:"Awa Test SYNTHETIC",role:"",department:""}]}:key?rows[key]:url.includes("/proxy/M2")?[]:undefined;
 return answer(body);
};
const answer=body=>({ok:body!==undefined,status:body===undefined?404:200,headers:new Headers({"content-type":"application/json"}),json:async()=>body??{},text:async()=>JSON.stringify(body??{})});
// The pages look for news every minute: the window is closed at the end so the test ends too.
test.after(()=>{dom.window.close();setTimeout(()=>process.exit(),500).unref();});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pages=path.join(web,"components/stock-office/StockDrawnPages.tsx");await ready(pages);
async function shown(page){
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(pages).StockDrawnPage,{page}));
 // Waits for the first row, not for a fixed time: a busy computer is slower.
 for(let n=0;n<80&&!host.querySelector("tbody tr");n++)await wait(100);await wait(300);
 return {host,text:host.textContent,close:()=>{r.unmount();host.remove();}};
}
const CASES={
 "loans-and-consignment":["LN-0001","Clinique Test SYNTHETIC","Oxygen cylinder","We lend","Waiting for approval"],
 disposal:["DSP-0001","Gauze","Incineration","Requested"],
 "quality-complaints":["QC-0001","Gloves","Depot SYNTHETIC","Reported"],
 "supplier-returns":["RTS-1","Depot SYNTHETIC","Gloves","Waiting credit"],
 "purchase-orders":["PO-1","4 Jan 2027","Ordered"],
 "audit-trail":["Awa Test SYNTHETIC","Requested a disposal"],
 "ward-consumption":["Issued","Returned","Nursing ward"],
};
for(const [page,words] of Object.entries(CASES))test("the page "+page+" shows its record in words",async()=>{
 const {host,close}=await shown(page);
 const list=[...host.querySelectorAll("table")].map(t=>t.textContent).join(" ");
 for(const x of words)assert.ok(list.includes(x),x+" is not in: "+(list||"no list, the page says "+host.textContent).slice(0,300));
 assert.ok(!/PENDING_APPROVAL|INCINERATION|NURSING_WARD|DISPOSAL_REQUESTED|audit subject|0a1b2c3d/.test(list),"a code is shown: "+list.slice(0,300));
 close();
});
test("supplier statements set what we owe against the paper of the supplier, and wait where none was entered",async()=>{
 const {host,close}=await shown("supplier-statements"),lines=[...host.querySelectorAll("tbody tr")].map(t=>t.textContent.replace(/[\u00a0\u202f]/g," "));
 assert.match(lines.find(x=>x.includes("Depot"))??"",/15 000.*10 000.*5 000.*Difference/);
 const none=lines.find(x=>x.includes("New SYNTHETIC"))??"";assert.match(none,/Not entered.*Waiting/);assert.doesNotMatch(none,/Balanced/,"no statement is not a balanced one");
 close();
});
test("a disposal is asked for by picking the batch, and only with a chosen method",async()=>{
 const {host,close}=await shown("disposal");
 [...host.querySelectorAll("button")].find(b=>b.textContent==="New disposal").click();await wait(300);
 const doc=dom.window.document,form=()=>[...doc.querySelectorAll("section")].find(s=>s.getAttribute("aria-label")==="New record");
 const choose=(e,v)=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,v);e.dispatchEvent(new dom.window.Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));};
 const [batch,method]=form().querySelectorAll("select"),[quantity,reason]=form().querySelectorAll("input");
 assert.ok(batch.textContent.includes("Gauze · batch L-9 · A1 · 7 on the shelf"),batch.textContent);
 choose(batch,[...batch.options].at(-1).value);choose(quantity,"2");choose(reason,"Expired stock");await wait(50);
 const save=()=>[...form().querySelectorAll("button")].find(b=>b.textContent==="Record").click();
 save();await wait(100);assert.equal(sent.length,0,"no method was chosen: nothing may be sent");
 choose(method,"INCINERATION");await wait(50);save();await wait(300);
 assert.equal(sent.length,1);const b=sent[0].body;
 assert.deepEqual([b.itemId,b.lot,b.bin,b.quantity,b.method],[id(6),"L-9","A1",2,"INCINERATION"]);
 assert.ok(!form(),"the window closes once it is saved");assert.ok(host.textContent.includes("Recorded."));
 close();
});
test("a stock window is a sheet that scrolls, so its Save button can always be reached",()=>{
 const sheet=readFileSync(path.join(web,"styles/drawn/7-stock-office.css"),"utf8"),kit=readFileSync(path.join(web,"components/drawn-work/DrawnKit.tsx"),"utf8");
 const box=kit.match(/<div id="box"[^>]*>/)[0],rule=sheet.match(/\.dw-7 #box:not\(\.page\)\{([^}]*)\}/)?.[1]??"";
 assert.doesNotMatch(box,/className/,"the window carries classes now: look again whether the rule still applies");
 for(const x of ["position:absolute","top:0","bottom:0","overflow:auto","background:var(--white)"])assert.ok(rule.includes(x),x+" is missing");
 assert.match(sheet,/\.dw-7 #veil\{z-index:var\(--layer-modal\)\}/);
});
test("Save sends the form: also a form that has nothing more to say afterwards",async()=>{
 sent.length=0;const forms=path.join(web,"components/stock-office/StockDrawnForms.tsx");await ready(forms);
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(forms).StockFormButton,{page:"contracts",id:"ctend",lang:"en",label:"End contract",row:{contractId:id(7)}}));await wait(200);
 host.querySelector("button").click();await wait(200);
 const box=host.querySelector("textarea,#box input"),proto=Object.getPrototypeOf(box);
 Object.getOwnPropertyDescriptor(proto,"value").set.call(box,"Supplier closed");box.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
 host.querySelector("button[type=submit]").click();await wait(400);
 assert.equal(sent.length,1,"nothing was sent");assert.ok(sent[0].url.includes("contracts/"+id(7)+"/end"));assert.equal(sent[0].body.reason,"Supplier closed");
 assert.ok(!host.querySelector("#box"),"the window closes once it is saved");r.unmount();host.remove();
});
test("a count that was planned stands in the list with one button to start counting",async()=>{
 rows["office/count-sheets"]={items:[{sheetId:id(8),reference:"SC-0A1B",planned:true,kind:"CYCLE",store:"Main store SYNTHETIC",scope:"Housekeeping",lines:3,counted:0,state:"TO_COUNT",plannedAt:"2026-12-25T10:00:00Z",plannedBy:id(5)}],total:1};
 const live=path.join(web,"components/stock-office/StockLivePages.tsx");await ready(live);
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(live).StockLivePage,{page:"stock-counts"}));
 for(let n=0;n<80&&!host.querySelector("tbody tr");n++)await wait(100);await wait(200);
 const row=host.querySelector("tbody tr")?.textContent??"";
 for(const x of ["SC-0A1B","Cycle count","Housekeeping","Main store SYNTHETIC","0 / 3","To count","Count"])assert.ok(row.includes(x),x+" is not in: "+row);
 r.unmount();host.remove();
});
test("a new requisition of a person without a department asks which one pays",async()=>{
 sent.length=0;rows["office/budgets"]=[{costCentre:"NURSING_WARD",limitMinor:100000}];rows["forms/departments"]=[{unitCode:"NURSING_WARD",en:"Nursing ward",fr:"Service de soins"}];
 rows["office/items-overview"]=[{itemId:id(9),sku:"GL",title:"Gloves"}];
 const forms=path.join(web,"components/stock-office/StockDrawnForms.tsx");await ready(forms);
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(forms).StockFormButton,{page:"purchase-requisitions",id:"newpr",lang:"en",label:"New"}));await wait(200);
 host.querySelector("button").click();await wait(900);
 const field=words=>{const l=[...host.querySelectorAll("label")].find(x=>x.textContent.includes(words));assert.ok(l,words+" is not in the form: "+host.textContent);return l.querySelector("input,select,textarea")??host.querySelector("#"+l.htmlFor);};
 assert.ok(field("Department that pays").textContent.includes("Nursing ward"));
 r.unmount();host.remove();
});
test("no button shows the {ref} of the drawing, and a quotation shows its last day in words",()=>{
 const text=readFileSync(path.join(web,"components/stock-office/StockDrawnForms.tsx"),"utf8");
 assert.ok(!/<span>\{fr\?form\.fr:form\.en\}<\/span>/.test(text));assert.ok(text.includes("dayWords(q.valid_until,fr)"));
});
test("an order without a budget says so, and Approve is offered only to a job that may approve",async()=>{
 rows["office/orders"]=[{...rows["office/orders"][0],withoutBudget:true}];
 const {host,close}=await shown("purchase-orders");
 assert.ok(host.textContent.includes("No budget was set for this department"));close();
 const forms=path.join(web,"components/stock-office/StockDrawnForms.tsx"),before=globalThis.fetch;await ready(forms);
 const wiring=load(path.join(web,"components/stock-office/stock-form-wiring.ts"));
 for(const k of Object.keys(wiring.FORM_RIGHT))assert.ok(wiring.STOCK_WIRES[k],k+" is not a form");
 const buttons=async(page,held)=>{globalThis.fetch=dom.window.fetch=async(u,o)=>String(u).includes("/capabilities")?answer({granted:held}):before(u,o);
  const box=dom.window.document.createElement("div");dom.window.document.body.append(box);const r=createRoot(box);
  r.render(React.createElement(load(forms).StockFormBar,{page,lang:"en",record:true,row:{itemId:id(9),adjustmentId:id(9)}}));await wait(300);
  const words=[...box.querySelectorAll("button")].map(b=>b.textContent).join(" | ");r.unmount();box.remove();globalThis.fetch=dom.window.fetch=before;return words;};
 // The answer about rights is kept for a minute, so each question is asked once: the buyer here, the approver on another page.
 const buyer=await buttons("purchase-orders",["m21:order"]);assert.match(buyer,/Cancel/);assert.doesNotMatch(buyer,/Approve|Reject/);
 assert.match(await buttons("purchase-requisitions",["m21:approve","m21:create"]),/Approve/);
});
test("the quotations show the approved amount beside each price, and only the one that can be ordered can be chosen",async()=>{
 const forms=path.join(web,"components/stock-office/StockDrawnForms.tsx");await ready(forms);const before=globalThis.fetch;
 const ask={status:"APPROVED",version:2,fields:{amountMinor:12500,currency:"XAF"}};
 const quotes=[{supplier_ref:id(1),quote_ref:"Q1",amount_minor:13000,currency:"XAF",valid_until:"2027-01-31",expired:false},{supplier_ref:id(2),quote_ref:"Q2",amount_minor:12500,currency:"XAF",valid_until:"2027-01-31",expired:false}];
 const draw=async(list,lang,item=ask)=>{globalThis.fetch=dom.window.fetch=async(u,o)=>{const url=String(u);return url.includes("/quotations")&&!url.includes("overview")?answer(list):url.endsWith("M21/items/"+id(9))?answer(item??undefined):before(u,o);};
  const box=dom.window.document.createElement("div");dom.window.document.body.append(box);const r=createRoot(box);
  r.render(React.createElement(load(forms).StockFormBar,{page:"quotations",lang,record:true,row:{itemId:id(9)}}));
  for(let n=0;n<40&&!box.querySelector("tbody tr");n++)await wait(100);await wait(200);return {box,rows:[...box.querySelectorAll("tbody tr")],close:()=>{r.unmount();box.remove();globalThis.fetch=dom.window.fetch=before;}};};
 let d=await draw(quotes,"en");
 for(const r of d.rows)assert.ok(r.textContent.replace(/[\u00a0\u202f]/g," ").includes("12 500 XAF"),"the approved amount is not in the row: "+r.textContent);
 assert.match(d.rows[0].textContent,/500\sXAF above the approved amount/);assert.equal(d.rows[0].querySelector("button").disabled,true);
 assert.match(d.rows[1].textContent,/Can be ordered/);assert.equal(d.rows[1].querySelector("button").disabled,false);assert.doesNotMatch(d.box.textContent,/new purchase requisition/);d.close();
 // No quotation fits: the page says the way on, in both languages.
 d=await draw([quotes[0]],"en");assert.match(d.box.textContent,/new purchase requisition at the quoted price/);assert.ok(d.box.querySelector('a[href="/workforce/procurement/purchase-requisitions"]'));d.close();
 d=await draw([quotes[0]],"fr");assert.match(d.box.textContent,/nouvelle demande d’achat au prix du devis/);d.close();
 // The request could not be read: the service decides, nothing is blocked here.
 d=await draw([quotes[0]],"en",null);assert.equal(d.rows[0].querySelector("button").disabled,false);d.close();
});
test("goods that wait after a receipt say so and name the job that releases them, never the receiver's own",async()=>{
 const before=globalThis.fetch;
 globalThis.fetch=dom.window.fetch=async(u,o)=>{const url=String(u);
  if(url.includes("intake-holds"))return answer([{holdId:id(1),title:"Gauze",sku:"GZ",lot:"H-2",quantity:3,state:"HELD",receivedBy:id(5),receiptRef:"GRN-1"}]);
  if(url.includes("staff-options?for=release"))return answer([{actorId:id(5),label:"S5"},{actorId:id(7),label:"S7"}]);
  if(url.includes("/staff-names"))return answer({items:[{userRef:id(5),displayName:"Awa Test SYNTHETIC",role:"Storekeeper"},{userRef:id(7),displayName:"Ben Test SYNTHETIC",role:"Finance manager"}]});return before(u,o);};
 const {host,close}=await shown("receiving-queue");for(let n=0;n<60&&!/Finance manager/.test(host.querySelector("#stock-intake")?.textContent??"");n++)await wait(100);
 const said=host.querySelector("#stock-intake").textContent;close();globalThis.fetch=dom.window.fetch=before;
 assert.match(said,/Held until another person releases it: Finance manager\./);assert.doesNotMatch(said,/Storekeeper/,"the receiver cannot release");
});
test("Batches and expiry lists a recalled and a new batch that expire in years, and names the hospital's own warning days",async()=>{
 const live=path.join(web,"components/stock-office/StockLivePages.tsx");await ready(live);const before=globalThis.fetch;
 globalThis.fetch=dom.window.fetch=async(u,o)=>{const url=String(u);
  if(url.includes("batch-reconciliation"))return answer([{itemId:id(6),title:"Gloves",lot:"O8-LOT1",bin:"A1",onShelf:7,held:7,expiryDate:"2029-12-31"},{itemId:id(6),title:"Tape",lot:"NEW-1",bin:"A1",onShelf:5,held:0,expiryDate:"2029-06-30"}]);
  if(url.includes("held-batches"))return answer([{itemId:id(6),title:"Gloves",lot:"O8-LOT1",bin:"A1",onHand:7,held:7,recalled:true}]);
  if(url.includes("M22/facility-settings"))return answer({settings:[{key:"expiry_warning_days",value:45}]});return before(u,o);};
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(live).StockLivePage,{page:"batches-and-expiry"}));for(let n=0;n<60&&!host.querySelector("tbody tr");n++)await wait(100);await wait(200);
 const rowsOf=()=>[...host.querySelectorAll("table")[0].querySelectorAll("tbody tr")].map(x=>x.textContent);
 assert.ok(host.textContent.includes("Warning starts 45 days before expiry"),"the heading does not follow the setting");
 assert.match(rowsOf().find(x=>x.includes("O8-LOT1"))??"",/Recalled/);assert.match(rowsOf().find(x=>x.includes("NEW-1"))??"",/Available/);
 assert.ok([...host.querySelectorAll("tbody a")].some(x=>x.getAttribute("href")==="/workforce/stores/batch-trace/O8-LOT1"),"Open leads to the batch itself");
 [...host.querySelectorAll("button")].find(x=>/^Recalled/.test(x.textContent)).click();await wait(100);
 assert.equal(rowsOf().length,1);assert.ok(rowsOf()[0].includes("O8-LOT1"));
 r.unmount();host.remove();globalThis.fetch=dom.window.fetch=before;
});
test("Release and Reject are shown only to a person who may decide and did not receive the goods",async()=>{
 const before=globalThis.fetch,draw=async(held,me)=>{
  // The answers about rights are kept for a minute: each look starts with the pages loaded afresh.
  cache.clear();dom.window.sessionStorage.clear();
  globalThis.fetch=dom.window.fetch=async(u,o)=>{const url=String(u);if(url.includes("/capabilities"))return answer({granted:held});
   if(url.includes("intake-holds"))return answer([{holdId:id(1),title:"Gauze",sku:"GZ",lot:"H-1",quantity:3,state:"HELD",receivedBy:id(5),receiptRef:"GRN-1"}]);return before(u,o);};
  const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
  const {CurrentStaff}=load(path.join(web,"components/app-shell/CurrentStaff.tsx"));
  r.render(React.createElement(CurrentStaff.Provider,{value:me},React.createElement(load(pages).StockDrawnPage,{page:"receiving-queue"})));
  for(let n=0;n<80&&!host.querySelector("#stock-intake tbody tr");n++)await wait(100);await wait(300);
  const row=host.querySelector("#stock-intake tbody tr")?.textContent??"";r.unmount();host.remove();globalThis.fetch=dom.window.fetch=before;return row;};
 assert.match(await draw(["m22:adjust"],id(4)),/H-1.*Release.*Reject/);
 const receiver=await draw(["m22:adjust"],id(5));assert.match(receiver,/H-1/);assert.doesNotMatch(receiver,/Release|Reject/);
 const reader=await draw([],id(4));assert.match(reader,/H-1/);assert.doesNotMatch(reader,/Release|Reject/);
});
test("one's own adjustment can be decided, and the headings say so, only where the hospital chose it",async()=>{
 const before=globalThis.fetch,draw=async(file,name,props,settings,path_)=>{cache.clear();dom.window.sessionStorage.clear();
  globalThis.fetch=dom.window.fetch=async(u,o)=>{const url=String(u);if(url.includes("/capabilities"))return answer({granted:["m22:adjust","m22:read"]});
   if(url.includes("M22/facility-settings"))return settings?answer({settings}):{ok:false,status:503,headers:new Headers(),json:async()=>({}),text:async()=>""};
   if(url.includes("adjustments"))return answer([{adjustmentId:id(1),itemId:id(6),title:"Gauze",lot:"A-1",bin:"B1",direction:"DECREASE",quantity:2,reasonCode:"DAMAGE",state:"PENDING",requestedBy:id(5),requestedAt:"2026-12-20T08:00:00Z"}]);
   return before(u,o);};
  await ready(path.join(web,file));const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
  const {CurrentStaff}=load(path.join(web,"components/app-shell/CurrentStaff.tsx")),Page=load(path.join(web,file))[name];
  r.render(React.createElement(CurrentStaff.Provider,{value:id(5)},React.createElement(Page,props)));
  for(let n=0;n<40&&!host.querySelector("tbody tr");n++)await wait(100);await wait(400);
  const said=host.textContent.split("Short deliveries")[0]+" ROW "+(host.querySelector("tbody tr")?.textContent??"");r.unmount();host.remove();globalThis.fetch=dom.window.fetch=before;return said;};
 const live=["components/stock-office/StockLivePages.tsx","StockLivePage",{page:"adjustments"}],rule=value=>[{key:"adjustment_needs_second_person",value}];
 const own=await draw(...live,rule(0));assert.match(own,/ROW .*A-1.*Approve/);assert.match(own,/until it is approved/);
 for(const s of [rule(1),null]){const two=await draw(...live,s);assert.match(two,/A-1/);assert.doesNotMatch(two,/ROW .*Approve/);assert.match(two,/another person approves/);}
 const intake=["components/stock-office/StockDrawnPages.tsx","StockDrawnPage",{page:"receiving-queue"}];
 assert.match(await draw(...intake,[{key:"receipt_quarantine_on_receipt",value:0}]),/go straight into stock/);
 assert.match(await draw(...intake,[{key:"receipt_quarantine_on_receipt",value:1}]),/stay in quarantine/);
});
test("a stock paper and list give the day of the hospital's clock, not of world time",async()=>{
 const {stockDay}=await import("./stock-words.ts");const at=v=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Douala"}).format(new Date(v));
 assert.equal(stockDay("2026-12-25T23:26:39Z","en",at),"26 Dec 2026");assert.equal(stockDay("2026-12-25 23:26:39+00","fr",at),"26 déc. 2026");
 assert.equal(stockDay("2026-12-25","en",at),"25 Dec 2026","a plain day is never moved");assert.equal(stockDay("","en",at),"—");
 for(const f of ["StockDetailPages.tsx","StockDrawnPages.tsx"])assert.match(readFileSync(path.join(web,"components/stock-office",f),"utf8"),/dayOf = \(v: unknown, lang: Lang\) => stockDay\(v, lang, facilityDayOf\)/);
 // The moment of printing is the engine's, in hospital time: no stock paper writes its own.
 assert.doesNotMatch(readFileSync(path.join(web,"components/stock-office/StockDetailPages.tsx"),"utf8"),/printedAt/);
});
/** Draws a stock component for one person: held = the rights the service names, post = how it answers a command. */
async function forPerson(held,post,run){
 const before=globalThis.fetch,posts=[];
 // The answers about rights are kept for a minute: each person starts with the pages loaded afresh.
 cache.clear();dom.window.sessionStorage.clear();
 globalThis.fetch=dom.window.fetch=async(u,o)=>{const url=String(u);if(url.includes("/capabilities"))return answer({granted:held});
  if(o?.method!=="POST")return before(u,o);const body=JSON.parse(o.body);posts.push({url,body});return post(url,body,posts.length);};
 try{await run(posts);}finally{globalThis.fetch=dom.window.fetch=before;}
}
const refused=(status,code)=>({ok:false,status,headers:new Headers({"content-type":"application/json"}),json:async()=>({error:code}),text:async()=>JSON.stringify({error:code})});
const typeIn=(e,v)=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,v);e.dispatchEvent(new dom.window.Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));};
const buttonIn=(host,word)=>[...host.querySelectorAll("button")].find(b=>b.textContent.trim()===word);
for(const [lang,open,save,said] of [["en","Return to supplier","Return",/batch is held\. It is then approved under Disposal/],["fr","Retour au fournisseur","Retourner",/lot est bloqué\. Elle est ensuite approuvée dans Élimination/]])
test("who may not record a return to the supplier asks for it, filled in from the batch ("+lang+")",async()=>{
 rows["office/suppliers"]=[{supplierId:id(4),title:"Depot SYNTHETIC"}];
 const forms=path.join(web,"components/stock-office/StockDrawnForms.tsx");await ready(forms);
 for(const [held,url] of [[["m22:count","m22:receive"],"stores/office/disposals"],[["m22:count","m22:receive","m22:adjust"],"stores/office/forms"]])
  await forPerson(held,()=>answer({batchHeld:true,removalRequested:true,purchaseReturnRecorded:true}),async posts=>{
   const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
   r.render(React.createElement(load(forms).StockFormBar,{page:"batches-and-expiry",lang,row:{itemId:id(6),bin:"A1",lot:"L-9",title:"Gauze"}}));await wait(200);
   buttonIn(host,open).click();await wait(500);
   const [batch,supplier]=host.querySelectorAll("#box select");assert.equal(batch.value,id(6)+"|A1|L-9","the chosen batch is not filled in");
   typeIn(supplier,id(4));typeIn(host.querySelector("#box input"),"2");typeIn(host.querySelector("#box textarea"),"Torn\nboxes");await wait(50);
   host.querySelector("button[type=submit]").click();await wait(400);
   assert.equal(posts.length,1);assert.ok(posts[0].url.endsWith(url),posts[0].url);
   if(url.endsWith("disposals")){const {commandId,...b}=posts[0].body;assert.ok(commandId);
    assert.deepEqual(b,{itemId:id(6),lot:"L-9",bin:"A1",quantity:2,method:"RETURN_TO_SUPPLIER",reason:"Depot SYNTHETIC: Torn boxes"});assert.match(host.textContent,said);}
   else assert.equal(posts[0].body.kind,"SUPPLIER_RETURN","who may record the return still does");
   r.unmount();host.remove();
  });
});
const DONE={en:["Detail","Certificate reference","Complete and remove from stock",/Completed: the quantity has left the stock, once/,"Free the rest of the batch",/can be used again/,/did not hold the batch/,/You held this batch/],
 fr:["Détail","Référence du certificat","Terminer et sortir du stock",/Terminé : la quantité est sortie du stock, une seule fois/,"Libérer le reste du lot",/de nouveau utilisable/,/n’a pas bloqué le lot/,/Vous avez bloqué ce lot/]};
for(const lang of ["en","fr"])test("after a lost answer the page says that the goods have left, and the rest of the batch can be freed ("+lang+")",async()=>{
 const kept=rows["office/disposals"];
 const one=status=>[{...kept[0],method:"RETURN_TO_SUPPLIER",status}];
 rows["office/recalls"]=[{recallId:id(8),lot:"L-9",kind:"QUARANTINE",status:"OPEN",heldQuantity:4,reason:"Return to supplier: torn",startedBy:id(3)}];
 const [detail,,complete,left,free,usable,others,own]=DONE[lang];
 const speak=l=>load(path.join(web,"lib/app-shell/lang-sync.ts")).setShellLang(l);
 const start=async()=>{speak(lang);const p=await shown("disposal");buttonIn(p.host,detail).click();await wait(200);
  const l=[...p.host.querySelectorAll("label")].find(x=>x.textContent.startsWith(DONE[lang][1]));typeIn(l.querySelector("input"),"DN-1");await wait(50);buttonIn(p.host,complete).click();await wait(500);return p;};
 // The answer of the service is lost although the goods have left.
 rows["office/disposals"]=one("APPROVED");
 await forPerson(["m22:adjust","m22:count"],url=>{if(url.endsWith("/complete")){rows["office/disposals"]=one("COMPLETED");return refused(503,"operations_unavailable");}return answer({});},async posts=>{
  const p=await start();assert.match(p.host.textContent,left);assert.ok(!buttonIn(p.host,complete),"the step is offered again");
  const asked=posts.length;buttonIn(p.host,free).click();await wait(200);assert.equal(posts.length,asked,"freed before the person confirmed");
  const sure=[...dom.window.document.querySelectorAll("button")].filter(b=>!p.host.contains(b)&&b.textContent.trim()===free).at(-1);assert.ok(sure,"the page asks first");sure.click();await wait(300);
  assert.ok(posts.at(-1).url.endsWith("recalls/"+id(8)+"/close"));assert.match(p.host.textContent,usable);p.close();});
 // Pressed again after the lost answer: the service refuses the second time, the record says it is done.
 rows["office/disposals"]=one("APPROVED");
 await forPerson(["m22:count"],()=>{rows["office/disposals"]=one("COMPLETED");return refused(409,"disposal_not_approved");},async()=>{
  const p=await start();assert.match(p.host.textContent,left);assert.ok(!buttonIn(p.host,free),"offered to a person who may not");assert.match(p.host.textContent,others);p.close();});
 // The person who held the batch does not free it themselves.
 rows["office/disposals"]=one("COMPLETED");
 await forPerson(["m22:adjust"],()=>answer({}),async()=>{speak(lang);
  const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
  r.render(React.createElement(load(path.join(web,"components/app-shell/CurrentStaff.tsx")).CurrentStaff.Provider,{value:id(3)},React.createElement(load(pages).StockDrawnPage,{page:"disposal"})));
  for(let n=0;n<80&&!host.querySelector("tbody tr");n++)await wait(100);await wait(300);buttonIn(host,detail).click();await wait(300);
  assert.match(host.textContent,own);assert.ok(!buttonIn(host,free));r.unmount();host.remove();});
 // Nothing was done: nothing is claimed.
 rows["office/disposals"]=one("APPROVED");
 await forPerson(["m22:adjust"],()=>refused(503,"operations_unavailable"),async()=>{const p=await start();assert.doesNotMatch(p.host.textContent,left);assert.ok(buttonIn(p.host,complete));
  assert.match(p.host.textContent,lang==="fr"?/Appuyez à nouveau/:/Press again/);p.close();});
 rows["office/disposals"]=kept;delete rows["office/recalls"];speak("en");
});
test("a refusal of the service is said in words, in English and French, never as its code",async()=>{
 const file=path.join(web,"lib/stock-requests/labels.ts");await ready(file);const {officeRefusal}=load(file);
 assert.ok(readFileSync(path.join(web,"components/stock-office/StockDrawnForms.tsx"),"utf8").includes('officeRefusal(fr?"fr":"en",c)'));
 for(const c of ["adjustment_would_breach_quarantine","adjustment_would_breach_reservations","stock_changed_since_count","stock_changed_since_adjustment_request","count_already_reviewed","maker_checker_denied"])
  for(const l of ["en","fr"])assert.ok(!officeRefusal(l,c).includes(c),l+" "+c+": "+officeRefusal(l,c));
});
test("a stock paper goes to a supplier: nothing about medical information or a missing code; patient papers keep their lines",async()=>{
 const file=path.join(web,"components/print/letterhead-model.ts");await ready(file);const {footNode,letterheadModel}=load(file);
 const m=letterheadModel({},{},"en"),plain=JSON.stringify(footNode(m,"a4","en",{business:true})),patient=JSON.stringify(footNode(m,"a4","en"));
 for(const x of ["protected medical information","Not available yet","Scan to verify"]){assert.ok(!plain.includes(x),x);assert.ok(patient.includes(x),x);}
 assert.match(readFileSync(path.join(web,"components/stock-office/StockDetailPages.tsx"),"utf8"),/<PrintPage [^\n]* business: true,/);
});

test("a new hospital reads what to set up first on an empty list, and no error",async()=>{
 const kept=rows["office/items-overview"];rows["office/items-overview"]=[];
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(pages).StockDrawnPage,{page:"items"}));
 for(let n=0;n<80&&!/No item is registered yet/.test(host.textContent);n++)await wait(100);
 assert.match(host.textContent,/No item is registered yet/);assert.doesNotMatch(host.textContent,/could not be read|not available/i);
 r.unmount();host.remove();rows["office/items-overview"]=kept;
});
