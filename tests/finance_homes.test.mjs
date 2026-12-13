// The cashier, billing officer and finance manager homes (owner's drawing FINAL-cashier.html, 13 Dec 2026): drawn blocks in order,
// real reads only (an unknown figure is "—" with its reason, never 0), the cashier's only chart is "To collect, by category",
// English and French, and the job decides which home opens.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("catalog.json"))return catalog;
  if(name.includes("navigation-intent"))return {workspaceNavigationIntent(){}};
  if(name.includes("workforce-routes"))return {billingTabPath:t=>"/workforce/billing/billing-account?tab="+t};
  if(name.includes("staff-directory"))return {useStaffDirectory:()=>({phase:"ready",entries:[],find:()=>null})};
  if(name.includes("patient-names"))return {usePatientNames:()=>id=>id?String(id).slice(0,8):"—"};
  if(name.includes("facility-profile"))return {useFacilityProfile:()=>({timeZone:"Africa/Douala"}),showTime:v=>String(v).slice(11,16)};
  if(name.startsWith(".")&&!path.extname(name)){const t=path.resolve(path.dirname(file),name);return load([".ts",".tsx"].map(x=>t+x).find(existsSync));}
  if(name.startsWith("."))return from(name);
  return appRequire(name);
 },module,module.exports);return module.exports;
}
const dir=path.join(root,"apps/web/components/dashboards/cashier");
const {CashierHomeView}=load(path.join(dir,"CashierHome.tsx")),{BillingOfficerHomeView}=load(path.join(dir,"BillingOfficerHome.tsx")),{FinanceManagerHomeView}=load(path.join(dir,"FinanceManagerHome.tsx"));
const {financeJobFor,TEXT}=load(path.join(dir,"finance-home.ts"));
const R=data=>({phase:"ready",data});
const NOW=new Date("2026-12-04T10:30:00Z"),open={M19:"available",M20:"available",M28:"available"};
const cur={currencies:R([{code:"XAF",status:"ACTIVE",minorDigits:0}]),settings:R({settings:[{key:"currency_display_names",value:[{code:"XAF",en:"FCFA",fr:"FCFA"}]}]})};
const unpaid=R({total:2,items:[{invoiceId:"i1",patientRef:"p1",patientName:"Patient A",invoiceNumber:"INV-1",currency:"XAF",patientDueMinor:13000},{invoiceId:"i2",patientRef:"p2",patientName:"Patient B",invoiceNumber:"INV-2",currency:"XAF",patientDueMinor:5000}]});
const payments=R([{paymentId:"y1",invoiceId:"i1",receiptNumber:"RC-1",amountMinor:5000,currency:"XAF",status:"CONFIRMED",tenderCode:"CASH",createdAt:"2026-12-04T08:12:00Z"}]);
const cashier=(src,lang="en",statuses=open)=>renderToStaticMarkup(React.createElement(CashierHomeView,{lang,statuses,who:{name:"Staff A",job:null,department:null},staffId:"me",now:NOW,src,refresh(){}}));
const base={...cur,unpaid,payments,shifts:R([]),refunds:R([]),discounts:R([])};

test("the job decides the drawn home; an unknown job keeps the billing board",()=>{
 assert.equal(financeJobFor("JOB-CASHIER"),"cashier");assert.equal(financeJobFor("R25"),"cashier");
 assert.equal(financeJobFor("JOB-BILLINGANDINSURANCEOFFICER"),"billing");assert.equal(financeJobFor("JOB-FINANCEMANAGER"),"finance");
 assert.equal(financeJobFor("JOB-NURSE"),null);assert.equal(financeJobFor(null),null);assert.equal(financeJobFor("constructor"),null);
});
test("every text exists in English and French",()=>{assert.deepEqual(Object.keys(TEXT.fr).sort(),Object.keys(TEXT.en).sort());});

test("cashier home: the drawn blocks in order, one primary action, and the only chart is To collect, by category",()=>{
 const html=cashier(base);
 const order=["data-finance-welcome","data-home-actions","data-finance-figures",'data-finance-card="quick"','data-finance-card="next"','data-finance-card="shift"','data-finance-card="alerts"','data-finance-card="receipts"','data-finance-chart="bycategory"'];
 const at=order.map(k=>html.indexOf(k));assert.ok(at.every(i=>i>=0),order.filter((k,i)=>at[i]<0).join());assert.deepEqual([...at].sort((a,b)=>a-b),at);
 assert.equal((html.match(/data-finance-chart=/g)||[]).length,1);
 const nav=html.slice(html.indexOf("data-home-actions"),html.indexOf("</nav>"));assert.equal((nav.match(/data-primary="true"/g)||[]).length,1);
 assert.match(html,/To collect, by category/);assert.match(html,/18,000\sFCFA/);assert.match(html,/5,000\sFCFA/);assert.match(html,/Take payment/);
 assert.match(html,/Your shift is closed/,"no open shift of mine is an alert");
 assert.match(html,/Not available yet: the list of unpaid bills does not say which service/,"no category in the read: said, not invented");
 assert.match(html,/list-rows/);
});
test("cashier home: a failed or refused read is said, never shown as zero",()=>{
 const html=cashier({...base,payments:{phase:"failed"},unpaid:{phase:"denied"}});
 assert.match(html,/Could not be read/);assert.match(html,/Try again/);assert.match(html,/Not available to your role/);
 assert.doesNotMatch(html,/>0\sFCFA/);
});
test("cashier home in French",()=>{
 const html=cashier(base,"fr");
 assert.match(html,/Encaisser le suivant/);assert.match(html,/À encaisser, par catégorie/);assert.match(html,/18\s000\sFCFA/);
 assert.doesNotMatch(html,/Take next payment|Quick actions|Latest receipts/);
});
test("cashier home: with categories in the read, the chart shows them",()=>{
 const items=unpaid.data.items.map((r,i)=>({...r,orderCategory:i?"LAB_TEST":"CONSULTATION"}));
 const html=cashier({...base,unpaid:R({total:2,items})});
 assert.match(html,/Consultation/);assert.match(html,/Laboratory/);assert.doesNotMatch(html,/does not say which service/);
});

test("billing officer home: drawn blocks; insurance figures say insurance is off when M20 is closed",()=>{
 const src={...cur,uninvoiced:R({items:[{status:"CALCULATED"},{status:"POSTED"}]}),drafts:R([{}]),disputes:R([{status:"OPEN"}]),debt:R({items:[{isAdmitted:true,outstandingDebtMinor:6000,currency:"XAF"}]}),
  claims:{phase:"off"},auths:{phase:"off"},payers:{phase:"off"}};
 const html=renderToStaticMarkup(React.createElement(BillingOfficerHomeView,{lang:"en",statuses:{M19:"available"},now:NOW,src,refresh(){}}));
 for(const k of ['data-finance-figure="post"','data-finance-card="claims"','data-finance-card="todo"','data-finance-chart="claimsbystate"','data-finance-chart="balanceowed"'])assert.match(html,new RegExp(k));
 assert.match(html,/Insurance is not switched on/);assert.match(html,/Inpatient/);assert.match(html,/1 waiting/);
});
test("finance manager home: needs attention, approvals waiting, money held from class 5 accounts only",()=>{
 const src={...cur,payments,refunds:R([{refundId:"r1",amountMinor:2000,currency:"XAF",requestedBy:"x"}]),discounts:R([]),debt:R({items:[]}),expenses:R({items:[{totalMinor:304500,currency:"XAF",dueDate:"2026-12-01"}]}),
  reconciliations:R({items:[{status:"OPEN"}]}),shifts:R([]),trial:R([{accountCode:"5711",name:"Cash",debitMinor:5000,creditMinor:0,currency:"XAF"},{accountCode:"4111",name:"Patients",debitMinor:9000,creditMinor:0,currency:"XAF"}]),
  disputes:R([{status:"OPEN"}]),tariffs:R([{status:"DRAFT"}]),serviceTariffs:R([]),claims:{phase:"off"},auths:{phase:"off"}};
 const html=renderToStaticMarkup(React.createElement(FinanceManagerHomeView,{lang:"fr",statuses:{M19:"available"},now:NOW,src,refresh(){}}));
 assert.match(html,/À traiter : 1 facture contestée/);assert.match(html,/Remboursement/);assert.match(html,/1 en retard/);
 assert.match(html,/5711 Cash/);assert.doesNotMatch(html,/4111 Patients/);
 for(const k of ['data-finance-card="decision"','data-finance-card="closing"','data-finance-chart="received7"','data-finance-chart="held"','data-finance-card="receipts"'])assert.match(html,new RegExp(k));
});
test("the billing homes are wired only from the finance branch of the office home and keep the billing board below",()=>{
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/office/OfficeDashboard.tsx"),"utf8");
 assert.match(src,/const job=board\.id==="finance"\?financeJobFor\(state\.roleProfile\):null;/);
 assert.match(src,/if\(board\.id==="finance"&&job\)return <section[^\n]*data-office-dashboard=\{board\.id\}[^\n]*\n[^\n]*<h1 id="my-work"[^\n]*\n[^\n]*<FinanceHome [^\n]*\n\s*\{officeBody\}/);
 const css=readFileSync(path.join(dir,"cashier-home.module.css"),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b|gradient|box-shadow/);
});

test("drawn billing screens: drawn classes sit alongside the existing ones, tokens only, payments stay add-only",()=>{
 const b=path.join(root,"apps/web/components/billing-and-cashier");
 const css=readFileSync(path.join(b,"drawn.module.css"),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b|gradient|box-shadow/);
 const read=f=>readFileSync(path.join(b,f),"utf8");
 for(const f of ["ExpensesReconciliationScreen.tsx","PatientFoliosScreen.tsx","ApprovalsScreen.tsx","PrintPreview.tsx","ConsultationFeeQueue.tsx","Screens.tsx"])
  assert.match(read(f),/import drawn from "\.\/drawn\.module\.css";/,f);
 // the journal fix stays: journal lines are read through the shared helper
 assert.match(read("ExpensesReconciliationScreen.tsx"),/journalItems, netOnAccount, toJournalEntry/);
 // the drawn sub-view strip keeps its tab roles
 assert.match(read("ExpensesReconciliationScreen.tsx"),/className=\{styles\.cxTabs\} role="tablist"/);
 // a copy after the first carries the drawn DUPLICATE mark over the stored paper, and the paper width is a preview choice
 const pv=read("PrintPreview.tsx");
 assert.match(pv,/doc\.duplicate&&<div className=\{drawn\.pvMark\} aria-hidden="true">/);
 assert.match(pv,/const PAPERS=\["A4","A5","80mm"\]/);
 // no edit or delete of a payment was added
 assert.doesNotMatch(read("Screens.tsx"),/"(PUT|PATCH|DELETE)","payments\//);
});
