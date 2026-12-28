// Run: node --test --test-force-exit apps/web/components/stock-office/purchase-records.test.mjs
// Draws the profile of a supplier, an order, a delivery and the supplier's statement with rows as the services send them.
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
  // The paper is laid out in a real browser only (one_print_engine.browser.mjs); here its words are read.
  if(name.endsWith("print/PrintPage"))return {PrintPage:({doc})=>React.createElement("p",{"data-paper":""},JSON.stringify(doc))};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  const t=path.resolve(path.dirname(file),name);if(mjs.has(t))return mjs.get(t);
  if(name.startsWith(".")&&!name.endsWith(".json")){const f=found(file,name);if(f)return load(f);}
  return name.startsWith(".")?from(name):app(name);
 };
 new Function("require","module","exports",out)(req,module,module.exports);return module.exports;
}
const id=n=>"0a1b2c3d-0000-4000-8000-00000000000"+n;
const sup={supplierRef:id(1),supplierTitle:"Depot SYNTHETIC"},order={itemId:id(9),purchaseRef:"PO-1",title:"Gloves",...sup,state:"ORDERED",status:"ORDERED",orderedAt:"2026-12-20T08:00:00Z",dueDeliveryOn:"2026-12-22",amountMinor:5000,currency:"XAF",decision:null,firstReceivedAt:"2026-12-23T08:00:00Z"};
const rows={
 "office/suppliers":[{supplierId:id(1),title:"Depot SYNTHETIC",status:"SUPPLIER_QUALIFIED",phone:"600000001",approvalState:"SIGNED",orders:2,openOrders:1,documents:1,expiredDocuments:0,spendMinor:5000,currency:"XAF"}],
 "office/orders":[order,{...order,itemId:id(8),purchaseRef:"PO-OTHER",supplierRef:id(2)}],
 "office/receipts":[{receiptRef:"GRN-1",itemId:id(9),purchaseRef:"PO-1",...sup,receivedAt:"2026-12-23T08:00:00Z",lines:1,accepted:4,refused:1}],
 "office/invoices":[{invoiceRef:"INV-1",itemId:id(9),purchaseRef:"PO-1",...sup,amountMinor:5000,paidMinor:2000,currency:"XAF",recordedAt:"2026-12-24T08:00:00Z",matchState:"MATCHED"}],
 "office/supplier-payments":[{paymentId:id(3),supplierRef:id(1),invoiceRef:"INV-1",paymentRef:"CHQ-7",amountMinor:2000,currency:"XAF",method:"CHEQUE",paidOn:"2026-12-25",receiptRef:"RC-7"}],
 "office/supplier-balance":{balances:[{currency:"XAF",invoicedMinor:5000,creditedMinor:500,paidMinor:2000,owedMinor:2500,statementMinor:null,statementAt:null,differenceMinor:null}],payments:[{paymentRef:"CHQ-7",invoiceRef:"INV-1",amountMinor:2000,currency:"XAF",method:"CHEQUE",paidOn:"2026-12-25",receiptRef:"RC-7"}]},
 "office/supplier-returns-credit":[{returnId:id(4),returnRef:"RET-1",itemId:id(9),purchaseRef:"PO-1",...sup,lineNo:1,quantity:1,reasonCode:"DAMAGED",returnedAt:"2026-12-24T08:00:00Z",creditNoteRef:"CN-1",creditState:"RECEIVED"}],
 "office/contracts":[{contractId:id(5),supplierId:id(1),contractRef:"CT-1",currency:"XAF",ceilingMinor:100000,validFrom:"2026-01-01",validUntil:"2027-12-31",effectiveUntil:"2027-12-31",state:"RUNNING"}],
 "office/supplier-documents":[{documentId:id(6),supplierRef:id(1),kind:"TAX",title:"Tax clearance",documentRef:"TAX-1",validUntil:"2027-06-30",state:"VALID"}],
 "M21/procurement/forms":[{kind:"SUPPLIER_REGISTRATION",state:"SIGNED",recordedAt:"2026-01-01",fields:"{\"contact\":\"Mr Test\",\"address\":\"Akwa\",\"taxNumber\":\"N-1\"}"},{kind:"SUPPLIER_EDIT",state:"SIGNED",recordedAt:"2026-02-01",fields:"{\"address\":\"Bonanjo\"}"},{kind:"SUPPLIER_EDIT",state:"PENDING",recordedAt:"2026-03-01",fields:"{\"address\":\"Not yet\"}"}],
 supplied:{products:[{stockItemId:id(7),description:"Gloves",unit:"box",lastQuantity:5,lastPriceMinor:1000,currency:"XAF",orderedAt:"2026-12-20T08:00:00Z",purchaseRef:"PO-1",itemId:id(9),orders:2}],quotations:[{itemId:id(9),quoteRef:"Q-1",title:"Gloves",amountMinor:5000,currency:"XAF",validUntil:"2027-01-31",expired:false,recordedAt:"2026-12-19",ordered:true}],
  batches:[{lot:"L-1",description:"Gloves",expiryDate:"2028-01-31",accepted:4,receiptRef:"GRN-1",itemId:id(9),receivedAt:"2026-12-23T08:00:00Z"}]},
 ["M21/procurement/"+id(9)]:{status:"ORDERED",lines:[{lineNo:1,description:"Gloves",quantity:5,unitPriceMinor:1000}],orderedMinor:"5000",acceptedMinor:"4000",receipts:[{receipt_ref:"GRN-1",line_no:1,quantity_received:5,quantity_accepted:4,condition_code:"DAMAGED"}],invoice:{invoice_ref:"INV-1",amount_minor:5000,currency:"XAF"},threeWayAgrees:false},
 ["M21/items/"+id(9)]:{status:"ORDERED",fields:{description:"Ward B has none left",currency:"XAF"}},
 "goods-receipt-document/GRN-1":{purchaseRef:"PO-1",supplierRef:id(1),receivedAt:"2026-12-23T08:00:00Z",lines:[{lineNo:1,quantityReceived:5,quantityAccepted:4,condition:"DAMAGED",stockItemId:id(7),lot:"L-1",expiryDate:"2028-01-31"}]},
 "office/linked-records":{links:[],buyingHidden:false},
};
let held=["m21:match","m21:order","m21:create","m21:qualify"];const sent=[],lost=new Set();
const answer=body=>({ok:body!==undefined,status:body===undefined?503:200,headers:new Headers({"content-type":"application/json"}),json:async()=>body??{},text:async()=>JSON.stringify(body??{})});
globalThis.fetch=dom.window.fetch=async(u,o)=>{
 const url=String(u),at=url.split("?")[0],key=Object.keys(rows).find(k=>at.endsWith(k));
 if(o?.method==="POST"){sent.push({url,body:JSON.parse(o.body)});return answer({});}
 if(url.includes("/capabilities"))return answer({granted:held});
 if(key&&lost.has(key))return answer(undefined);
 return answer(key?rows[key]:url.includes("/proxy/M2")?[]:undefined);
};
test.after(()=>{dom.window.close();setTimeout(()=>process.exit(),500).unref();});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const file=path.join(web,"components/stock-office/StockDetailPages.tsx"),pages=path.join(web,"components/stock-office/StockDrawnPages.tsx");await ready(file);await ready(pages);
async function draw(from,name,props,seen){cache.clear();dom.window.sessionStorage.clear();
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);r.render(React.createElement(load(from)[name],props));
 for(let n=0;n<100&&!seen(host);n++)await wait(100);await wait(300);
 return {host,close:()=>{r.unmount();host.remove();}};}
const plain=e=>e.textContent.replace(/[\u00a0\u202f]/g," ");
const press=async(host,words)=>{const b=[...host.querySelectorAll("button")].find(x=>x.textContent.replace(/\d+$/,"")===words);assert.ok(b,words+" is not there: "+[...host.querySelectorAll("button")].map(x=>x.textContent).join(" | "));b.click();await wait(150);};
const links=host=>[...host.querySelectorAll("a")].map(a=>a.getAttribute("href"));
const TABS={"Business information":["N-1","Bonanjo","Approved"],Contacts:["Mr Test","600000001"],"Products supplied":["Gloves","1 000 XAF","PO-1"],Quotations:["Q-1","5 000 XAF","Ordered"],"Supply history":["GRN-1","L-1"],"Expected next":["PO-1","Late"],
 "Purchase orders":["PO-1","CT-1","New requisition"],"Balance and payments":["2 500 XAF","CHQ-7","Cheque","Not entered"],Invoices:["INV-1","3 000 XAF","Part paid","Record payment","A credit note was received"],Receipts:["RC-7"],"Returns and claims":["RET-1","CN-1","Damaged"],Documents:["Tax clearance","Valid","CT-1"]};
test("the supplier's profile shows every part of the record, and each row leads to it",async()=>{
 const {host,close}=await draw(file,"SupplierDetail",{supplierId:id(1)},h=>/Invoices/.test(h.textContent)&&/N-1/.test(h.textContent));
 // The change that waits for its confirmation is said with its new value, above the details that still count.
 assert.match(plain(host.querySelector("[data-change-waiting]")),/waits to be confirmed.*Address: Not yet/);
 const all=new Set();
 for(const [tab,words] of Object.entries(TABS)){await press(host,tab);const box=host.querySelector("[data-supplier-tab]"),said=plain(box);
  for(const x of words)assert.ok(said.includes(x),tab+": "+x+" is not in: "+said.slice(0,400));
  assert.doesNotMatch(said,/Not available yet|PO-OTHER|Not yet|0a1b2c3d|SUPPLIER_|DAMAGED/,tab);links(box).forEach(x=>all.add(x));}
 for(const x of ["purchase-orders/"+id(9),"purchase-orders/"+id(9)+"#invoice","quotations/"+id(9),"suppliers/"+id(1)+"/statement"])assert.ok(all.has("/workforce/procurement/"+x),x);
 for(const x of ["receiving-queue/"+id(9)+"/GRN-1","items/"+id(7),"batch-trace/L-1"])assert.ok(all.has("/workforce/stores/"+x),x);
 close();
});
test("the page of a purchase request says why it was asked",async()=>{
 const {host,close}=await draw(file,"RequisitionDetail",{itemId:id(9),kind:"requisition"},h=>/Reason/.test(h.textContent));
 assert.ok(plain(host).includes("Ward B has none left"));assert.match(plain(host),/Ordered5 000 XAF/);close();
});
test("a payment of an invoice is sent once with its amount, and an amount that cannot be read is refused",async()=>{
 sent.length=0;const {host,close}=await draw(file,"RequisitionDetail",{itemId:id(9),kind:"order"},h=>/Record payment/.test(h.textContent));
 const said=plain(host);for(const x of ["INV-1","3 000 XAF","CHQ-7","RET-1","22 Dec 2026","Change delivery date","A credit note was received: it is not taken off here"])assert.ok(said.includes(x),x+" is not in: "+said.slice(0,1500));
 assert.ok(links(host).includes("/workforce/procurement/suppliers/"+id(1)),"the supplier is not a link");
 await press(host,"Record payment");const doc=dom.window.document,set=async(name,v)=>{const e=doc.querySelector(`#box [name="${name}"]`);assert.ok(e,name);Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,v);e.dispatchEvent(new dom.window.Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));await wait(30);};
 await set("amount","3.000");await set("method","CASH");await set("day","2026-12-26");await set("ref","PAY-1");const save=async()=>{doc.querySelector("#box button[type=submit]").click();await wait(300);};
 await save();assert.equal(sent.length,0,"3.000 is not three francs");
 await set("amount","3 000");await save();assert.equal(sent.length,1);const b=sent[0].body;
 assert.deepEqual([b.invoiceRef,b.paymentRef,b.amountMinor,b.method,b.paidOn],["INV-1","PAY-1",3000,"CASH","2026-12-26"]);assert.ok(b.commandId);close();
});
test("money and its button stay away from a job without the right, and a lost read is said",async()=>{
 held=["m21:read"];lost.add("supplied");
 const {host,close}=await draw(file,"SupplierDetail",{supplierId:id(1)},h=>/N-1/.test(h.textContent));
 assert.doesNotMatch(host.textContent,/Balance and payments|Record payment|New contract/);
 await press(host,"Products supplied");/* the reading is asked once more by itself first */for(let n=0;n<40&&!/could not be read/.test(host.querySelector("[data-supplier-tab]").textContent);n++)await wait(100);assert.match(host.querySelector("[data-supplier-tab]").textContent,/could not be read/);close();
 const list=await draw(pages,"StockDrawnPage",{page:"suppliers"},h=>h.querySelector("tbody tr"));assert.doesNotMatch(list.host.textContent,/Register supplier/);list.close();
 held=["m21:match","m21:order","m21:create","m21:qualify"];lost.clear();
});
test("a refused or cancelled order is not shown as a live one",async()=>{
 const kept=rows["office/orders"];
 for(const [decision,word] of [["ORDER_REJECTION","Refused"],["ORDER_CANCEL","Cancelled"]]){
  rows["office/orders"]=[{...order,decision}];
  let d=await draw(file,"RequisitionDetail",{itemId:id(9),kind:"order"},h=>/INV-1/.test(h.textContent));
  assert.ok(d.host.textContent.includes(word));assert.doesNotMatch(d.host.textContent,/(Set|Change) delivery date/);d.close();
  d=await draw(file,"SupplierDetail",{supplierId:id(1)},h=>/N-1/.test(h.textContent));await press(d.host,"Purchase orders");
  assert.ok(d.host.querySelector("#supplier-orders,[data-supplier-tab]").textContent.includes(word));d.close();
 }
 // On the page of the item: the cancelled order is said, and is neither counted nor taken for the last price.
 const line=(ref,price)=>({purchaseRef:ref,supplierRef:id(1),orderedAt:order.orderedAt,quantity:5,unit:"box",unitPriceMinor:price,currency:"XAF",acceptedQuantity:0});
 rows["office/orders"]=[{...order,itemId:id(8),purchaseRef:"PO-2",decision:"ORDER_CANCEL"},order];
 const card=rows["/stock-card"]={itemId:id(7),balances:[],movements:[],orderPrices:[line("PO-2",9999),line("PO-1",1000)]},item=path.join(web,"components/stock-office/Stock360.tsx");await ready(item);
 let d=await draw(item,"Stock360",{kind:"item",itemId:id(7),money:true},h=>h.querySelector("tbody tr,button"));
 await press(d.host,"Suppliers");await wait(500);assert.match(plain(d.host),/PO-11 000 XAF.*20261$/m);assert.doesNotMatch(plain(d.host),/PO-2|newest 50/);
 card.orderPrices=Array.from({length:50},()=>line("PO-1",1000));d.close();
 d=await draw(item,"Stock360",{kind:"item",itemId:id(7),money:true},h=>h.querySelector("tbody tr,button"));
 await press(d.host,"Suppliers");await wait(500);assert.match(plain(d.host),/newest 50 order lines/);d.close();
 rows["office/orders"]=kept;delete rows["/stock-card"];
});
test("a job without the right is not offered the document or the statement total",async()=>{
 held=["m21:order"];const {host,close}=await draw(file,"SupplierDetail",{supplierId:id(1)},h=>/N-1/.test(h.textContent)&&/Invoices/.test(h.textContent));
 await press(host,"Balance and payments");assert.doesNotMatch(host.textContent,/Enter statement total/);
 await press(host,"Documents");assert.doesNotMatch(host.textContent,/Add or renew document/);close();held=["m21:match","m21:order","m21:create","m21:qualify"];
});
test("the main button of each list stands in the page head, once",async()=>{
 for(const [page,word] of Object.entries({suppliers:"Register supplier","purchase-requisitions":"New requisition","purchase-orders":"New requisition",returns:"Return stock","supplier-returns":"Return to supplier","stores-and-bins":"Add bin",contracts:"New contract","invoice-matching":"Enter supplier invoice"})){
  const {host,close}=await draw(pages,"StockDrawnPage",{page},h=>h.querySelector(".cx-acts button,.cx-acts a"));
  const count=[...host.querySelectorAll("button,a")].filter(b=>b.textContent.trim()===word).length;
  assert.ok(host.querySelector("[data-drawn-head] .cx-acts")?.textContent.includes(word),page+": "+word+" is not in the head");assert.equal(count,1,page+": "+word+" stands "+count+" times");close();}
});
test("a delivery names its goods, and the statement on paper gives the balance of the service",async()=>{
 let d=await draw(file,"GrnDetail",{itemId:id(9),receiptRef:"GRN-1"},h=>h.querySelector("tbody tr"));
 assert.match(d.host.querySelector("tbody tr").textContent,/Gloves/);assert.ok(links(d.host).includes("/workforce/procurement/purchase-orders/"+id(9)));d.close();
 d=await draw(file,"SupplierStatementPrint",{supplierId:id(1)},h=>h.querySelector("[data-paper]"));const said=plain(d.host);
 for(const x of ["SUPPLIER STATEMENT","Depot SYNTHETIC","2 500 XAF","INV-1","CN-1","CHQ-7"])assert.ok(said.includes(x),x+" is not in: "+said);d.close();
 // Goods the supplier replaced may carry a reference as well: that is no credit note.
 const back=rows["office/supplier-returns-credit"];rows["office/supplier-returns-credit"]=[...back,{...back[0],creditNoteRef:"CN-REPLACED",creditState:"REPLACED"}];
 d=await draw(file,"SupplierStatementPrint",{supplierId:id(1)},h=>h.querySelector("[data-paper]"));assert.match(d.host.textContent,/CN-1/);assert.doesNotMatch(d.host.textContent,/CN-REPLACED/);d.close();rows["office/supplier-returns-credit"]=back;
 // A statement with a part missing would be wrong: it is not drawn at all.
 lost.add("office/supplier-balance");d=await draw(file,"SupplierStatementPrint",{supplierId:id(1)},h=>/could not be read/.test(h.textContent));assert.ok(!d.host.querySelector("[data-paper]"));d.close();lost.clear();
});
test("paid, part paid and not paid come from the two figures of the service; a missing figure claims nothing",()=>{
 const w=load(path.join(web,"components/stock-office/purchase-words.ts"));
 assert.deepEqual([[5000,5000],[5000,1],[5000,0],[5000,undefined]].map(([a,p])=>w.paidWord(w.paidState({amountMinor:a,paidMinor:p}),false)),["Paid","Part paid","Not paid","—"]);
 for(const [state,said] of [["RECEIVED",true],["REPLACED",false],["EXPECTED",false]])assert.equal(!!w.creditWords([{creditState:state}],false),said,state);
 assert.match(w.creditWords([{creditState:"RECEIVED"}],true),/^Un avoir a été reçu/);assert.equal(w.creditWords(null,true),undefined);
 // An order that is decided offers no second decision; goods that came cannot be cancelled away.
 assert.deepEqual(w.orderOmit({status:"ORDERED"}),[]);assert.deepEqual(w.orderOmit({status:"ORDERED",decision:"ORDER_APPROVAL"}),["pook","pono"]);
 assert.deepEqual(w.orderOmit({status:"ORDERED",decision:"ORDER_CANCEL"}),["pook","pono","pocancel"]);assert.deepEqual(w.orderOmit({status:"RECEIVED",decision:"ORDER_APPROVAL"}),["pook","pono","pocancel"]);
 assert.equal(w.stillComing({status:"ORDERED",decision:"ORDER_CANCEL"}),false);assert.equal(w.stillComing({status:"ORDERED",decision:"ORDER_APPROVAL"}),true);
});
