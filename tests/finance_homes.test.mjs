// The cashier, billing officer and finance manager homes (owner's drawing 1-cashier-billing-finance.html, 13 Dec 2026): drawn blocks in order,
// real reads only (an unknown figure is "—" with its reason, never 0), the cashier's only chart is "To collect, by category",
// English and French, and the job decides which home opens. Updated 2026-12-13 (owner: "a total replacement"): the drawn home is the whole
// home, the three jobs get the drawn sidebar, and the billing pages carry the drawn page names.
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
  if(name.includes("facility-profile"))return {useFacilityProfile:()=>({timeZone:"Africa/Douala",values:{}}),showTime:v=>String(v).slice(11,16)};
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
const totals=R({today:"2026-12-04",days:7,timeZone:"Africa/Douala",currencies:[{currency:"XAF",todayMinor:1250000,todayReceipts:250,byDay:[{day:"2026-12-03",amountMinor:700000,receipts:140},{day:"2026-12-04",amountMinor:1250000,receipts:250}],byHour:[],byTender:[],byCategory:[]}]});
const cashier=(src,lang="en",statuses=open)=>renderToStaticMarkup(React.createElement(CashierHomeView,{lang,statuses,who:{name:"Staff A",job:null,department:null},staffId:"me",now:NOW,src,refresh(){}}));
const base={...cur,unpaid,payments,totals,shifts:R([]),refunds:R([]),discounts:R([])};

test("the job decides the drawn home; an unknown job keeps the billing board",()=>{
 assert.equal(financeJobFor("JOB-CASHIER"),"cashier");assert.equal(financeJobFor("R25"),"cashier");
 assert.equal(financeJobFor("JOB-BILLINGANDINSURANCEOFFICER"),"billing");assert.equal(financeJobFor("JOB-FINANCEMANAGER"),"finance");
 assert.equal(financeJobFor("JOB-NURSE"),null);assert.equal(financeJobFor(null),null);assert.equal(financeJobFor("constructor"),null);
});
test("every text exists in English and French",()=>{assert.deepEqual(Object.keys(TEXT.fr).sort(),Object.keys(TEXT.en).sort());});

test("cashier home: the drawn blocks in order, one primary action, and the only chart is To collect, by category",()=>{
 const html=cashier(base);
 const order=["data-finance-welcome","data-home-actions","data-finance-figures",'data-finance-card="next"','data-finance-card="shift"','data-finance-card="alerts"','data-finance-card="receipts"','data-finance-chart="bycategory"'];
 const at=order.map(k=>html.indexOf(k));assert.ok(at.every(i=>i>=0),order.filter((k,i)=>at[i]<0).join());assert.deepEqual([...at].sort((a,b)=>a-b),at);
 assert.equal((html.match(/data-finance-chart=/g)||[]).length,1);
 const nav=html.slice(html.indexOf("data-home-actions"),html.indexOf("</nav>"));assert.equal((nav.match(/data-primary="true"/g)||[]).length,1);
// Updated 2026-12-19: amounts are grouped by a narrow space in both languages, as drawn ("5 000 FCFA"; lib/billing-and-cashier/format.ts).
 assert.match(html,/To collect, by category/);assert.match(html,/18\s000\sFCFA/);assert.match(html,/5\s000\sFCFA/);assert.match(html,/Take payment/);
 assert.match(html,/Your shift is closed/,"no open shift of mine is an alert");
 assert.match(html,/The unpaid bills do not say which service they are for/,"no category in the read: said, not invented");
 assert.match(html,/list-rows/);
});
test("cashier home: a failed or refused read is said, never shown as zero",()=>{
 const html=cashier({...base,payments:{phase:"failed"},totals:{phase:"failed"},unpaid:{phase:"denied"}});
 assert.match(html,/Could not be read/);assert.match(html,/Try again/);assert.match(html,/Not available to your role/);
 assert.doesNotMatch(html,/>0\sFCFA/);
});
test("cashier home: today's money and receipts are the service's sums, not the rows of the payments list",()=>{
 const html=cashier(base);assert.match(html,/1\s250\s000\sFCFA/);assert.match(html,/250 receipts/);
 const nothing=cashier({...base,totals:R({currencies:[]})});assert.match(nothing,/0\sFCFA/);
});
// 25 Dec 2026: the home said "Paid" for a receipt that Receipts & refunds called "Refunded", and nothing told the cashier that a refund waits to be paid out.
test("homes: a receipt given back never says Paid, and an approved refund is an alert for the cashier",()=>{
 const pay=(id,more)=>({paymentId:id,invoiceId:"i1",receiptNumber:id,amountMinor:5000,currency:"XAF",status:"CONFIRMED",tenderCode:"CASH",patientName:"Patient A",createdAt:"2026-12-04T08:12:00Z",...more});
 const list=R([pay("7",{refundedMinor:5000}),pay("8",{refundedMinor:1000}),pay("9")]),refunds=R([{refundId:"r9",paymentId:"9",amountMinor:5000,currency:"XAF",status:"APPROVED",requestedBy:"me"}]);
 const html=cashier({...base,payments:list,refunds});
 for(const word of ["Refunded","Partly refunded","Refund approved","1 approved refund to pay back"])assert.ok(html.includes(word),word);
 assert.doesNotMatch(html,/>Paid</);
 assert.doesNotMatch(html,/1 request waiting/,"an approved refund no longer waits for the supervisor");
 assert.match(cashier({...base,payments:list,refunds},"fr"),/Rembours\u00e9 en partie/);
});
test("cashier home in French",()=>{
 const html=cashier(base,"fr");
 assert.match(html,/Encaisser le suivant/);assert.match(html,/À encaisser, par catégorie/);assert.match(html,/18\s000\sFCFA/);
 assert.doesNotMatch(html,/Take next payment|Quick actions|Latest receipts/);
 assert.match(html,/data-finance-card="receipts"[\s\S]*Espèces/);assert.doesNotMatch(html,/>Cash</);
});
// Changed 2026-12-28 (launch test C5): the drawn "Quick actions" row is gone from the cashier home, because its five links repeated the sidebar
// (AGENTS.md 6: page actions never repeat the sidebar). Until then this test asked for the five drawn quick actions.
test("cashier home: no Quick actions row; a shift open since an earlier day is an alert, and the shift card says since when",()=>{
 for(const lang of ["en","fr"]){const html=cashier(base,lang);assert.doesNotMatch(html,/data-finance-card="quick"|Quick actions|Actions rapides|Print a report|Imprimer un rapport|Check a price|Vérifier un prix/,lang);}
 const shift=at=>R([{shiftId:"s1",mine:true,status:"OPEN",currency:"XAF",openingFloatMinor:1000,expectedCashMinor:6000,openedAt:at}]);
 const old=cashier({...base,shifts:shift("2026-12-01T18:23:00Z")});
 assert.match(old,/Your shift has been open since/);assert.match(old,/Hand it over for the count, then open a new one for today/);
 assert.match(old,/Open since/);assert.match(old,/Cash taken in this shift/);assert.match(old,/Received today, all tills/);
 const today=cashier({...base,shifts:shift("2026-12-04T07:00:00Z")});
 assert.doesNotMatch(today,/Your shift has been open since/,"a shift opened today is not an alert");assert.match(today,/Open since/);
 assert.match(cashier({...base,shifts:shift("2026-12-01T18:23:00Z")},"fr"),/Votre poste est ouvert depuis le/);
});
test("cashier home: with categories in the read, the chart shows them",()=>{
 const items=unpaid.data.items.map((r,i)=>({...r,orderCategory:i?"LAB_TEST":"CONSULTATION"}));
 const html=cashier({...base,unpaid:R({total:2,items})});
 assert.match(html,/Consultation/);assert.match(html,/Laboratory/);assert.doesNotMatch(html,/does not say which service/);
});

test("cashier home: a bill of several services is shared over them, in the main currency only, and a list that was cut says so",()=>{
 const items=[{invoiceId:"i1",patientRef:"p1",currency:"XAF",patientDueMinor:1000,orderCategory:"LAB_TEST",categories:[{category:"LAB_TEST",amountMinor:3000},{category:"IMAGING",amountMinor:1000}]},
  {invoiceId:"i2",patientRef:"p2",currency:"XAF",patientDueMinor:40,orderCategory:"IMAGING"},{invoiceId:"i3",patientRef:"p3",currency:"EUR",patientDueMinor:77777,orderCategory:"IMAGING"}];
 const html=cashier({...base,unpaid:R({total:900,complete:false,items})}),chart=html.slice(html.indexOf('data-finance-chart="bycategory"'));
 assert.match(chart,/750\sFCFA/);assert.match(chart,/290\sFCFA/);assert.doesNotMatch(chart,/77\s?[78]/);assert.match(html,/at least/);
 const fr=cashier({...base,unpaid:R({total:900,complete:false,items})},"fr");assert.match(fr,/au moins/);assert.match(fr,/Laboratoire/);
 assert.doesNotMatch(cashier(base),/at least/);
});
test("finance manager home: what patients owe is the whole debt before deposits; a cut list says at least",()=>{
 const src={...cur,payments,totals,refunds:R([]),discounts:R([]),debt:R({complete:false,total:900,items:[{currency:"XAF",outstandingDebtMinor:7000,depositsHeldMinor:6000,netPayableMinor:1000}]}),expenses:R({items:[]}),reconciliations:R({items:[]}),shifts:R([]),trial:R([]),disputes:R([]),tariffs:R({items:[],total:0}),serviceTariffs:R({items:[],total:0}),claims:{phase:"off"},auths:{phase:"off"}};
 for(const [lang,least] of [["en",/at least 7\s000\sFCFA/],["fr",/au moins 7\s000\sFCFA/]])assert.match(renderToStaticMarkup(React.createElement(FinanceManagerHomeView,{lang,statuses:{M19:"available"},now:NOW,src,refresh(){}})),least);
});
test("billing officer home: billing blocks only; no claims or permissions (owner decision, 16 Dec 2026)",()=>{
 const src={...cur,uninvoiced:R({items:[{status:"CALCULATED"},{status:"POSTED"}]}),drafts:R([{}]),disputes:R([{status:"OPEN"}]),debt:R({items:[{isAdmitted:true,outstandingDebtMinor:6000,currency:"XAF"}]})};
 const html=renderToStaticMarkup(React.createElement(BillingOfficerHomeView,{lang:"en",statuses:open,now:NOW,src,refresh(){}}));
 for(const k of ['data-finance-figure="post"','data-finance-figure="drafts"','data-finance-card="todo"','data-finance-chart="balanceowed"'])assert.match(html,new RegExp(k));
 for(const k of ['data-finance-card="claims"','data-finance-chart="claimsbystate"','data-finance-figure="insurers"','data-finance-figure="denied"','Permissions','claim'])assert.doesNotMatch(html,new RegExp(k));
 assert.match(html,/Inpatient/);assert.match(html,/1 waiting/);
});
test("insurance officer home: claims blocks only; says insurance is off when M20 is closed",()=>{
 assert.equal(financeJobFor("JOB-INSURANCEOFFICER"),"insurance");assert.equal(financeJobFor("R27"),"insurance");
 const src={...cur,claims:{phase:"off"},auths:{phase:"off"},payers:{phase:"off"}};
 const html=renderToStaticMarkup(React.createElement(BillingOfficerHomeView,{job:"insurance",lang:"en",statuses:{M19:"available"},now:NOW,src,refresh(){}}));
 for(const k of ['data-finance-card="claims"','data-finance-card="todo"','data-finance-chart="claimsbystate"'])assert.match(html,new RegExp(k));
 for(const k of ['data-finance-figure="post"','data-finance-figure="drafts"','data-finance-chart="balanceowed"'])assert.doesNotMatch(html,new RegExp(k));
 assert.match(html,/Insurance is not switched on/);
});
test("finance manager home: needs attention, approvals waiting, money held from class 5 accounts only",()=>{
 const src={...cur,payments,totals,refunds:R([{refundId:"r1",amountMinor:2000,currency:"XAF",requestedBy:"x"}]),discounts:R([]),debt:R({items:[]}),expenses:R({items:[{totalMinor:304500,currency:"XAF",dueDate:"2026-12-01"}]}),
  reconciliations:R({items:[{status:"OPEN"}]}),shifts:R([]),tenders:R([{code:"MOMO",status:"ACTIVE",ledger_account_code:"MOMO-1"}]),trial:R([{accountCode:"MOMO-1",name:"Mobile money",debitMinor:700,creditMinor:0,currency:"XAF"},{accountCode:"5711",name:"Cash",debitMinor:5000,creditMinor:0,currency:"XAF"},{accountCode:"4111",name:"Patients",debitMinor:9000,creditMinor:0,currency:"XAF"}]),
  disputes:R([{status:"OPEN"}]),tariffs:R({items:[{status:"DRAFT"}],total:1}),serviceTariffs:R({items:[],total:0}),claims:{phase:"off"},auths:{phase:"off"}};
 const html=renderToStaticMarkup(React.createElement(FinanceManagerHomeView,{lang:"fr",statuses:{M19:"available"},now:NOW,src,refresh(){}}));
 assert.match(html,/À traiter : 1 facture contestée/);assert.match(html,/Remboursement/);assert.match(html,/1 en retard/);
 assert.match(html,/5711 Cash/);assert.match(html,/MOMO-1 Mobile money/,"the account of a way to pay holds money whatever its number");assert.doesNotMatch(html,/4111 Patients/);
 assert.match(html,/1\s250\s000\sFCFA/,"the day is the service's own sum");assert.match(html,/700\s000\sFCFA/,"and so is each of the seven days");
 for(const k of ['data-finance-card="decision"','data-finance-card="closing"','data-finance-chart="received7"','data-finance-chart="held"','data-finance-card="receipts"'])assert.match(html,new RegExp(k));
});
test("finance manager home: every kind of request is counted, and each tile opens the page that has its entries",()=>{
 const src={...cur,payments,totals,refunds:R([]),discounts:R([]),coverages:R([]),depositRefunds:R([{refundId:"d1",amountMinor:500,currency:"XAF",requestedByMe:true}]),cancellations:R([{requestId:"c1"}]),corrections:R([{requestId:"k1",amountMinor:10,currency:"XAF"}]),
  unchecked:R([{},{},{}]),debt:R({items:[]}),expenses:R({items:[]}),reconciliations:R({items:[{status:"OPEN"}]}),shifts:R([]),trial:R([]),disputes:R([]),tariffs:R({items:[],total:2}),serviceTariffs:R({items:[],total:1}),claims:{phase:"off"},auths:{phase:"off"}};
 const show=s=>renderToStaticMarkup(React.createElement(FinanceManagerHomeView,{lang:"en",statuses:{M19:"available"},now:NOW,src:s,refresh(){}}));
 const html=show(src);
 for(const word of ["Deposit refund","Cancellation","Correction",">You<"])assert.ok(html.includes(word),word);
 assert.match(html,/3 payments/,"the transfers nobody checked, not the ones among the latest receipts");
 assert.match(html,/view=reconciliation/);assert.match(html,/view=proposed/);
 assert.doesNotMatch(show({...src,tariffs:R({items:[],total:0})}),/view=proposed/,"only an automatic charge waits: the tile opens Billing setup");
});
test("finance manager home: decisions that wait in the stores, in supplier bills and in prices are counted, and then nothing says all is done",()=>{
 const none={...cur,payments,totals,refunds:R([]),discounts:R([]),coverages:R([]),depositRefunds:R([]),cancellations:R([]),corrections:R([]),unchecked:R([]),debt:R({items:[]}),expenses:R({items:[]}),reconciliations:R({items:[]}),shifts:R([]),trial:R([]),
  disputes:R([]),tariffs:R({items:[],total:2}),serviceTariffs:R({items:[],total:0}),claims:{phase:"off"},auths:{phase:"off"}};
 const show=(s,lang="en")=>renderToStaticMarkup(React.createElement(FinanceManagerHomeView,{lang,statuses:{M19:"available",M22:"available"},now:NOW,src:s,refresh(){}}));
 const busy={...none,billDrafts:R({items:[{}]}),stockApprovals:R({items:[],total:4})},html=show(busy);
 assert.match(html,/7 more: stock, supplier bills, prices/);assert.match(html,/No billing request waits\. 7 other decisions wait/);assert.doesNotMatch(html,/All done/);
 assert.match(html,/data-finance-task="stock"[^>]*href="\/workforce\/stores\/approval-queue"/);assert.match(html,/data-finance-task="billdrafts"/);
 assert.match(show(busy,"fr"),/7 autres décisions attendent/);
 const quiet=show({...none,tariffs:R({items:[],total:0}),billDrafts:R({items:[]}),stockApprovals:R({items:[],total:0})});assert.match(quiet,/All done/);
 assert.doesNotMatch(show({...none,stockApprovals:{phase:"denied"}}),/data-finance-task="stock"/,"a job without the right is not shown the tile");
});
test("the billing officer sees 200+ when the list of drafts is full, never a number that stops there",()=>{
 const html=renderToStaticMarkup(React.createElement(BillingOfficerHomeView,{lang:"en",statuses:open,now:NOW,src:{...cur,uninvoiced:R({items:[]}),drafts:R(Array.from({length:200},()=>({}))),disputes:R([]),debt:R({items:[]})},refresh(){}}));
 assert.match(html,/200\+ drafts/);
});
test("the billing homes are wired only from the finance branch of the office home, and the drawn home is the whole home",()=>{
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/office/OfficeDashboard.tsx"),"utf8");
 assert.match(src,/const job=board\.id==="finance"\?financeJobFor\(state\.roleProfile\):null;/);
 assert.match(src,/if\(board\.id==="finance"&&job\)return <section[^\n]*data-office-dashboard=\{board\.id\}[^\n]*\n[^\n]*<h1 id="my-work"[^\n]*\n[^\n]*<FinanceHome [^\n]*\n <\/section>;/);
 // what the billing board showed below the home lives on its own pages (Cashier desk, Patient accounts, Invoices, Receipts & refunds, Claims)
 assert.match(src,/Cashier desk[\s\S]*Patient accounts[\s\S]*Invoices[\s\S]*Receipts & refunds[\s\S]*if\(board\.id==="finance"&&job\)/);
 // a profile with no drawn job keeps the billing board (workbench, discharge clearance) in full
 assert.match(src,/\{board\.id==="finance"&&<FinanceDischargeClearance /);assert.match(src,/<BillingWorkbench initial="S04" embed\/>/);
 // total-cashier: the homes use the drawing's own sheet through Dw1 (cx-overrides.css holds the app's additions); cashier-home.module.css is deleted by owner order.
 assert.ok(!existsSync(path.join(dir,"cashier-home.module.css")),"the old home CSS is deleted");
 const css=readFileSync(path.join(root,"apps/web/components/billing-and-cashier/cx/cx-overrides.css"),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b|gradient|box-shadow/);
});
test("cashier home: next to pay is one row per patient with the drawn service chips; emergencies only when the read says so",()=>{
 const items=[{invoiceId:"i1",patientRef:"p1",patientName:"Patient A",invoiceNumber:"INV-1",currency:"XAF",patientDueMinor:6000,orderCategory:"LAB_TEST"},
  {invoiceId:"i2",patientRef:"p1",patientName:"Patient A",invoiceNumber:"INV-2",currency:"XAF",patientDueMinor:8000,orderCategory:"MEDICATION"},
  {invoiceId:"i3",patientRef:"p2",patientName:"Patient B",invoiceNumber:"INV-3",currency:"XAF",patientDueMinor:5000,orderCategory:"CONSULTATION"}];
 const plain=cashier({...base,unpaid:R({total:3,items})});
 const next=plain.slice(plain.indexOf('data-finance-card="next"'),plain.indexOf('data-finance-card="shift"'));
 assert.equal((next.match(/<tr>/g)||[]).length-1,2,"two patients, one row each (plus the header row)");
 assert.match(next,/Laboratory[\s\S]*Pharmacy[\s\S]*14\s000\sFCFA/,"both services of patient A, balance summed");
 assert.match(next,/<svg/,"each service chip has its drawn icon");
 assert.match(plain,/3 bills/,"no emergency field in the read: the figure keeps the bill count");
 assert.doesNotMatch(plain,/Emergency|emergency patient/,"no patient is marked an emergency without the read saying so");
 const urgent=cashier({...base,unpaid:R({total:3,items:items.map(r=>({...r,emergency:r.patientRef==="p2"}))})});
 const rows=urgent.slice(urgent.indexOf('data-finance-card="next"'),urgent.indexOf('data-finance-card="shift"'));
 assert.ok(rows.indexOf("Patient B")<rows.indexOf("Patient A"),"emergencies first, as drawn");
 assert.match(rows,/Emergency/);assert.match(urgent,/1 emergency</);assert.match(urgent,/1 emergency patient waiting/);assert.match(urgent,/Treat first, pay after/);
 const fr=cashier({...base,unpaid:R({total:3,items:items.map(r=>({...r,emergency:r.patientRef==="p2"}))})},"fr");
 assert.match(fr,/Urgence/);assert.match(fr,/Soigner d’abord, payer après/);
});
test("cashier, billing officer and finance manager sidebars are the drawn ones, in the drawn order, English and French",()=>{
 const nav=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/role-nav.json"),"utf8"));
 const like=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/job-nav.json"),"utf8")).like;
 const shell=readFileSync(path.join(root,"apps/web/components/app-shell/AppShell.tsx"),"utf8");
 const icons=shell.match(/const DRAWN_ICONS:Record<string,LucideIcon>=\{([^}]*)\}/)[1].split(",").map(x=>x.split(":")[0].trim()).concat(readFileSync(path.join(root,"apps/web/components/app-shell/drawn-icons.mjs"),"utf8").match(/MORE_DRAWN_ICONS=Object\.freeze\(\{([^}]*)\}/)[1].split(",").map(x=>x.split(":")[0].trim()));
 // Updated 2026-12-13 (exact pass): Stock requests is drawn below Help ("after", as on the other drawn menus); Price list, Reports, Help and
 // Stock requests open the drawn billing pages.
 // 2 January 2027: the billing officer has Approvals (rights unchanged); Expenses shows to a cashier or billing officer picked to pay supplier bills ("when").
 const plan={R25:[["Cashier",["Cashier desk","Receipts & refunds","My shift","Expenses","Check a document","Price list","Reports","Help"]]],
  R26:[["Billing",["Patient accounts","Charges","Invoices","Approvals","Expenses","Price list","Reports","Help"]]],
  "JOB-FINANCEMANAGER":[["Finance",["Approvals"]],["Billing",["Patient accounts","Invoices","Receipts & refunds","My shift","Price list"]],["Insurance",["Cover & permission","Claims","Insurers & rules"]],
   ["Books",["Ledger","Expenses","Opening stock","Bank reconciliation","Reports","Former system records","Billing setup","Help"]]]};
 const B="/workforce/billing/billing-account?tab=";
 assert.equal(like["JOB-CASHIER"],"R25");assert.equal(like["JOB-BILLINGANDINSURANCEOFFICER"],"R26");
 for(const [key,sections] of Object.entries(plan)){
  const menu=nav.drawn[key];assert.ok(menu&&typeof menu==="object",key);
  assert.equal(menu.home.en,"My work");assert.equal(menu.home.fr,"Mon travail");assert.equal(menu.help,false,key+": Help is a drawn item, not the foot");
  assert.deepEqual(menu.sections.map(s=>[s.en,s.items.map(i=>i.en)]),sections,key);
  assert.deepEqual(menu.after.map(i=>[i.en,i.fr,i.href,i.area]),[["Stock requests","Demandes de stock",B+"stock-requests","M22.request"],
   // 24 December 2026: the finance manager is the only job that may close a stores recall.
   ...(key==="JOB-FINANCEMANAGER"?[["Recall and quarantine","Rappel et quarantaine","/workforce/stores/recall-and-quarantine","M22"]]:[])].flatMap(x=>x[0]==="Recall and quarantine"?[["Approval queue","File d’approbation","/workforce/stores/approval-queue","M22"],x]:[x]),key);
  const by=Object.fromEntries(menu.sections.flatMap(s=>s.items).map(i=>[i.en,i]));
  assert.equal(by.Reports.href,B+"reports");assert.equal(by.Help.href,B+"help");assert.equal(by["Price list"].href,B+"prices");
  if(by["Billing setup"])assert.deepEqual(by["Billing setup"].ids,["M19-S08"]);
  for(const item of [...menu.sections.flatMap(s=>s.items),...menu.after]){
   assert.ok(typeof item.fr==="string"&&item.fr.length>0,key+" "+item.en+": French label");
   assert.ok(icons.includes(item.icon),key+" "+item.en+": icon "+item.icon+" is drawn by the shell");
   assert.ok((item.ids&&item.ids.length)||(item.href&&item.area),key+" "+item.en+": opens a page or an address of an open area");
  }
 }
});
// The drawn billing pages themselves are checked in tests/cx_pages.test.mjs and tests/m19_billing_frontend.test.mjs.
test("billing pages carry the drawn page names, documents come first in Reports, and stock requests are the department's own",()=>{
 const b=path.join(root,"apps/web/components/billing-and-cashier");const read=f=>readFileSync(path.join(b,f),"utf8");const pages=read("DrawnPages.tsx");
 for(const [f,name] of [["CashierDesk","Cashier desk"],["ReceiptsRefunds","Receipts & refunds"],["CheckDocument","Check a document"],["PriceListPage","Price list"],["Setup","Billing setup"],["Reports","Reports"],["Accounts","Patient accounts"],["Accounts","Invoices"],["Books","Bank reconciliation"]])
  assert.ok(read("cx/"+f+".tsx").includes('w("'+name+'")'),name);
 assert.match(read("../app-shell/ShellControls.tsx"),/export const DrawnSidebar=createContext\(false\)/);
 assert.match(read("../app-shell/AppShell.tsx"),/<DrawnSidebar\.Provider value=\{state\.signedIn\}>/);
 const i18n=readFileSync(path.join(root,"apps/web/lib/billing-and-cashier/i18n.ts"),"utf8");
 const keys=lang=>[...i18n.split("const fr")[lang==="en"?0:1].matchAll(/"(dw\.[^"]+)":/g)].map(m=>m[1]).sort();
 assert.deepEqual(keys("fr"),keys("en"));
 // Reports: documents first, then issued documents, then the charts; nothing is drawn from an example
 const rp=read("cx/Reports.tsx");const order=["Documents to preview and print","Issued documents and reprints","Charts and figures"].map(x=>rp.indexOf('w("'+x+'")'));assert.ok(order.every(x=>x>0));assert.deepEqual([...order].sort((a,c)=>a-c),order);
 assert.doesNotMatch(pages,/"(POST|PUT|PATCH|DELETE)"/,"the drawn pages only read");
 assert.match(pages,/\["P11","Payment receipt","Reçu de paiement","80mm",true,\["C","F"\]\]/);
 // Stock requests (total-cashier): the drawn page reads the department's own requests from the stock request service (scope=mine); nothing is kept in the browser.
 const st=read("cx/Stock.tsx");assert.match(st,/listRequests\(\{scope:"mine"\}\)/);assert.doesNotMatch(st,/localStorage/);assert.doesNotMatch(pages,/function StockRequestsScreen/);
});
test("received today counts deposits, and says what was given back only when money went back",()=>{
 const day=R({...totals.data,currencies:[{...totals.data.currencies[0],todayDepositsMinor:50000,todayDepositReceipts:2,todayGivenBackMinor:2000}]});
 const html=cashier({...base,totals:day});assert.match(html,/1\s300\s000\sFCFA/);assert.match(html,/252 receipts · given back: 2\s000\sFCFA/);
 assert.match(cashier({...base,totals:day},"fr"),/252 reçus · rendu\s?: 2\s000\sFCFA/);
 assert.doesNotMatch(cashier(base),/given back/);
});
test("cashier home: Resume payment opens the receipts while a payment waits for an answer; without one it is closed and says so",()=>{
 const src={...cur,...base};
 const part=html=>html.match(/<(a|button)[^>]*data-finance-action="resume"[^>]*>/)?.[0]??"";
 const none=part(cashier({...src,payments:R([])}));assert.match(none,/^<button/);assert.match(none,/No payment is waiting for an answer\./);
 const one=part(cashier({...src,payments:R([{paymentId:"p1",status:"UNKNOWN_PENDING_LOOKUP",amountMinor:1,currency:"XAF",createdAt:NOW.toISOString()}])}));assert.match(one,/^<a/);assert.match(one,/href="\/workforce\/billing\//);
});
test("billing officer home: drafts and disputes open the invoices on that filter",()=>{
 const html=renderToStaticMarkup(React.createElement(BillingOfficerHomeView,{lang:"en",statuses:open,now:NOW,src:{uninvoiced:R({items:[]}),drafts:R([{}]),disputes:R([]),debt:R({items:[]})},refresh(){}}));
 assert.equal(html.split("invoice-review-and-issue?view=draft").length-1,2);assert.ok(html.includes("invoice-review-and-issue?view=disputed"));
});
