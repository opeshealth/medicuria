"use client";
// The three pages the owner's drawing (1-cashier-billing-finance.html, 13 Dec 2026) adds to the cashier, billing officer and finance manager menus:
// Reports (documents to preview and print first, charts after: owner decision), Help (how to do the common tasks) and Stock requests (the
// department request page shared by the drawings, SYNC-CONTRACT.md). Figures come only from the billing service's existing reads, added on the
// page within one currency; what the service does not keep says so ("to be built") and is never filled with an example.
import {useMemo,useState} from "react";
import {Banknote,Download,Eye,Plus,Printer,Receipt,ReceiptText,TrendingUp} from "lucide-react";
import routes from "../../lib/app-shell/public-page-routes.json";
import {call} from "../../lib/billing-and-cashier/client";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {facilityDay} from "../../lib/facility-format";
import {useFacilityProfile} from "../../lib/facility-profile";
import {styles,useBilling,useBillingFlow,useLoad,useOptionLabel,FailureView,Loading} from "./ui";
import {DBars,DCard,DCols,DEmpty,DGrid,DLines,DRing,DTabs,HeadActions,NotBuilt,StatePill,shortMinor,useMinor,type Point} from "./DrawnKit";
import drawn from "./drawn.module.css";

type Row={[key:string]:unknown};
const items=(d:unknown):Row[]=>Array.isArray(d)?d as Row[]:Array.isArray((d as {items?:unknown})?.items)?(d as {items:Row[]}).items:[];
const n=(v:unknown)=>Number(v)||0;
const mainCurrency=(rows:Row[])=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const c=String(r.currency??"");if(c)m[c]=(m[c]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
/** The drawn words ("dw." keys of the billing dictionary). */
function useWords(){const b=useBilling();return {...b,w:(k:string)=>b.t("dw."+k)};}

/* ------------------------------------------------------------------ Reports: documents first */
type Job="C"|"B"|"F";
/** Every paper the drawing lists, in its order: code, English and French names, paper, whether the platform prints it, and the jobs whose list
 * shows it (C cashier, B billing officer, F finance manager). The blank preview opens the hospital document catalogue page where one exists. */
const DOCS:[string,string,string,string,boolean,Job[]][]=[
 ["P11","Payment receipt","Reçu de paiement","80mm",true,["C","F"]],
 ["DOC-M19-05","Advance acknowledgment","Accusé d'avance","80mm",true,["C","F"]],
 ["DOC-M19-10","Deposit receipt","Reçu de dépôt","80mm",true,["C","B","F"]],
 ["P10","Hospital invoice","Facture","A4",true,["C","B","F"]],
 ["DOC-M19-06","Credit note and refund","Avoir et remboursement","A5",true,["B","F"]],
 ["DOC-M19-08","Cash payment authorization","Autorisation de paiement en espèces","A5",true,["C","F"]],
 ["DOC-M19-07","Account statement","Relevé de compte","A4",true,["B","F"]],
 ["DOC-M19-11","Interim bill","Facture provisoire","A4",true,["B","F"]],
 ["DOC-M19-12","Discharge receipt","Reçu de sortie","A4",true,["C","B","F"]],
 ["NEW","Exit pass","Quitus / Bon de sortie","A5",false,["C","B","F"]],
 ["DOC-M19-04","Service charge request","Demande de prestation","A4",true,["B","F"]],
 ["NEW","Proforma estimate","Facture proforma (devis)","A4",false,["B","F"]],
 ["NEW","Instalment plan","Échéancier de paiement","A4",false,["B","F"]],
 ["NEW","Exemption certificate","Attestation d'exonération / cas social","A4",false,["B","F"]],
 ["DOC-M19-03","Shift reconciliation","Rapprochement de caisse","A4",true,["C","F"]],
 ["NEW","Denomination count sheet","Billetage (comptage des espèces)","A4",false,["C","F"]],
 ["DOC-M19-09","Daily cashier report","Rapport journalier de caisse","A4",true,["C","F"]],
 ["NEW","Cash book","Brouillard de caisse","A4",false,["C","F"]],
 ["NEW","Bank or mobile money deposit slip","Bordereau de versement","A5",false,["C","F"]],
 ["NEW","Petty cash voucher","Bon de petite caisse","A5",false,["F"]],
 ["DOC-M19-14","Expense voucher","Pièce de dépense","A4",true,["F"]],
 ["DOC-M19-13","Trial balance","Balance générale","A4",true,["F"]],
 ["NEW","Accounting journal","Journal comptable","A4",false,["F"]],
 ["NEW","General ledger","Grand livre","A4",false,["F"]],
 ["NEW","Balance sheet","Bilan","A4",false,["F"]],
 ["NEW","Income statement","Compte de résultat","A4",false,["F"]],
 ["NEW","Aged balance","Balance âgée","A4",false,["B","F"]],
 ["NEW","Bank reconciliation statement","État de rapprochement","A4",false,["F"]],
 ["NEW","Price list","Tarif des prestations","A4",false,["C","B","F"]],
 ["DOC-M20-03","Claim form","Feuille de soins / demande de remboursement","A4",false,["B","F"]],
 ["DOC-M20-02","Prior authorization request","Demande de prise en charge","A4",false,["B","F"]],
 ["DOC-M20-01","Eligibility slip","Fiche de vérification des droits","A5",false,["B","F"]],
 ["NEW","Insurer batch statement","Bordereau récapitulatif assureur","A4",false,["B","F"]],
 ["DOC-M20-07","Insurer remittance","Avis de règlement assureur","A4",false,["B","F"]],
];
const DOC_PAGES=(routes as {documents?:Record<string,string>}).documents??{};
/** The job whose drawn report this session sees, from its billing permissions (the service still checks every read). */
export function reportJob(can:(p:string)=>boolean):Job{
 if(can("m19:post")||can("m19:shift_approve")||can("m19:config_approve"))return "F";
 if(can("m19:cashier"))return "C";
 return "B";
}
/** Chart tabs of each drawn report, in the drawn order. */
const TABS:Record<Job,string[]>={C:["today","byWay","byService","refundsCanc"],B:["byService","moneyOwed","insurance","notInvoiced"],F:["today","byWay","byService","moneyOwed","insurance","refundsCanc"]};

export function ReportsScreen(){
 const {w,lang,t}=useWords();const {can}=useBillingFlow();const job=reportJob(can);
 const docs=DOCS.filter(d=>d[5].includes(job));
 const issued=useLoad<{recent?:Row[]}>(s=>call("GET","verify",{signal:s}),[]);
 const recent=items(issued.data?.recent);
 const opt=useOptionLabel();
 const [tab,setTab]=useState(TABS[job][0]);
 const csv=()=>{
  const cell=(v:unknown)=>`"${String(v??"").replace(/"/g,'""')}"`;
  const lines=[[w("code"),w("document"),w("paper"),w("inPlatform")].map(cell).join(","),...docs.map(d=>[d[0],d[1]+" / "+d[2],d[3],d[4]?w("yes"):w("toBuild")].map(cell).join(",")),"",
   [w("number"),w("kind"),w("copies")].map(cell).join(","),...recent.map(r=>[r.docNumber,opt(String(r.docCode??"")),r.copyNo].map(cell).join(","))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download="report-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(a.href);
 };
 return <>
  <HeadActions><button type="button" className="button-secondary" onClick={csv}><Download aria-hidden="true"/>{w("exportExcel")}</button>
   <button type="button" className="button-secondary" onClick={()=>window.print()}><Printer aria-hidden="true"/>{w("print")}</button></HeadActions>
  <DCard id="rp-docs" title={w("docsTitle")} sub={w("docsSub")}>
   <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{w("docsTitle")}</caption>
    <thead><tr><th scope="col">{w("code")}</th><th scope="col">{w("document")}</th><th scope="col">{w("paper")}</th><th scope="col">{w("inPlatform")}</th><th scope="col"><span className="visually-hidden">{w("preview")}</span></th></tr></thead>
    <tbody>{docs.map(([code,en,fr,paper,yes],k)=>{const page=code!=="NEW"?DOC_PAGES[code]:undefined;
     return <tr key={code+k}><td data-label={w("code")}><span className={drawn.code}>{code}</span></td>
      <td data-label={w("document")} data-primary=""><b>{lang==="fr"?fr:en}</b><small className={drawn.small}>{lang==="fr"?en:fr}</small></td>
      <td data-label={w("paper")}>{paper}</td>
      <td data-label={w("inPlatform")}><StatePill text={yes?w("yes"):w("toBuild")} tone={yes?"ok":"warn"}/></td>
      <td data-action="">{page?<a className="button-secondary" href={page} target="_blank" rel="noreferrer"><Eye aria-hidden="true"/>{w("preview")}</a>
       :<button type="button" className="button-secondary" disabled title={w("noBlankPreview")}><Eye aria-hidden="true"/>{w("preview")}</button>}</td></tr>;})}</tbody></table></div>
  </DCard>
  <DCard id="rp-issued" title={w("issuedTitle")}>
   {issued.loading?<Loading/>:issued.failure?<FailureView failure={issued.failure} onRetry={issued.reload}/>:recent.length===0?<DEmpty>{t("state.empty")}</DEmpty>:<>
   <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{w("issuedTitle")}</caption>
    <thead><tr><th scope="col">{w("number")}</th><th scope="col">{w("kind")}</th><th scope="col">{w("patient")}</th><th scope="col">{w("copies")}</th><th scope="col"><span className="visually-hidden">{w("reprint")}</span></th></tr></thead>
    <tbody>{recent.map((r,k)=><tr key={String(r.documentId??k)}><td data-label={w("number")} data-primary="">{String(r.docNumber??"—")}</td><td data-label={w("kind")}>{opt(String(r.docCode??""))}</td>
     {/* The verification read carries no patient (backend): "—". */}<td data-label={w("patient")}>—</td>
     <td data-label={w("copies")}>{r.copyNo==null?"—":String(r.copyNo)}</td>
     <td data-action=""><button type="button" className="button-secondary" disabled title={w("reprintNotBuilt")}><Printer aria-hidden="true"/>{w("reprint")}</button></td></tr>)}</tbody></table></div>
   <NotBuilt text={w("reprintNotBuilt")}/></>}
  </DCard>
  <h2 className={drawn.listTitle}>{w("chartsTitle")}</h2>
  <DTabs label={w("chartsTitle")} tabs={TABS[job].map(k=>({key:k,label:w(k)}))} value={tab} onChange={setTab}/>
  {tab==="today"&&<Today/>}{tab==="byWay"&&<ByWay/>}{tab==="byService"&&<DCard id="rp-svc" title={w("byService")} sub={w("whatPaid")}><NotBuilt text={w("serviceNotBuilt")}/></DCard>}
  {tab==="moneyOwed"&&<Owed/>}{tab==="insurance"&&<DCard id="rp-ins" title={w("insurance")}><NotBuilt text={w("insuranceNotBuilt")}/></DCard>}
  {tab==="notInvoiced"&&<NotInvoiced/>}{tab==="refundsCanc"&&<Refunds/>}
 </>;
}
/** Confirmed payments, read once for the charts of the report. */
function usePayments(){
 const pays=useLoad<Row[]>(s=>call("GET","payments",{signal:s,query:{status:"CONFIRMED"}}),[]);
 const rows=items(pays.data),cur=mainCurrency(rows);
 return {pays,cur,rows:rows.filter(r=>r.currency===cur)};
}
function Today(){
 const {w,lang,digits}=useWords();const money=useMinor();const zone=useFacilityProfile().timeZone;const {pays,cur,rows}=usePayments();
 if(pays.loading)return <Loading/>;if(pays.failure)return <FailureView failure={pays.failure} onRetry={pays.reload}/>;
 const today=facilityDay(Date.now(),zone);const dayOf=(r:Row)=>facilityDay(String(r.createdAt??""),zone);
 const days=[...Array(7)].map((_x,k)=>facilityDay(Date.now()-(6-k)*864e5,zone));
 const sumOn=(d:string)=>rows.filter(r=>dayOf(r)===d).reduce((s,r)=>s+n(r.amountMinor),0);
 const todays=rows.filter(r=>dayOf(r)===today);const got=sumOn(today),yesterday=sumOn(days[5]);
 const label=(d:string)=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{timeZone:"UTC",day:"numeric",month:"short"}).format(new Date(d+"T00:00:00Z"));
 const hourOf=(r:Row)=>Number(new Intl.DateTimeFormat("en-GB",{timeZone:zone??undefined,hour:"2-digit",hourCycle:"h23"}).format(new Date(String(r.createdAt))));
 const hours:Point[]=[...Array(11)].map((_x,k)=>[String(7+k).padStart(2,"0")+"h",todays.filter(r=>hourOf(r)===7+k).reduce((s,r)=>s+n(r.amountMinor),0)]);
 const short=(v:number)=>shortMinor(v,decimalsFor(digits,cur));
 const tiles:[string,string,typeof Banknote,string][]=[[w("moneyReceived"),money(got,cur),Banknote,"ok"],[w("receipts"),String(todays.length),Receipt,""],
  [w("avgReceipt"),todays.length?money(Math.round(got/todays.length),cur):"—",ReceiptText,""],[w("againstYesterday"),yesterday?Math.round((got-yesterday)/yesterday*100)+"%":"—",TrendingUp,"warn"]];
 return <>
  <ul className={drawn.kpis}>{tiles.map(([l,v,Icon,tone])=><li key={l} className={drawn.kpi+(tone?" "+drawn[tone]:"")}><span className={drawn.kpiIcon} aria-hidden="true"><Icon/></span><div><small className={drawn.small}>{l}</small><b className={drawn.kpiValue}>{v}</b></div></li>)}</ul>
  <DCard id="rp-7" title={w("last7")} sub={w("todayDarker")}><DCols list={days.map(d=>[label(d),sumOn(d)] as Point)} show={short} label={w("last7")} now/></DCard>
  <DGrid>
   <DCard id="rp-h" title={w("byHour")} sub={w("whenPay")}><DCols list={hours} show={short} label={w("byHour")}/></DCard>
   <DCard id="rp-s" title={w("byService")} sub={w("whatPaid")}><NotBuilt text={w("serviceNotBuilt")}/></DCard>
  </DGrid>
  <p className={styles.hint}>{w("partialRead")}</p>
 </>;
}
function ByWay(){
 const {w,digits}=useWords();const money=useMinor();const zone=useFacilityProfile().timeZone;const opt=useOptionLabel();const {pays,cur,rows}=usePayments();
 const today=facilityDay(Date.now(),zone);
 const list=useMemo(()=>{const m=new Map<string,number>();for(const r of rows)if(facilityDay(String(r.createdAt??""),zone)===today)m.set(opt(String(r.tenderCode??"")),(m.get(opt(String(r.tenderCode??"")))??0)+n(r.amountMinor));return [...m].sort((a,b)=>b[1]-a[1]) as Point[];},[rows,zone,today,opt]);
 if(pays.loading)return <Loading/>;if(pays.failure)return <FailureView failure={pays.failure} onRetry={pays.reload}/>;
 const total=list.reduce((s,p)=>s+p[1],0);
 return <DGrid>
  <DCard id="rp-w" title={w("shareByWay")} sub={w("today")}><DRing list={list} label={w("shareByWay")} show={v=>money(v,cur)} short={shortMinor(total,decimalsFor(digits,cur))} unit={cur}/></DCard>
  <DCard id="rp-t" title={w("totals")}><DLines list={[...list.map(([k,v])=>[k,money(v,cur)] as [string,string]),[w("total"),money(total,cur)]]}/></DCard>
 </DGrid>;
}
function Owed(){
 const {w,digits}=useWords();const money=useMinor();
 const debt=useLoad<{currency?:string;summary?:Row;items?:Row[];total?:number}>(s=>call("GET","worklists/patient-debt",{signal:s,query:{kind:"ALL",limit:200}}),[]);
 if(debt.loading)return <Loading/>;if(debt.failure)return <FailureView failure={debt.failure} onRetry={debt.reload}/>;
 const list=items(debt.data),sum=debt.data?.summary??{},cur=String(debt.data?.currency??mainCurrency(list));
 const owed:Point[]=([[w("notInvoicedCharges"),n(sum.totalWipMinor)],[w("balance"),n(sum.totalBilledDueMinor)]] as Point[]).filter(p=>p[1]>0);
 const largest:Point[]=list.filter(r=>String(r.currency??cur)===cur).map(r=>[String(r.patientName??"—"),n(r.netPayableMinor??r.outstandingDebtMinor)] as Point).filter(p=>p[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const still=n(sum.totalWipMinor)+n(sum.totalBilledDueMinor);
 return <>
  <ul className={drawn.kpis}>
   <li className={drawn.kpi+" "+drawn.warn}><span className={drawn.kpiIcon} aria-hidden="true"><Banknote/></span><div><small className={drawn.small}>{w("stillOwed")}</small><b className={drawn.kpiValue}>{money(still,cur)}</b></div></li>
   <li className={drawn.kpi}><span className={drawn.kpiIcon} aria-hidden="true"><Receipt/></span><div><small className={drawn.small}>{w("patientsOwing")}</small><b className={drawn.kpiValue}>{String(debt.data?.total??list.length)}</b></div></li>
   <li className={drawn.kpi}><span className={drawn.kpiIcon} aria-hidden="true"><ReceiptText/></span><div><small className={drawn.small}>{w("depositsHeld")}</small><b className={drawn.kpiValue}>{sum.totalDepositsMinor==null?"—":money(n(sum.totalDepositsMinor),cur)}</b></div></li>
  </ul>
  <DGrid>
   <DCard id="rp-o" title={w("moneyOwed")} sub={cur}><DRing list={owed} label={w("moneyOwed")} show={v=>money(v,cur)} short={shortMinor(still,decimalsFor(digits,cur))} unit={cur}/></DCard>
   <DCard id="rp-l" title={w("largest")}><DBars list={largest} show={v=>money(v,cur)}/></DCard>
  </DGrid>
 </>;
}
function NotInvoiced(){
 const {w}=useWords();const money=useMinor();
 const open=useLoad<{total?:number;items?:Row[]}>(s=>call("GET","worklists/uninvoiced",{signal:s,query:{offset:0,limit:200}}),[]);
 const unpriced=useLoad<{total?:number}>(s=>call("GET","worklists/unpriced",{signal:s,query:{offset:0,limit:1}}),[]);
 if(open.loading)return <Loading/>;if(open.failure)return <FailureView failure={open.failure} onRetry={open.reload}/>;
 const rows=items(open.data),cur=mainCurrency(rows),inCur=rows.filter(r=>r.currency===cur);
 const total=inCur.reduce((s,r)=>s+n(r.netMinor??r.amountMinor),0);
 return <DGrid>
  <DCard id="rp-ni" title={w("notInvoicedCharges")} sub={cur}><DLines list={[[w("number"),String(open.data?.total??rows.length)],[w("amount"),total?money(total,cur):"—"],[w("unpricedCharges"),String(unpriced.data?.total??"—")]]}/></DCard>
  <DCard id="rp-ns" title={w("byService")}><NotBuilt text={w("serviceNotBuilt")}/></DCard>
 </DGrid>;
}
function Refunds(){
 const {w,t}=useWords();const money=useMinor();
 const refunds=useLoad<Row[]>(s=>call("GET","refunds",{signal:s}),[]);
 if(refunds.loading)return <Loading/>;if(refunds.failure)return <FailureView failure={refunds.failure} onRetry={refunds.reload}/>;
 const rows=items(refunds.data),cur=mainCurrency(rows),inCur=rows.filter(r=>r.currency===cur);
 const byReason=[...inCur.reduce((m,r)=>m.set(String(r.reason??"—"),(m.get(String(r.reason??"—"))??0)+n(r.amountMinor)),new Map<string,number>())].sort((a,b)=>b[1]-a[1]) as Point[];
 return <DGrid>
  <DCard id="rp-r" title={w("refundsTotal")}><DLines list={[[w("number"),String(rows.length)],[w("amount"),money(inCur.reduce((s,r)=>s+n(r.amountMinor),0),cur)],[w("waitingApproval"),String(rows.filter(r=>r.status==="REQUESTED").length)]]}/></DCard>
  <DCard id="rp-rr" title={w("byReason")} sub={w("amount")}>{byReason.length?<DBars list={byReason} show={v=>money(v,cur)}/>:<DEmpty>{t("state.empty")}</DEmpty>}</DCard>
 </DGrid>;
}

/* ------------------------------------------------------------------ Help */
const HELP:[string,string][]=[["helpTake","helpTakeHow"],["helpWrong","helpWrongHow"],["helpRefund","helpRefundHow"],["helpEnd","helpEndHow"],["helpEmergency","helpEmergencyHow"],["helpOffline","helpOfflineHow"]];
/** Help, as drawn: one card of the common tasks and how to do them, the same for the three jobs. */
export function HelpScreen(){
 const {w}=useWords();
 return <section className={drawn.card} aria-label={w("helpTake")}><DLines list={HELP.map(([a,b])=>[w(a),w(b)])}/></section>;
}

/* ------------------------------------------------------------------ Stock requests */
const STOCK_STATES=["all","draft","submitted","approved","picking","issued","part","received","rejected","cancelled"];
/** Stock requests, as drawn (the department request page): New request, the state chips, the search and the list. Department requests are not
 * recorded on the server yet (backend: request record and stock office queue, SYNC-CONTRACT.md), so the page says so and New request is not offered. */
export function StockRequestsScreen(){
 const {w}=useWords();const [st,setSt]=useState("all");
 return <>
  <HeadActions><button type="button" className="button-primary" disabled title={w("stockEmpty")}><Plus aria-hidden="true"/>{w("newRequest")}</button></HeadActions>
  <div className={drawn.chipRow+" "+drawn.bare} role="group" aria-label={w("state")}>{STOCK_STATES.map(k=><button key={k} type="button" aria-pressed={st===k} onClick={()=>setSt(k)}>{w("st."+k)}</button>)}</div>
  <label className={drawn.search+" "+drawn.searchAlone}><span className="visually-hidden">{w("searchRequests")}</span><input type="search" placeholder={w("searchRequests")} disabled/></label>
  <section className={drawn.card}><DEmpty>{w("stockEmpty")}</DEmpty></section>
 </>;
}
