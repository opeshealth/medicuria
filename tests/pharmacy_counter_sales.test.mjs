// Counter sale (owner, 2 January 2027): the pharmacy sells a medicine without a prescription, the cashier takes the money, the pharmacy hands it over.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const load=p=>import(new URL("../apps/web/"+p,import.meta.url).href);
const sale=await load("lib/pharmacy/counter-sale.ts"),words=await load("components/counter-sales/counter-sale-words.ts"),bill=await load("lib/billing-and-cashier/counter-sale.ts"),policy=await load("lib/pharmacy/proxy-policy.ts");
const page=read("apps/web/components/counter-sales/CounterSalesPage.tsx"),mark=read("apps/web/components/pharmacy/drawn/CounterSaleMark.tsx"),contract=read("contracts/openapi/medicuria-m13-pharmacy-counter-sales-v1.yaml");
const ID="6f1c2a3b-1d2e-4f50-8a1b-1234567890ab";
const RAW={saleId:ID,reference:"CS-6F1C2A3B",state:"PAID_READY",customerName:null,customerPhone:null,createdAt:"2027-01-02T08:00:00Z",
 lines:[{lineNo:1,productCode:"PARA500",name:"Paracetamol 500 mg",quantity:"10",unit:"tablet",totalMinor:500},{lineNo:2,productCode:"ORS",name:"ORS",quantity:"2",unit:"sachet",totalMinor:300}],
 billing:{reached:true,state:"PAID",invoiceId:ID,invoiceNumber:"41",currency:"XAF",totalMinor:800,refusal:null,refusalProducts:[]},mayHandOver:true,mayCancel:false};

test("a sale is read as the service gives it: who may hand over, cancel or return is its answer, never the state",()=>{
 const x=sale.saleOf(RAW);
 assert.deepEqual([x.customer,x.invoice,x.totalMinor,x.mayHandOver,x.mayCancel,x.mayReturn],["","41",800,true,false,false]);
 assert.equal(sale.saleOf({...RAW,mayHandOver:false}).mayHandOver,false,"paid, and still not for this person");
 assert.match(page,/\{x\.mayHandOver&&<button/);assert.match(page,/\{x\.mayCancel&&/);assert.match(page,/\{x\.mayReturn&&/);
 assert.deepEqual([sale.saleOf({...RAW,mayReturn:true}).mayReturn,x.cancellationAsked,sale.saleOf({...RAW,cancellationAsked:true}).cancellationAsked],[true,false,true]);
 assert.match(page,/cancelWaits=\(x:Sale\)=>x\.cancellationAsked\|\|/);
 for(const k of ["mayHandOver","mayCancel","mayReturn","cancellationAsked","returnedQuantity","reached","refusalProducts","invoiceNumber","lineNo"])assert.ok(contract.includes(k+":"),k);
});
test("a sale carries whole quantities only, and no empty name or phone",()=>{
 const medicine={key:"PARA500|",code:"PARA500",name:"Paracetamol",unit:"",available:8,most:10};
 for(const bad of ["","0","1.5","1,5","-1","a"])assert.equal(sale.quantityOf(bad),"",bad);
 assert.equal(sale.lineProblem({medicine,quantity:"9"}),"stock");assert.equal(sale.lineProblem({medicine,quantity:"11"}),"most");assert.equal(sale.lineProblem({medicine,quantity:"8"}),"");
 assert.deepEqual(sale.saleBody("  ","",[{medicine,quantity:"02"}]),{lines:[{productCode:"PARA500",quantity:"2"}]});
});
test("a return sends the lines that come back, never more than was sold",()=>{
 const x=sale.saleOf(RAW);
 assert.deepEqual(sale.returnLines(x,{1:"3",2:""}),[{lineNo:1,quantity:"3"}]);
 for(const bad of [{},{1:"0"},{1:"11"},{1:"1.5"},{1:"2",2:"3"}])assert.equal(sale.returnLines(x,bad),null,JSON.stringify(bad));
 // 8 of 10 came back before: 2 are still with the customer.
 const part=sale.saleOf({...RAW,lines:RAW.lines.map(l=>l.lineNo===1?{...l,returnedQuantity:"8"}:l)});
 assert.equal(sale.stillOut(part.lines[0]),2);assert.equal(sale.returnLines(part,{1:"3"}),null);assert.deepEqual(sale.returnLines(part,{1:"2"}),[{lineNo:1,quantity:"2"}]);
});
test("when billing does not answer, the page says so for open sales and offers to try again",()=>{
 const silent=state=>sale.billingSilent([sale.saleOf({...RAW,state,billing:{reached:false}})]);
 assert.ok(silent("WAITING_PAYMENT")&&silent("PAID_READY"));assert.ok(!silent("HANDED_OVER")&&!silent("CANCELLED"));
 assert.match(page,/billingSilent\(sales\)[^\n]*w\.retry/);
});
test("every refusal of the contract has its sentence in English and French",()=>{
 const codes=new Set([...contract.matchAll(/description: '([^']+)'/g)].flatMap(m=>m[1].match(/\bcounter_sales?_[a-z_]+|job_not_picked|medicine_not_on_list|medicines_list_unavailable/g)??[]));
 assert.ok(codes.size>15);
 for(const c of [...codes,"job_not_picked"]){assert.ok(words.knownSaleError(c),c);assert.notEqual(words.saleError(c,"en"),words.saleError(c,"fr"),c);}
 assert.match(words.saleError("counter_sale_price_missing","en","Paracetamol"),/Paracetamol/);
 assert.deepEqual(Object.keys(words.WORDS.en).sort(),Object.keys(words.WORDS.fr).sort());
 assert.match(words.saleError("counter_sale_return_too_late","en","","7"),/7 days/);assert.match(words.saleError("counter_sale_return_too_much","en","ORS","2"),/ORS.*2 may/);
 assert.match(words.WORDS.en.stockGone("ORS"),/cashier, who pays back/);
});
test("the proxy lets exactly the counter-sale routes through",()=>{
 const src=read("apps/web/lib/pharmacy/proxy-policy.ts");
 assert.match(src,/hand-over\|cancel\|return\)/);assert.match(src,/counter-sales/);
 assert.ok(policy.policy("POST","counter-sales/search"));assert.ok(!policy.policy("GET","counter-sales/search"));
 const codes=q=>policy.scopedQuery("GET",new URLSearchParams({codes:q}),"counter-sales/medicines");
 assert.ok(codes("PARA500,ORS"));
 assert.ok(policy.policy("POST","counter-sales/"+ID+"/return"));
});
test("no name or phone of a customer stands in an address",()=>{
 assert.equal(sale.salesAddress({state:"PAID_READY",day:"2027-01-02",page:2}),"counter-sales?state=PAID_READY&day=2027-01-02&page=2");
 assert.deepEqual(sale.salesSearch({q:" Éva para ",state:"",day:"",page:2}),{q:"Éva para",page:2});
 assert.match(page,/"POST","counter-sales\/search",\{body:salesSearch\(/);assert.doesNotMatch(page,/salesAddress\(\{[^}]*q/);
});
test("a bill of a counter sale never stands for a patient",()=>{
 const r={accountKind:"COUNTER_SALE",patientRef:ID,customerName:null};
 assert.equal(bill.isCounterSale(r),true);assert.equal(bill.patientRefOf(r),"");assert.equal(bill.patientRefOf({patientRef:ID}),ID);
 assert.equal(bill.saleCustomer(r,"fr"),"Vente au comptoir");assert.equal(bill.saleCustomer({...r,customerName:"Eva"},"en"),"Eva");assert.equal(bill.saleCustomer({patientRef:ID},"en"),"");
 const check=read("apps/web/components/billing-and-cashier/cx/CheckDocument.tsx"),panel=read("apps/web/components/billing-and-cashier/VerifyPanel.tsx");
 assert.match(check,/usePatientNames\(\[ref\]\)/);assert.match(check,/ref=patientRefOf\(hit\)/);assert.match(check,/saleCustomer\(hit,lang\)/);
 assert.match(panel,/accountKind: raw\.accountKind/);assert.match(panel,/customerName: raw\.customerName/);
 for(const f of ["cx/Accounts","cx/Approvals","cx/Reports"]){
  const t=read("apps/web/components/billing-and-cashier/"+f+".tsx");
  assert.doesNotMatch(t,/usePatientNames\([^\n]*\.map\(\w+=>str\(\w+\.patientRef\)\)/,f+" looks a patient up without asking whether the bill has one");
 }
});
test("a medicine is marked where it is managed, by the jobs the service allows, and a controlled one never",()=>{
 assert.match(mark,/mayMark===true/);assert.match(mark,/m\.controlled===true\)return/);assert.match(mark,/\{approve,note:reason\|\|null\}/);assert.match(mark,/"WAITING"/);
 assert.match(read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx"),/mark=\{mayMark\?mark:undefined\}/);
});
