"use client";
/**
 * Reports, as drawn (PAGES["Reports"]): Export to Excel and Print in the head; "Documents to preview and print" first, then "Issued documents
 * and reprints", then "Charts and figures" with the job's tabs (Cashier: Today, By way of paying, By service, Refunds & cancellations; Billing
 * officer: By service, Money owed, Insurance, Not invoiced; Finance manager: Today, By way of paying, By service, Money owed, Insurance,
 * Refunds & cancellations). Figures come only from the billing service's reads, within one currency; the drawing's "sample history" note is
 * not shown because nothing here is a sample.
 */
import {useState} from "react";
import {Banknote,Calculator,Coins,Download,Eye,PiggyBank,Printer,Receipt,Siren,TrendingUp,Users} from "lucide-react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {facilityDay} from "../../../lib/facility-format";
import {useBillingFlow} from "../ui";
import {DOCS,DOC_PAGES,reportJob} from "../DrawnPages";
import {Badge,Btn,Card,Chart,Cols,Donut,Grid2,HBars,Head,Kpis,Line,Note,Page,Tabs,c} from "./Kit";
import {listOf,numv,str,useFmt,useGet,useTenders} from "./data";
import type {Row as R} from "./data";
import {useW} from "./words";

const TABS:Record<"C"|"B"|"F",string[]>={C:["Today","By way of paying","By service","Refunds & cancellations"],B:["By service","Money owed","Insurance","Not invoiced"],
 F:["Today","By way of paying","By service","Money owed","Insurance","Refunds & cancellations"]};
const SUB:Record<"C"|"B"|"F",string>={C:"My own takings",B:"Accounts, invoices and claims",F:"The whole hospital"};
const main=(rows:R[])=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=str(r.currency);if(k)m[k]=(m[k]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";

export function Reports(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const job=reportJob(flow.can);
 const [tab,setTab]=useState(TABS[job][0]);
 const docs=DOCS.filter(d=>d[5].includes(job));
 const issued=useGet<{recent?:unknown[]}>("verify");const recent=listOf((issued.data as {recent?:unknown[]}|undefined)?.recent);
 const csv=()=>{const cell=(v:unknown)=>`"${str(v).replace(/"/g,'""')}"`;
  const lines=[[w("Code"),w("Document"),w("Paper"),w("In platform")].map(cell).join(","),...docs.map(d=>[d[0],d[1]+" / "+d[2],d[3],d[4]?w("Yes"):w("To build")].map(cell).join(","))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));a.download="report-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(a.href);};
 return <Page>
  <Head icon={<TrendingUp/>} title={w("Reports")} sub={w(SUB[job])+", "+f.day(new Date().toISOString())}>
   <Btn label={w("Export to Excel")} icon={<Download aria-hidden="true"/>} onClick={csv}/><Btn label={w("Print")} icon={<Printer aria-hidden="true"/>} onClick={()=>window.print()}/>
  </Head>
  <section className={c["cx-card"]}><h2>{w("Documents to preview and print")}</h2><small>{w("Every paper this job produces. “To be built” means the platform does not print it yet.")}</small>
   <table className={"list-rows "+c["cx-tb"]}><caption className={c.sr}>{w("Documents to preview and print")}</caption><thead><tr><th scope="col">{w("Code")}</th><th scope="col">{w("Document")}</th><th scope="col">{w("Paper")}</th><th scope="col">{w("In platform")}</th><th scope="col"><span className={c.sr}>{w("Preview")}</span></th></tr></thead>
    <tbody>{docs.map(([code,en,fr,paper,yes],k)=>{const page=code!=="NEW"?DOC_PAGES[code]:undefined;return <tr key={code+k}><td data-l={w("Code")}><code>{code}</code></td><td data-l={w("Document")}><b>{en}</b><small>{fr}</small></td><td data-l={w("Paper")}>{paper}</td>
     <td data-l={w("In platform")}><span className={"pill "+(yes?c.ok:c.warn)}>{yes?w("Yes"):w("To build")}</span></td>
     <td>{page?<a className="button-secondary" href={page} target="_blank" rel="noreferrer"><Eye aria-hidden="true"/>{w("Preview")}</a>:<Btn label={w("Preview")} icon={<Eye aria-hidden="true"/>} disabled reason={w("Not available yet: the platform has no blank copy of this paper.")}/>}</td></tr>;})}</tbody></table></section>
  <section className={c["cx-card"]}><h2>{w("Issued documents and reprints")}</h2>
   {recent.length?<table className={"list-rows "+c["cx-tb"]}><caption className={c.sr}>{w("Issued documents and reprints")}</caption><thead><tr><th scope="col">{w("Number")}</th><th scope="col">{w("Kind")}</th><th scope="col">{w("Patient")}</th><th scope="col">{w("Copies")}</th><th scope="col"><span className={c.sr}>{w("Reprint")}</span></th></tr></thead>
    <tbody>{recent.map((r,k)=><tr key={str(r.documentId)||k}><td data-l={w("Number")}>{str(r.documentId??r.docNumber)||"—"}</td><td data-l={w("Kind")}>{str(r.docCode)||"—"}</td><td data-l={w("Patient")}>—</td><td data-l={w("Copies")}>{r.copyNo==null?"—":str(r.copyNo)}</td>
     <td><Btn label={w("Reprint")} icon={<Printer aria-hidden="true"/>} disabled reason={w("Not available yet: a reprint from this list needs the document's own record, which the verification read does not return.")}/></td></tr>)}</tbody></table>
   :<p style={{color:"var(--muted)"}}>{issued.failure?w("The billing service is not answering"):w("Nothing yet")}</p>}</section>
  <h2 className={c["cx-h"]}>{w("Charts and figures")}</h2>
  <Tabs label={w("Charts and figures")} items={TABS[job].map(k=>({key:k,label:w(k)}))} value={tab} onChange={setTab}/>
  {tab==="Today"&&<Today/>}{tab==="By way of paying"&&<ByWay/>}{tab==="By service"&&<Grid2><Chart title={w("By department")} sub={w("Today")}><HBars rows={[]} fmt={String} none={w("Not available yet: payments do not carry the service they paid for.")}/></Chart><Chart title={w("Share")} sub={w("Today")}><HBars rows={[]} fmt={String} none={w("Not available yet: payments do not carry the service they paid for.")}/></Chart></Grid2>}
  {tab==="Money owed"&&<Owed/>}{tab==="Insurance"&&<Grid2><Chart title={w("Claims by state")} sub={w("Amount")}><HBars rows={[]} fmt={String} none={w("Not available yet: the insurance service does not give claim amounts by state.")}/></Chart><Chart title={w("Claims by insurer")} sub={w("Share")}><HBars rows={[]} fmt={String} none={w("Not available yet: the insurance service does not give claim amounts by insurer.")}/></Chart></Grid2>}
  {tab==="Not invoiced"&&<NotInvoiced/>}{tab==="Refunds & cancellations"&&<Refunds/>}
 </Page>;
}
function usePays(){const pays=useGet<R[]>("payments",{status:"CONFIRMED"});const all=listOf(pays.data);const cur=main(all);return {pays,cur,rows:all.filter(r=>str(r.currency)===cur)};}
function Today(){
 const w=useW();const f=useFmt();const zone=useFacilityProfile().timeZone;const {pays,cur,rows}=usePays();
 if(pays.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 const day=(x:unknown)=>facilityDay(str(x),zone);const today=facilityDay(Date.now(),zone);
 const days=[...Array(7)].map((_x,k)=>facilityDay(Date.now()-(6-k)*864e5,zone));
 const sumOn=(d:string)=>rows.filter(r=>day(r.createdAt)===d).reduce((s,r)=>s+numv(r.amountMinor),0);
 const todays=rows.filter(r=>day(r.createdAt)===today);const got=sumOn(today),yest=sumOn(days[5]);
 const hour=(r:R)=>Number(new Intl.DateTimeFormat("en-GB",{timeZone:zone??undefined,hour:"2-digit",hourCycle:"h23"}).format(new Date(str(r.createdAt))));
 return <>
  <Kpis items={[{t:w("Money received"),v:f.money(got,cur),icon:<Banknote/>,tone:"ok"},{t:w("Receipts"),v:String(todays.length),icon:<Receipt/>},
   {t:w("Average receipt"),v:todays.length?f.money(Math.round(got/todays.length),cur):"—",icon:<Calculator/>},{t:w("Against yesterday"),v:yest?(got>=yest?"+":"")+Math.round((got/yest-1)*100)+"%":"—",icon:<TrendingUp/>,tone:got>=yest?"ok":"warn"}]}/>
  <Grid2>
   <Chart wide title={w("Money received, last 7 days")} sub={w("Today is darker")}><Cols label={w("Last 7 days")} rows={days.map(d=>[d.slice(8)+"/"+d.slice(5,7),sumOn(d)])} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} lastIsNow/></Chart>
   <Chart title={w("By hour, today")} sub={w("When patients pay")}><Cols label={w("By hour")} rows={[...Array(11)].map((_x,k)=>[String(7+k).padStart(2,"0")+"h",todays.filter(r=>hour(r)===7+k).reduce((s,r)=>s+numv(r.amountMinor),0)])} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)}/></Chart>
   <Chart title={w("By service")} sub={w("What was paid for")}><HBars rows={[]} fmt={String} none={w("Not available yet: payments do not carry the service they paid for.")}/></Chart>
  </Grid2>
 </>;
}
function ByWay(){
 const w=useW();const f=useFmt();const tenders=useTenders();const {pays,cur,rows}=usePays();
 if(pays.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 const ways=Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=tenders.name(r.tenderCode);m[k]=(m[k]??0)+numv(r.amountMinor);return m;},{}));
 return <>
  <Grid2><Chart title={w("Share by way of paying")} sub={w("Today")}><Donut rows={ways} label={w("Money by way of paying")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Checked and not yet checked")} sub={w("Payments made outside the till")}><HBars rows={[]} fmt={String} none={w("Not available yet: the payments list does not say which payments a supervisor checked.")}/></Chart></Grid2>
  <Card title={w("Totals")}>{ways.map(([n,x])=><Line key={n} a={n} b={f.money(x,cur)}/>)}<Line a={w("Total")} b={f.money(ways.reduce((s,x)=>s+x[1],0),cur)} t/></Card>
 </>;
}
function Owed(){
 const w=useW();const f=useFmt();const debt=useGet<{currency?:string;summary?:R;items?:R[];total?:number}>("worklists/patient-debt",{kind:"ALL",limit:200});
 if(debt.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 const list=listOf(debt.data);const sum=debt.data?.summary??{};const cur=str(debt.data?.currency)||main(list);const still=numv(sum.totalWipMinor)+numv(sum.totalBilledDueMinor);
 const largest=list.filter(r=>str(r.currency||cur)===cur).map(r=>[str(r.patientName)||"—",numv(r.netPayableMinor??r.outstandingDebtMinor)] as [string,number]).filter(p=>p[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
 return <>
  <Kpis items={[{t:w("Still owed"),v:f.money(still,cur),icon:<Coins/>,tone:"warn"},{t:w("Patients owing"),v:str(debt.data?.total??list.length),icon:<Users/>},
   {t:w("Emergency, not yet paid"),v:"—",icon:<Siren/>,tone:"urg"},{t:w("Deposits held"),v:sum.totalDepositsMinor==null?"—":f.money(sum.totalDepositsMinor,cur),icon:<PiggyBank/>,tone:"ok"}]}/>
  <Grid2><Chart title={w("How old the debt is")} sub={w("Debt by age in days")}><HBars rows={[]} fmt={String} none={w("Not available yet: the debt list does not give the age of each debt.")}/></Chart>
   <Chart title={w("Who owes")} sub={w("By kind of visit")}><HBars rows={[]} fmt={String} none={w("Not available yet: the debt list does not give the kind of visit.")}/></Chart>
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
 const w=useW();const f=useFmt();const refunds=useGet<R[]>("refunds");const rows=listOf(refunds.data);const cur=main(rows);const inCur=rows.filter(r=>str(r.currency)===cur);
 if(refunds.failure)return <Note tone="urg">{w("The billing service is not answering")}</Note>;
 const byReason=Object.entries(inCur.reduce<Record<string,number>>((m,r)=>{const k=str(r.reason)||"—";m[k]=(m[k]??0)+numv(r.amountMinor);return m;},{})).sort((a,b)=>b[1]-a[1]);
 return <Grid2>
  <Chart title={w("Refunds and cancellations")} sub={w("Number and amount")}><Line a={w("Number")} b={String(rows.length)}/><Line a={w("Amount")} b={f.money(inCur.reduce((s,r)=>s+numv(r.amountMinor),0),cur)}/><Line a={w("Waiting for approval")} b={String(rows.filter(r=>str(r.status)==="REQUESTED").length)}/></Chart>
  <Chart title={w("By reason")} sub={w("Amount")}><HBars rows={byReason} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
 </Grid2>;
}
