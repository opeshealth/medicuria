"use client";
// Cashier "My work", copied from the owner's drawing 1-cashier-billing-finance.html (Preview as: Cashier). Owner, 13 Dec 2026: the only chart on
// this home is "To collect, by category"; alerts as drawn. The drawn "Quick actions" row is gone (launch test, 28 Dec 2026): its five links repeated the sidebar. Every figure is a real billing read (M19); nothing is invented.
// "Next to pay" lists one row per patient, as drawn: the services of all their unpaid bills as labelled chips and the balance summed per currency.
// The emergency mark, count and alert appear only when the unpaid list says which patients are emergencies (field "emergency"); until the
// service sends it, the figure keeps the bill count and no patient is marked.
import {Bandage,Banknote,Bed,Clock,Coins,FlaskConical,History,Lock,LockOpen,Pill as PillIcon,Play,Radiation,ReceiptText,Search,Smartphone,Stethoscope,TriangleAlert,Undo2,Users,type LucideIcon} from "lucide-react";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {CATEGORY,TEXT,billingHref,dayWords,fill,givenBack,isToday,joined,mainCurrency,num,partRead,rows,receiptStateOf,screenHref,str,useFinanceHome,useMoney,tenderWord,words,
 type Lang,type Row,type Src,type Statuses,type Who} from "./finance-home";
import {Card,Chart,Empty,Hero,HomePage,Kpis,Line,NavLink,Person,Pill,ReadState,RowLink,Rows,Soon,Tiles,Bars,plural,stateWhy,styles,type Task} from "./FinanceHomeParts";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {CAT_FR,catOf,shareByCategory} from "../../../lib/billing-and-cashier/categories";
import {isCounterSale,saleCustomer} from "../../../lib/billing-and-cashier/counter-sale";
import {receiptNo,receiptsToday,totalsOf} from "../../../lib/billing-and-cashier/totals";

/** The drawn icon of each service chip (the drawing's Tabler icons, drawn with their Lucide counterparts). */
const CATEGORY_ICON:Record<string,LucideIcon>={CONSULTATION:Stethoscope,LAB_TEST:FlaskConical,IMAGING:Radiation,MEDICATION:PillIcon,PROCEDURE:Bandage,WARD:Bed};
/** An emergency patient, only when the read says so. */
const isEmergency=(r:Row)=>r.emergency===true;
type Waiting={key:string;name:string;sub:string;cats:string[];list:Row[];emergency:boolean};

export function CashierHome(props:{lang:Lang;statuses:Statuses;who?:Who;staffId?:string|null;now?:Date}){
 const {src,refresh}=useFinanceHome("cashier",props.statuses);
 return <CashierHomeView {...props} src={src} refresh={refresh}/>;
}
/** The drawn home from already-read sources (the hook above reads them). */
export function CashierHomeView({lang,statuses,who,staffId,now,src,refresh}:{lang:Lang;statuses:Statuses;who?:Who;staffId?:string|null;now?:Date;src:Record<string,Src>;refresh:()=>void}){
 const t=TEXT[lang];const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;const zone=profile?.timeZone;
 const money=useMoney(src,lang);
 const today=now??new Date();
 const unpaid=rows(src.unpaid)??[],unpaidTotal=src.unpaid?.phase==="ready"?num((src.unpaid.data as {total?:unknown})?.total)||unpaid.length:0;
 // One row per patient, in the order of the list (oldest bill first); emergencies first, as drawn.
 const byPatient=new Map<string,Waiting>();
 for(const r of unpaid){
  const key=str(r.patientRef)||str(r.accountId)||str(r.invoiceId);
  const w=byPatient.get(key)??{key,name:saleCustomer(r,lang)||str(r.patientName),sub:str(r.mrn)||str(r.invoiceNumber),cats:[],list:[],emergency:false};
  const c=str(r.orderCategory);if(c&&!w.cats.includes(c))w.cats.push(c);
  if(!w.name)w.name=saleCustomer(r,lang)||str(r.patientName);
  w.list.push(r);w.emergency=w.emergency||isEmergency(r);byPatient.set(key,w);
 }
 const waiting=[...byPatient.values()].sort((a,b)=>Number(b.emergency)-Number(a.emergency));
 const patients=waiting.length,cut=partRead(src.unpaid);// more bills than are read here: the figures say "at least"
 const emergencyKnown=unpaid.some(r=>typeof r.emergency==="boolean"),emergencies=waiting.filter(w=>w.emergency).length;
 const payments=rows(src.payments)??[];
 // Today's money is added up by the service over the whole day; the list of payments stops at 200 and only gives the latest receipts.
 const received=totalsOf(src.totals?.phase==="ready"?src.totals.data:null);
 const shifts=rows(src.shifts)??[];
 const myShift=shifts.find(s=>s.mine===true&&s.status!=="CLOSED")??null;
 const refunds=rows(src.refunds)??[],toPayBack=refunds.filter(r=>r.status==="APPROVED").length;
 const myRefunds=refunds.filter(r=>r.status==="REQUESTED"&&!!staffId&&r.requestedBy===staffId),myDiscounts=(rows(src.discounts)??[]).filter(r=>r.requestedByMe===true);
 const mine=myRefunds.length+myDiscounts.length;
 const toCheck=payments.filter(p=>p.status==="UNKNOWN_PENDING_LOOKUP").length;
 const desk=screenHref(statuses,"M19-S04"),shiftHref=screenHref(statuses,"M19-S07"),refundHref=screenHref(statuses,"M19-S06"),receiptHref=screenHref(statuses,"M19-S05");
 /** The desk with this patient's bill already open for payment (owner, 24 Dec 2026: one press, never a second list). Without a bill: the desk itself. */
 const payOf=(b?:Row)=>{const inv=str(b?.invoiceId),acc=str(b?.accountId);return desk&&(inv||acc)?desk+(desk.includes("?")?"&":"?")+(inv?"invoice="+encodeURIComponent(inv):"account="+encodeURIComponent(acc)):desk;};
 const nextPay=payOf(waiting[0]?.list[0]);
 const nameOf=new Map(unpaid.map(r=>[str(r.invoiceId),saleCustomer(r,lang)||str(r.patientName)]));
 // Payments carry only their invoice: the invoice list gives its number and patient, so a receipt row never shows a bare dash (W4, 18 Dec).
 const invoiceOf=new Map((rows(src.invoices)??[]).map(i=>[str(i.invoiceId),i]));
 const recent=payments.filter(p=>p.status!=="REVERSED").slice(0,5);
 const refName=usePatientNames(recent.filter(p=>!nameOf.get(str(p.invoiceId))&&!str(p.patientName)&&!isCounterSale(p)).map(p=>str(invoiceOf.get(str(p.invoiceId))?.patientRef)));
 const ph=(id:string)=>src[id]?.phase??"loading";
 const catName=(c:string)=>CATEGORY[c]?.[lang==="fr"?1:0]??words(c);

 // A shift that was opened on an earlier day is still the cashier's drawer: its cash is counted since it opened, while "Received today" counts today
 // only. The cashier is told, so the two figures are not read as one (launch test C4).
 const shiftOld=!!myShift&&!!str(myShift.openedAt)&&!isToday(myShift.openedAt,zone,today),shiftSince=myShift&&str(myShift.openedAt)?showTime(str(myShift.openedAt)):"";
 const alerts:Task[]=[
  ...(emergencies?[{key:"emergency",icon:TriangleAlert,title:plural(t.emergencyWaitingOne,t.emergencyWaiting,emergencies),sub:t.treatFirst,href:nextPay,tone:"urg" as const}]:[]),
  ...(src.shifts?.phase==="ready"&&!myShift?[{key:"shift",icon:Lock,title:t.shiftClosed,sub:t.shiftClosedSub,href:shiftHref,tone:"warn" as const}]:[]),
  ...(shiftOld?[{key:"shiftold",icon:Clock,title:fill(t.shiftOld,shiftSince),sub:t.shiftOldSub,href:shiftHref,tone:"warn" as const}]:[]),
  ...(toCheck?[{key:"check",icon:Smartphone,title:plural(t.toCheckOne,t.toCheck,toCheck),sub:t.toCheckSub,href:receiptHref,tone:"warn" as const}]:[]),
  ...(toPayBack?[{key:"payback",icon:Undo2,title:plural(t.refundToPay,t.refundsToPay,toPayBack),sub:t.refundToPaySub,href:receiptHref,tone:"warn" as const}]:[]),
  ...(mine?[{key:"mine",icon:Clock,title:plural(t.requestWaiting,t.requestsWaiting,mine),sub:t.withSupervisor,href:refundHref}]:[])];
 const alertsPhase=joined(src.unpaid,src.shifts,src.payments);
 const cats=unpaid.filter(r=>str(r.orderCategory)||shareByCategory(r.categories,1).length),cur=mainCurrency(unpaid);
 // Shared over the categories of each bill, as on the cashier desk, in one currency.
 const byCat=[...cats.filter(r=>str(r.currency)===cur).reduce((m,r)=>{const due=num(r.patientDueMinor),parts=shareByCategory(r.categories,due);
  for(const [k,v] of parts.length?parts:[[catOf(r.orderCategory),due] as const]){const c=lang==="fr"?CAT_FR[k]:k;m.set(c,(m.get(c)??0)+v);}return m;},new Map<string,number>())].filter(x=>x[1]).sort((a,b)=>b[1]-a[1]);
 const how=(r:Row)=>tenderWord(r.tenderCode,lang);

 return <HomePage name="cashier">
  <Hero who={who} job={t.cashier} dept={t.cashierDept} day={dayWords(today,lang,zone)} lang={lang} t={t} actions={[
   {key:"next",label:t.takeNext,icon:Play,href:nextPay,primary:true},{key:"find",label:t.findPayment,icon:Search,href:receiptHref},
   {key:"resume",label:t.resumePayment,icon:History,href:toCheck?receiptHref:undefined,title:toCheck?undefined:t.nothingToResume}]}/>
  <Kpis t={t} items={[
   {key:"waiting",label:t.waitingToPay,value:src.unpaid?.phase==="ready"?(cut?patients+"+":patients):null,sub:emergencyKnown?fill(t.nEmergency,emergencies):fill(t.bills,unpaidTotal),icon:Users,href:desk,why:stateWhy(ph("unpaid"),t)},
   {key:"received",label:t.receivedTodayAll,value:src.totals?.phase==="ready"?money.sum(received,"receivedMinor"):null,sub:fill(t.receipts,receiptsToday(received))+givenBack(received,money,t.givenBack),icon:Banknote,tone:"ok",href:billingHref(statuses,"reports"),why:stateWhy(ph("totals"),t)},
   {key:"collect",label:t.toCollect,value:src.unpaid?.phase==="ready"?(cut?t.atLeast+" ":"")+money.sum(unpaid,"patientDueMinor"):null,sub:fill(t.fromPatients,cut?patients+"+":patients),icon:Coins,tone:"warn",href:desk,why:stateWhy(ph("unpaid"),t)},
   {key:"supervisor",label:t.waitingSupervisor,value:joined(src.refunds,src.discounts)==="ready"?mine:null,sub:t.myRequests,icon:Clock,href:refundHref,why:stateWhy(joined(src.refunds,src.discounts),t)}]}/>
  <div className={styles.grid3}>
   <Card id="next" title={t.nextToPay} href={desk} t={t}>
    <ReadState phase={ph("unpaid")} t={t} onRetry={refresh}/>
    {src.unpaid?.phase==="ready"&&<Rows caption={t.nextToPay} empty={t.allDone} cols={[{key:"p",label:t.patient},{key:"b",label:t.bill},{key:"bal",label:t.balance},{key:"a",label:""}]}
     rows={waiting.slice(0,6).map(w=>({key:w.key,cells:[
      <span key="p"><Person name={w.name||"—"} sub={w.sub}/>{w.emergency&&<Pill text={t.emergency} tone="urg"/>}</span>,
      w.cats.length?<span key="b">{w.cats.map(c=>{const I=CATEGORY_ICON[c];return <span key={c} className={styles.cat}>{I&&<I aria-hidden="true"/>}{catName(c)}</span>;})}</span>
       :<span key="b">{w.list.map(r=>str(r.orderSummary)||str(r.invoiceNumber)).filter(Boolean).map(x=><span key={x} className={styles.cat}><ReceiptText aria-hidden="true"/>{x}</span>)}</span>,
      <b key="bal">{money.sum(w.list,"patientDueMinor")}</b>,<RowLink key="a" href={payOf(w.list[0])} icon={Banknote} label={t.take}/>]}))}/>}
   </Card>
   <div>
    <Card id="shift" title={t.myShift} href={shiftHref} t={t}>
     <ReadState phase={ph("shifts")} t={t} onRetry={refresh} room="6rem"/>
     {src.shifts?.phase==="ready"&&(myShift?<>
      {shiftSince&&<Line a={t.shiftOpenSince} b={shiftSince}/>}
      <Line a={t.startAmount} b={money.one(myShift.openingFloatMinor,myShift.currency)}/>
      <Line a={t.cashTaken} b={money.one(num(myShift.expectedCashMinor)-num(myShift.openingFloatMinor),myShift.currency)}/>
      <Line a={t.inDrawer} b={money.one(myShift.expectedCashMinor,myShift.currency)} total/></>
      :<><p className={styles.g} style={{marginBottom:"var(--space-3)"}}>{t.noShift}</p>{shiftHref&&<NavLink href={shiftHref} className="button-primary" data="open-shift"><LockOpen aria-hidden="true" className="icon-sm"/>{t.openShift}</NavLink>}</>)}
    </Card>
    <Card id="alerts" title={t.alerts} t={t}>
     {joined(src.shifts,src.payments)==="loading"?<ReadState phase="loading" t={t} onRetry={refresh} room="6rem"/>
      /* T8: "Nothing to follow up" only when the unpaid list, the shift and the payments were all read. */
      :<>{(alerts.length>0||alertsPhase==="ready")&&<Tiles items={alerts} empty={t.nothingFollow}/>}<ReadState phase={alertsPhase} t={t} onRetry={refresh} room="2rem"/></>}
    </Card>
   </div>
  </div>
  <div className={styles.grid3}>
   <Card id="receipts" title={t.latestReceipts} href={receiptHref} t={t}>
    <ReadState phase={ph("payments")} t={t} onRetry={refresh}/>
    {src.payments?.phase==="ready"&&<Rows caption={t.latestReceipts} empty={t.nothingYet} cols={[{key:"r",label:t.receipt},{key:"p",label:t.patient},{key:"h",label:t.how},{key:"a",label:t.amount},{key:"s",label:t.state}]}
     rows={recent.map(p=>{const [st,tone]=receiptStateOf(p,refunds,lang);const inv=invoiceOf.get(str(p.invoiceId));
      const name=nameOf.get(str(p.invoiceId))||saleCustomer(p,lang)||str(p.patientName)||(inv?refName(str(inv.patientRef)):"");return {key:str(p.paymentId),cells:[
      <span key="r"><b>{receiptNo(p.receiptNumber)||str(inv?.invoiceNumber)||"—"}</b><small>{p.createdAt?showTime(str(p.createdAt),isToday(p.createdAt,zone,now)?{part:"time"}:{}):""}</small></span>,
      name?<Person key="p" name={name} sub={str(p.mrn)||undefined}/>:<span key="p">—</span>,<span key="h">{how(p)}</span>,<b key="a">{money.one(p.amountMinor,p.currency)}</b>,<Pill key="s" text={st} tone={tone}/>]};})}/>}
   </Card>
   <Chart id="bycategory" title={t.byCategory} sub={t.stillOwed+(cut?" · "+t.atLeast:"")}>
    <ReadState phase={ph("unpaid")} t={t} onRetry={refresh}/>
    {src.unpaid?.phase==="ready"&&(!unpaid.length?<Empty text={t.allDone}/>:byCat.length?<Bars list={byCat} show={v=>money.one(v,cur)} t={t}/>:<Soon text={t.noCategory}/>)}
   </Chart>
  </div>
 </HomePage>;
}
