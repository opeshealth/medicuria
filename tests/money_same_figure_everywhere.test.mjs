/** The same money figure on every page that shows it (27 December 2026): what was received, what is owed, who pays and the name of the currency were
 *  worked out differently by the director, the cashier, finance, the laboratory and imaging. Synthetic data only. */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),app=createRequire(path.join(root,"apps/web/package.json"));
const React=app("react"),{renderToStaticMarkup}=app("react-dom/server"),ts=app("typescript");
const read=f=>readFileSync(path.join(root,"apps/web",f),"utf8").replaceAll("\r\n","\n"),plain=s=>s.replace(/[\u00a0\u202f]/g," ");
const js=src=>ts.transpileModule(src,{compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const cache=new Map();
function load(relative){
 const file=path.join(root,"apps/web",relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);const from=createRequire(file);
 new Function("require","module","exports",js(readFileSync(file,"utf8")))(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name.endsWith("/facility-profile"))return {facilityInstant:()=>null};
  if(name.startsWith(".")&&!path.extname(name)){const at=path.resolve(path.dirname(file),name);return load(path.relative(path.join(root,"apps/web"),[".ts",".tsx"].map(x=>at+x).find(existsSync)));}
  return from(name);
 },module,module.exports);return module.exports;
}
/** A piece of a page that is not exported, run as it stands with the names it needs. */
const piece=(src,start,end,give,out)=>{const a=src.indexOf(start),b=src.indexOf(end,a);assert.ok(a>=0&&b>a,start);return new Function(...Object.keys(give),js(src.slice(a,b))+";return {"+out+"};")(...Object.values(give));};
const {everyRow}=load("lib/billing-and-cashier/every-row.ts"),{debtOf}=load("lib/billing-and-cashier/debt.ts"),{refundTotalsOf}=load("lib/billing-and-cashier/given-back.ts"),{shareByCategory}=load("lib/billing-and-cashier/categories.ts");
const facts=load("lib/payment-state.ts"),words=load("lib/currency-words.ts");
const accounts=n=>Array.from({length:n},(_,i)=>({accountId:"a"+i,currency:"XAF",outstandingDebtMinor:10}));
const paged=(all,fail)=>async({offset,limit})=>offset===fail?{ok:false,status:503}:{ok:true,data:{total:all.length,currency:"XAF",items:all.slice(offset,offset+limit)}};

test("a list that is added up is read to its end; a cut or broken reading says so",async()=>{
 const all=(await everyRow(paged(accounts(450)),"accountId")).data;assert.deepEqual([all.items.length,all.total,all.complete],[450,450,true]);
 const cut=(await everyRow(paged(accounts(450)),"accountId",400)).data;assert.deepEqual([cut.items.length,cut.total,cut.complete],[400,450,false]);
 const broken=(await everyRow(paged(accounts(450),200),"accountId")).data;assert.deepEqual([broken.items.length,broken.complete],[200,false]);
 assert.equal((await everyRow(paged(accounts(5),0),"accountId")).ok,false,"a refused first part is a refusal, not an empty list");
 const moved=async({offset})=>({ok:true,data:{total:201,items:offset?[{accountId:"a199"},{accountId:"a200"}]:accounts(200)}});
 assert.equal((await everyRow(moved,"accountId")).data.items.length,201,"a row that moved to the next part counts once");
});
test("owed is the whole debt of the accounts that owe, in the reports and on both homes",()=>{
 const d=debtOf({total:2,complete:true,items:[{currency:"XAF",unbilledWipMinor:1,billedDueMinor:2,draftedMinor:4,outstandingDebtMinor:7,depositsHeldMinor:5,netPayableMinor:2},{currency:"XAF",outstandingDebtMinor:0},{currency:"EUR",outstandingDebtMinor:3}]});
 assert.deepEqual(d.owed,[{currency:"XAF",owedMinor:7},{currency:"EUR",owedMinor:3}]);assert.equal(d.patients,2,"a settled account does not owe");
 const part=debtOf({complete:false,total:900,items:accounts(200)});assert.deepEqual([part.atLeast,part.patients],[true,900]);
 const said=debtOf({complete:false,total:900,currency:"XAF",summary:{totalOutstandingMinor:9000,owingCount:900},items:accounts(200)});
 assert.deepEqual([said.owed[0].owedMinor,said.atLeast],[9000,false],"the service's own total is the whole list");
 for(const f of ["components/billing-and-cashier/cx/Reports.tsx","components/dashboards/cashier/FinanceManagerHome.tsx","components/dashboards/cashier/BillingOfficerHome.tsx"])assert.match(read(f),/debtOf\(/,f);
});
test("paid back, waiting and refused stand apart, and money that never came is not money given back",()=>{
 // The service adds them up (2 January 2027): every refund of the period, of payments and of deposits; the page only reads the sums.
 const days={from:"2026-12-01",to:"2026-12-31"},[f,eur]=refundTotalsOf({...days,currencies:[{currency:"XAF",asked:5,paidBackMinor:130,waitingMinor:20,refusedMinor:7,byReason:[{reason:"Wrong bill",amountMinor:100},{reason:"Left",amountMinor:30}]},{currency:"EUR",paidBackMinor:1}]},days);
 assert.deepEqual([f.paidBack,f.waiting,f.refused,eur.paidBack],[130,20,7,1]);assert.deepEqual(f.byReason,[["Wrong bill",100],["Left",30]]);
 const java=readFileSync(new URL("../services/operations-core/src/main/java/org/medicuria/operations/billing/CashierService.java",import.meta.url),"utf8"),sum=java.slice(java.indexOf("refundTotals("),java.indexOf("refundTotals(")+4000);
 assert.match(sum,/r\.kind IS DISTINCT FROM 'NOT_RECEIVED'/);assert.match(sum,/m19_refunds[\s\S]*UNION ALL[\s\S]*m19_deposit_refunds/);
});
test("the patients' ledger shows what a credit note took off the bill",()=>{
 const {patientCredit}=piece(read("components/billing-and-cashier/cx/Books.tsx"),"const patientCredit=","/** What a journal",{numv:v=>Number(v??0)},"patientCredit");
 const r={invoicedMinor:10000,paidMinor:4000,creditedMinor:0,balanceMinor:0};
 assert.equal(r.invoicedMinor-patientCredit(r),0);assert.equal(patientCredit({invoicedMinor:10,paidMinor:3,creditedMinor:2}),5,"an older service gives no balance");
});
test("a bill of several services is shared over them",()=>assert.deepEqual(shareByCategory([{category:"LAB_TEST",amountMinor:3000},{category:"IMAGING",amountMinor:1000}],1000),[["Laboratory",750],["Imaging",250]]));

test("the laboratory says the payment its order carries, and asks billing only when it carries none",()=>{
 const asked=[],src=read("components/lab/drawn/LabFlow.tsx");
 const line=(order,lang)=>{const {PaymentLine}=piece(src.replace("export function PaymentLine","function PaymentLine"),"const NEVER_HELD","/** Step 1: accept",
  {require:app,exports:{},useLab:()=>({lang}),L:l=>(en,fr)=>l==="fr"?fr:en,W:({children})=>React.createElement("p",null,children),Info:()=>null,paymentKind:facts.paymentKind,paymentWords:facts.paymentWords,s:v=>String(v??""),useState:v=>{asked.push(v);return [v,()=>{}];},useEffect:()=>{},billingCall:()=>{}},"PaymentLine");
  return renderToStaticMarkup(React.createElement(PaymentLine,{order}));};
 for(const [order,en,fr] of [[{paymentState:"INSURED"},"Insured","Assurance"],[{paymentState:"EXEMPT"},"Covered","Pris en charge"],[{paymentState:"PART_PAID"},"Part paid","Payé en partie"],[{paymentState:"NOT_PAID",paysLater:true},facts.paymentWords({paymentState:"NOT_PAID",paysLater:true},"lab",false),facts.paymentWords({paymentState:"NOT_PAID",paysLater:true},"lab",true)]]){
  assert.ok(line(order,"en").includes("Payment: "+en),en);assert.ok(line(order,"fr").includes("Paiement : "+fr),fr);}
 assert.equal(asked.length,0,"billing is not asked again");
 assert.match(line({itemIds:["x"]},"en"),/reading/);assert.equal(asked.length,1);
});
test("imaging: the order's own state everywhere, the account only of the same visit",()=>{
 const src=read("components/imaging-drawn/ImagingDrawnPages.tsx");
 const p=piece(src,"const payText=","const doseText=",{...facts,stateLabel:x=>"account "+x,MONEY_NOT_FOR_JOB:"x"},"payText,paySettled,payCovered,payPaid");
 const row=(o,clearance=null)=>({o,clearance,account:null,accountFailure:null}),t={noAccountLine:"none",notRead:"not read"},unpaid={state:"UNPAID",cleared:false,insuredMinor:0};
 const insured=row({paymentState:"INSURED"},unpaid);
 assert.equal(p.payText(insured,"en",t),"Insured · not done yet");assert.equal(p.payText(insured,"fr",t),"Assurance · pas encore fait");
 assert.deepEqual([p.paySettled(insured),p.payCovered(insured),p.payPaid(insured)],[true,true,false]);
 assert.equal(p.payPaid(row({paymentState:"PAID"},unpaid)),true);assert.equal(p.paySettled(row({paymentState:"NOT_CHARGED"})),false);
 assert.equal(p.payText(row({},unpaid),"en",t),"account UNPAID","an order that says nothing follows the account of its visit");assert.equal(p.paySettled(row({})),null);
 const {match}=piece(src,"const match=(o:Ord)","\n const ids=",{byPatient:new Map([["p",[{encounterRef:"other"}]]])},"match");
 assert.equal(match({patientId:"p",encounterId:"this"}),null,"another visit's account says nothing");
});
test("a cover asked until a day holds for the whole of that hospital day",()=>{
 const {dayAt,lastSecondOf}=load("lib/billing-and-cashier/hospital-day.ts");
 assert.equal(dayAt("2026-12-31",1),"2026-12-31T23:00:00.000Z");assert.equal(lastSecondOf("2026-12-31"),"2026-12-31T22:59:59.000Z");
 for(const f of ["Books","MyShift"])assert.match(read("components/billing-and-cashier/cx/"+f+".tsx"),/import \{dayAt\} from/,f);assert.match(read("components/billing-and-cashier/cx/Accounts.tsx"),/validUntil:lastSecondOf\(o\.to\)/);
});
test("the folio page counts draft bills as not billed and says the clearance the ward gets",()=>{
 const src=read("components/billing-and-cashier/cx/Accounts.tsx");
 const {open_}=piece(src,"const open_=","/** May leave",{numv:v=>Number(v??0)},"open_");assert.equal(open_({unbilledWipMinor:5,draftedMinor:7}),12);
 assert.match(src,/chip==="Not cleared"&&!free\(d\)/);assert.match(src,/dischargeStatus\(d,lang\)/);
});
test("the hospital's own name of the currency, after the amount, for every job",async()=>{
 assert.equal(words.currencyNameNow("XAF","en"),"XAF","the code until the names are read");
 words.takeBillingSettings({settings:[{key:"currency_display_names",value:[{code:"XAF",en:"FCFA",fr:"Francs CFA"}]}]});
 assert.equal(words.currencyNameNow("XAF","fr"),"Francs CFA");
 const {formatMinor}=piece(read("components/imaging-drawn/ImagingDrawnForms.tsx").replace("export function formatMinor","function formatMinor"),"function formatMinor","export type BillingAccount",{decimalsFor:(m,c)=>m[c]??null,currencyNameNow:words.currencyNameNow,amountWords:load("lib/billing-and-cashier/format.ts").formatMinor},"formatMinor");
 assert.equal(plain(formatMinor(13000,"XAF",{XAF:0},"fr")),"13 000 Francs CFA");assert.equal(formatMinor(13000,"XAF",{},"en"),"13000 FCFA (minor units)");assert.equal(formatMinor(null,"XAF",{}),"—");
 for(const [f,x] of [["components/analytics/director/shared.tsx","currencyNameNow("],["components/hr/people/DepartmentResults.tsx","currencyDisplayName(setup"],["components/record-detail/BillingDetail.tsx","useCurrencyName(lang)"],["components/facility-configuration/control-panel/DirectorExtras.tsx","currencyNameNow(code,locale)"],["components/facility-configuration/control-panel/forms/BillingList.tsx","names:code=>currencyNameNow"],["components/lab/LabDrawnPages.tsx","currencyDisplayName(setup"]])assert.ok(read(f).includes(x),f);
});
