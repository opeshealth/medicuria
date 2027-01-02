"use client";
/**
 * Reports, as drawn (PAGES["Reports"]): Export to Excel and Print in the head; "Documents to preview and print" first, then "Issued documents
 * and reprints", then "Charts and figures" with the job's tabs (Cashier: Today, By way of paying, By service, Refunds & cancellations; Billing
 * officer: By service, Money owed, Insurance, Not invoiced; Finance manager: Today, By way of paying, By service, Money owed, Insurance,
 * Refunds & cancellations). Figures come only from the billing service's reads, within one currency; the drawing's "sample history" note is
 * not shown because nothing here is a sample. The money of a chosen period opens "Charts and figures"; Export and Print in the head give those
 * figures (the list of document names is not a report).
 * The period chosen above the tabs is also the period of "By service", "By way of paying" and "By cashier": each has its table with Print (the one
 * print engine, hospital letterhead) and Export. "Money owed" lists everyone who owes with "See all". "Today" stays today.
 */
import {shownPatientNumber} from "../../../lib/registry/patient-number.mjs";
import {Fragment,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import {ArrowRight,Banknote,Calculator,ChartColumn,Clock,Coins,Eye,FileSearch,FileText,List as ListIcon,PiggyBank,Printer,ReceiptText,Siren,TrendingUp,Undo2,Users,X} from "lucide-react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {useMayReadAny} from "../../../lib/app-shell/viewer-access";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {api} from "../../../lib/insurance/client";
import {everyClaim} from "../../../lib/insurance/every-claim";
import {call,search} from "../../../lib/billing-and-cashier/client";
import {insuranceCodeLabel,insuranceRefusal} from "../../../lib/insurance/settings";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {readNamesTogether} from "../../../lib/registry/names-together";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {dayWords} from "../../dashboards/cashier/finance-home";
import {useBilling,useBillingFlow} from "../ui";
import type {PrintedDoc} from "../../../lib/billing-and-cashier/printed-doc";
import {DOCS,DOC_PAGES,reportJob} from "../DrawnPages";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {Actions,Badge,Btn,Card,Chart,Cols,Donut,Form,Grid2,HBars,Head,Kpis,Line,Note,Page,Tabs,useToast} from "./Kit";
import type {Act,Field} from "./Kit";
import {agesOf,owedByAge} from "../../../lib/billing-and-cashier/hospital-choices";
import {hoursOf} from "../../../lib/billing-and-cashier/receipt-state";
import {mainTotals,periodTotalsOf,receiptsToday,totalsOf} from "../../../lib/billing-and-cashier/totals";
import {debtOf,owedOf} from "../../../lib/billing-and-cashier/debt";
import {refundTotalsOf} from "../../../lib/billing-and-cashier/given-back";
import type {CurrencyTotals,PeriodTotals} from "../../../lib/billing-and-cashier/totals";
import {catOf,listOf,numv,stateWord,str,useEvery,useFmt,useGet,useStaffName,useTenders} from "./data";
import {refusal} from "./CashierDesk";
import {Preview,usePrint} from "./Preview";
import {InFrontDialog} from "../../dashboards/kit";
import {useMoneyPeriod} from "../../office-reports/MoneyPeriod";
import {SheetActions,SheetCard} from "../../office-reports/OfficeReports";
import type {Sheet} from "../../office-reports/OfficeReports";
import {daysIn} from "../../statistics/periods";
import type {Range} from "../../statistics/periods";
import {decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import type {Row as R} from "./data";
import {useW} from "./words";
import {isCounterSale,patientRefOf,saleCustomer} from "../../../lib/billing-and-cashier/counter-sale";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

const TABS:Record<"C"|"B"|"F",string[]>={C:["Today","By way of paying","By service","By cashier","Refunds & cancellations"],B:["By service","Money owed","Insurance","Not invoiced"],
 F:["Today","By way of paying","By service","By cashier","Money owed","Insurance","Refunds & cancellations"]};
const SUB:Record<"C"|"B"|"F",string>={C:"Money received by all cashiers",B:"Accounts, invoices and claims",F:"The whole hospital"};
/** Stored copies read at a time on "Issued documents and reprints". */
const DOC_PART=50;
const main=(rows:R[])=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=str(r.currency);if(k)m[k]=(m[k]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
/** Drawn document code -> the print action below that makes its copy (PrintApi + the drawn Preview). */
const DOC_ACT:Record<string,string>={"DOC-M19-13":"trialbalance","DOC-M19-15":"exitpass","DOC-M19-16":"proforma","DOC-M19-17":"instalment","DOC-M19-18":"exemption-cert","DOC-M19-19":"billetage","DOC-M19-20":"cashbook","DOC-M19-21":"depslip","DOC-M19-22":"pettycash","DOC-M19-23":"agedbalance","DOC-M19-24":"bankrec","DOC-M19-25":"insurerbatch","DOC-M19-26":"ledstmt","DOC-M19-27":"ledstmt","DOC-M19-28":"ledstmt","DOC-M19-29":"ledstmt","DOC-M19-30":"pricelist","DOC-M20-01":"eligibility","DOC-M20-02":"priorauth","DOC-M20-03":"claimform","DOC-M20-07":"remittance"};
/** A paper that is printed from a record on another page of this desk: its row opens that page (the billing tab and the page's drawn name). */
const DOC_WHERE:Record<string,[string,string]>={"DOC-M19-10":["S05","Receipts & refunds"],"DOC-M19-11":["S01","Patient accounts"],"DOC-M19-12":["S01","Patient accounts"],"DOC-M19-14":["expenses","Expenses"]};

export function Reports(){
 const w=useW();const mayRead=useMayReadAny();const {lang}=useBilling();const zone=useFacilityProfile().timeZone;const flow=useBillingFlow();const job=reportJob(flow.can,useSidebarRoutes());
 // The buttons that print a chosen record straight from this page are not drawn: shown only when the hospital asks for them (M19 setting, default 0).
 const cfg=useGet<{settings?:{key?:string;value?:unknown}[]}>("settings");
 const shortcuts=numv((cfg.data?.settings??[]).find(x=>x.key==="reports_show_print_shortcuts")?.value)===1;
 const [paper,setPaper]=useState<{page:string;title:string;code:string}|null>(null);
 const docName=(code:unknown)=>{const d=DOCS.find(x=>x[0]===str(code));return d?(lang==="fr"?d[2]:d[1]):str(code)||"—";};
 const [tab,setTab]=useState(TABS[job][0]);
 const docs=DOCS.filter(d=>d[5].includes(job));
 const [docOpen,setDocOpen]=useState<string|null>(null);const [reprint,setReprint]=useState<{d:PrintedDoc;title:string}|null>(null);
 // Stored copies, newest first, in parts (GET verify?limit=&offset=): the first part with the page, the next ones with "Load more". The service
 // says how many there are in all; an older service says nothing and gives its newest 20, and then no "Load more" is offered.
 const issued=useGet<{recent?:unknown[];recentTotal?:unknown}>("verify",{limit:DOC_PART,offset:0});
 const [older,setOlder]=useState<R[]>([]);const [moreBusy,setMoreBusy]=useState(false);const [moreFailed,setMoreFailed]=useState(false);
 const recent=[...listOf(issued.data?.recent),...older].filter((r,i,l)=>!str(r.documentId)||l.findIndex(x=>str(x.documentId)===str(r.documentId))===i);
 const recentTotal=issued.data?.recentTotal==null||!Number.isFinite(Number(issued.data.recentTotal))?null:Number(issued.data.recentTotal);
 const loadMore=async()=>{setMoreBusy(true);setMoreFailed(false);
  const r=await call<{recent?:unknown[]}>("GET","verify",{query:{limit:DOC_PART,offset:listOf(issued.data?.recent).length+older.length}});setMoreBusy(false);
  if(!r.ok){setMoreFailed(true);return;}setOlder(o=>[...o,...listOf(r.data?.recent)]);};
 const recentNames=usePatientNames(recent.map(patientRefOf));const recentName=(r:R)=>saleCustomer(r,lang)||(patientRefOf(r)?recentNames(r.patientRef):"");
 const money=useMoneyPeriod();
 // The finance home's "Still owed" opens this page on the money owed and the list of everyone who owes (?view=owed).
 const [owedAsked,setOwedAsked]=useState(false);
 useEffect(()=>{if(typeof window==="undefined"||new URL(fullAddress().href).searchParams.get("view")!=="owed"||!TABS[job].includes("Money owed"))return;setTab("Money owed");setOwedAsked(true);},[job]);
 // Issued documents: what is typed is looked for in the rows the service gave (number, kind, patient).
 const [docQ,setDocQ]=useState("");const asked=docQ.trim().toLowerCase();
 const found=asked?recent.filter(r=>[str(r.documentNumber),str(r.documentId).slice(0,8),docName(r.docCode),str(r.docCode),recentName(r)].join(" ").toLowerCase().includes(asked)):recent;
 // The list of papers is long: the first ones show, the others open with one button, so that the figures are not far down the page.
 const [allDocs,setAllDocs]=useState(false);const FIRST=8;
 return <Page>
  <Head icon={<ChartColumn/>} title={w("Reports")} sub={w(SUB[job])+", "+dayWords(new Date(),lang==="fr"?"fr":"en",zone)}>
   <SheetActions sheet={money.sheet} period={money.period} lang={money.lang}/>
  </Head>
  {mayRead("billing")&&<div className="cx-row">
   <PrintListLink list="billing-payments-day" label={["Payments of a day","Paiements du jour"]}/><PrintListLink list="billing-payments-month" label={["Payments of a month","Paiements du mois"]}/>
   <PrintListLink list="billing-shifts" label={["Cashier shifts","Postes de caisse"]}/><PrintListLink list="billing-unpaid" label={["Unpaid bills","Factures impayées"]}/>
   <PrintListLink list="billing-refunds" label={["Refunds and discounts","Remboursements et remises"]}/></div>}
  <section className="cx-card"><h2>{w("Documents to preview and print")}</h2><small>{w("Every paper this job produces. “To be built” means the platform does not print it yet.")}</small>
   <table className={"list-rows cx-tb"}><caption className="sr">{w("Documents to preview and print")}</caption><thead><tr><th scope="col">{w("Code")}</th><th scope="col">{w("Document")}</th><th scope="col">{w("Paper")}</th><th scope="col">{w("In platform")}</th><th scope="col"><span className="sr">{w("Preview")}</span></th></tr></thead>
    <tbody>{(allDocs?docs:docs.slice(0,FIRST)).map(([code,en,fr,paper,yes],k)=>{const page=code!=="NEW"?DOC_PAGES[code]:undefined;return <tr key={code+k}><td data-l={w("Code")}><code>{code}</code></td><td data-l={w("Document")}><b>{en}</b><small>{fr}</small></td><td data-l={w("Paper")}>{paper}</td>
     <td data-l={w("In platform")}><span className={"pill "+(yes?"ok":"warn")}>{yes?w("Yes"):w("To build")}</span></td>
     {/* A paper the service makes from a record comes before the catalogue's specimen of it, so every print form stays reachable from its own row. */}
     <td>{DOC_ACT[code]?<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} onClick={()=>setDocOpen(DOC_ACT[code])}/>:page?<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} onClick={()=>setPaper({page,title:docName(code),code})}/>
      :DOC_WHERE[code]?<Btn label={w("Printed on:")+" "+w(DOC_WHERE[code][1])} icon={<ArrowRight aria-hidden="true"/>} onClick={()=>flow.go(DOC_WHERE[code][0])}/>:<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} disabled reason={w("Not available yet: the platform has no blank copy of this paper.")}/>}</td></tr>;})}</tbody></table>
   {docs.length>FIRST&&<p><button type="button" className="button-secondary" aria-expanded={allDocs} onClick={()=>setAllDocs(x=>!x)}><FileText aria-hidden="true"/>{allDocs?w("Show fewer documents"):w("Show all documents")+" ("+docs.length+")"}</button></p>}</section>
  <DrawnDocActs open={docOpen} setOpen={setDocOpen} shortcuts={shortcuts}/>
  <section className="cx-card"><h2>{w("Issued documents and reprints")}</h2>
   {recent.length>0&&<div className="cx-row between"><label>{w("Search")} <input className="in" type="search" autoComplete="off" maxLength={80} value={docQ} placeholder={w("Number, kind or patient")} onChange={e=>setDocQ(e.target.value)}/></label>
    <Btn label={w("Find an older document")} icon={<FileSearch aria-hidden="true"/>} onClick={()=>flow.go("verify")}/></div>}
   {recent.length>0&&<small role="status">{asked?found.length+" / ":""}{recent.length}{recentTotal!==null?" / "+Math.max(recentTotal,recent.length):""} · {w(recentTotal===null?"The newest stored copies are listed. An older one is found by its number on Check a document.":"Stored copies, newest first. The search looks in the copies read so far.")}</small>}
   {recent.length?<table className={"list-rows cx-tb"}><caption className="sr">{w("Issued documents and reprints")}</caption><thead><tr><th scope="col">{w("Number")}</th><th scope="col">{w("Kind")}</th><th scope="col">{w("Patient")}</th><th scope="col">{w("Copies")}</th><th scope="col"><span className="sr">{w("Reprint")}</span></th></tr></thead>
    <tbody>{found.length===0&&<tr><td colSpan={5}>{w("Nothing to show.")}</td></tr>}{found.map((r,k)=><tr key={str(r.documentId)||k}><td data-l={w("Number")}>{str(r.documentNumber)||str(r.documentId).slice(0,8)||"—"}</td><td data-l={w("Kind")}>{docName(r.docCode)}</td><td data-l={w("Patient")}>{recentName(r)||"—"}</td><td data-l={w("Copies")}>{r.copyNo==null?"—":str(r.copyNo)}</td>
     <td><Btn label={w("Reprint")} icon={<Printer aria-hidden="true"/>} disabled={!str(r.documentId)} reason={w("Not available yet: a reprint from this list needs the document's own record, which the verification read does not return.")} onClick={()=>setReprint({d:{documentId:str(r.documentId),docCode:str(r.docCode),copyNo:numv(r.copyNo),duplicate:numv(r.copyNo)>1,locale:str(r.locale)||undefined},title:docName(r.docCode)})}/></td></tr>)}</tbody></table>
   :<p style={{color:"var(--muted)"}}>{issued.failure?w(readFailed(issued.failure)):w("Nothing yet")}</p>}
   {recentTotal!==null&&recent.length<recentTotal&&<p><Btn label={moreBusy?w("Working…"):w("Load more")} icon={<ListIcon aria-hidden="true"/>} disabled={moreBusy} onClick={()=>void loadMore()}/></p>}
   {moreFailed&&<p role="alert" className="cx-note urg">{w("The next documents could not be read. Press Load more again.")}</p>}</section>
  <h2 className="cx-h">{w("Charts and figures")}</h2>
  {money.node}
  <Tabs label={w("Charts and figures")} items={TABS[job].map(k=>({key:k,label:w(k)}))} value={tab} onChange={setTab}/>
  {tab==="Today"&&<Today/>}{tab==="By way of paying"&&<ByWay range={money.range} words={money.period}/>}{tab==="By service"&&<ByService range={money.range} words={money.period}/>}
  {tab==="By cashier"&&<ByCashier range={money.range} words={money.period}/>}
  {tab==="Money owed"&&<Owed seeAll={owedAsked}/>}{tab==="Insurance"&&<InsuranceCharts/>}
  {tab==="Not invoiced"&&<NotInvoiced/>}{tab==="Refunds & cancellations"&&<Refunds range={money.range} words={money.period}/>}
  <Preview doc={reprint?.d??null} title={reprint?.title??""} onClose={()=>setReprint(null)}/>
  {paper&&<PaperPage {...paper} onClose={()=>setPaper(null)}/>}
 </Page>;
}
/** A paper of the hospital document catalogue, in a window over the page: the catalogue's own page, with its own language and Print buttons. */
function PaperPage({page,title,code,onClose}:{page:string;title:string;code:string;onClose:()=>void}){
 const {lang}=useBilling();
 return <InFrontDialog open onClose={onClose} title={title+" · "+code} icon={FileText} size="wide" lang={lang==="fr"?"fr":"en"} initialFocus="close"><iframe className="cx-paper-page" src={page} title={title}/></InFrontDialog>;
}
/** Money by drawn service category, as the service shares each payment over the categories of the bill it paid. */
function byCategory(t:CurrencyTotals|undefined,w:(s:string)=>string):[string,number][]{
 // A deposit has no service yet: it stands under its own name, so the parts add up to the money received.
 const parts=[...(t?.byCategory??[]).map(x=>({name:w(catOf(x.category)),amountMinor:x.amountMinor})),...(t?.todayDepositsMinor?[{name:w("Deposits"),amountMinor:t.todayDepositsMinor}]:[])];
 return Object.entries(parts.reduce<Record<string,number>>((m,x)=>{m[x.name]=(m[x.name]??0)+x.amountMinor;return m;},{})).sort((a,b)=>b[1]-a[1]);
}
/** The money of the chosen period (GET payments/totals?from=&to=): what the billing service adds up over those hospital days, never the rows of a list. */
function usePeriod(range:Range|null){
 const fits=!!range&&daysIn(range)<=366;
 const read=useGet<unknown>(fits?"payments/totals":null,{from:range?.from,to:range?.to});
 // While another period is read the old answer is still here: an answer for other days is never shown as the chosen ones.
 const got=read.loading?null:periodTotalsOf(read.data);
 return {range,read,tooLong:!!range&&!fits,all:got&&got.from===range?.from&&got.to===range?.to?got.currencies:null};
}
/** The figures of a period, or the one sentence that says why they are not there. */
function PeriodFigures({p,children}:{p:ReturnType<typeof usePeriod>;children:(all:PeriodTotals[])=>ReactNode}){
 const w=useW();
 if(!p.range)return null;
 if(p.tooLong)return <Note tone="warn">{w("Choose a period of 366 days at most.")}</Note>;
 if(p.read.failure)return <Note tone="urg">{w(readFailed(p.read.failure))}</Note>;
 if(p.read.loading)return <p role="status" style={{color:"var(--muted)"}}>{w("Working…")}</p>;
 if(!p.all)return <Note tone="warn">{w("Not available yet: the billing service does not add up a chosen period.")}</Note>;
 return <>{children(p.all)}</>;
}
const PERIOD_NOTE="Payments on bills count on the day they were confirmed and deposits on the day they were received, added up by the billing service. Money given back is not taken off.";
type PLine={name:string;count?:number;amounts:number[]};
/** One table of a period: a line per name with its amounts and the total of each currency (two currencies are never added together), with the same
 *  lines as plain numbers for a spreadsheet. */
function usePeriodSheet(){
 const f=useFmt();const {digits,currencyName}=useBilling();const w=useW();
 const plain=(v:number,c:string)=>{const d=decimalsFor(digits,c);return d===null?"—":(v/10**d).toFixed(d);};
 return (title:string,first:string,amountCols:string[],all:PeriodTotals[],lines:(c:PeriodTotals)=>PLine[],counts?:string):Sheet=>{
  const multi=all.length>1,rows:string[][]=[],out:(string|number)[][]=[];let total:string[]|undefined;
  for(const c of all){
   const ls=lines(c),cur=c.currency,sums=amountCols.map((_,i)=>ls.reduce((n,l)=>n+(l.amounts[i]??0),0)),n=ls.reduce((x,l)=>x+(l.count??0),0);
   for(const l of ls){rows.push([...(multi?[currencyName(cur)]:[]),l.name,...(counts?[String(l.count??0)]:[]),...l.amounts.map(v=>f.money(v,cur))]);out.push([...(multi?[cur]:[]),l.name,...(counts?[l.count??0]:[]),...l.amounts.map(v=>plain(v,cur))]);}
   if(!ls.length)continue;
   const t=[...(multi?[currencyName(cur)]:[]),w("Total"),...(counts?[String(n)]:[]),...sums.map(v=>f.money(v,cur))];
   if(multi)rows.push(t);else total=t;
   out.push([...(multi?[cur]:[]),w("Total"),...(counts?[n]:[]),...sums.map(v=>plain(v,cur))]);
  }
  return {title,cols:[...(multi?[w("Currency")]:[]),first,...(counts?[counts]:[]),...amountCols],rows,total,plain:out,notes:[w(PERIOD_NOTE)]};};
}
/** The currency with the most receipts of the period, for a chart that needs one scale. */
const mainOf=(all:PeriodTotals[])=>[...all].sort((a,b)=>b.receipts+b.depositReceipts-a.receipts-a.depositReceipts||b.amountMinor+b.depositsMinor-a.amountMinor-a.depositsMinor)[0];
/** Money of a period by drawn service category; a deposit has no service yet and stands under its own name, so the parts add up to the money received. */
function categoriesOf(c:PeriodTotals|undefined,w:(s:string)=>string):[string,number][]{
 const parts=[...(c?.byCategory??[]).map(x=>({name:w(catOf(x.category)),amountMinor:x.amountMinor})),...(c?.depositsMinor?[{name:w("Deposits"),amountMinor:c.depositsMinor}]:[])];
 return Object.entries(parts.reduce<Record<string,number>>((m,x)=>{m[x.name]=(m[x.name]??0)+x.amountMinor;return m;},{})).sort((a,b)=>b[1]-a[1]);
}
function ByService({range,words}:{range:Range|null;words:string}){
 const w=useW();const f=useFmt();const {currencyName,lang}=useBilling();const p=usePeriod(range);const sheetOf=usePeriodSheet();
 return <PeriodFigures p={p}>{all=>{
  const m=mainOf(all),cur=m?.currency??"",cats=categoriesOf(m,w);const none=w("Nothing yet");const money=(n:number)=>f.money(n,cur);
  const sheet=sheetOf(w("Revenue by department"),w("Department"),[w("Amount")],all,c=>categoriesOf(c,w).map(([name,v])=>({name,amounts:[v]})));
  return <><Grid2><Chart title={w("By department")} sub={words}><HBars rows={cats} fmt={money} none={none}/></Chart>
   <Chart title={w("Share")} sub={words}><Donut rows={cats.slice(0,6)} label={w("Share by department")} fmt={money} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={none}/></Chart></Grid2>
   <SheetCard sheet={sheet} period={words} lang={lang==="fr"?"fr":"en"}><p className="fnote">{w(PERIOD_NOTE)}</p></SheetCard></>;}}</PeriodFigures>;
}
/** Money received in the main currency, added up by the service over whole days (never from a list that stops at 200). */
function usePays(days=1){const pays=useGet<unknown>("payments/totals",{days});const t=mainTotals(totalsOf(pays.data));const {digits}=useBilling();
 // Nothing received yet is 0 in the hospital's only currency, as on My work and the Cashier desk, never a dash.
 const all=Object.keys(digits);return {pays,t,cur:t?.currency??(pays.data&&all.length===1?all[0]:"")};}
function Today(){
 const w=useW();const f=useFmt();const {currencyName}=useBilling();const {pays,cur,t}=usePays(7);
 if(pays.failure)return <Note tone="urg">{w(readFailed(pays.failure))}</Note>;
 const cats=byCategory(t,w);const days=t?.byDay??[],got=t?.receivedMinor??0,back=t?.givenBackMinor??0,count=t?receiptsToday([t]):0,yest=days.length>1?days[days.length-2].amountMinor:0;
 return <>
  <Kpis items={[{t:w("Money received"),v:f.money(got,cur),sub:back>0?w("Given back")+": "+f.money(back,cur):undefined,icon:<Banknote/>,tone:"ok"},{t:w("Receipts"),v:String(count),icon:<ReceiptText/>},
   {t:w("Average receipt"),v:count?f.money(Math.round(got/count),cur):"—",icon:<Calculator/>},{t:w("Against yesterday"),v:yest?(got>=yest?"+":"")+Math.round((got/yest-1)*100)+"%":"—",icon:<TrendingUp/>,tone:got>=yest?"ok":"warn"}]}/>
  <Grid2>
   <Chart wide title={w("Money received, last 7 days")} sub={w("Today is darker")}><Cols label={w("Last 7 days")} rows={days.map(x=>[x.day.slice(8)+"/"+x.day.slice(5,7),x.amountMinor])} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} lastIsNow/></Chart>
   <Chart title={w("By hour, today")} sub={w("When patients pay")}><Cols label={w("By hour")} rows={hoursOf(t?.byHour??[]).map(h=>[String(h).padStart(2,"0")+"h",t?.byHour.find(x=>x.hour===h)?.amountMinor??0])} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)}/></Chart>
   <Chart title={w("By service")} sub={w("What was paid for")}><Donut rows={cats.slice(0,6)} label={w("Money by service")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={w("Nothing yet")}/></Chart>
  </Grid2>
 </>;
}
function ByWay({range,words}:{range:Range|null;words:string}){
 const w=useW();const f=useFmt();const {currencyName,lang}=useBilling();const tenders=useTenders();const {pays,cur:curToday,t}=usePays();const p=usePeriod(range);const sheetOf=usePeriodSheet();
 // Cash is counted at the till, not checked on a statement: it is left out of the checked chart, as drawn. The check is a matter of today's payments.
 const outside=(t?.byTender??[]).filter(x=>x.kind!=="CASH");
 const checked=([[w("Checked by supervisor"),outside.reduce((s,x)=>s+x.checkedMinor,0)],[w("Waiting to be checked"),outside.reduce((s,x)=>s+x.toCheckMinor,0)]] as [string,number][]).filter(x=>x[1]>0);
 /** One line per way of paying: payments on bills, deposits, and both. */
 const linesOf=(c:PeriodTotals):PLine[]=>{const m=new Map<string,{pay:number;dep:number;n:number}>();
  const at=(code:string)=>{const k=tenders.name(code);let x=m.get(k);if(!x){x={pay:0,dep:0,n:0};m.set(k,x);}return x;};
  for(const x of c.byTender){const l=at(x.tenderCode);l.pay+=x.amountMinor;l.n+=x.receipts;}
  for(const x of c.depositsByTender){const l=at(x.tenderCode);l.dep+=x.amountMinor;l.n+=x.receipts;}
  return [...m].map(([name,x])=>({name,count:x.n,amounts:[x.pay,x.dep,x.pay+x.dep]})).sort((a,b)=>b.amounts[2]-a.amounts[2]);};
 return <>
  <PeriodFigures p={p}>{all=>{
   const m=mainOf(all),cur=m?.currency??"",ways=(m?linesOf(m):[]).map(l=>[l.name,l.amounts[2]] as [string,number]);
   const sheet=sheetOf(w("Revenue by way of paying"),w("Way of paying"),[w("Payments on bills"),w("Deposits"),w("Total received")],all,linesOf,w("Receipts"));
   return <><Grid2><Chart title={w("Share by way of paying")} sub={words}><Donut rows={ways} label={w("Money by way of paying")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={w("Nothing yet")}/></Chart>
     <Chart title={w("Checked and not yet checked")} sub={w("Payments made outside the till")+" · "+w("Today")}>{pays.failure?<p style={{color:"var(--muted)"}}>{w(readFailed(pays.failure))}</p>:<Donut rows={checked} label={w("Checked payments")} fmt={n=>f.money(n,curToday)} short={n=>f.short(n,curToday)} unit={currencyName(curToday)} none={w("Nothing yet")}/>}</Chart></Grid2>
    <SheetCard sheet={sheet} period={words} lang={lang==="fr"?"fr":"en"}><p className="fnote">{w(PERIOD_NOTE)}</p></SheetCard></>;}}</PeriodFigures>
 </>;
}
/** Money of the period by the person who recorded it: who took the payment at the desk, or who received the deposit. */
function ByCashier({range,words}:{range:Range|null;words:string}){
 const w=useW();const f=useFmt();const {lang}=useBilling();const p=usePeriod(range);const sheetOf=usePeriodSheet();const staffName=useStaffName();const dir=useStaffDirectory();
 const who=(id:string)=>staffName(id)||dir.find(id)?.displayName?.trim()||"—";
 const linesOf=(c:PeriodTotals):PLine[]=>c.byCashier.map(x=>({name:who(x.cashierId),count:x.receipts+x.depositReceipts,amounts:[x.amountMinor,x.depositsMinor,x.amountMinor+x.depositsMinor]})).sort((a,b)=>b.amounts[2]-a.amounts[2]);
 return <PeriodFigures p={p}>{all=>{
  const m=mainOf(all),cur=m?.currency??"";
  const sheet=sheetOf(w("Revenue by cashier"),w("Cashier"),[w("Payments on bills"),w("Deposits"),w("Total received")],all,linesOf,w("Receipts"));
  return <><Grid2><Chart wide title={w("Revenue by cashier")} sub={words}><HBars rows={(m?linesOf(m):[]).map(l=>[l.name,l.amounts[2]] as [string,number])} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart></Grid2>
   <SheetCard sheet={sheet} period={words} lang={lang==="fr"?"fr":"en"}><p className="fnote">{w(PERIOD_NOTE)}</p></SheetCard></>;}}</PeriodFigures>;
}
function Owed({seeAll}:{/** Opened from the finance home's "Still owed": the list of everyone who owes is open and in view. */seeAll:boolean}){
 const w=useW();const f=useFmt();const {digits}=useBilling();const [all,setAll]=useState(seeAll);const box=useRef<HTMLDivElement>(null);
 // Every account that owes something, read whole; the deposits held are those of all open accounts, also the ones that owe nothing.
 const debt=useEvery("worklists/patient-debt",{kind:"UNCLEARED"},"accountId");const read=!!debt.data;
 // The list is in the page only once the accounts were read: it is opened and brought into view then.
 useEffect(()=>{if(!seeAll||!read)return;setAll(true);box.current?.scrollIntoView({block:"start"});},[seeAll,read]);
 const held=useGet<{currency?:string;summary?:R}>("worklists/patient-debt",{kind:"ALL",limit:1});
 const aging=useGet<{currency?:string;patientSummary?:R;counterSaleDueMinor?:number}>("ledger/aging");const {lang}=useBilling();const byAge=owedByAge(aging.data,"patientSummary")??[];
 const ageRows=agesOf(aging.data,lang==="fr").map((l,i)=>[l,byAge[i]??0] as [string,number]);
 if(debt.failure)return <Note tone="urg">{w(readFailed(debt.failure))}</Note>;
 if(!debt.data)return <p role="status" style={{color:"var(--muted)"}}>{w("Working…")}</p>;
 const owing=debtOf(debt.data);const list=owing.rows;const sum=held.data?.summary??{};const cur=main(list)||str(held.data?.currency)||str(aging.data?.currency);
 const least=(s:string)=>owing.atLeast?w("at least")+" "+s:s;
 const largest=list.filter(r=>str(r.currency||cur)===cur).map(r=>[str(r.patientName)||"—",owedOf(r)] as [string,number]).filter(p=>p[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
 // The kind of visit is the service's own; a patient in a bed is an inpatient. Anything else is said to be not recorded, never guessed.
 const inCur=list.filter(r=>str(r.currency||cur)===cur);const owes=owedOf;
 const KIND:Record<string,string>={INPATIENT:"Inpatient",OUTPATIENT:"Outpatient",EMERGENCY:"Emergency"};
 const kindOf=(r:R)=>isCounterSale(r)?"Counter sale":KIND[str(r.visitKind).toUpperCase()]??(r.isAdmitted===true?"Inpatient":"Not recorded");
 const byVisit=Object.entries(inCur.reduce<Record<string,number>>((m,r)=>{const k=w(kindOf(r));m[k]=(m[k]??0)+owes(r);return m;},{})).filter(x=>x[1]>0);
 const saysEmergency=list.some(r=>"visitKind" in r||"emergency" in r);
 const emergency=inCur.filter(r=>r.emergency===true||kindOf(r)==="Emergency").reduce((s,r)=>s+owes(r),0);
 // Everyone who owes, largest first: name and number only, as on the chart. One total only when every account is in one currency.
 const owers=list.filter(r=>owes(r)>0).sort((a,b)=>owes(b)-owes(a));const oneCur=owers.every(r=>str(r.currency||cur)===cur);
 const plain=(v:number,c:string)=>{const d=decimalsFor(digits,c);return d===null?"—":(v/10**d).toFixed(d);};const curOf=(r:R)=>str(r.currency||cur);
 const net=(r:R)=>Math.max(0,owes(r)-numv(r.depositsHeldMinor));const sumOf=(g:(r:R)=>number)=>owers.reduce((s,r)=>s+g(r),0);const kept=(r:R)=>numv(r.depositsHeldMinor);
 const debtors:Sheet={title:w("Everyone who owes"),cols:[w("Patient"),w("Patient number"),w("Kind of visit"),w("Still owed"),w("Deposits held"),w("Net to collect")],
  rows:owers.map(r=>[str(r.patientName)||"—",shownPatientNumber(patientRefOf(r))||"—",w(kindOf(r)),f.money(owes(r),curOf(r)),f.money(kept(r),curOf(r)),f.money(net(r),curOf(r))]),
  total:oneCur&&owers.length?[w("Total"),String(owers.length),"",f.money(sumOf(owes),cur),f.money(sumOf(kept),cur),f.money(sumOf(net),cur)]:undefined,
  plain:owers.map(r=>[str(r.patientName)||"—",shownPatientNumber(patientRefOf(r))||"—",w(kindOf(r)),plain(owes(r),curOf(r)),plain(kept(r),curOf(r)),plain(net(r),curOf(r)),curOf(r)]),
  notes:[w("Not billed, drafts and bills, before deposits"),...(debt.data.complete===false?[w("Not every account could be read: the charts show only part of the debt.")]:[])]};
 return <>
  <Kpis items={[{t:w("Still owed"),v:least(owing.owed.length?owing.owed.map(x=>f.money(x.owedMinor,x.currency)).join(" + "):f.money(0,cur)),sub:w("Not billed, drafts and bills, before deposits"),icon:<Coins/>,tone:"warn"},{t:w("Patients owing"),v:String(owing.patients),icon:<Users/>},
   {t:w("Emergency, not yet paid"),v:saysEmergency?least(f.money(emergency,cur)):"—",icon:<Siren/>,tone:"urg"},{t:w("Deposits held"),v:sum.totalDepositsHeldMinor==null?"—":f.money(sum.totalDepositsHeldMinor,str(held.data?.currency)||cur),icon:<PiggyBank/>,tone:"ok"}]}/>
  {debt.data.complete===false&&<Note tone="warn">{w("Not every account could be read: the charts show only part of the debt.")}</Note>}
  <Grid2><Chart title={w("How old the debt is")} sub={w("Debt by age in days")}>{aging.data?<Cols label={w("Debt by age in days")} rows={ageRows} fmt={n=>f.money(n,str(aging.data?.currency)||cur)} short={n=>f.short(n,str(aging.data?.currency)||cur)}/>
    :<p style={{color:"var(--muted)"}}>{aging.failure?w(readFailed(aging.failure)):w("Working…")}</p>}</Chart>
   {numv(aging.data?.counterSaleDueMinor)>0&&<Chart title={w("Counter sales not paid")} sub={w("Not part of what patients owe")}><p><b>{f.money(aging.data?.counterSaleDueMinor,str(aging.data?.currency)||cur)}</b></p></Chart>}
   <Chart title={w("Who owes")} sub={w("By kind of visit")}><Donut rows={byVisit} label={w("Debt by visit kind")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart>
   <Chart wide title={w("Largest balances")} sub={w("Name and number only")}><HBars rows={largest} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/>
    <p><button type="button" className="button-secondary" aria-expanded={all} onClick={()=>setAll(x=>!x)}><ListIcon aria-hidden="true"/>{all?w("Show the largest only"):w("See all")+" ("+owers.length+")"}</button></p></Chart></Grid2>
  <div ref={box}>{all&&<SheetCard sheet={debtors} period={f.day(new Date().toISOString())} lang={lang==="fr"?"fr":"en"}/>}</div>
 </>;
}
function NotInvoiced(){
 const w=useW();const f=useFmt();const open=useGet<{total?:number;items?:R[]}>("worklists/uninvoiced",{offset:0,limit:200});
 const unpriced=useGet<{total?:number;items?:R[]}>("worklists/unpriced",{offset:0,limit:200});
 const rows=listOf(open.data);const cur=main(rows);
 // The service gives 200 lines at most: a longer list says so instead of passing for the whole.
 const cut=numv(open.data?.total)>rows.length||numv(unpriced.data?.total)>listOf(unpriced.data).length;
 return <>{cut&&<Note tone="warn">{w("Only the first 200 are shown.")}</Note>}<Grid2>
  <Chart wide title={w("Accounts with charges and no invoice")} sub={str(open.data?.total??rows.length)+" "+w("accounts")}><HBars rows={rows.filter(r=>str(r.currency)===cur).map(r=>[str(r.patientName)||str(r.accountNumber)||"—",numv(r.netMinor??r.amountMinor)] as [string,number])} fmt={n=>f.money(n,cur)} none={open.failure?w(readFailed(open.failure)):w("None")}/></Chart>
  <Chart wide title={w("Items without an approved price")} sub={w("Cannot be billed")}>{listOf(unpriced.data).length?listOf(unpriced.data).map((p,k)=><Line key={k} a={str(p.description??p.sourceCode??p.chargeCode)||"—"} b={<Badge s="Proposed"/>}/>):<p style={{color:"var(--muted)"}}>{w("None")}</p>}</Chart>
 </Grid2></>;
}
function Refunds({range,words}:{range:Range|null;words:string}){
 const w=useW();const f=useFmt();const {lang,currencyName}=useBilling();const dir=useStaffDirectory();
 // The figures are the service's own sums of the whole period; the two lists under them stop at the newest 200 and say so.
 const fits=!!range&&daysIn(range)<=366,days={from:range?.from,to:range?.to},totals=useGet<unknown>(fits?"refunds/totals":null,days);
 const refunds=useGet<R[]>(fits?"refunds":null,days),ofDeposits=useGet<R[]>(fits?"deposit-refunds":null,days);
 const got=range&&!totals.loading?refundTotalsOf(totals.data,range):null;
 const listed=!refunds.loading&&!ofDeposits.loading,rows=listed?listOf(refunds.data):[],back=listed?listOf(ofDeposits.data):[];
 // The refund names its payment, and the payment its patient.
 const pays=useGet<R[]>("payments");const paymentOf=(r:R)=>listOf(pays.data).find(p=>str(p.paymentId)===str(r.paymentId));
 const saleName=(r:R)=>saleCustomer(r,lang)||saleCustomer(paymentOf(r),lang),patientOf=(r:R)=>saleName(r)?"":str(r.patientRef)||str(paymentOf(r)?.patientRef);
 const names=usePatientNames([...rows,...back].map(patientOf));
 if(!range)return null;
 if(!fits)return <Note tone="warn">{w("Choose a period of 366 days at most.")}</Note>;
 const failure=totals.failure??refunds.failure??ofDeposits.failure;
 if(failure)return <Note tone="urg">{w(readFailed(failure))}</Note>;
 if(!got)return <p role="status" style={{color:"var(--muted)"}}>{w("Working…")}</p>;
 const cut=rows.length>=200||back.length>=200,all=[...rows.map(r=>({r,deposit:false})),...back.map(r=>({r,deposit:true}))].sort((a,b)=>str(b.r.requestedAt).localeCompare(str(a.r.requestedAt)));
 return <>
  {got.length===0&&<Note>{w("No refund in this period.")}</Note>}
  {got.map(c=>{const of=got.length>1?currencyName(c.currency)+" · "+words:words,money=(n:number)=>f.money(n,c.currency);return <Fragment key={c.currency}>
   <Kpis items={[{t:w("Refunds asked"),v:String(c.asked),sub:of,icon:<Undo2/>},{t:w("Paid back"),v:money(c.paidBack),sub:of,icon:<Coins/>,tone:"warn"},
    {t:w("Waiting approval"),v:money(c.waiting),sub:of,icon:<Clock/>},{t:w("Refunds refused"),v:money(c.refused),sub:of,icon:<X/>}]}/>
   <Grid2><Chart wide title={w("Paid back by reason")} sub={of}><HBars rows={c.byReason} fmt={money} none={w("Nothing yet")}/></Chart></Grid2></Fragment>;})}
  {got.length>0&&<p className="fnote">{w("Money paid back counts on the day it was given; asked, waiting and refused on the day of the request.")}</p>}
  {cut&&<Note tone="warn">{w("The list shows only the newest 200 refunds of the period. The figures above count them all.")}</Note>}
  <Card title={w("Refunds asked in the period")}>{!listed?<p role="status" style={{color:"var(--muted)"}}>{w("Working…")}</p>:all.length?all.map(({r,deposit})=><Line key={str(r.refundId)} a={["RF-"+str(r.refundId).slice(0,8).toUpperCase(),saleName(r)||names(patientOf(r)),w(deposit?"Refund of a deposit":"Refund"),w("asked by")+" "+(dir.find(str(r.requestedBy))?.displayName?.trim()||"—")].join(" · ")}
    b={<>{f.money(r.amountMinor,r.currency)} <Badge s={stateWord(r.status)}/></>}/>):<p style={{color:"var(--muted)"}}>{w("Nothing yet")}</p>}</Card>
 </>;
}

/** Insurance figures from the insurance service's own reads (claims and payers), summed in code over the rows it returns. A refused read (the gated module is off) says so; nothing is invented. */
function InsuranceCharts(){
 const w=useW();const f=useFmt();const {lang}=useBilling();
 const [claims,setClaims]=useState<R[]>([]);const [payers,setPayers]=useState<R[]>([]);const [failure,setFailure]=useState("");const [loading,setLoading]=useState(true);
 // Every claim, read in parts until the list ends; what could not be read is said above the charts.
 const [lack,setLack]=useState<""|"cut"|"partial">("");
 useEffect(()=>{let live=true;void (async()=>{const [c,p]=await Promise.all([everyClaim(part=>api<R[]>("GET","claims",{query:part})),api<R[]>("GET","payers",{query:{limit:100}})]);
  if(!live)return;setLoading(false);
  if(!c.ok){setFailure(c.error);return;}
  setClaims(c.rows);setLack(c.cut?"cut":c.partial?"partial":"");if(p.ok)setPayers(Array.isArray(p.data)?p.data:[]);})();return()=>{live=false;};},[]);
 const payerName=(id:unknown)=>str(payers.find(p=>str(p.id)===str(id))?.name)||str(id).slice(0,8)||"—";
 const cur=main(claims);const inCur=claims.filter(r=>str(r.currency)===cur);
 const tally=(key:(r:R)=>string):[string,number][]=>Object.entries(inCur.reduce<Record<string,number>>((m,r)=>{const k=key(r);m[k]=(m[k]??0)+numv(r.total_minor);return m;},{})).sort((a,b)=>b[1]-a[1]);
 const none=failure?insuranceRefusal(failure,lang):loading?w("Working…"):w("Nothing yet");
 return <>{lack==="cut"&&<Note tone="warn">{w("Not every claim could be read: only the newest")+" "+claims.length+" "+w("are counted here.")}</Note>}{lack==="partial"&&<Note tone="warn">{w("Partial: not every claim could be read.")}</Note>}<Grid2>
  <Chart title={w("Claims by state")} sub={w("Amount")}><HBars rows={tally(r=>insuranceCodeLabel(r.status,lang))} fmt={n=>f.money(n,cur)} none={none}/></Chart>
  <Chart title={w("Claims by insurer")} sub={w("Share")}><Donut rows={tally(r=>payerName(r.payer_id))} label={w("Claims by insurer")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={none}/></Chart>
 </Grid2></>;
}

/** The drawn documents that are made from a chosen record: each action calls PrintApi for its copy and shows it in the drawn Preview (Preview is slice S10's; it is called, not edited). A record the service refuses sends its code back to the form.
 *  As drawn only the form of the chosen Preview button shows; with the setting reports_show_print_shortcuts every form has its own button here. */
function DrawnDocActs({open,setOpen,shortcuts}:{open:string|null;setOpen:(x:string|null)=>void;shortcuts:boolean}){
 const w=useW();const f=useFmt();const pr=usePrint();const toast=useToast();const flow=useBillingFlow();
 // The chosen form opens under a long list: it is brought into view and its first field takes the focus.
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;box.current?.scrollIntoView({block:"center"});box.current?.querySelector<HTMLElement>(".cx-form input,.cx-form select,.cx-form button")?.focus({preventScroll:true});},[open]);
 const {lang}=useBilling();const acctNames=usePatientNames([]);
 // The newest accounts are offered at once; any other is found by the words typed, so an older patient's paper can still be made.
 const PART=50,found=(rows:R[],label:(r:R)=>{v:string;l:string})=>({options:rows.slice(0,PART).map(label),total:rows.length});
 const findAccount=async(q:string)=>{const r=q?await search<R[]>("accounts",{q,limit:PART+1}):await call<R[]>("GET","accounts",{query:{limit:PART+1}});if(!r.ok)return null;
  const rows=listOf(r.data);await readNamesTogether([...new Set(rows.map(patientRefOf).filter(Boolean))],()=>{},{ttlMs:30_000});
  return found(rows,a=>({v:str(a.accountId),l:(saleCustomer(a,lang)||acctNames(a.patientRef)||shownPatientNumber(str(a.patientRef)))+" · "+str(a.currency)}));};
 const findInvoice=async(q:string)=>{const r=q?await search<R[]>("invoices",{q,limit:PART+1}):await call<R[]>("GET","invoices",{query:{limit:PART+1}});
  return r.ok?found(listOf(r.data),x=>({v:str(x.invoiceId),l:str(x.invoiceNumber)||str(x.invoiceId).slice(0,8)})):null;};
 const shifts=listOf(useGet<R[]>("shifts").data);const shiftOpts=shifts.map(x=>({v:str(x.shiftId),l:str(x.shiftId).slice(0,8).toUpperCase()+" · "+str(x.status)}));
 const transfers=listOf(useGet<{items?:R[]}>("ledger/transfers").data?.items);
 const recs=listOf(useGet<{items?:R[]}>("reconciliations").data?.items);
 const [invForAlloc,setInvForAlloc]=useState("");const invDetail=useGet<R>(invForAlloc?"invoices/"+invForAlloc:null);
 const allocOpts=listOf(invDetail.data?.allocations).filter(x=>str(x.status)==="ALLOCATED"||str(x.status)==="SETTLED").map(x=>({v:str(x.allocationId),l:str(x.payerRef)+" · "+f.money(x.amountMinor,x.currency)}));
 const curs=listOf(useGet<R[]>("config/currencies").data).filter(x=>str(x.status)==="ACTIVE");
 // The insurers of the insurance service: the payer of a statement is chosen from them with the search picker. While that list cannot be read (the
 // insurance module is off, or it does not answer) the reference is typed, as before, so the papers stay reachable.
 const [payers,setPayers]=useState<R[]|null>(null);
 useEffect(()=>{let live=true;void api<R[]>("GET","payers",{query:{limit:100}}).then(r=>{if(live&&r.ok&&Array.isArray(r.data))setPayers(r.data);});return()=>{live=false;};},[]);
 const findPayer=async(q:string)=>{const words=q.trim().toLowerCase();const hit=(payers??[]).filter(x=>!words||str(x.name).toLowerCase().includes(words));return {options:hit.slice(0,20).map(x=>({v:str(x.id),l:str(x.name)})),total:hit.length};};
 const payerField:Field=payers?.length?{k:"payer",label:w("Payer"),type:"find",find:findPayer}:{k:"payer",label:w("Payer"),type:"text"};
 const coverageFor=async(accountId:string,kind?:string)=>{const r=await call<R>("GET","accounts/"+accountId+"/clearance");
  if(!r.ok)return {error:r.code};const covs=listOf(r.data.coverages).filter(x=>!kind||(str(x.kind)===kind&&str(x.status)==="APPROVED"));
  return covs.length?{id:str(covs[0].coverageId)}:{error:"not_found"};};
 // Only a job with the print right makes these papers; the others see why the button is closed.
 const noPrint=flow.can("m19:print")?undefined:w("Your job does not print these papers.");
 const docAct=(aid:string,label:string,path:(o:Record<string,string>)=>string,fields:Field[],extra?:(o:Record<string,string>)=>Promise<string>):Act=>({id:aid,label:w(label),icon:<FileText aria-hidden="true"/>,disabled:noPrint,
  form:{title:w(label),ok:w("Preview and print"),icon:<Printer aria-hidden="true"/>,fields,onChange:(k,v)=>{if(k==="inv")setInvForAlloc(v);},
   run:async o=>{if(extra){const m=await extra(o);if(m)return m;}
    const e=await pr.print(path(o),w(label),o.a?{from:new Date(o.a).toISOString(),until:new Date(o.b).toISOString()}:o.payer?{payerRef:o.payer}:o.view?{view:o.view}:o.cur?{currency:o.cur}:{});
    return e?refusal(w,e):"";}}});
 const acctField=[{k:"acc",label:w("Account"),type:"find" as const,find:findAccount}];
 const shiftField=[{k:"s",label:w("Shift"),type:"select" as const,options:shiftOpts}];
 const allocFields=[{k:"inv",label:w("Invoice"),type:"find" as const,find:findInvoice},
  {k:"al",label:w("Allocation"),type:"select" as const,options:allocOpts}];
 const covPath=(doc:string,kind?:string)=>(o:Record<string,string>)=>doc==="eligibility"?"print/eligibility-slips/"+o.cov:doc==="instalment"?"print/instalment-plans/"+o.cov:"print/exemption-certificates/"+o.cov;
 const covExtra=(kind?:string)=>async(o:Record<string,string>)=>{const r=await coverageFor(o.acc,kind);if("error" in r&&r.error)return refusal(w,r.error);o.cov=(r as {id:string}).id;return "";};
 const acts:Act[]=[
  docAct("agedbalance","Aged balance",()=>"print/aged-balances",[{k:"cur",label:w("Currency"),type:"select",options:curs.map(x=>({v:str(x.code),l:str(x.code)})),def:curs.length===1?str(curs[0].code):undefined,optional:true}]),
  docAct("cashbook","Cash book",()=>"print/cash-book",[{k:"a",label:w("From"),type:"datetime"},{k:"b",label:w("Until"),type:"datetime"}]),
  docAct("pricelist","Price list",()=>"print/price-lists",[]),
  docAct("insurerbatch","Insurer batch statement",()=>"print/insurer-batch-statements",[payerField]),
  docAct("remittance","Insurer remittance",()=>"print/remittances",[payerField]),
  docAct("ledstmt","Ledger statements",()=>"print/ledger/statements",[{k:"view",label:w("Statement"),type:"select",options:[{v:"journal",l:w("Accounting journal")},{v:"gl",l:w("General ledger")},{v:"bilan",l:w("Balance sheet")},{v:"result",l:w("Income statement")},{v:"trial",l:w("Trial balance")}],def:"journal"}]),
  // The trial balance is one of the ledger statements: its row opens the same form with that statement chosen.
  docAct("trialbalance","Trial balance",()=>"print/ledger/statements",[{k:"view",label:w("Statement"),type:"select",options:[{v:"trial",l:w("Trial balance")}],def:"trial"}]),
  docAct("exitpass","Exit pass",o=>"print/exit-passes/"+o.acc,acctField),
  docAct("proforma","Proforma estimate",o=>"print/proformas/"+o.acc,acctField),
  docAct("eligibility","Eligibility slip",covPath("eligibility"),acctField,covExtra()),
  docAct("instalment","Instalment plan",covPath("instalment"),acctField,covExtra("CREDIT")),
  docAct("exemption-cert","Exemption certificate",covPath("exemption"),acctField,covExtra("EXEMPTION")),
  docAct("billetage","Denomination count sheet",o=>"print/billetage/"+o.s,shiftField),
  docAct("depslip","Bank or mobile money deposit slip",o=>"print/deposit-slips/"+o.s,shiftField),
  docAct("pettycash","Petty cash voucher",o=>"print/petty-cash-vouchers/"+o.t,[{k:"t",label:w("Transfer"),type:"select",options:transfers.filter(x=>str(x.kind)==="PETTY_CASH").map(x=>({v:str(x.transferId),l:str(x.reference)+" · "+f.money(x.amountMinor,x.currency)}))}]),
  docAct("bankrec","Bank reconciliation statement",o=>"print/bank-reconciliation-statements/"+o.rec,[{k:"rec",label:w("Reconciliation"),type:"select",options:recs.map(x=>({v:str(x.reconciliationId),l:str(x.accountCode)+" · "+str(x.periodLabel)}))}]),
  docAct("priorauth","Prior authorization request",o=>"print/prior-authorizations/"+o.al,allocFields),
  docAct("claimform","Claim form",o=>"print/claim-forms/"+o.al,allocFields),
 ];
 const chosen=acts.find(a=>a.id===open)?.form;
 return <div ref={box}>{shortcuts?<Card title={w("Print a document")}><p style={{color:"var(--muted)"}}>{w("Each one makes and stores a numbered copy, then shows it.")}</p>
   <Actions items={acts} open={open} setOpen={setOpen} onDone={m=>toast.show(m)}/></Card>
  :chosen&&<Card><Form key={open} d={{...chosen,info:w("Each one makes and stores a numbered copy, then shows it.")}} onCancel={()=>setOpen(null)} onDone={m=>{setOpen(null);toast.show(m);}}/></Card>}
  {pr.node}{toast.node}</div>;
}
