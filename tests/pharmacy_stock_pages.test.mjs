// Pharmacy drawing (5-pharmacy.html, 13 December 2026): the stock pages (expiry list, one batch, out of stock, stock count, interaction list)
// open inside existing pharmacy screens with a query, read real data only, and keep a drawn place that says "Not available yet" where no service gives it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
const require=createRequire(import.meta.url),appRequire=createRequire(new URL("../apps/web/package.json",import.meta.url));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=require("typescript");
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),cache=new Map();
let address=null;
function load(relative){
 const file=path.join(repository,relative);if(cache.has(file))return cache.get(file).exports;const module={exports:{}};cache.set(file,module);
 const compiled=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);const localRequire=name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...props})=>React.createElement("a",props,children)};
  if(name==="next/navigation")return {__esModule:true,useSearchParams:()=>address};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})};
  if(name.startsWith(".")&&!path.extname(name)){const target=path.resolve(path.dirname(file),name);const found=[".ts",".tsx","/index.ts","/index.tsx"].map(x=>target+x).find(x=>existsSync(x))??target+".tsx";return load(path.relative(repository,found));}
  return from(name);};
 new Function("require","module","exports",compiled)(localRequire,module,module.exports);return module.exports;
}
const {PharmacyWorkbench}=load("apps/web/components/pharmacy/PharmacyWorkbench.tsx");
const links=load("apps/web/components/pharmacy/detail-links.ts");
const ORDER="11111111-1111-4111-8111-111111111111";
const render=(screen,query)=>{address=query?new URLSearchParams(query):null;try{return renderToStaticMarkup(React.createElement(PharmacyWorkbench,{screen}));}finally{address=null;}};
const read=p=>readFileSync(path.join(repository,p),"utf8");
const pages=load("apps/web/components/pharmacy/PharmacyStockPages.tsx");
const BATCH="22222222-2222-4222-8222-222222222222";

test("stock page addresses: views and batches only under medication stock, the interaction list under the release review",()=>{
 assert.equal(links.stockViewHref("expiry"),screenPath("M13-S06")+"?view=expiry");
 assert.equal(links.stockViewHref("out"),screenPath("M13-S06")+"?view=out");
 assert.equal(links.stockViewHref("count"),screenPath("M13-S06")+"?view=count");
 assert.equal(links.batchHref(BATCH.toUpperCase()),screenPath("M13-S06")+"?batch="+BATCH);
 for(const bad of ["b1","",null,"../x"])assert.equal(links.batchHref(bad),undefined,String(bad));
 assert.equal(links.interactionListHref(),screenPath("M13-S03")+"?view=interactions");
 assert.equal(links.validStockView("expiry"),true);assert.equal(links.validStockView("interactions"),false);assert.equal(links.validStockView("x"),false);
});

test("each page opens in place of its screen; an unknown view keeps the screen",()=>{
 // Updated 2026-12-13 (5-pharmacy.html): the expiry page is titled "Expiry"; Out of stock is a tab of the Stock & Expiry page.
 const cases=[["M13-S06","view=expiry","expiry","Expiry"],["M13-S06","view=out","out-of-stock","Stock &amp; Expiry"],["M13-S06","view=count","stock-count","Stock count"],
  ["M13-S06","batch="+BATCH,"batch","Batch detail"],["M13-S03","view=interactions","interactions","Interaction list"]];
 for(const [screen,q,page,title] of cases){const html=render(screen,q);
  assert.match(html,new RegExp('data-pharmacy-page="'+page+'"'),q);assert.ok(html.includes("<h1>"+title+"</h1>"),title);assert.equal((html.match(/<h1/g)||[]).length,1,"one title on "+q);}
 for(const [screen,q] of [["M13-S06","view=interactions"],["M13-S06","view=nope"],["M13-S06","batch=b1"],["M13-S03","view=expiry"],["M13-S01","view=expiry"]])
  assert.doesNotMatch(render(screen,q),/data-pharmacy-page/,screen+" "+q);
});

test("expiry list: the drawing's windows and their tabs; stock count: the drawn list with no source says Not available yet",()=>{
 const html=render("M13-S06","view=expiry");
 for(const tab of ["Expired","30 days","60 days","90 days","All"])assert.ok(html.includes(">"+tab+"</button>"),tab+" (no count until the stock is read)");
 assert.match(html,/role="tab" aria-selected="true" class="b p">90 days/);
 const count=render("M13-S06","view=count");
 for(const h of ["Count","Scope","Started","Counted by","Batches","Differences","State","Start a count","Counting is blind"])assert.ok(count.includes(h),h);
 assert.ok(count.includes("Start a count"),"start a count is shown");
  assert.doesNotMatch(count,/class="b p" disabled="" title="Not available yet"/,"start a count is on: the count service is built");
 // (the count list no longer says Not available yet: counts are read from the pharmacy service)
 // The drawn count list: its search and its state chips, on with the count service.
 for(const chip of ["All","Counting","Needs reasons","Waiting approval","Approved","Rejected"])assert.match(count,new RegExp(">"+chip+"</button>"),chip);
 const out=render("M13-S06","view=out");
 assert.ok(out.indexOf(">Expiry list<")<out.indexOf(">Needs attention<")&&out.indexOf(">Needs attention<")<out.indexOf(">Out of stock"),"drawn order: the two lists, then the tabs");
 const ix=render("M13-S03","view=interactions");
 assert.ok(ix.includes('href="'+screenPath("M08-S04")+'"')&&ix.includes("Back to Drug Interactions"),"the interaction list goes back to Drug Interactions");
 const fr=load("apps/web/components/pharmacy/PharmacyStockPages.tsx").PHARMACY_STOCK_TEXT;
 assert.deepEqual(Object.keys(fr.en).sort(),Object.keys(fr.fr).sort(),"every English text has a French one");
});

test("expiry windows, batch totals and days left are computed from the real stock rows",()=>{
 assert.equal(pages.daysUntil("2026-12-20","2026-12-13"),7);assert.equal(pages.daysUntil("2026-12-01","2026-12-13"),-12);assert.equal(pages.daysUntil("","2026-12-13"),null);
 assert.equal(pages.inWindow("expired",-1),true);assert.equal(pages.inWindow("d30",30),true);assert.equal(pages.inWindow("d30",31),false);
 assert.equal(pages.inWindow("d90",-1),false);assert.equal(pages.inWindow("all",null),true);assert.equal(pages.inWindow("d60",null),false);
 const t=pages.batchTotals([{batchId:BATCH,productCode:"AMOX",batchNo:"B1",expiryDate:"2027-01-01",unit:"tablet",status:"ACTIVE",locationCode:"MAIN",onHand:"10.5",available:"8"},
  {batchId:BATCH.toUpperCase(),productCode:"AMOX",batchNo:"B1",expiryDate:"2027-01-01",unit:"tablet",status:"ACTIVE",locationCode:"WARD",onHand:"4.5",available:"4"}]);
 assert.equal(t.length,1);assert.equal(t[0].onHand,"15");assert.equal(t[0].available,"12");assert.deepEqual(t[0].locations,["MAIN","WARD"]);
});

test("out of stock: nothing usable, with the reason and the prescriptions waiting on it; never-received medicines only when awaited",()=>{
 const today="2026-12-13";
 const stock=[{batchId:"a",productCode:"AMOX",status:"ACTIVE",expiryDate:"2027-01-01",onHand:"5",available:"5"},
  {batchId:"b",productCode:"PARA",status:"ACTIVE",expiryDate:"2026-11-01",onHand:"3",available:"3"},
  {batchId:"c",productCode:"METRO",status:"RECALLED",expiryDate:"2027-05-01",onHand:"9",available:"0"},
  {batchId:"d",productCode:"IBU",status:"ACTIVE",expiryDate:"2027-05-01",onHand:"0",available:"0"}];
 const queue=[{orderRef:"o1",productCode:"para",quantity:"2",unit:"tablet",latestDispenseStatus:null},{orderRef:"o2",productCode:"PARA",latestDispenseStatus:"HANDED_OVER"},
  {orderRef:"o3",productCode:"QUIN",quantity:"1",unit:"vial"}];
 const out=pages.outOfStock(stock,queue,today);
 const by=Object.fromEntries(out.map(r=>[r.code.toUpperCase(),r]));
 assert.equal(by.AMOX,undefined,"in stock");
 assert.equal(by.PARA.why,"expired");assert.deepEqual(by.PARA.waiting.map(r=>r.orderRef),["o1"],"a handed-over order is not waiting");
 assert.equal(by.METRO.why,"recalled");assert.equal(by.IBU.why,"none");assert.equal(by.QUIN.why,"never");
 assert.equal(out.length,4);
});

test("a medicine never received is out of stock when it has a reorder level, once, and never one that has a batch",()=>{
 const list=load("apps/web/lib/pharmacy/medicine-list.ts"),entries=["Quin","Zinc","Amox","Free"].map((name,i)=>({id:"id-"+i,code:name.toUpperCase(),name}));
 const references=["QUIN","ZINC","AMOX"].map(productCode=>({productCode,reorderLevel:"5"})),stock=[{batchId:"a",productCode:"AMOX",unit:"tablet",status:"ACTIVE",expiryDate:"2027-01-01",onHand:"9",available:"9"}];
 const never=list.neverReceived(entries,stock,references,"2026-12-13");
 assert.deepEqual(never.map(m=>m.code),["QUIN","ZINC"],"in stock, or without a level: not listed");
 const out=pages.outOfStock(stock,[{orderRef:"o3",productCode:"id-0",quantity:"1"}],"2026-12-13",never);
 assert.deepEqual(out.map(r=>[r.code,r.why,r.waiting.length]),[["id-0","never",1],["ZINC","never",0]]);
});
test("reserved stock is said on the stock list and on the expiry list, in both languages, and only when there is some",()=>{
 const [b]=pages.batchTotals([{batchId:BATCH,unit:"tablet",onHand:"30",reserved:"6",available:"24"},{batchId:BATCH,unit:"tablet",onHand:"10",reserved:"2",available:"8"}]);
 assert.equal(b.reserved,"8");
 assert.match(pages.reservedWords(b,"","en"),/^Total: 40 · Reserved: 8 · Free: 32$/);assert.match(pages.reservedWords(b,"","fr"),/^Total : 40 · Réservé : 8 · Libre : 32$/);
 assert.equal(pages.reservedWords({onHand:"40",available:"40",reserved:"0.0000"},"","en"),"");
 assert.equal((read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx").match(/reservedWords\(b,"",lang\)/g)??[]).length,2);
});
test("only a job that may approve is offered the decision on a count",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),calls=page.match(/<PharmacyWorkbench screen=\{screenId[^>]*>/g);
 assert.equal(calls.length,2);for(const c of calls)assert.ok(c.includes("approves={shellState.pharmacyAccounts===true}"),c);
 assert.ok(read("apps/web/components/pharmacy/PharmacyWorkbench.tsx").includes("<StockCountPage records={records} approve={approves} "));
});

test("the stock pages show none of the drawing's sample pairs, prices, suppliers or counts, and are linked from the pharmacy screens",()=>{
 const src=read("apps/web/components/pharmacy/PharmacyStockPages.tsx");
 for(const sample of ["Morphine","Diazepam","Amlodipine","Atorvastatin","Metronidazole","SAMPLE-REF","Drowsiness","drowsiness","muscle pain","FCFA","Central stores","Pharma supplier","CNT-0","B. Fotso","COUNT_VARIANCE"])
  assert.ok(!src.includes(sample),sample);
 const wb=read("apps/web/components/pharmacy/PharmacyWorkbench.tsx");
 for(const l of ['stockViewHref("expiry")','stockViewHref("out")','stockViewHref("count")',"batchHref(id)","interactionListHref()"])assert.ok(wb.includes(l),l);
 assert.ok(read("apps/web/components/pharmacy/PharmacyDetailPages.tsx").includes("interactionListHref()"),"drug page opens the interaction list");
 const home=read("apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.ok(home.includes("batchHref(r.batchId)")&&home.includes('stockViewHref("out")'),"home stock alerts open the batch and out-of-stock pages");
 const stock=render("M13-S06",null);
 for(const href of [links.stockViewHref("expiry"),links.stockViewHref("out"),links.stockViewHref("count")])assert.ok(stock.includes('href="'+href+'"'),href);
 assert.ok(render("M13-S03",null).includes('href="'+links.interactionListHref()+'"'),"release review links the interaction list");
});

test("a started count opens at once, and places are written in words",()=>{
 const src=read("apps/web/components/pharmacy/PharmacyStockPages.tsx");
 assert.match(src,/const made=await post\("counts",[\s\S]{0,400}setOpenId\(/,"no second press to open the count just started");
 assert.match(src,/label=\{y\.approveWord\} onClick=\{\(\)=>void decide\(true\)\}/,"a count is approved with one press on the form");
 assert.ok(!src.includes(">{s(b.locationCode)}</option>")&&!src.includes('[s(b.locationCode)||"—"'),"no stored place code on the batch page");
});

test("Request from stores asks the medicine store for that medicine, never the general stock office",()=>{
 for(const f of ["PharmacyStockPages.tsx","PharmacyDetailPages.tsx"]){
  const src=read("apps/web/components/pharmacy/"+f);
  assert.ok(!src.includes('href="/workforce/stock-requests"'),f+" sends nobody to an office that holds no medicines");
  assert.match(src,/kind:"request",code:/,f);
 }
 assert.match(read("apps/web/components/pharmacy/drawn/RxDrawers.tsx"),/<StoresRequestForm code=\{ask\.code\} med=\{med\}/);
});

test("releasing one's own quarantine is refused in words, not with a code",()=>{
 const src=read("apps/web/components/pharmacy/PharmacyStockPages.tsx");
 assert.equal((src.match(/otherPerson:"/g)??[]).length,2);assert.equal((src.match(/"approver_must_be_independent"\?y\.otherPerson/g)??[]).length,2);
});

test("asking the stores for a medicine first reads the person's own units, so the HR department makes the pharmacist a member",async()=>{
 const api=load("apps/web/lib/stock-requests/api.ts"),before=globalThis.fetch,calls=[];let units=200;
 globalThis.fetch=async(url,init)=>{const u=String(url);calls.push((init?.method??"GET")+" "+u.replace(/^.*M22\/stores\//,""));
  const own=u.endsWith("request-units");return new Response(JSON.stringify(own?(units===200?[{unitCode:"PHARMACY"}]:{code:"operations_unavailable"}):init?.method==="POST"?{requestNo:"SR-001"}:[]),{status:own?units:200,headers:{"content-type":"application/json"}});};
 try{
  const ask=()=>api.createMedicineRequest({unitCode:api.PHARMACY_UNIT,medicineCode:null,medicineName:"Doliprane",quantity:5,unit:null,commandId:api.newCommandId()});
  assert.equal((await ask()).requestNo,"SR-001");assert.deepEqual(calls,["GET request-units","POST medicine-requests"]);
  calls.length=0;units=503;assert.equal((await ask()).requestNo,"SR-001","the units read stops nothing: the server decides");
  calls.length=0;await api.listMedicineRequests("queue");assert.equal(calls.some(c=>c.endsWith("request-units")),false,"the stock office reads every request without it");
 }finally{globalThis.fetch=before;}
});

test("the units that may ask for medicines are the hospital's, and another department asks on its Stock requests page",()=>{
 const {medicineUnits}=load("apps/web/lib/stock-requests/api.ts"),u=(unitCode,mayRequestMedicines)=>({unitCode,en:unitCode,fr:unitCode,roles:["REQUESTER"],mayRequestMedicines});
 assert.deepEqual(medicineUnits([u("PHARMACY",true),u("NURSING_WARD",false)]).map(x=>x.unitCode),["PHARMACY"]);
 assert.deepEqual(medicineUnits([u("PHARMACY",false),u("NURSING_WARD",true)]).map(x=>x.unitCode),["NURSING_WARD"]);
 assert.deepEqual(medicineUnits([u("PHARMACY"),u("NURSING_WARD")]).map(x=>x.unitCode),["PHARMACY"],"an older service: the pharmacy only");
 for(const f of ["stores/PharmacyMedicineRequests.tsx","pharmacy/drawn/PharmacyDrawnPages.tsx"])assert.doesNotMatch(read("apps/web/components/"+f),/unitCode:PHARMACY_UNIT/,f);
 assert.match(read("apps/web/components/stock-requests/StockRequestList.tsx"),/forMedicines\.length>0&&!refused&&stockOn&&<DepartmentMedicineRequests/);
});
