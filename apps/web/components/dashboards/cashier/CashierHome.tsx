"use client";
// Cashier "My work", copied from the owner's drawing FINAL-cashier.html (Preview as: Cashier). Owner, 13 Dec 2026: the only chart on
// this home is "To collect, by category"; quick actions and alerts as drawn. Every figure is a real billing read (M19); nothing is invented.
import {Banknote,Clock,Coins,History,Lock,LockOpen,Play,Printer,Receipt,Search,ShieldCheck,Smartphone,Tags,Users} from "lucide-react";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {CATEGORY,TEXT,billingHref,dayWords,fill,isToday,joined,mainCurrency,num,rows,screenHref,stateOf,str,useFinanceHome,useMoney,words,
 type Lang,type Row,type Src,type Statuses,type Who} from "./finance-home";
import {Card,Chart,Empty,Hero,Kpis,Line,NavLink,Person,Pill,ReadState,RowLink,Rows,Soon,Tiles,Bars,plural,stateWhy,styles,type Task} from "./FinanceHomeParts";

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
 const patients=new Set(unpaid.map(r=>str(r.patientRef)||str(r.accountId))).size;
 const payments=rows(src.payments)??[];
 const paidToday=payments.filter(p=>p.status==="CONFIRMED"&&isToday(p.createdAt,zone,today));
 const shifts=rows(src.shifts)??[];
 const myShift=shifts.find(s=>s.mine===true&&s.status!=="CLOSED")??null;
 const myRefunds=(rows(src.refunds)??[]).filter(r=>!!staffId&&r.requestedBy===staffId),myDiscounts=(rows(src.discounts)??[]).filter(r=>r.requestedByMe===true);
 const mine=myRefunds.length+myDiscounts.length;
 const toCheck=payments.filter(p=>p.status==="UNKNOWN_PENDING_LOOKUP").length;
 const desk=screenHref(statuses,"M19-S04"),shiftHref=screenHref(statuses,"M19-S07"),refundHref=screenHref(statuses,"M19-S06"),receiptHref=screenHref(statuses,"M19-S05");
 const nameOf=new Map(unpaid.map(r=>[str(r.invoiceId),str(r.patientName)]));
 const ph=(id:string)=>src[id]?.phase??"loading";

 const quick:[string,typeof Banknote,string,string|undefined][]=[["take",Banknote,t.takePayment,desk],["shift",Clock,t.myShift,shiftHref],["reprint",Receipt,t.reprint,refundHref],
  ["price",Tags,t.checkPrice,billingHref(statuses,"setup")],["cover",ShieldCheck,t.cover,screenHref(statuses,"M20-S01")],["report",Printer,t.printReport,screenHref(statuses,"M28-S04")]];
 const alerts:Task[]=[
  ...(src.shifts?.phase==="ready"&&!myShift?[{key:"shift",icon:Lock,title:t.shiftClosed,sub:t.shiftClosedSub,href:shiftHref,tone:"warn" as const}]:[]),
  ...(toCheck?[{key:"check",icon:Smartphone,title:plural(t.toCheckOne,t.toCheck,toCheck),sub:t.toCheckSub,href:receiptHref,tone:"warn" as const}]:[]),
  ...(mine?[{key:"mine",icon:Clock,title:plural(t.requestWaiting,t.requestsWaiting,mine),sub:t.withSupervisor,href:refundHref}]:[])];
 const cats=unpaid.filter(r=>str(r.orderCategory)),cur=mainCurrency(unpaid);
 const byCat=[...cats.reduce((m,r)=>{const c=CATEGORY[str(r.orderCategory)]?.[lang==="fr"?1:0]??words(r.orderCategory);m.set(c,(m.get(c)??0)+num(r.patientDueMinor));return m;},new Map<string,number>())].filter(x=>x[1]).sort((a,b)=>b[1]-a[1]);
 const how=(r:Row)=>words(r.tenderCode);

 return <div className={styles.home} data-finance-home="cashier">
  <Hero who={who} job={t.cashier} dept={t.cashierDept} day={dayWords(today,lang,zone)} lang={lang} t={t} actions={[
   {key:"next",label:t.takeNext,icon:Play,href:desk,primary:true},{key:"find",label:t.findPayment,icon:Search,href:receiptHref},
   {key:"resume",label:t.resumePayment,icon:History,title:t.resumeSoon}]}/>
  <Kpis t={t} items={[
   {key:"waiting",label:t.waitingToPay,value:src.unpaid?.phase==="ready"?patients:null,sub:fill(t.bills,unpaidTotal),icon:Users,href:desk,why:stateWhy(ph("unpaid"),t)},
   {key:"received",label:t.receivedToday,value:src.payments?.phase==="ready"?money.sum(paidToday,"amountMinor"):null,sub:fill(t.receipts,paidToday.length),icon:Banknote,tone:"ok",href:screenHref(statuses,"M28-S04"),why:stateWhy(ph("payments"),t)},
   {key:"collect",label:t.toCollect,value:src.unpaid?.phase==="ready"?money.sum(unpaid,"patientDueMinor"):null,sub:fill(t.fromPatients,patients),icon:Coins,tone:"warn",href:desk,why:stateWhy(ph("unpaid"),t)},
   {key:"supervisor",label:t.waitingSupervisor,value:joined(src.refunds,src.discounts)==="ready"?mine:null,sub:t.myRequests,icon:Clock,href:refundHref,why:stateWhy(joined(src.refunds,src.discounts),t)}]}/>
  <Card id="quick" title={t.quick} t={t}>
   <ul className={styles.quick}>{quick.filter(q=>q[3]).map(([k,I,label,href])=><li key={k}><NavLink href={href!} className={styles.qa} data={k}><I aria-hidden="true"/><span>{label}</span></NavLink></li>)}</ul>
  </Card>
  <div className={styles.grid3}>
   <Card id="next" title={t.nextToPay} href={desk} t={t}>
    <ReadState phase={ph("unpaid")} t={t} onRetry={refresh}/>
    {src.unpaid?.phase==="ready"&&<Rows caption={t.nextToPay} empty={t.allDone} cols={[{key:"p",label:t.patient},{key:"b",label:t.bill},{key:"bal",label:t.balance},{key:"a",label:""}]}
     rows={unpaid.slice(0,6).map(r=>({key:str(r.invoiceId),cells:[<Person key="p" name={str(r.patientName)||"—"} sub={str(r.invoiceNumber)}/>,
      r.orderCategory?<span key="b" className={styles.cat}>{CATEGORY[str(r.orderCategory)]?.[lang==="fr"?1:0]??words(r.orderCategory)}</span>:<span key="b">{str(r.orderSummary)||str(r.invoiceNumber)}</span>,
      <b key="bal">{money.one(r.patientDueMinor,r.currency)}</b>,<RowLink key="a" href={desk} icon={Banknote} label={t.take}/>]}))}/>}
   </Card>
   <div>
    <Card id="shift" title={t.myShift} href={shiftHref} t={t}>
     <ReadState phase={ph("shifts")} t={t} onRetry={refresh}/>
     {src.shifts?.phase==="ready"&&(myShift?<>
      <Line a={t.startAmount} b={money.one(myShift.openingFloatMinor,myShift.currency)}/>
      <Line a={t.cashTaken} b={money.one(num(myShift.expectedCashMinor)-num(myShift.openingFloatMinor),myShift.currency)}/>
      <Line a={t.inDrawer} b={money.one(myShift.expectedCashMinor,myShift.currency)} total/></>
      :<><p className={styles.g}>{t.noShift}</p>{shiftHref&&<NavLink href={shiftHref} className="button-primary" data="open-shift"><LockOpen aria-hidden="true" className="icon-sm"/>{t.openShift}</NavLink>}</>)}
    </Card>
    <Card id="alerts" title={t.alerts} t={t}>
     {joined(src.shifts,src.payments)==="loading"?<ReadState phase="loading" t={t} onRetry={refresh}/>:<Tiles items={alerts} empty={t.nothingFollow}/>}
    </Card>
   </div>
  </div>
  <div className={styles.grid3}>
   <Card id="receipts" title={t.latestReceipts} href={receiptHref} t={t}>
    <ReadState phase={ph("payments")} t={t} onRetry={refresh}/>
    {src.payments?.phase==="ready"&&<Rows caption={t.latestReceipts} empty={t.nothingYet} cols={[{key:"r",label:t.receipt},{key:"p",label:t.patient},{key:"h",label:t.how},{key:"a",label:t.amount},{key:"s",label:t.state}]}
     rows={payments.filter(p=>p.status!=="REVERSED").slice(0,5).map(p=>{const [st,tone]=stateOf(p.status,lang);return {key:str(p.paymentId),cells:[
      <span key="r"><b>{str(p.receiptNumber)||"—"}</b><small>{p.createdAt?showTime(str(p.createdAt),{part:"time"}):""}</small></span>,
      <span key="p">{nameOf.get(str(p.invoiceId))||"—"}</span>,<span key="h">{how(p)}</span>,<b key="a">{money.one(p.amountMinor,p.currency)}</b>,<Pill key="s" text={st} tone={tone}/>]};})}/>}
   </Card>
   <Chart id="bycategory" title={t.byCategory} sub={t.stillOwed}>
    <ReadState phase={ph("unpaid")} t={t} onRetry={refresh}/>
    {src.unpaid?.phase==="ready"&&(!unpaid.length?<Empty text={t.allDone}/>:byCat.length?<Bars list={byCat} show={v=>money.one(v,cur)} t={t}/>:<Soon text={t.noCategory}/>)}
   </Chart>
  </div>
 </div>;
}
