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
// Added 2026-12-13 (side-by-side check against the drawing): six quick actions, the last "Print a report" opening the cashier's drawn Reports page.
test("cashier home: the six drawn quick actions, Print a report last, opening the drawn Reports page",()=>{
 for(const [lang,words] of [["en",["Take a payment","My shift","Reprint or refund","Check a price","Cover & permission","Print a report"]],["fr",["Encaisser un paiement","Ma session de caisse","Réimprimer ou rembourser","Vérifier un prix","Couverture et accord","Imprimer un rapport"]]]){
  const html=cashier(base,lang),start=html.indexOf('data-finance-card="quick"'),quick=html.slice(start,html.indexOf("</ul>",start));
  assert.deepEqual([...quick.matchAll(/<span>([^<]*)<\/span><\/a>/g)].map(m=>m[1].replaceAll("&amp;","&")),words,lang);
  assert.match(quick,/<a[^>]*href="\/workforce\/billing\/billing-account\?tab=reports"[^>]*>[\s\S]*?<span>(?:Print a report|Imprimer un rapport)<\/span><\/a><\/li>$/);
 }
 // Without billing open to the session the action is not offered (a home grants nothing).
 assert.doesNotMatch(cashier(base,"en",{M20:"available",M28:"available"}),/Print a report/);
});
test("cashier home: with categories in the read, the chart shows them",()=>{
 const items=unpaid.data.items.map((r,i)=>({...r,orderCategory:i?"LAB_TEST":"CONSULTATION"}));
 const html=cashier({...base,unpaid:R({total:2,items})});
 assert.match(html,/Consultation/);assert.match(html,/Laboratory/);assert.doesNotMatch(html,/does not say which service/);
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
 const src={...cur,payments,refunds:R([{refundId:"r1",amountMinor:2000,currency:"XAF",requestedBy:"x"}]),discounts:R([]),debt:R({items:[]}),expenses:R({items:[{totalMinor:304500,currency:"XAF",dueDate:"2026-12-01"}]}),
  reconciliations:R({items:[{status:"OPEN"}]}),shifts:R([]),trial:R([{accountCode:"5711",name:"Cash",debitMinor:5000,creditMinor:0,currency:"XAF"},{accountCode:"4111",name:"Patients",debitMinor:9000,creditMinor:0,currency:"XAF"}]),
  disputes:R([{status:"OPEN"}]),tariffs:R([{status:"DRAFT"}]),serviceTariffs:R([]),claims:{phase:"off"},auths:{phase:"off"}};
 const html=renderToStaticMarkup(React.createElement(FinanceManagerHomeView,{lang:"fr",statuses:{M19:"available"},now:NOW,src,refresh(){}}));
 assert.match(html,/À traiter : 1 facture contestée/);assert.match(html,/Remboursement/);assert.match(html,/1 en retard/);
 assert.match(html,/5711 Cash/);assert.doesNotMatch(html,/4111 Patients/);
 for(const k of ['data-finance-card="decision"','data-finance-card="closing"','data-finance-chart="received7"','data-finance-chart="held"','data-finance-card="receipts"'])assert.match(html,new RegExp(k));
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
 assert.match(next,/Laboratory[\s\S]*Pharmacy[\s\S]*14,000\sFCFA/,"both services of patient A, balance summed");
 assert.match(next,/<svg/,"each service chip has its drawn icon");
 assert.match(plain,/3 bills/,"no emergency field in the read: the figure keeps the bill count");
 assert.doesNotMatch(plain,/Emergency|emergency patient/,"no patient is marked an emergency without the read saying so");
 const urgent=cashier({...base,unpaid:R({total:3,items:items.map(r=>({...r,emergency:r.patientRef==="p2"}))})});
 const rows=urgent.slice(urgent.indexOf('data-finance-card="next"'),urgent.indexOf('data-finance-card="shift"'));
 assert.ok(rows.indexOf("Patient B")<rows.indexOf("Patient A"),"emergencies first, as drawn");
 assert.match(rows,/Emergency/);assert.match(urgent,/1 emergency</);assert.match(urgent,/1 emergency patient waiting/);assert.match(urgent,/Treat first, pay after/);
 const fr=cashier({...base,unpaid:R({total:3,items:items.map(r=>({...r,emergency:r.patientRef==="p2"}))})},"fr");
 assert.match(fr,/Urgence/);assert.match(fr,/Soigner d’abord, payer ensuite/);
});
test("cashier, billing officer and finance manager sidebars are the drawn ones, in the drawn order, English and French",()=>{
 const nav=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/role-nav.json"),"utf8"));
 const like=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/job-nav.json"),"utf8")).like;
 const shell=readFileSync(path.join(root,"apps/web/components/app-shell/AppShell.tsx"),"utf8");
 const icons=shell.match(/const DRAWN_ICONS:Record<string,LucideIcon>=\{([^}]*)\}/)[1].split(",").map(x=>x.split(":")[0].trim());
 // Updated 2026-12-13 (exact pass): Stock requests is drawn below Help ("after", as on the other drawn menus); Price list, Reports, Help and
 // Stock requests open the drawn billing pages.
 const plan={R25:[["Cashier",["Cashier desk","Receipts & refunds","My shift","Check a document","Price list","Reports","Help"]]],
  R26:[["Billing",["Patient accounts","Charges","Invoices","Price list","Reports","Help"]]],
  "JOB-FINANCEMANAGER":[["Finance",["Approvals"]],["Insurance",["Cover & permission","My shift","Receipts & refunds","Price list","Invoices","Claims","Insurers & rules"]],
   ["Books",["Ledger","Expenses","Bank reconciliation","Reports","Billing setup","Help"]]]};
 const B="/workforce/billing/billing-account?tab=";
 assert.equal(like["JOB-CASHIER"],"R25");assert.equal(like["JOB-BILLINGANDINSURANCEOFFICER"],"R26");
 for(const [key,sections] of Object.entries(plan)){
  const menu=nav.drawn[key];assert.ok(menu&&typeof menu==="object",key);
  assert.equal(menu.home.en,"My work");assert.equal(menu.home.fr,"Mon travail");assert.equal(menu.help,false,key+": Help is a drawn item, not the foot");
  assert.deepEqual(menu.sections.map(s=>[s.en,s.items.map(i=>i.en)]),sections,key);
  assert.deepEqual(menu.after.map(i=>[i.en,i.fr,i.href,i.area]),[["Stock requests","Demandes de stock",B+"stock-requests","M19"]],key);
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
test("billing pages carry the drawn page names and the line under them, in English and French",()=>{
 const b=path.join(root,"apps/web/components/billing-and-cashier");
 const {drawnHead}=load(path.join(b,"drawn-heads.ts"));
 assert.equal(drawnHead("S04","en").title,"Cashier desk");assert.equal(drawnHead("S04","fr").title,"Guichet de caisse");
 assert.equal(drawnHead("S06","en").title,"Receipts & refunds");assert.equal(drawnHead("verify","en").title,"Check a document");
 // Updated 2026-12-13 (exact pass): Price list and Billing setup are two drawn pages (the finance manager's menu has both).
 assert.equal(drawnHead("prices","en").title,"Price list");assert.equal(drawnHead("prices","fr").title,"Liste des prix");
 assert.equal(drawnHead("setup","en").title,"Billing setup");
 assert.equal(drawnHead("reports","en").title,"Reports");assert.equal(drawnHead("help","en").sub,"How to do the common tasks");assert.equal(drawnHead("stock","fr").title,"Demandes de stock");
 assert.match(drawnHead("ledger","en").sub,/never edited/);
 const bench=readFileSync(path.join(b,"BillingWorkbench.tsx"),"utf8");
 assert.match(bench,/<div className=\{drawn\.head\} data-drawn-head>/);
 assert.match(readFileSync(path.join(b,"ExpensesReconciliationScreen.tsx"),"utf8"),/v === "reconciliation"/,"Bank reconciliation opens the reconciliation view");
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
 // Expenses and Bank reconciliation are separate drawn pages: no sub-view strip; the forms open from the drawn "New bill" and "New" buttons
 const exp=read("ExpensesReconciliationScreen.tsx");
 assert.doesNotMatch(exp,/role="tablist"/);
 assert.match(exp,/\{newBill && \(/);assert.match(exp,/\{newRec && \(/);
 // nothing that existed disappeared: the aging detail tables and every bill action stay
 for(const id of ["ar-aging-t","ap-aging-t","exp-new-t","rec-new-t"])assert.ok(exp.includes(id),id);
 for(const a of ["expenses/${e.expenseId}/approve","print/expenses/","expenses/${payDlg.expenseId}/pay","reconciliations/${closeDlg.reconciliationId}/close"])assert.ok(exp.includes(a),a);
 // a copy after the first carries the drawn DUPLICATE mark over the stored paper, and the paper width is a preview choice
 const pv=read("PrintPreview.tsx");
 assert.match(pv,/doc\.duplicate&&<div className=\{drawn\.pvMark\} aria-hidden="true">/);
 assert.match(pv,/const PAPERS=\["A4","A5","80mm"\]/);
 // no edit or delete of a payment was added
 assert.doesNotMatch(read("Screens.tsx"),/"(PUT|PATCH|DELETE)","payments\//);
});
test("drawn page bodies: one list card per page, the drawn charts read real endpoints, and a chart without data says it is not built",()=>{
 const b=path.join(root,"apps/web/components/billing-and-cashier");const read=f=>readFileSync(path.join(b,f),"utf8");
 const kit=read("DrawnKit.tsx");
 for(const part of ["export function DList","export function DBars","export function DRing","export function NotBuilt"])assert.ok(kit.includes(part),part);
 // Approvals: discounts and refunds in one drawn list with state chips; the discount decision stays a second-person action
 const ap=read("ApprovalsScreen.tsx");
 assert.match(ap,/<DList id="approvals"/);assert.match(ap,/charges\/" \+ dlg\.row\.chargeId \+ "\/discount\/decision"/);assert.match(ap,/payments", \{signal: s, query: \{status: "UNKNOWN_PENDING_LOOKUP"\}\}/);
 assert.match(ap,/<NotBuilt text=\{x\.creditNotBuilt\}/);
 // the deposits-touched screens only gain one mounted insight each (DrawnInsights.tsx), so the deposit work is untouched
 const sc=read("Screens.tsx");
 for(const i of ["AccountsInsight","ChargesInsight","InvoicesInsight","ReceiptsInsight","ShiftInsight"])assert.equal((sc.match(new RegExp("<"+i+"/>","g"))||[]).length,1,i);
 const ins=read("DrawnInsights.tsx");
 assert.doesNotMatch(ins,/"(POST|PUT|PATCH|DELETE)"/,"the insights only read");
 assert.match(ins,/never add two currencies together|never adds? two currencies/);
 // insurance pages: drawn names, restricted-module note, the workflow pages kept as tabs of the drawn page
 // the drawn list and form bodies of the Screens.tsx pages: search and state chips with counts, person cells, forms behind the drawn buttons
 assert.match(sc,/<DFilter label=\{t\("s01\.list"\)\}/);assert.match(sc,/<DFilter label=\{t\("s03\.list"\)\}/);assert.match(sc,/<DFilter label=\{dw\.receipts\}/);
 assert.match(sc,/\{openForm&&<>\r?\n  <section className=\{styles\.panel\} aria-labelledby="s01-open">/,"Open account opens the form");
 assert.match(sc,/<HeadActions><button type="button" className="button-primary" aria-expanded=\{openForm\}/,"Open account is a drawn head action");
 assert.match(sc,/onClick=\{\(\)=>flow\.go\("folios"\)\}><BedDouble aria-hidden="true"\/>\{dw\.chargeWardDays\}/);
 // accounts and invoices: the chips set the service's state filter, the list is read a page at a time with "Load more", and no chip claims a total the page has not read
 assert.match(sc,/call\("GET","accounts",\{signal:s,query:\{status:status\|\|undefined,limit:accLimit\}\}\)/);
 assert.match(sc,/call\("GET","invoices",\{signal:s,query:\{status:status\|\|undefined,limit:invLimit\}\}\)/);
 assert.equal((sc.match(/<LoadMore /g)||[]).length,2);assert.doesNotMatch(sc,/count:\((accounts|list)\.data/);
 assert.match(kit,/\{c\.count!==undefined&&<em>/);assert.match(kit,/"Afficher plus":"Load more"/);
 assert.match(sc,/<h2 id="s04-u">\{dw\.whoWaiting\}<\/h2>/);assert.match(sc,/\{label\}<em>\{count\}<\/em>/);assert.match(sc,/title=\{dw\.toCollect\}/);
 assert.match(sc,/<details className=\{drawn\.more\}><summary>\{dw\.chargeLists\}<\/summary><CaptureLists\/><\/details>/,"the charge lists stay reachable on the desk");
 assert.equal((sc.match(/<CaptureLists\/>/g)||[]).length,2,"Charges shows the two lists first, as drawn");
 assert.match(sc,/<h2 className=\{drawn\.listTitle\} id="s07-l">\{dw\.earlierShifts\}<\/h2>/);assert.match(sc,/\{noOpenShift&&<DNote tone="warn"/);
 assert.doesNotMatch(sc,/export function PriceList\(\)/,"the old Price list was deleted (owner order 13 Dec 2026)");assert.match(sc,/<DTabs label=\{t\("setup\.kind"\)\}/);
 // nothing the screens could do disappeared: every write they sent is still there
 for(const w of ['"POST","accounts"','"POST","charges"','"POST","shifts"','payments/"+pay+"/refunds','print/daily-reports','invoices/"+sel+"/issue','folios/${r.accountId}/interim-bill',
  'call("POST",configPath(kind),{body})','${configPath(dlg!.kind)}/${encodeURIComponent(dlg!.key)}/${dlg!.op}','"print/shifts/"+printId','ModuleSettingsPanel base="/api/billing-and-cashier/proxy/settings"'])assert.ok(sc.includes(w),w);
 const m20=readFileSync(path.join(root,"apps/web/components/insurance/InsuranceWorkbench.tsx"),"utf8");
 assert.match(m20,/Cover & permission/);assert.match(m20,/Couverture et accord/);assert.match(m20,/className=\{drawn\.tabs\}/);
});

// Exact pass (13 Dec 2026): the deviations of the first drafts are gone. No tab strip under a drawn sidebar; drawn head actions; every list in
// table.list-rows; the drawn Price list, Billing setup, Reports, Help and Stock requests pages; the drawn words in the billing dictionary.
test("exact pass: no strip under a drawn sidebar, drawn head actions, the drawn pages, list-rows everywhere, words in the dictionary",()=>{
 const b=path.join(root,"apps/web/components/billing-and-cashier");const read=f=>readFileSync(path.join(b,f),"utf8");
 const bench=read("BillingWorkbench.tsx"),sc=read("Screens.tsx"),pages=read("DrawnPages.tsx"),kit=read("DrawnKit.tsx");
 assert.match(bench,/const strip=drawnMenu\?\[\]:TABS\.filter\(x=>!DRAWN_ONLY\.includes\(x\)/,"the drawing has no tab strip");
 assert.match(bench,/<div className=\{drawn\.acts\} ref=\{setActs\} data-drawn-actions\/>/);assert.match(bench,/<HeadSlot\.Provider value=\{acts\}>/);
 assert.match(bench,/\{tab==="S05"&&<><S05\/>\{drawnMenu&&tabAllowed\("S06",perms\)&&<S06\/>\}<\/>\}/,"refunds follow the receipts on the drawn page");
 for(const x of ["<PriceList/>","<ReportsScreen/>","<HelpScreen/>","<StockRequestsScreen/>"])assert.ok(!bench.includes(x),x+" deleted by owner order");
 assert.match(read("../app-shell/ShellControls.tsx"),/export const DrawnSidebar=createContext\(false\)/);
 assert.match(read("../app-shell/AppShell.tsx"),/<DrawnSidebar\.Provider value=\{!!drawn\}>/);
 assert.match(kit,/export function HeadActions/);assert.match(kit,/createPortal\(children,el\)/);
 // every table of these pages is the one list design (S02 account charges, invoice lines, refunds, deposit refunds, shifts, receipts, setup, prices)
 assert.doesNotMatch(sc,/className=\{styles\.table\}/);assert.ok((sc.match(/<table className="list-rows">/g)||[]).length>=12);
 assert.doesNotMatch(sc,/const DRAWN_WORDS/);
 const i18n=readFileSync(path.join(root,"apps/web/lib/billing-and-cashier/i18n.ts"),"utf8");
 const keys=lang=>[...i18n.split("const fr")[lang==="en"?0:1].matchAll(/"(dw\.[^"]+)":/g)].map(m=>m[1]).sort();
 assert.deepEqual(keys("fr"),keys("en"));for(const k of sc.match(/dw\.[a-zA-Z]+/g).filter(k=>k!=="dw."))assert.ok(keys("en").includes(k),k);
 // Price list: the drawn page is cx/PriceListPage.tsx (tests/cx_pages.test.mjs).
 // Billing setup: the drawn tabs and sections
 assert.match(sc,/\["tender-types","waysToPay"\]/);for(const k of ["servicesAuto","templates","moduleSettings"])assert.ok(sc.includes("dw."+k),k);
 // Reports: documents first, then issued documents, then the charts; nothing is drawn from an example
 const rp=read("cx/Reports.tsx");const order=["Documents to preview and print","Issued documents and reprints","Charts and figures"].map(x=>rp.indexOf('w("'+x+'")'));assert.ok(order.every(x=>x>0));assert.deepEqual([...order].sort((a,c)=>a-c),order);
 assert.doesNotMatch(pages,/"(POST|PUT|PATCH|DELETE)"/,"the drawn pages only read");
 assert.match(pages,/\["P11","Payment receipt","Reçu de paiement","80mm",true,\["C","F"\]\]/);
 // Stock requests (total-cashier): the drawn page reads the stock office's own requests (M22 STOCK_REQUEST); nothing is kept in the browser.
 const st=read("cx/Stock.tsx");assert.match(st,/recordType==="STOCK_REQUEST"/);assert.doesNotMatch(st,/localStorage/);assert.doesNotMatch(pages,/function StockRequestsScreen/);
});
