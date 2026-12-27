"use client";
/**
 * Reports, as drawn (PAGES["Reports"]): Export to Excel and Print in the head; "Documents to preview and print" first, then "Issued documents
 * and reprints", then "Charts and figures" with the job's tabs (Cashier: Today, By way of paying, By service, Refunds & cancellations; Billing
 * officer: By service, Money owed, Insurance, Not invoiced; Finance manager: Today, By way of paying, By service, Money owed, Insurance,
 * Refunds & cancellations). Figures come only from the billing service's reads, within one currency; the drawing's "sample history" note is
 * not shown because nothing here is a sample. The money of a chosen period opens "Charts and figures"; Export and Print in the head give those
 * figures (the list of document names is not a report).
 */
import {shownPatientNumber} from "../../../lib/registry/patient-number.mjs";
import {useEffect,useRef,useState} from "react";
import {Banknote,Calculator,ChartColumn,Clock,Coins,Eye,FileText,PiggyBank,Printer,ReceiptText,Siren,TrendingUp,Undo2,Users,X} from "lucide-react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {api} from "../../../lib/insurance/client";
import {call} from "../../../lib/billing-and-cashier/client";
import {insuranceCodeLabel,insuranceRefusal} from "../../../lib/insurance/settings";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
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
import {mainTotals,receiptsToday,totalsOf} from "../../../lib/billing-and-cashier/totals";
import type {CurrencyTotals} from "../../../lib/billing-and-cashier/totals";
import {catOf,listOf,numv,stateWord,str,useFmt,useGet,useTenders} from "./data";
import {refusal} from "./CashierDesk";
import {Preview,usePrint} from "./Preview";
import {useMoneyPeriod} from "../../office-reports/MoneyPeriod";
import {SheetActions} from "../../office-reports/OfficeReports";
import type {Row as R} from "./data";
import {useW} from "./words";

const TABS:Record<"C"|"B"|"F",string[]>={C:["Today","By way of paying","By service","Refunds & cancellations"],B:["By service","Money owed","Insurance","Not invoiced"],
 F:["Today","By way of paying","By service","Money owed","Insurance","Refunds & cancellations"]};
const SUB:Record<"C"|"B"|"F",string>={C:"Money received by all cashiers",B:"Accounts, invoices and claims",F:"The whole hospital"};
const main=(rows:R[])=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=str(r.currency);if(k)m[k]=(m[k]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
/** Drawn document code -> the print action below that makes its copy (PrintApi + the drawn Preview). */
const DOC_ACT:Record<string,string>={"DOC-M19-15":"exitpass","DOC-M19-16":"proforma","DOC-M19-17":"instalment","DOC-M19-18":"exemption-cert","DOC-M19-19":"billetage","DOC-M19-20":"cashbook","DOC-M19-21":"depslip","DOC-M19-22":"pettycash","DOC-M19-23":"agedbalance","DOC-M19-24":"bankrec","DOC-M19-25":"insurerbatch","DOC-M19-26":"ledstmt","DOC-M19-27":"ledstmt","DOC-M19-28":"ledstmt","DOC-M19-29":"ledstmt","DOC-M19-30":"pricelist","DOC-M20-01":"eligibility","DOC-M20-02":"priorauth","DOC-M20-03":"claimform","DOC-M20-07":"remittance"};

export function Reports(){
 const w=useW();const {lang}=useBilling();const zone=useFacilityProfile().timeZone;const flow=useBillingFlow();const job=reportJob(flow.can,useSidebarRoutes());
 // The buttons that print a chosen record straight from this page are not drawn: shown only when the hospital asks for them (M19 setting, default 0).
 const cfg=useGet<{settings?:{key?:string;value?:unknown}[]}>("settings");
 const shortcuts=numv((cfg.data?.settings??[]).find(x=>x.key==="reports_show_print_shortcuts")?.value)===1;
 const [paper,setPaper]=useState<{page:string;title:string;code:string}|null>(null);
 const docName=(code:unknown)=>{const d=DOCS.find(x=>x[0]===str(code));return d?(lang==="fr"?d[2]:d[1]):str(code)||"—";};
 const [tab,setTab]=useState(TABS[job][0]);
 const docs=DOCS.filter(d=>d[5].includes(job));
 const [docOpen,setDocOpen]=useState<string|null>(null);const [reprint,setReprint]=useState<{d:PrintedDoc;title:string}|null>(null);
 const issued=useGet<{recent?:unknown[]}>("verify");const recent=listOf((issued.data as {recent?:unknown[]}|undefined)?.recent);
 const recentNames=usePatientNames(recent.map(r=>str(r.patientRef)));
 const money=useMoneyPeriod();
 // The list of papers is long: the first ones show, the others open with one button, so that the figures are not far down the page.
 const [allDocs,setAllDocs]=useState(false);const FIRST=8;
 return <Page>
  <Head icon={<ChartColumn/>} title={w("Reports")} sub={w(SUB[job])+", "+dayWords(new Date(),lang==="fr"?"fr":"en",zone)}>
   <SheetActions sheet={money.sheet} period={money.period} lang={money.lang}/>
  </Head>
  <section className="cx-card"><h2>{w("Documents to preview and print")}</h2><small>{w("Every paper this job produces. “To be built” means the platform does not print it yet.")}</small>
   <table className={"list-rows cx-tb"}><caption className="sr">{w("Documents to preview and print")}</caption><thead><tr><th scope="col">{w("Code")}</th><th scope="col">{w("Document")}</th><th scope="col">{w("Paper")}</th><th scope="col">{w("In platform")}</th><th scope="col"><span className="sr">{w("Preview")}</span></th></tr></thead>
    <tbody>{(allDocs?docs:docs.slice(0,FIRST)).map(([code,en,fr,paper,yes],k)=>{const page=code!=="NEW"?DOC_PAGES[code]:undefined;return <tr key={code+k}><td data-l={w("Code")}><code>{code}</code></td><td data-l={w("Document")}><b>{en}</b><small>{fr}</small></td><td data-l={w("Paper")}>{paper}</td>
     <td data-l={w("In platform")}><span className={"pill "+(yes?"ok":"warn")}>{yes?w("Yes"):w("To build")}</span></td>
     {/* A paper the service makes from a record comes before the catalogue's specimen of it, so every print form stays reachable from its own row. */}
     <td>{DOC_ACT[code]?<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} onClick={()=>setDocOpen(DOC_ACT[code])}/>:page?<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} onClick={()=>setPaper({page,title:docName(code),code})}/>:<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} disabled reason={w("Not available yet: the platform has no blank copy of this paper.")}/>}</td></tr>;})}</tbody></table>
   {docs.length>FIRST&&<p><button type="button" className="button-secondary" aria-expanded={allDocs} onClick={()=>setAllDocs(x=>!x)}><FileText aria-hidden="true"/>{allDocs?w("Show fewer documents"):w("Show all documents")+" ("+docs.length+")"}</button></p>}</section>
  <DrawnDocActs open={docOpen} setOpen={setDocOpen} shortcuts={shortcuts}/>
  <section className="cx-card"><h2>{w("Issued documents and reprints")}</h2>
   {recent.length?<table className={"list-rows cx-tb"}><caption className="sr">{w("Issued documents and reprints")}</caption><thead><tr><th scope="col">{w("Number")}</th><th scope="col">{w("Kind")}</th><th scope="col">{w("Patient")}</th><th scope="col">{w("Copies")}</th><th scope="col"><span className="sr">{w("Reprint")}</span></th></tr></thead>
    <tbody>{recent.map((r,k)=><tr key={str(r.documentId)||k}><td data-l={w("Number")}>{str(r.documentNumber)||str(r.documentId).slice(0,8)||"—"}</td><td data-l={w("Kind")}>{docName(r.docCode)}</td><td data-l={w("Patient")}>{str(r.patientRef)?recentNames(r.patientRef):"—"}</td><td data-l={w("Copies")}>{r.copyNo==null?"—":str(r.copyNo)}</td>
     <td><Btn label={w("Reprint")} icon={<Printer aria-hidden="true"/>} disabled={!str(r.documentId)} reason={w("Not available yet: a reprint from this list needs the document's own record, which the verification read does not return.")} onClick={()=>setReprint({d:{documentId:str(r.documentId),docCode:str(r.docCode),copyNo:numv(r.copyNo),duplicate:numv(r.copyNo)>1,locale:str(r.locale)||undefined},title:docName(r.docCode)})}/></td></tr>)}</tbody></table>
   :<p style={{color:"var(--muted)"}}>{issued.failure?w("The billing service is not answering"):w("Nothing yet")}</p>}</section>
  <h2 className="cx-h">{w("Charts and figures")}</h2>
  {money.node}
  <Tabs label={w("Charts and figures")} items={TABS[job].map(k=>({key:k,label:w(k)}))} value={tab} onChange={setTab}/>
  {tab==="Today"&&<Today/>}{tab==="By way of paying"&&<ByWay/>}{tab==="By service"&&<ByService/>}
  {tab==="Money owed"&&<Owed/>}{tab==="Insurance"&&<InsuranceCharts/>}
  {tab==="Not invoiced"&&<NotInvoiced/>}{tab==="Refunds & cancellations"&&<Refunds/>}
  <Preview doc={reprint?.d??null} title={reprint?.title??""} onClose={()=>setReprint(null)}/>
  {paper&&<PaperPage {...paper} onClose={()=>setPaper(null)}/>}
 </Page>;
}
/** The drawn preview over the page for a paper of the hospital document catalogue: the catalogue's own page in the drawn frame (it carries its
 *  own language button). Focus moves in, Tab stays inside, Escape closes, and focus returns to the button that opened it. */
function PaperPage({page,title,code,onClose}:{page:string;title:string;code:string;onClose:()=>void}){
 const w=useW();const box=useRef<HTMLDivElement>(null),frame=useRef<HTMLIFrameElement>(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const opener=document.activeElement as HTMLElement|null;box.current?.querySelector("button")?.focus();
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){close.current();return;}if(e.key!=="Tab"||!box.current)return;
   const all=[...box.current.querySelectorAll<HTMLElement>("button,iframe")];const first=all[0],last=all[all.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}};
  window.addEventListener("keydown",key);return()=>{window.removeEventListener("keydown",key);if(opener&&document.contains(opener))opener.focus();};},[]);
 return <div id="cx-preview" role="dialog" aria-modal="true" aria-label={w("Print preview")} ref={box}>
  <div className="pv-bar"><b>{title}</b><span className="pv-tag">{code} · {w("in platform")}</span>
   <button type="button" className="button-primary" onClick={()=>frame.current?.contentWindow?.print()}><Printer aria-hidden="true"/>{w("Print")}</button>
   <button type="button" onClick={onClose}><X aria-hidden="true"/>{w("Close")}</button></div>
  <div className="pv-stage"><article className="pv-paper pv-A4 cx-receipt"><iframe ref={frame} className="pv-frame" src={page} title={title}/></article></div>
 </div>;
}
/** Money by drawn service category, as the service shares each payment over the categories of the bill it paid. */
function byCategory(t:CurrencyTotals|undefined,w:(s:string)=>string):[string,number][]{
 // A deposit has no service yet: it stands under its own name, so the parts add up to the money received.
 const parts=[...(t?.byCategory??[]).map(x=>({name:w(catOf(x.category)),amountMinor:x.amountMinor})),...(t?.todayDepositsMinor?[{name:w("Deposits"),amountMinor:t.todayDepositsMinor}]:[])];
 return Object.entries(parts.reduce<Record<string,number>>((m,x)=>{m[x.name]=(m[x.name]??0)+x.amountMinor;return m;},{})).sort((a,b)=>b[1]-a[1]);
}
const NO_SERVICE="Not available yet: payments do not carry the service they paid for.";
function ByService(){
 const w=useW();const f=useFmt();const {currencyName}=useBilling();const {pays,cur,t}=usePays();
 if(pays.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 const cats=byCategory(t,w);const none=w("Nothing yet");const money=(n:number)=>f.money(n,cur);
 return <Grid2><Chart title={w("By department")} sub={w("Today")}><HBars rows={cats} fmt={money} none={none}/></Chart>
  <Chart title={w("Share")} sub={w("Today")}><Donut rows={cats.slice(0,6)} label={w("Share by department")} fmt={money} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={none}/></Chart>
  <Chart wide title={w("Top items")} sub={w("By money")}><HBars rows={[]} fmt={money} none={w(NO_SERVICE)}/></Chart></Grid2>;
}
/** Money received in the main currency, added up by the service over whole days (never from a list that stops at 200). */
function usePays(days=1){const pays=useGet<unknown>("payments/totals",{days});const t=mainTotals(totalsOf(pays.data));const {digits}=useBilling();
 // Nothing received yet is 0 in the hospital's only currency, as on My work and the Cashier desk, never a dash.
 const all=Object.keys(digits);return {pays,t,cur:t?.currency??(pays.data&&all.length===1?all[0]:"")};}
function Today(){
 const w=useW();const f=useFmt();const {currencyName}=useBilling();const {pays,cur,t}=usePays(7);
 if(pays.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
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
function ByWay(){
 const w=useW();const f=useFmt();const {currencyName}=useBilling();const tenders=useTenders();const {pays,cur,t}=usePays();
 if(pays.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 // Cash is counted at the till, not checked on a statement: it is left out of the checked chart, as drawn.
 const byWay=t?.byTender??[],outside=byWay.filter(x=>x.kind!=="CASH");
 const checked=([[w("Checked by supervisor"),outside.reduce((s,x)=>s+x.checkedMinor,0)],[w("Waiting to be checked"),outside.reduce((s,x)=>s+x.toCheckMinor,0)]] as [string,number][]).filter(x=>x[1]>0);
 const ways=Object.entries([...byWay,...(t?.depositsByTender??[])].reduce<Record<string,number>>((m,x)=>{const k=tenders.name(x.tenderCode);m[k]=(m[k]??0)+x.amountMinor;return m;},{}));
 return <>
  <Grid2><Chart title={w("Share by way of paying")} sub={w("Today")}><Donut rows={ways} label={w("Money by way of paying")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Checked and not yet checked")} sub={w("Payments made outside the till")}><Donut rows={checked} label={w("Checked payments")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={w("Nothing yet")}/></Chart></Grid2>
  <Card title={w("Totals")}>{ways.map(([n,x])=><Line key={n} a={n} b={f.money(x,cur)}/>)}<Line a={w("Total")} b={f.money(ways.reduce((s,x)=>s+x[1],0),cur)} t/></Card>
 </>;
}
function Owed(){
 const w=useW();const f=useFmt();const debt=useGet<{currency?:string;summary?:R;items?:R[];total?:number}>("worklists/patient-debt",{kind:"ALL",limit:200});
 const aging=useGet<{currency?:string;patientSummary?:R}>("ledger/aging");const {lang}=useBilling();const byAge=owedByAge(aging.data,"patientSummary")??[];
 const ageRows=agesOf(aging.data,lang==="fr").map((l,i)=>[l,byAge[i]??0] as [string,number]);
 if(debt.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 const list=listOf(debt.data);const sum=debt.data?.summary??{};const cur=str(debt.data?.currency)||main(list);const still=numv(sum.totalWipMinor)+numv(sum.totalBilledDueMinor);
 const largest=list.filter(r=>str(r.currency||cur)===cur).map(r=>[str(r.patientName)||"—",numv(r.netPayableMinor??r.outstandingDebtMinor)] as [string,number]).filter(p=>p[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
 // The kind of visit is the service's own; a patient in a bed is an inpatient. Anything else is said to be not recorded, never guessed.
 const inCur=list.filter(r=>str(r.currency||cur)===cur);const owes=(r:R)=>numv(r.netPayableMinor??r.outstandingDebtMinor);
 const KIND:Record<string,string>={INPATIENT:"Inpatient",OUTPATIENT:"Outpatient",EMERGENCY:"Emergency"};
 const kindOf=(r:R)=>KIND[str(r.visitKind).toUpperCase()]??(r.isAdmitted===true?"Inpatient":"Not recorded");
 const byVisit=Object.entries(inCur.reduce<Record<string,number>>((m,r)=>{const k=w(kindOf(r));m[k]=(m[k]??0)+owes(r);return m;},{})).filter(x=>x[1]>0);
 const saysEmergency=list.some(r=>"visitKind" in r||"emergency" in r);
 const emergency=inCur.filter(r=>r.emergency===true||kindOf(r)==="Emergency").reduce((s,r)=>s+owes(r),0);
 return <>
  <Kpis items={[{t:w("Still owed"),v:f.money(still,cur),icon:<Coins/>,tone:"warn"},{t:w("Patients owing"),v:str(debt.data?.total??list.length),icon:<Users/>},
   {t:w("Emergency, not yet paid"),v:saysEmergency?f.money(emergency,cur):"—",icon:<Siren/>,tone:"urg"},{t:w("Deposits held"),v:sum.totalDepositsHeldMinor==null?"—":f.money(sum.totalDepositsHeldMinor,cur),icon:<PiggyBank/>,tone:"ok"}]}/>
  <Grid2><Chart title={w("How old the debt is")} sub={w("Debt by age in days")}>{aging.data?<Cols label={w("Debt by age in days")} rows={ageRows} fmt={n=>f.money(n,str(aging.data?.currency)||cur)} short={n=>f.short(n,str(aging.data?.currency)||cur)}/>
    :<p style={{color:"var(--muted)"}}>{aging.failure?w("The billing service is not answering"):w("Working…")}</p>}</Chart>
   <Chart title={w("Who owes")} sub={w("By kind of visit")}><Donut rows={byVisit} label={w("Debt by visit kind")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart>
   <Chart wide title={w("Largest balances")} sub={w("Name and number only")}><HBars rows={largest} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart></Grid2>
 </>;
}
function NotInvoiced(){
 const w=useW();const f=useFmt();const open=useGet<{total?:number;items?:R[]}>("worklists/uninvoiced",{offset:0,limit:200});
 const unpriced=useGet<{total?:number;items?:R[]}>("worklists/unpriced",{offset:0,limit:200});
 const rows=listOf(open.data);const cur=main(rows);
 return <Grid2>
  <Chart wide title={w("Accounts with charges and no invoice")} sub={str(open.data?.total??rows.length)+" "+w("accounts")}><HBars rows={rows.filter(r=>str(r.currency)===cur).map(r=>[str(r.patientName)||str(r.accountNumber)||"—",numv(r.netMinor??r.amountMinor)] as [string,number])} fmt={n=>f.money(n,cur)} none={open.failure?w("The billing service is not answering"):w("None")}/></Chart>
  <Chart wide title={w("Items without an approved price")} sub={w("Cannot be billed")}>{listOf(unpriced.data).length?listOf(unpriced.data).map((p,k)=><Line key={k} a={str(p.description??p.sourceCode??p.chargeCode)||"—"} b={<Badge s="Proposed"/>}/>):<p style={{color:"var(--muted)"}}>{w("None")}</p>}</Chart>
 </Grid2>;
}
function Refunds(){
 const w=useW();const f=useFmt();const dir=useStaffDirectory();const refunds=useGet<R[]>("refunds");const rows=listOf(refunds.data);const cur=main(rows);const inCur=rows.filter(r=>str(r.currency)===cur);
 // The refund names its payment, and the payment its patient.
 const pays=useGet<R[]>("payments");const patientOf=(r:R)=>str(r.patientRef)||str(listOf(pays.data).find(p=>str(p.paymentId)===str(r.paymentId))?.patientRef);
 const names=usePatientNames(rows.map(patientOf));
 if(refunds.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 // The service gives its newest 200 refunds: with more, the figures cover only those and the page says so.
 const cut=rows.length>=200;
 const byReason=Object.entries(inCur.reduce<Record<string,number>>((m,r)=>{const k=str(r.reason).split(":")[0].trim()||"—";m[k]=(m[k]??0)+numv(r.amountMinor);return m;},{})).sort((a,b)=>b[1]-a[1]);
 return <>
  <Kpis items={[{t:w("Refunds and cancellations"),v:String(rows.length),icon:<Undo2/>},{t:w("Amount"),v:rows.length?f.money(inCur.reduce((s,r)=>s+numv(r.amountMinor),0),cur):"—",icon:<Coins/>,tone:"warn"},
   {t:w("Waiting approval"),v:String(rows.filter(r=>str(r.status)==="REQUESTED").length),icon:<Clock/>}]}/>
  {cut&&<Note tone="warn">{w("Only the newest 200 refunds are counted here.")}</Note>}
  <Grid2><Chart wide title={w("By reason")} sub={w("Amount")}><HBars rows={byReason} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart></Grid2>
  <Card>{rows.length?rows.map(r=><Line key={str(r.refundId)} a={["RF-"+str(r.refundId).slice(0,8).toUpperCase(),names(patientOf(r)),w("Refund"),w("asked by")+" "+(dir.find(str(r.requestedBy))?.displayName?.trim()||"—")].join(" · ")}
    b={<>{f.money(r.amountMinor,r.currency)} <Badge s={stateWord(r.status)}/></>}/>):<p style={{color:"var(--muted)"}}>{w("Nothing yet")}</p>}</Card>
 </>;
}

/** Insurance figures from the insurance service's own reads (claims and payers), summed in code over the rows it returns. A refused read (the gated module is off) says so; nothing is invented. */
function InsuranceCharts(){
 const w=useW();const f=useFmt();const {lang}=useBilling();
 const [claims,setClaims]=useState<R[]>([]);const [payers,setPayers]=useState<R[]>([]);const [failure,setFailure]=useState("");const [loading,setLoading]=useState(true);
 useEffect(()=>{let live=true;void (async()=>{const [c,p]=await Promise.all([api<R[]>("GET","claims",{query:{limit:100}}),api<R[]>("GET","payers",{query:{limit:100}})]);
  if(!live)return;setLoading(false);
  if(!c.ok){setFailure(c.error);return;}
  setClaims(Array.isArray(c.data)?c.data:[]);if(p.ok)setPayers(Array.isArray(p.data)?p.data:[]);})();return()=>{live=false;};},[]);
 const payerName=(id:unknown)=>str(payers.find(p=>str(p.id)===str(id))?.name)||str(id).slice(0,8)||"—";
 const cur=main(claims);const inCur=claims.filter(r=>str(r.currency)===cur);
 const tally=(key:(r:R)=>string):[string,number][]=>Object.entries(inCur.reduce<Record<string,number>>((m,r)=>{const k=key(r);m[k]=(m[k]??0)+numv(r.total_minor);return m;},{})).sort((a,b)=>b[1]-a[1]);
 const none=failure?insuranceRefusal(failure,lang):loading?w("Working…"):w("Nothing yet");
 return <>{claims.length>=100&&<Note tone="warn">{w("Only the newest 100 claims are counted here.")}</Note>}<Grid2>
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
 const accounts=listOf(useGet<R[]>("accounts",{limit:100}).data);const acctNames=usePatientNames(accounts.map(a=>str(a.patientRef)));
 const acctOpts=accounts.map(a=>({v:str(a.accountId),l:(acctNames(a.patientRef)||shownPatientNumber(str(a.patientRef)))+" · "+str(a.currency)}));
 const shifts=listOf(useGet<R[]>("shifts").data);const shiftOpts=shifts.map(x=>({v:str(x.shiftId),l:str(x.shiftId).slice(0,8).toUpperCase()+" · "+str(x.status)}));
 const transfers=listOf(useGet<{items?:R[]}>("ledger/transfers").data?.items);
 const recs=listOf(useGet<{items?:R[]}>("reconciliations").data?.items);
 const invoices=listOf(useGet<R[]>("invoices",{limit:100}).data);
 const [invForAlloc,setInvForAlloc]=useState("");const invDetail=useGet<R>(invForAlloc?"invoices/"+invForAlloc:null);
 const allocOpts=listOf(invDetail.data?.allocations).filter(x=>str(x.status)==="ALLOCATED"||str(x.status)==="SETTLED").map(x=>({v:str(x.allocationId),l:str(x.payerRef)+" · "+f.money(x.amountMinor,x.currency)}));
 const curs=listOf(useGet<R[]>("config/currencies").data).filter(x=>str(x.status)==="ACTIVE");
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
 const acctField=[{k:"acc",label:w("Account"),type:"select" as const,options:acctOpts}];
 const shiftField=[{k:"s",label:w("Shift"),type:"select" as const,options:shiftOpts}];
 const allocFields=[{k:"inv",label:w("Invoice"),type:"select" as const,options:invoices.map(x=>({v:str(x.invoiceId),l:str(x.invoiceNumber)||str(x.invoiceId).slice(0,8)}))},
  {k:"al",label:w("Allocation"),type:"select" as const,options:allocOpts}];
 const covPath=(doc:string,kind?:string)=>(o:Record<string,string>)=>doc==="eligibility"?"print/eligibility-slips/"+o.cov:doc==="instalment"?"print/instalment-plans/"+o.cov:"print/exemption-certificates/"+o.cov;
 const covExtra=(kind?:string)=>async(o:Record<string,string>)=>{const r=await coverageFor(o.acc,kind);if("error" in r&&r.error)return refusal(w,r.error);o.cov=(r as {id:string}).id;return "";};
 const acts:Act[]=[
  docAct("agedbalance","Aged balance",()=>"print/aged-balances",[{k:"cur",label:w("Currency"),type:"select",options:curs.map(x=>({v:str(x.code),l:str(x.code)})),def:curs.length===1?str(curs[0].code):undefined,optional:true}]),
  docAct("cashbook","Cash book",()=>"print/cash-book",[{k:"a",label:w("From"),type:"datetime"},{k:"b",label:w("Until"),type:"datetime"}]),
  docAct("pricelist","Price list",()=>"print/price-lists",[]),
  docAct("insurerbatch","Insurer batch statement",()=>"print/insurer-batch-statements",[{k:"payer",label:w("Payer"),type:"text"}]),
  docAct("remittance","Insurer remittance",()=>"print/remittances",[{k:"payer",label:w("Payer"),type:"text"}]),
  docAct("ledstmt","Ledger statements",()=>"print/ledger/statements",[{k:"view",label:w("Statement"),type:"select",options:[{v:"journal",l:w("Accounting journal")},{v:"gl",l:w("General ledger")},{v:"bilan",l:w("Balance sheet")},{v:"result",l:w("Income statement")},{v:"trial",l:w("Trial balance")}],def:"journal"}]),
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
