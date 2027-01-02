"use client";
// Finance manager "My work", copied from the owner's drawing FINAL-cashier.html (Preview as: Finance manager). Every figure is a real read:
// billing (M19: payments, approvals waiting, patient debt, supplier bills, bank reconciliations, cashier shifts, trial balance, price
// proposals) and insurance (M20) only when insurance is switched on. Account numbers are the hospital's ledger accounts as recorded.
import {AlertTriangle,Banknote,Building2,CheckCheck,Clock,Coins,FileSearch,History,Package,Play,Tags,Wallet} from "lucide-react";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {facilityDay} from "../../../lib/facility-format";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {mainTotals,receiptNo,receiptsToday,totalsOf} from "../../../lib/billing-and-cashier/totals";
import {debtOf,notInvoiced} from "../../../lib/billing-and-cashier/debt";
import {patientRefOf,saleCustomer} from "../../../lib/billing-and-cashier/counter-sale";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {TEXT,atLeast,navigable,billingHref,dayWords,fill,givenBack,isToday,joined,mainCurrency,num,receiptStateOf,rows,screenHref,str,useFinanceHome,useMoney,tenderWord,
 type Lang,type Row,type Src,type Statuses,type Who} from "./finance-home";
import {Card,Chart,Columns,Hero,HomePage,Kpis,Pill,ReadState,Ring,Rows,Tiles,stateWhy,styles,type Point} from "./FinanceHomeParts";
import {useHospitalName} from "../../../lib/hospital-name";

export function FinanceManagerHome(props:{lang:Lang;statuses:Statuses;who?:Who;now?:Date}){
 const {src,refresh}=useFinanceHome("finance",props.statuses);
 return <FinanceManagerHomeView {...props} src={src} refresh={refresh}/>;
}
/** The drawn home from already-read sources (the hook above reads them). */
export function FinanceManagerHomeView({lang,statuses,who,now,src,refresh}:{lang:Lang;statuses:Statuses;who?:Who;now?:Date;src:Record<string,Src>;refresh:()=>void}){
 const t=TEXT[lang];const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;const zone=profile?.timeZone;
 // The drawn hero names the hospital under the job; empty until the hospital profile is read.
 const hospital=useHospitalName(lang)??"";
 const money=useMoney(src,lang);
 const directory=useStaffDirectory();
 const today=now??new Date(),todayDay=facilityDay(today,zone);
 const ph=(id:string)=>src[id]?.phase??"loading";
 const payments=rows(src.payments)??[];
 // Today's money and the seven days are added up by the service over whole days; the list of payments stops at 200 and only gives the latest receipts.
 const received=totalsOf(src.totals?.phase==="ready"?src.totals.data:null),main=mainTotals(received),toCheck=(rows(src.unchecked)??payments.filter(p=>p.status==="UNKNOWN_PENDING_LOOKUP")).length;
 const refunds=rows(src.refunds)??[],discounts=rows(src.discounts)??[],coverages=rows(src.coverages)??[];
 const waiting=[...refunds.map(r=>({kind:"refund" as const,r})),...discounts.map(r=>({kind:"discount" as const,r})),...coverages.map(r=>({kind:"coverage" as const,r})),
  ...(rows(src.depositRefunds)??[]).map(r=>({kind:"depositRefund" as const,r})),...(rows(src.cancellations)??[]).map(r=>({kind:"cancellation" as const,r})),...(rows(src.corrections)??[]).map(r=>({kind:"correction" as const,r}))];
 const names=usePatientNames(waiting.slice(0,6).map(x=>patientRefOf(x.r)));
 // A counter sale has a customer and no patient: nobody is looked up for it.
 const patientName=(r:Row)=>saleCustomer(r,lang)||names(str(r.patientRef));
 const debt=debtOf(src.debt?.phase==="ready"?src.debt.data:null);
 // "Still owed" opens Reports on its "Money owed" figures and the list of everyone who owes; "Received today" opens the first figures.
 const reportsHref=billingHref(statuses,"reports"),owedHref=reportsHref&&reportsHref+(reportsHref.includes("?")?"&":"?")+"view=owed";
 // "Still owed" is everything patients owe (the one rule of lib/billing-and-cashier/debt.ts, the same as on Reports): charges not billed yet and draft
 // bills too. Invoices says "Issued, unpaid" and counts issued invoices only, so the part that is not on an invoice yet is named under the figure:
 // 3 500 owed here beside 0 on Invoices read as two figures for one thing (launch test F1).
 const loose=notInvoiced(src.debt?.phase==="ready"?src.debt.data:null);
 const bills=rows(src.expenses)??[],overdue=bills.filter(e=>str(e.dueDate)&&str(e.dueDate)<todayDay);
 const recs=(rows(src.reconciliations)??[]).filter(r=>r.status!=="CLOSED");
 const shifts=rows(src.shifts)??[];
 // The service counts what waits for approval; the price list itself is not read here.
 const waitingIn=(s:Src|undefined)=>s?.phase==="ready"?Number((s.data as {total?:number}|null)?.total??0):0;
 const newPrices=waitingIn(src.tariffs),prices=newPrices+waitingIn(src.serviceTariffs);
 // Decisions of the same person on other pages. "All done" is said only when these are empty too.
 const billDrafts=(rows(src.billDrafts)??[]).length,stockWaits=waitingIn(src.stockApprovals),others=prices+billDrafts+stockWaits;
 const stockHref=navigable(statuses?.M22)?"/workforce/stores/approval-queue":undefined;
 const disputes=(rows(src.disputes)??[]).filter(d=>d.status==="OPEN").length;
 const claims=(rows(src.claims)??[]).filter(c=>c.status==="SUBMITTED").length,auths=(rows(src.auths)??[]).filter(a=>a.status==="SUBMITTED").length;
 const attention=[src.disputes?.phase==="ready"&&fill(t.disputedInvoice,disputes),src.claims?.phase==="ready"&&fill(t.claimAwaiting,claims),
  src.auths?.phase==="ready"&&fill(t.permAwaiting,auths),src.payments?.phase==="ready"&&fill(t.paymentsToCheck,toCheck)].filter(Boolean).join(" · ");
 // The line keeps its place from the start while its figures are on their way, so the welcome card under it does not move.
 const attentionReading=[src.disputes,src.claims,src.auths,src.payments].some(s=>s?.phase==="loading");
 const cur=main?.currency??"";
 const days:Point[]=[6,5,4,3,2,1,0].map(k=>{const d=facilityDay(today.getTime()-k*86400000,zone);
  const label=new Intl.DateTimeFormat(lang==="fr"?"fr":"en-GB",{timeZone:"UTC",day:"numeric",month:"short"}).format(new Date(d+"T00:00:00Z"));
  return [label,main?.byDay.find(x=>x.day===d)?.amountMinor??0];});
 const trial=rows(src.trial)??[];
 // Money is held in the accounts of class 5 and in the account of each way to pay, whatever number the hospital gave it (the same rule as Cash & transfers).
 const payAccounts=new Set((rows(src.tenders)??[]).filter(x=>x.status==="ACTIVE").map(x=>str(x.ledger_account_code??x.ledgerAccountCode)));
 const held:Point[]=trial.filter(a=>str(a.accountCode).startsWith("5")||payAccounts.has(str(a.accountCode))).map(a=>[str(a.accountCode)+" "+(str(a.name)||str(a.accountName)),num(a.debitMinor)-num(a.creditMinor)] as Point).filter(x=>x[1]);
 const tcur=mainCurrency(trial)||cur;
 const approvals=billingHref(statuses,"approvals"),expensesHref=billingHref(statuses,"expenses"),recHref=expensesHref&&expensesHref+"&view=reconciliation",pricesHref=billingHref(statuses,"prices"),receiptHref=screenHref(statuses,"M19-S05");
 const asker=(r:Row)=>r.requestedByMe===true?t.you:directory.find(str(r.requestedBy))?.displayName?.trim()||"—";

 return <HomePage name="finance">
  {(attention||attentionReading)&&<div className={styles.note+" "+styles.warn} role="status" data-finance-attention><AlertTriangle aria-hidden="true"/><span>{t.needsAttention}{attention||"…"}</span></div>}
  <Hero who={who} job={t.finance} dept={hospital} day={dayWords(today,lang,zone)} lang={lang} t={t} actions={[
   {key:"next",label:t.decideNext,icon:Play,href:approvals,primary:true},{key:"find",label:t.findDocument,icon:FileSearch,href:billingHref(statuses,"verify")},
   {key:"resume",label:t.resumeRec,icon:History,href:recs.length?recHref:undefined,title:t.resumeSoon}]}/>
  <Kpis t={t} items={[
   {key:"approval",label:t.waitingApproval,value:joined(src.refunds,src.discounts)==="ready"?waiting.length:null,sub:others?fill(t.moreWait,others):t.discountsRefunds,icon:CheckCheck,tone:waiting.length||others?"warn":"ok",href:approvals,why:stateWhy(joined(src.refunds,src.discounts),t)},
   {key:"received",label:t.receivedToday,value:src.totals?.phase==="ready"?money.sum(received,"receivedMinor"):null,sub:fill(t.receipts,receiptsToday(received))+givenBack(received,money,t.givenBack),icon:Banknote,tone:"ok",href:billingHref(statuses,"reports"),why:stateWhy(ph("totals"),t)},
   {key:"owed",label:t.stillOwedK,value:src.debt?.phase==="ready"?(debt.atLeast?t.atLeast+" ":"")+money.sum(debt.owed,"owedMinor"):null,sub:loose.length?fill(t.byPatientsNotInvoiced,money.sum(loose,"notInvoicedMinor")):t.byPatients,icon:Coins,tone:"warn",href:owedHref,why:stateWhy(ph("debt"),t)},
   {key:"bills",label:t.billsToPay,value:src.expenses?.phase==="ready"?money.sum(bills,"totalMinor"):null,sub:fill(t.overdue,overdue.length),icon:Wallet,tone:overdue.length?"urg":"",href:expensesHref,why:stateWhy(ph("expenses"),t)}]}/>
  <div className={styles.grid3}>
   <Card id="decision" title={t.decision} href={approvals} t={t}>
    <ReadState phase={joined(src.refunds,src.discounts)} t={t} onRetry={refresh}/>
    {joined(src.refunds,src.discounts)==="ready"&&<Rows caption={t.decision} empty={others?fill(t.othersWait,others):t.allDone} cols={[{key:"r",label:t.request},{key:"p",label:t.patient},{key:"a",label:t.amount},{key:"b",label:t.askedBy}]}
     rows={waiting.slice(0,6).map(({kind,r})=>kind==="refund"?{key:"r"+str(r.refundId),cells:[<span key="r"><b>{t.refund}</b><small>{str(r.refundId).slice(0,8).toUpperCase()}</small></span>,<span key="p">{patientName(r)||"—"}</span>,
       <b key="a">{money.one(r.amountMinor,r.currency)}</b>,<span key="b">{asker(r)}</span>]}
      :kind==="depositRefund"||kind==="cancellation"||kind==="correction"?{key:kind+str(r.refundId??r.requestId),cells:[<span key="r"><b>{t[kind]}</b><small>{str(r.refundId??r.requestId).slice(0,8).toUpperCase()}</small></span>,<span key="p">{patientName(r)||"—"}</span>,
       <b key="a">{r.amountMinor==null?"—":money.one(r.amountMinor,r.currency)}</b>,<span key="b">{asker(r)}</span>]}
      :kind==="coverage"?{key:"c"+str(r.coverageId),cells:[<span key="r"><b>{r.kind==="EXEMPTION"?t.exemption:t.credit}</b><small>{str(r.coverageId).slice(0,8).toUpperCase()}</small></span>,<span key="p">{patientName(r)}</span>,
       <b key="a">{r.limitMinor==null?"—":money.one(r.limitMinor,r.currency)}</b>,<span key="b">{asker(r)}</span>]}
      :{key:"d"+str(r.chargeId),cells:[<span key="r"><b>{t.discount}</b><small>{str(r.chargeCode)}</small></span>,<span key="p">{patientName(r)}</span>,
       <b key="a">{money.one(r.discountRequestedMinor,r.currency)}</b>,<span key="b">{asker(r)}</span>]})}/>}
   </Card>
   <div>
    <Card id="closing" title={t.closingDay} t={t}>
     <Tiles empty={t.allDone} items={[
      {key:"shifts",icon:Clock,title:t.cashierShifts,sub:src.shifts?.phase==="ready"?(shifts.length?fill(t.toClose,shifts.length):t.noneWaiting):stateWhy(ph("shifts"),t),href:screenHref(statuses,"M19-S07"),tone:shifts.length?"urg":"ok"},
      {key:"bank",icon:Building2,title:t.bankRec,sub:src.reconciliations?.phase==="ready"?fill(t.nOpen,recs.length):stateWhy(ph("reconciliations"),t),href:recHref},
      {key:"overdue",icon:Wallet,title:t.overdueBills,sub:src.expenses?.phase==="ready"?fill(t.nBills,overdue.length):stateWhy(ph("expenses"),t),href:expensesHref,tone:overdue.length?"urg":"ok"},
      ...(src.billDrafts?.phase==="ready"?[{key:"billdrafts",icon:Wallet,title:t.billsToApprove,sub:fill(t.toApprove,atLeast(billDrafts)),href:expensesHref&&expensesHref+"&view=draft",tone:billDrafts?"urg" as const:"ok" as const}]:[]),
      ...(src.stockApprovals?.phase==="ready"?[{key:"stock",icon:Package,title:t.stockToApprove,sub:fill(t.toApprove,stockWaits),href:stockHref,tone:stockWaits?"urg" as const:"ok" as const}]:[]),
      {key:"prices",icon:Tags,title:t.priceChanges,sub:joined(src.tariffs,src.serviceTariffs)==="ready"?fill(t.toApprove,prices):stateWhy(joined(src.tariffs,src.serviceTariffs),t),
       // A price is decided on the price list; a service charged automatically in Billing setup.
       href:prices&&!newPrices?billingHref(statuses,"setup"):newPrices&&pricesHref?pricesHref+"&view=proposed":pricesHref}]}/>
    </Card>
   </div>
  </div>
  <div className={styles.grid2}>
   <Chart id="received7" title={t.received7} sub={t.todayDarker}>
    <ReadState phase={ph("totals")} t={t} onRetry={refresh}/>
    {src.totals?.phase==="ready"&&<Columns list={days} label={t.received7} short={v=>money.short(v,cur)} show={v=>money.one(v,cur)}/>}
   </Chart>
   <Chart id="held" title={t.moneyHeld} sub={t.heldSub}>
    <ReadState phase={ph("trial")} t={t} onRetry={refresh}/>
    {src.trial?.phase==="ready"&&<Ring list={held} label={t.moneyHeld} show={v=>money.one(v,tcur)} short={money.short(held.reduce((s,x)=>s+x[1],0),tcur)} unit={money.name(tcur)} t={t}/>}
   </Chart>
  </div>
  <Card id="receipts" title={t.latestReceipts} href={receiptHref} t={t}>
   <ReadState phase={ph("payments")} t={t} onRetry={refresh}/>
   {src.payments?.phase==="ready"&&<Rows caption={t.latestReceipts} empty={t.nothingYet} cols={[{key:"r",label:t.receipt},{key:"p",label:t.patient},{key:"h",label:t.how},{key:"a",label:t.amount},{key:"s",label:t.state}]}
    rows={payments.filter(p=>p.status!=="REVERSED").slice(0,5).map((p:Row)=>{const [st,tone]=receiptStateOf(p,refunds,lang);return {key:str(p.paymentId),cells:[
     <span key="r"><b>{receiptNo(p.receiptNumber)||"—"}</b><small>{p.createdAt?showTime(str(p.createdAt),isToday(p.createdAt,zone,now)?{part:"time"}:{}):""}</small></span>,<span key="p">{str(p.patientName)||"—"}</span>,
     <span key="h">{tenderWord(p.tenderCode,lang)}</span>,<b key="a">{money.one(p.amountMinor,p.currency)}</b>,<Pill key="s" text={st} tone={tone}/>]};})}/>}
  </Card>
 </HomePage>;
}
