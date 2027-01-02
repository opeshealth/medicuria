"use client";
/**
 * Cashier desk, as drawn (1-cashier-billing-finance.html, PAGES["Cashier desk"]): head, four figures, the list of everyone with a balance
 * (emergencies first) with category chips, and the side panel of the chosen bill with its drawn actions:
 * Take payment (patient, bill, way to pay, amount, cash received and change, transaction number, two ways), Take a deposit,
 * Discount, Credit or exemption and Check a payment. The list has one row per patient (launch test, 28 Dec 2026): a patient with several bills is
 * one row with the total; the bills are ticked and ONE payment in one way of paying settles them, with one receipt (PatientBillsPanel, POST payments/bills). A posted charge is here at once, as drawn: a row the service calls TO_ISSUE has no invoice yet,
 * and it becomes one when the money is taken. Every amount is the service's; every command is the service's own route.
 */
import {belowZero} from "../../../lib/status-colours";
import {coverageKinds} from "../../../lib/billing-and-cashier/clearance-now";
import {facilityInstant} from "../../../lib/facility-profile";
import {Fragment,useEffect,useMemo,useRef,useState} from "react";
import type {ReactNode} from "react";
import {BedMark} from "../../ui/BedMark";
import {Bell,Eye,Banknote,Clock,Coins,HeartHandshake,Lock,Percent,PiggyBank,Printer,Search,Send,ShieldCheck,Siren,Users} from "lucide-react";
import {dischargeStatus} from "../../../lib/beds/discharge-payment.mjs";
import {announceQueueChanged,onQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {call} from "../../../lib/billing-and-cashier/client";
import {watchList} from "../../../lib/billing-and-cashier/watch-list";
import {keptCommands} from "../../../lib/uuid";
import {moneyIntent,paymentIntent,paymentUnanswered} from "../../../lib/billing-and-cashier/money-intent";
import {itemName} from "../../../lib/billing-and-cashier/price-list";
import type {Page as Paged,PriceItem} from "../../../lib/billing-and-cashier/price-list";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {totalsOf} from "../../../lib/billing-and-cashier/totals";
import {amountOverBills,billsByPatient} from "../../../lib/billing-and-cashier/patient-bills";
import type {PatientBills} from "../../../lib/billing-and-cashier/patient-bills";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {minorToMajorInput} from "../../../lib/billing-and-cashier/format";
import {useBilling,useBillingFlow,useOptionLabel} from "../ui";
import {search} from "../../../lib/billing-and-cashier/client";
import {Actions,Amount,Badge,Btn,Card,Chart,Donut,Grid2,HBars,Head,Kpis,List,Note,Page,Who,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {CAT_ICON,CATS,catOf,isToday,listOf,numv,receiptNo,shareByCategory,str,useAccountMissing,useFmt,useGet,usePaged,useReferenceShort,useTenders} from "./data";
import type {Cat,Row} from "./data";
import {PriceMissing,QuantityMissing,usePriceMissing} from "./BillingGaps";
import {missingFor} from "../../../lib/billing-and-cashier/price-missing";
import {usePrint} from "./Preview";
import {depositToBillAct,dueBills,heldDeposits} from "./Deposits";
import {usePatientFind} from "./patient-find";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";
import {isCounterSale,saleCustomer} from "../../../lib/billing-and-cashier/counter-sale";
import {READS,refusalWords} from "./refusal-words";
import {MoneySetup,ReadFailed,noWayToPay} from "./ReadFailed";
import {useW} from "./words";

/** What a bill is for, by drawn category: the read's own categories ([{category,amountMinor}]) when it gives them, otherwise its single category. */
function catsOf(r:Row):[Cat,number][]{
 const list=listOf(r.categories);
 if(!list.length)return [[catOf(r.orderCategory),numv(r.patientDueMinor)]];
 const by=new Map<Cat,number>();for(const c of list){const k=catOf(c.category);by.set(k,(by.get(k)??0)+numv(c.amountMinor));}
 return [...by];
}
/** The same categories for what is still owed: a bill paid in part counts only its rest. */
const owedByCat=(r:Row):[Cat,number][]=>{const parts=shareByCategory(r.categories,numv(r.patientDueMinor));return parts.length?parts:catsOf(r);};
/** The kind of visit in the drawn words; "" when the read does not give one (never guessed). */
const VISIT:Record<string,string>={INPATIENT:"Inpatient",OUTPATIENT:"Outpatient",EMERGENCY:"Emergency"};
const visitOf=(r:Row)=>VISIT[str(r.visitKind).toUpperCase()]??"";
/** The name of a row: its issued invoice, or its account while no invoice is issued. */
const rowOf=(r:Row)=>str(r.rowId)||str(r.invoiceId)||str(r.accountId);
const namedBy=(r:Row,id:string)=>rowOf(r)===id||str(r.invoiceId)===id||str(r.draftInvoiceId)===id;

/** Requests for credit or exemption that wait for their answer: kept outside the form, so a form closed and filled in again the same way is the same request. */
const coverAsked=keptCommands();

export function CashierDesk(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const {digits,lang}=useBilling();const toast=useToast();const receipt=usePrint();
 const [sel,setSel]=useState<string|null>(flow.carry.invoiceId??null);const [open,setOpen]=useState<string|null>(flow.carry.invoiceId?"pay":null);
 // Read once for the desk, not again for each patient: the payment form waits for it, so it never opens without its way to pay and its cash.
 const tenders=useTenders();
 const [tick,setTick]=useState(0);
 // A patient with several bills is shown whole (all bills, one payment) until the cashier opens one of the bills.
 const [whole,setWhole]=useState(true);const [toPrint,setToPrint]=useState<string[]>([]);
 // One account asked for by name (Bill and settle, or ?account=): its rows are read apart, so they open even when the list has not reached them.
 const [want,setWant]=useState<string|null>(null);
 // A row whose invoice was issued here while the payment itself was refused: its next name is that invoice, so it stays selected.
 const [issuedAs,setIssuedAs]=useState<{row:string;invoice:string}|null>(null);
 // "Take payment" on My work names the bill in the address (?invoice= or ?account=): it opens here with the form, once, and leaves the address clean.
 useEffect(()=>{const u=new URL(fullAddress().href),inv=u.searchParams.get("invoice"),acc=u.searchParams.get("account"),id=inv||acc;if(!id)return;
  u.searchParams.delete("invoice");u.searchParams.delete("account");window.history.replaceState(window.history.state,"",u);
  if(UUID_RE.test(id)){if(!inv)setWant(id);setSel(id);setOpen("pay");}},[]);
 // Everyone who waits is read (200 a request): with 50 only, the patient who came last was not found by the search and the total stayed a dash.
 const unpaid=usePaged("worklists/unpaid",{},[tick],1000);
 const wanted=useGet<{items?:Row[]}>(want?"worklists/unpaid":null,{account:want??undefined},[tick]);
 // Arrivals that cannot be charged because the hospital has no consultation fee price: said here, or the patient would wait for nothing.
 const fees=useGet<{notConfigured?:number;holdsPatient?:boolean}>("worklists/consultation-fees",{limit:1},[tick]);const noFee=numv(fees.data?.notConfigured);
 const noPrice=usePriceMissing([tick]);
 const shifts=useGet<Row[]>("shifts",{status:"OPEN"},[tick]);
 const pays=useGet<unknown>("payments/totals",{days:1},[tick]);
 // Every 4 seconds only the short mark of the bills is asked, and the list (up to 5 reads) is read again when it is another one. Every 30 seconds it is read
 // again in any case, for what the mark does not hold (the ward, a corrected name). A read still on its way is always left to finish.
 const reading=useRef(unpaid.loading);reading.current=unpaid.loading;
 const watch=useMemo(()=>watchList(()=>call<{mark?:string}>("GET","worklists/unpaid/mark"),()=>reading.current),[]);
 useEffect(()=>{if(unpaid.failure)watch.forget();},[unpaid.failure,watch]);
 useAutoRefresh(()=>watch.look(unpaid.reload),!open,4000);useAutoRefresh(()=>{if(!reading.current)unpaid.reload();},!open);useAutoRefresh(shifts.reload,!open);
 useEffect(()=>onQueueChanged(()=>{unpaid.reload();shifts.reload();}),[unpaid.reload,shifts.reload]);
 const names=usePatientNames([...unpaid.items,...listOf(wanted.data)].filter(i=>!i.patientName&&!isCounterSale(i)).map(i=>str(i.patientRef)));
 // The bill of a counter sale names its customer, or says "Counter sale": there is no patient behind it.
 const nameOf=(r:Row)=>saleCustomer(r,lang)||str(r.patientName)||names(r.patientRef)||w("Patient");
 const myShift=listOf(shifts.data).find(s=>s.mine!==false&&str(s.status)==="OPEN");
 // Until the shifts were read, nobody knows: the page must not say "Closed" to a cashier whose shift is open.
 const shiftRead=shifts.data!==undefined;
 const emg=(r:Row)=>r.emergency===true;
 const allRead=!unpaid.more.has;
 const rows=useMemo(()=>{const have=new Set(unpaid.items.map(rowOf));const apart=allRead&&unpaid.items.length?[]:listOf(wanted.data).filter(r=>!have.has(rowOf(r)));
  return [...apart,...unpaid.items].filter(r=>numv(r.patientDueMinor)>0).sort((a,b)=>Number(emg(b))-Number(emg(a)));},[unpaid.items,wanted.data,allRead]);
 // With nothing to add up, the figure is 0 in the hospital's only currency, never a dash.
 const only=Object.keys(digits).length===1?Object.keys(digits)[0]:"";
 const cur=str(rows[0]?.currency);const oneCur=rows.every(r=>str(r.currency)===cur);
 const outstanding=!unpaid.failure&&!(unpaid.loading&&!unpaid.items.length)&&allRead&&oneCur?rows.reduce((s,r)=>s+numv(r.patientDueMinor),0):null;
 // Added up by the service over the whole day; two currencies are never added together.
 const today=totalsOf(pays.data);const todayCur=today[0]?.currency??"";const received=today.length>1?null:today[0]?.receivedMinor??0,back=today.length===1?today[0].givenBackMinor:0;
 // A patient can have two bills (the consultation, then the laboratory and the medicines): counted once here, as on My work.
 const patients=allRead&&!unpaid.failure?new Set(rows.map(r=>str(r.patientRef)||rowOf(r))).size:null;
 // One row per patient (launch test C8 and NW11): a patient with a consultation bill and a laboratory bill stood twice here and paid twice.
 const groups=useMemo(()=>billsByPatient(rows,rowOf).sort((a,b)=>Number(b.emergency)-Number(a.emergency)),[rows]);
 const many=(g:Group)=>g.bills.length>1;
 const catsOfGroup=(g:Group):[Cat,number][]=>{const by=new Map<Cat,number>();for(const r of g.bills)for(const [k,v] of catsOf(r))by.set(k,(by.get(k)??0)+v);return [...by];};
 const fromOf=(r:Row)=>isCounterSale(r)?w("Counter sale"):str(r.sourceLabel)||str(r.orderSummary);
 /** A patient is chosen, by the row or by its "Take payment" button: the bills open with the payment form, and the row's alerts are seen. */
 const pick=(k:string|null)=>{setSel(k);setWant(null);setWhole(true);setOpen(k?"pay":null);if(k)for(const b of groups.find(g=>g.key===k)?.bills??[])flow.ackQueueAlerts(rowOf(b));};
 const cols:Col<Group>[]=[
  {t:w("Patient"),f:g=><Who n={nameOf(g.lead)} sub={str(g.lead.mrn)||(!many(g)&&str(g.lead.invoiceNumber)?w("Invoice")+" "+str(g.lead.invoiceNumber):"")}/>,sort:g=>nameOf(g.lead)},
  {t:w("From"),f:g=><>{many(g)?g.bills.length+" "+w("bills"):fromOf(g.lead)||"—"}<small>{f.when(g.lead.createdAt??g.lead.issuedAt)}</small>{g.emergency&&<Badge s="Emergency"/>}</>,sort:g=>fromOf(g.lead)},
  {t:w("Bill by category"),f:g=><>{catsOfGroup(g).map(([k,v])=><span key={k} className="cx-cat">{CAT_ICON[k]}{w(k)}<b>{f.bare(v,g.currency)}</b></span>)}</>},
  {t:w("Balance"),num:true,f:g=><b className={belowZero(g.dueMinor)}>{f.money(g.dueMinor,g.currency)}</b>,sort:g=>g.dueMinor},
  // The row says what it does (launch test, 28 Dec 2026): a filled button with its words, the same class and icon as "Take payment" of the panel.
  // It opens what a click on the row opens (the bills of the patient and the payment form); the row itself stays clickable.
  {t:w("Action"),act:true,f:g=><button type="button" className="button-primary" data-take-payment={g.key} onClick={()=>pick(g.key)}><Banknote aria-hidden="true"/><span>{w("Take payment")}</span><span className="sr">: {nameOf(g.lead)}</span></button>}];
 const chips=[...CATS.filter(k=>k!=="Other").map(k=>({key:k,label:w(k)})),{key:"Emergency",label:w("Emergency")}];
 const selected=sel?rows.find(r=>namedBy(r,sel))??(issuedAs?.row===sel?rows.find(r=>namedBy(r,issuedAs.invoice)):undefined):undefined;
 // The chosen row is a patient: named by the row itself, or by one of its bills (a link from My work, Bill and settle).
 const group=sel?groups.find(g=>g.key===sel)??(selected?groups.find(g=>g.bills.includes(selected)):undefined):undefined;
 // A shift opened on an earlier day is still this cashier's drawer; "Received today" counts today only. Said here, so the two are not read as one (C4).
 const shiftOld=!!myShift&&!!str(myShift.openedAt)&&!isToday(myShift.openedAt);
 // The receipts of the payments just taken open one after the other: the next one when the one before is closed.
 useEffect(()=>{if(!toPrint.length||receipt.showing||receipt.busy)return;const [next,...rest]=toPrint;setToPrint(rest);
  void receipt.print("payments/"+next+"/receipt/print",w("Payment receipt")).then(e=>{if(e)toast.fail(w("The payment is recorded.")+" "+refusal(w,e));});},[toPrint,receipt.showing,receipt.busy]); // eslint-disable-line react-hooks/exhaustive-deps
 const changed=()=>{setTick(x=>x+1);flow.refreshQueue();announceQueueChanged();};
 /** Money received: the receipt opens here and the cashier stays at the desk for the next patient. Only an answer still to come goes on to Receipts & refunds. */
 const done=(msg:string,paymentId?:string|string[],unsure?:boolean)=>{changed();toast.show(msg);
  const ids=Array.isArray(paymentId)?paymentId:paymentId?[paymentId]:[];if(!ids.length)return;
  if(unsure){flow.go("S05",{paymentId:ids[0],print:true});return;}
  setOpen(null);setToPrint(q=>[...q,...ids]);};
 const shown=open==="pay"&&!tenders.known?null:open;
 return <Page>
  {/* As drawn: My shift stands in the heading, solid while no shift is open (cash cannot be taken before it is). The owner asked for the drawn page, 22 Dec 2026. */}
  <Head icon={<Banknote/>} title={w("Cashier desk")} sub={w("Everyone with a balance, emergencies first")}>
   <Btn kind={myShift||!shiftRead?"":"p"} label={w("My shift")} icon={<Clock aria-hidden="true"/>} onClick={()=>flow.go("S07")}/>
  </Head>
  <Kpis items={[
   {t:w("Waiting to pay"),v:(unpaid.loading||unpaid.failure)&&!unpaid.items.length?"—":String(patients??unpaid.total),icon:<Users/>},
   {t:w("Total outstanding"),v:outstanding===null?"—":f.money(outstanding,cur||only),icon:<Coins/>},
   {t:w("Received today, all tills"),v:received===null||pays.failure||!pays.data?"—":f.money(received,todayCur||only),sub:back>0?w("Given back")+": "+f.money(back,todayCur):undefined,icon:<Banknote/>,tone:"ok"},
   {t:w("Shift"),v:myShift?w("Open since")+" "+f.when(myShift.openedAt):shiftRead?w("Closed"):"—",icon:<Clock/>,tone:myShift?"ok":shiftRead?"urg":undefined}]}/>
  <ReadFailed failure={unpaid.failure??shifts.failure} reload={()=>{unpaid.reload();shifts.reload();}}/>
  <MoneySetup tenders={tenders}/>
  {shiftOld&&<Note tone="warn" icon={<Clock aria-hidden="true"/>}>{w("Your shift has been open since")} {f.day(myShift?.openedAt)} {f.time(myShift?.openedAt)}. {w("Its cash is counted since it opened, while \"Received today\" counts today only. Hand it over for the count on My shift, then open a new one for today.")}</Note>}
  {noFee>0&&<Note tone="warn">{w("Arrivals that cannot be charged because no consultation fee is set:")} {noFee}. {fees.data?.holdsPatient?w("They wait until it is set."):w("They go on to triage and the doctor without paying it.")} {w("The billing officer or the finance manager chooses it on the Price list (open the item, Use as consultation fee); the finance manager approves it in Billing setup.")}</Note>}
  <List label={w("Cashier desk")} rows={groups} total={allRead?groups.length:unpaid.total} cols={cols} rowKey={g=>g.key} rowUrgent={g=>g.emergency}
   search={g=>g.bills.map(r=>nameOf(r)+" "+str(r.mrn)+" "+str(r.customerPhone)+" "+str(r.invoiceNumber)+" "+str(r.orderSummary)).join(" ")}
   chips={chips} chipOf={g=>[...catsOfGroup(g).map(c=>c[0]),...(g.emergency?["Emergency"]:[])]} chipIcons={CAT_ICON} more={unpaid.more}
   sel={group?group.key:sel} onSel={pick} loading={unpaid.loading} empty={w("Nobody is waiting to pay")}
   panel={g=>{
    // One bill: its own panel, as before. Several: the patient's panel, and under it the one bill the cashier opened.
    const one=many(g)?(whole?undefined:selected&&g.bills.includes(selected)?selected:undefined):g.bills[0];
    const bill=one&&<DeskPanel key={rowOf(one)} r={one} others={[]} openBill={()=>{}} tenders={tenders} issued={invoice=>setIssuedAs({row:rowOf(one),invoice})} reload={()=>setTick(x=>x+1)} name={nameOf(one)} shift={myShift} shiftRead={shiftRead} open={shown} setOpen={setOpen} digits={digits} done={done}/>;
    if(!many(g))return bill;
    return <PatientBillsPanel key={g.key} g={g} name={nameOf(g.lead)} one={one} tenders={tenders} shift={myShift} shiftRead={shiftRead} digits={digits} reload={()=>setTick(x=>x+1)}
     open={one?null:shown==="pay"?"payall":shown} setOpen={setOpen} openBill={x=>{setSel(rowOf(x));setWant(null);setWhole(false);setOpen(null);}} allBills={()=>{setSel(g.key);setWhole(true);setOpen("pay");}}
     done={done}>{bill}</PatientBillsPanel>;}}/>
  {group===undefined&&sel&&!unpaid.loading&&<span className="sr" role="status">{w("Nothing matches")}</span>}
  <QuantityMissing/>
  <PriceMissing read={noPrice}/>
  <DeskExtras noPrice={noPrice.all} rows={rows} reading={unpaid.loading&&!unpaid.items.length} allRead={allRead} shiftOpen={!!myShift} shiftRead={shiftRead}
   settleRow={(account,row)=>{setWant(account);setSel(row);setWhole(false);setOpen("pay");document.querySelector(".cx-split")?.scrollIntoView({block:"start"});}} done={m=>{setTick(x=>x+1);flow.refreshQueue();toast.show(m);}}/>
  {receipt.node}
  {toast.node}
 </Page>;
}

type Group=PatientBills<Row>;
/**
 * Every bill of one patient together (launch test C8 and NW11): the bills, their total, and one cash payment that settles them one after the other.
 * Each bill keeps its own payment, its own entry in the ledger and its own numbered receipt: the service records them exactly as when they are taken one
 * by one (the same route, the same key that counts a payment once), and nothing is added together in the books. The cash received is shared over the
 * bills so that the change of the whole payment stands once, on the last receipt. Mobile money, two ways, a part payment, a deposit, a discount and
 * credit are taken on the bill itself: one transaction number cannot pay two bills, the service refuses a number used twice.
 */
function PatientBillsPanel({g,name,one,tenders,shift,shiftRead,digits,open,setOpen,openBill,allBills,reload,done,children}:{g:Group;name:string;/** The one bill the cashier opened, shown under the list of bills. */one?:Row;
 tenders:ReturnType<typeof useTenders>;shift?:Row;shiftRead:boolean;digits:Record<string,number>;open:string|null;setOpen:(x:string|null)=>void;openBill:(x:Row)=>void;allBills:()=>void;reload:()=>void;
 done:(msg:string,paymentIds?:string[])=>void;children?:ReactNode}){
 const w=useW();const f=useFmt();const flow=useBillingFlow();
 const refShort=useReferenceShort(w("Enter the full transaction number"));
 const cur=g.currency,dec=decimalsFor(digits,cur);
 // In the form every bill is ticked; the cashier unticks what the patient does not pay now, and the amount follows the ticks.
 const tickedOf=(v:Record<string,string>)=>g.bills.filter((_,i)=>v["b"+i]==="1"),sumOf=(bills:Row[])=>bills.reduce((x,r)=>x+numv(r.patientDueMinor),0);
 const total=g.dueMinor;
 // One payment over several bills is recorded at once. A way of paying that an operator's own system confirms is taken bill by bill.
 const ways=tenders.active.filter(x=>!x.requiresGateway);
 const cashTender=ways.find(x=>str(x.kind)==="CASH");const usual=str((cashTender??(ways.length===1?ways[0]:undefined))?.code);
 const [chosen,setHow]=useState<string|null>(null);const how=chosen??usual;
 const isCash=str(ways.find(x=>str(x.code)===how)?.kind)==="CASH";
 const minor=(x:string)=>{const m=toMinor(x,dec);return m.ok?m.minor:null;};
 const label=(r:Row)=>str(r.sourceLabel)||str(r.orderSummary)||catsOf(r).map(c=>w(c[0])).join(", ")||w("Bill");
 /** The invoice of each bill: a row without one gets it when the money is taken, for the amount shown; a second press uses the same invoice. */
 const made=useRef(new Map<string,string>());
 const invoiceOf=async(r:Row):Promise<{id:string;error:string}>=>{
  if(str(r.billState)!=="TO_ISSUE")return {id:str(r.invoiceId),error:""};
  const had=made.current.get(rowOf(r));if(had)return {id:had,error:""};
  const res=await call<Row>("POST",`accounts/${str(r.accountId)}/payable-invoice`,{body:{expectedMinor:numv(r.patientDueMinor)}});
  if(res.ok){made.current.set(rowOf(r),str(res.data.invoiceId));return {id:str(res.data.invoiceId),error:""};}
  if(res.code==="bill_changed"||res.code==="nothing_to_bill")return {id:"",error:w("This bill has just changed. Check the new amount, then take the payment.")};
  if(res.code==="maker_checker_violation")return {id:"",error:w("Another cashier must take this payment: you prepared this bill or posted its charges.")};
  if(res.code==="draft_invoice_for_payer")return {id:"",error:w("Billing must first issue the invoice of the other payer on this account.")};
  return {id:"",error:refusal(w,res.code)};
 };
 const noShift=w(shiftRead?"Open a shift first. A drawer already handed over takes no more money.":READS.shiftUnread[0]);
 const text=(amount:number)=>dec===null?"":minorToMajorInput(amount,dec);
 const payAll:Act={id:"payall",label:w("Take payment"),icon:<Banknote aria-hidden="true"/>,kind:"p",form:{title:w("Take payment for the ticked bills"),ok:w("Record payment and print receipt"),icon:<Printer aria-hidden="true"/>,
  info:!shift&&shiftRead?w("Your shift is closed. Open it before taking any money."):w("One payment and one receipt for the ticked bills. A part payment fills the bills in the order shown and leaves the rest owed."),
  disabled:dec===null?w("The decimal places of this currency are not known: nothing can be taken until the currency list is read."):ways.length?undefined:w("No way to pay that is recorded at once is approved. Open each bill to take its payment."),
  // The amount follows the ticks until the cashier types another one, and the cash received follows the amount until the cashier types what the patient really gave.
  onChange:(key,v,all,was)=>{if(key==="how"){setHow(v);all.got=str(ways.find(x=>str(x.code)===v)?.kind)==="CASH"?all.amt:"";}
   if(/^b\d+$/.test(key)&&was.amt===text(sumOf(tickedOf(was))))all.amt=text(sumOf(tickedOf(all)));
   if((key==="amt"||all.amt!==was.amt)&&isCash&&was.got===was.amt)all.got=all.amt;},
  fields:[...g.bills.map((r,i)=>({k:"b"+i,label:label(r)+(str(r.invoiceNumber)?" · "+str(r.invoiceNumber):"")+" · "+f.money(r.patientDueMinor,cur),type:"check" as const,def:"1",optional:true})),
   {k:"how",label:w("Way to pay"),type:"select",options:ways.map(x=>({v:str(x.code),l:tenders.name(x.code)})),def:usual||undefined},
   {k:"amt",label:w("Amount (part payment allowed)"),type:"money",def:text(total)},
   ...(isCash?[{k:"got",label:w("Cash received"),type:"money" as const,def:text(total)}]:how?[{k:"ref",label:w("Transaction number"),type:"text" as const}]:[])],
  live:v=>{const got=minor(v.got??""),amt=minor(v.amt??""),ticked=sumOf(tickedOf(v));return <>
   <p aria-live="polite">{w("Total of the ticked bills")}: <b>{f.money(ticked,cur)}</b>{amt!==null&&amt>0&&amt<ticked&&<> · {w("Still owed on these bills after this payment:")} {f.money(ticked-amt,cur)}</>}</p>
   {isCash&&<p className="cx-big" aria-live="polite">{got===null||amt===null?w("Change to give: —"):got<amt?w("Still short:")+" "+f.money(amt-got,cur):w("Change to give:")+" "+f.money(got-amt,cur)}</p>}</>;},
  run:async v=>{
   const ticked=tickedOf(v),owed=sumOf(ticked);if(!ticked.length)return w("Tick at least one bill.");
   const amt=minor(v.amt??"");if(amt===null||amt<=0||amt>owed)return w("The amount cannot be more than")+" "+f.money(owed,cur);
   const shares=amountOverBills(ticked.map(r=>numv(r.patientDueMinor)),amt);if(!shares)return w("This bill has just changed. Check the new amount, then take the payment.");
   const got=isCash?minor(v.got??""):null;
   if(isCash){if(!shift)return noShift;if(got===null||got<amt)return w("Not enough cash");}
   else if(refShort(v.ref))return refShort(v.ref);
   // Only the bills the amount reaches are named: a bill it does not reach stays exactly as it is.
   const ids:string[]=[];
   for(const r of ticked.filter((_,i)=>shares[i]>0)){const bill=await invoiceOf(r);if(bill.error){reload();return bill.error;}ids.push(bill.id);}
   // One intention, one key: the service records the whole payment once (m19_payment_groups.business_key), also after a lost answer.
   const once=paymentIntent({bill:[...ids].sort().join("+"),ways:[v.how],amountMinor:amt});
   const res=await call<Row>("POST","payments/bills",{body:{invoiceIds:ids,tenderCode:v.how,amountMinor:amt,businessKey:once.key,externalRef:isCash?undefined:(v.ref??"").trim(),receivedMinor:isCash?got:undefined}});
   once.answered(res);if(!res.ok){reload();return moneyRefusal(w,res,(v.ref??"").trim());}
   // "keep": the form is closed here, so that these words are not replaced by "Saved". One receipt names every bill: it opens once.
   setOpen(null);done(once.again?w(PAID_ONCE):w("Paid")+": "+f.money(res.data.amountMinor,cur)+" ("+listOf(res.data.payments).length+" "+w("bills")+", "+w("one receipt")+")",[str(res.data.primaryPaymentId)]);return "keep";
  }}};
 return <>
  <Who n={name} sub={[str(g.lead.mrn),g.bills.length+" "+w("bills")].filter(Boolean).join(" · ")}/>
  {g.emergency&&<Note tone="urg" icon={<Siren aria-hidden="true"/>}>{w("Emergency: care does not wait for payment.")}</Note>}
  <Amount label={w("Total to pay")}><span className={belowZero(total)}>{f.money(total,cur)}</span></Amount>
  {g.bills.map(r=><div key={rowOf(r)} className="cx-group"><span>{label(r)}{str(r.invoiceNumber)?" · "+str(r.invoiceNumber):""}</span><b>{f.money(r.patientDueMinor,cur)}</b></div>)}
  {!shift&&shiftRead&&<><Note tone="warn" icon={<Lock aria-hidden="true"/>}>{w("Your shift is closed.")}</Note><Btn kind="p" label={w("My shift")} icon={<Clock aria-hidden="true"/>} onClick={()=>flow.go("S07")}/></>}
  {!one&&<Actions items={[payAll]} open={open} setOpen={setOpen} onDone={m=>done(m)}/>}
  <Note icon={<Coins aria-hidden="true"/>}>{w("Open one bill for two ways to pay, a payment the operator confirms, a discount or a deposit:")}</Note>
  <div className="cx-row">{g.bills.map(r=><Btn key={rowOf(r)} label={label(r)+" · "+f.money(r.patientDueMinor,cur)} icon={<Banknote aria-hidden="true"/>} pressed={one===r} onClick={()=>openBill(r)}/>)}
   {one&&<Btn label={w("All bills of this patient")} icon={<Users aria-hidden="true"/>} onClick={allBills}/>}</div>
  {one&&<Note icon={<Banknote aria-hidden="true"/>}>{w("This bill only:")} {label(one)}</Note>}
  {children}
 </>;
}

/** A payment sent to the operator that has no final answer yet: neither received nor refused. It takes the balance of the bill until it has one. */
export const WAITING_FOR_OPERATOR=["INITIATED","UNKNOWN_PENDING_LOOKUP"];
/** The chosen bill at the cashier desk with its steps, such as payment, discount, credit or exemption. No money is taken without an
 * open shift or while the currency's decimal places are unknown. */
function DeskPanel({r,others,openBill,tenders,name,shift,shiftRead,open,setOpen,done,digits,issued,reload}:{r:Row;others:Row[];openBill:(x:Row)=>void;tenders:ReturnType<typeof useTenders>;name:string;issued:(invoice:string)=>void;reload:()=>void;shift?:Row;shiftRead:boolean;open:string|null;setOpen:(x:string|null)=>void;/** `unsure`: the operator has not answered yet, so there is no receipt to print. */done:(msg:string,paymentId?:string,unsure?:boolean)=>void;digits:Record<string,number>}){
 const {lang}=useBilling();
 /** The coded discount reasons (M19 setting discount_reasons), with the drawn four shipped. */
 const cfg=useGet<{settings?:{key?:string;value?:unknown}[]}>("settings");
 const setting=(key:string)=>(cfg.data?.settings??[]).find(x=>x.key===key)?.value;
 const reasons=(setting("discount_reasons") as {code:string;en:string;fr:string}[]|undefined)??[];
 const w=useW();const f=useFmt();const flow=useBillingFlow();
 const refShort=useReferenceShort(w("Enter the full transaction number"));
 const pr=usePrint();const [credKind,setCredKind]=useState("CREDIT");
 const cur=str(r.currency);const due=numv(r.patientDueMinor);const dec=decimalsFor(digits,cur);
 // The lines: those of the issued invoice, or, while none is issued, the posted charges of the account and the charges on its draft.
 const toIssue=str(r.billState)==="TO_ISSUE";const collects=setting("cashier_collects_posted_charges")!==0;
 // A charge the hospital's own services sent (laboratory, imaging, pharmacy) is on this bill before a person posts it, so its line is shown too.
 const autoReady=setting("automatic_charges_go_to_cashier")!==0;
 const inv=useGet<Row>(toIssue?"accounts/"+str(r.accountId):"invoices/"+str(r.invoiceId),undefined,[due]);
 const d:Row=!toIssue?inv.data??{}:{accountId:r.accountId,totalMinor:due,lines:listOf(inv.data?.charges).filter(c=>collects&&(str(c.status)==="POSTED"||autoReady&&readyCharge(c))||str(c.status)==="INVOICED"&&!!r.draftInvoiceId&&str(c.invoiceId)===str(r.draftInvoiceId))};
 const accountId=str(d.accountId??r.accountId);
 /** The invoice to pay. A row without one gets it now, for the amount shown; a second try after a refused payment uses the same invoice. */
 const made=useRef("");
 const billOf=async():Promise<{id:string;error:string}>=>{
  if(!toIssue)return {id:str(r.invoiceId),error:""};
  if(made.current)return {id:made.current,error:""};
  const res=await call<Row>("POST",`accounts/${str(r.accountId)}/payable-invoice`,{body:{expectedMinor:due}});
  if(res.ok){made.current=str(res.data.invoiceId);issued(made.current);return {id:made.current,error:""};}
  if(res.code==="bill_changed"||res.code==="nothing_to_bill"){reload();return {id:"",error:w("This bill has just changed. Check the new amount, then take the payment.")};}
  if(res.code==="maker_checker_violation")return {id:"",error:w("Another cashier must take this payment: you prepared this bill or posted its charges.")};
  if(res.code==="draft_invoice_for_payer")return {id:"",error:w("Billing must first issue the invoice of the other payer on this account.")};
  return {id:"",error:refusal(w,res.code)};
 };
 // Coverage form: as drawn it asks neither a limit nor an end date (setting coverage_ask_limit_and_end_date = 0); the balance and the days of the
 // setting coverage_default_days, never more than the hospital's clearance policy allows, are sent. Without that number both are asked.
 const policies=useGet<Row[]>("config/clearance-policies");
 const maxDays=numv(listOf(policies.data).find(x=>str(x.status)==="ACTIVE")?.max_coverage_days);
 const coverKinds=coverageKinds(listOf(policies.data)),coverKind=coverKinds.find(k=>k===credKind)??coverKinds[0];
 const setDays=numv(setting("coverage_default_days"));const coverDays=maxDays>0?Math.min(setDays,maxDays):setDays;
 const askCover=numv(setting("coverage_ask_limit_and_end_date"))===1||coverDays<1;
 // What is already asked for on this account or bill, and the deposits held: the drawn lines under the bill.
 const folio=useGet<{metrics?:Row}>(accountId?"folios/"+accountId:null);
 const held=numv(folio.data?.metrics?.depositsHeldMinor);
 const discReq=useGet<Row[]>("worklists/discount-requests");const covReq=useGet<Row[]>("worklists/coverage-requests");const refReq=useGet<Row[]>("refunds",{status:"REQUESTED"});
 const lines=listOf(d.lines);const groups=catsOf(r);
 const ownCover=listOf(covReq.data).filter(x=>!!accountId&&str(x.accountId)===accountId);
 // Approved credit or exemption still running: the cashier is told that this patient goes on without paying now.
 const covered=ownCover.filter(x=>str(x.status)==="APPROVED"&&Date.parse(str(x.validUntil))>Date.now());
 const discAsked=listOf(discReq.data).filter(x=>!!accountId&&str(x.accountId)===accountId).reduce((s,x)=>s+numv(x.discountRequestedMinor),0);
 const waiting=[...(discAsked>0?[w("Discount of")+" "+f.money(discAsked,cur)+" "+w("waiting for a supervisor.")]:[]),
  ...ownCover.filter(x=>str(x.status)==="REQUESTED").map(x=>str(x.kind)==="CREDIT"?w("Credit of")+" "+f.money(x.limitMinor,cur)+" "+w("waiting for a supervisor."):w("Exemption waiting for a supervisor.")),
  ...listOf(refReq.data).filter(x=>str(x.invoiceId)===str(r.invoiceId)).map(x=>w("Refund of")+" "+f.money(x.amountMinor,cur)+" "+w("waiting for a supervisor."))];
 // The lines are shown before discount and tax, so that every line of the panel adds up to the balance.
 const lineSum=(key:string)=>lines.reduce((s,l)=>s+numv(l[key]),0);const discount=lineSum("discountMinor"),tax=lineSum("taxMinor");
 /** What one payment is: this bill, the way or ways to pay and the amount. Its key is kept in the tab until the answer is known. */
 const payParts=(bill:string,v:Record<string,string>,amountMinor:number)=>({bill,ways:v.how==="TWO"?[str(cashTender?.code),v.second??""]:[v.how],amountMinor});
 // One press (owner, 24 Dec 2026): the form opens ready to confirm. The way to pay is cash until the cashier chooses another one.
 const cashTender=tenders.active.find(x=>str(x.kind)==="CASH");const usual=str((cashTender??(tenders.active.length===1?tenders.active[0]:undefined))?.code);
 const [picked,setHow]=useState<string|null>(null);const how=picked??usual;
 const tt=tenders.active.find(x=>str(x.code)===how);const isCash=str(tt?.kind)==="CASH";
 const minor=(s:string)=>{const m=toMinor(s,dec);return m.ok?m.minor:null;};
 const tenderOpts=[...tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)})),...(cashTender&&tenders.active.length>1?[{v:"TWO",l:w("Two ways")}]:[])];
 const dueText=dec===null?"":minorToMajorInput(due,dec);
 // The form that has just opened is brought into view with the cash field ready: on a narrow screen it stands under the list.
 useEffect(()=>{if(open!=="pay")return;const field=document.getElementById("f_got")??document.getElementById("f_amt");
  field?.scrollIntoView({block:"nearest"});(field as HTMLInputElement|null)?.focus({preventScroll:true});},[open]);
 // Without an approved way to pay the form could only end in "Fill in": the reason is said and the button is closed.
 const noWay=noWayToPay(tenders)?w(noWayToPay(tenders)!):undefined;
 const noShift=w(shiftRead?"Open a shift first. A drawer already handed over takes no more money.":READS.shiftUnread[0]);
 const pay:Act={id:"pay",label:w("Take payment"),icon:<Banknote aria-hidden="true"/>,kind:"p",form:{title:w("Take payment"),ok:w("Record payment and print receipt"),icon:<Printer aria-hidden="true"/>,
  info:!shift&&shiftRead?w("Your shift is closed. Open it before taking any money."):how&&!isCash?w("The system is not connected to the operator or bank. Type the number from the patient's confirmation; a supervisor checks it later."):undefined,
  disabled:dec===null?w("The decimal places of this currency are not known: nothing can be taken until the currency list is read."):noWay,
  // The cash received follows the amount until the cashier types what the patient really gave.
  onChange:(key,v,all,was)=>{if(key==="how"){setHow(v);all.got=str(tenders.active.find(x=>str(x.code)===v)?.kind)==="CASH"?all.amt:"";}
   if(key==="amt"&&isCash&&was.got===was.amt)all.got=v;},
  // "Paying for" had one answer only (everything), so it is no longer asked: the bill above says what is paid.
  fields:[{k:"how",label:w("Way to pay"),type:"select",options:tenderOpts,def:usual||undefined},
   {k:"amt",label:w("Amount (part payment allowed)"),type:"money",def:dueText},
   ...(how==="TWO"?[{k:"got",label:w("Cash part"),type:"money" as const},{k:"second",label:w("Rest paid by"),type:"select" as const,options:tenders.active.filter(x=>str(x.kind)!=="CASH").map(x=>({v:str(x.code),l:tenders.name(x.code)}))},{k:"ref",label:w("Transaction number"),type:"text" as const}]
    :isCash?[{k:"got",label:w("Cash received"),type:"money" as const,def:dueText}]:how?[{k:"ref",label:w("Transaction number"),type:"text" as const,optional:!!tt?.requiresGateway}]:[])],
  live:v=>{const g=minor(v.got??""),a=minor(v.amt??"");return <>
   {a!==null&&!!v.how&&!!r.invoiceId&&paymentUnanswered(payParts(str(r.invoiceId),v,a))&&<Note tone="warn">{w(MAY_BE_RECORDED)}</Note>}
   {isCash&&<p className="cx-big" aria-live="polite">{g===null||a===null?w("Change to give: —"):g<a?w("Still short:")+" "+f.money(a-g,cur):w("Change to give:")+" "+f.money(g-a,cur)}</p>}</>;},
  run:async v=>{
   const x=minor(v.amt);if(x===null||x<=0||x>due)return w("The amount cannot be more than")+" "+f.money(due,cur);
   if(isCash&&!shift)return noShift;
   if(isCash){const g=minor(v.got);if(g===null||g<x)return w("Not enough cash");}
   if(v.how==="TWO"){
    if(!shift)return noShift;
    const g=minor(v.got);if(g===null||g<=0||g>=x)return w("The cash part must be less than the amount");
    const second=tenders.active.find(t=>str(t.code)===v.second);if(!second)return w("Fill in:")+" "+w("Rest paid by");
    if(!second.requiresGateway&&refShort(v.ref))return refShort(v.ref);
    const bill=await billOf();if(bill.error)return bill.error;
    const once=paymentIntent(payParts(bill.id,v,x));
    const res=await call<Row>("POST","payments/batch",{body:{invoiceId:bill.id,businessKey:once.key,legs:[
     {tenderCode:str(cashTender?.code),amountMinor:g,receivedMinor:g},
     {tenderCode:v.second,amountMinor:x-g,externalRef:(v.ref??"").trim()||undefined}]}});
    once.answered(res);if(!res.ok)return moneyRefusal(w,res,(v.ref??"").trim());
    // Each part has its own answer. One the operator has not confirmed opens on Receipts & refunds; one that was not taken is still owed on this bill.
    const legs=listOf(res.data.legs),waiting=legs.find(l=>WAITING_FOR_OPERATOR.includes(str(l.status)));
    // "keep": the form is closed here, so that these words are not replaced by "Saved".
    if(waiting){setOpen(null);done(w("Not confirmed yet: ask the operator again."),str(waiting.paymentId)||undefined,true);return "keep";}
    if(legs.some(l=>str(l.status)!=="CONFIRMED")){setOpen(null);done(w("Only a part was taken. The rest is still owed on this bill."));return "keep";}
    const p=(res.data.primary as Row|undefined)??{};
    if(once.again){setOpen(null);done(w(PAID_ONCE),str(p.paymentId)||undefined);return "keep";}
    done(w("Saved"),str(p.paymentId)||undefined);return "";
   }
   if(!isCash&&!tt?.requiresGateway&&refShort(v.ref))return refShort(v.ref);
   const bill=await billOf();if(bill.error)return bill.error;
   const once=paymentIntent(payParts(bill.id,v,x));
   const res=await call<Row>("POST","payments",{body:{invoiceId:bill.id,tenderCode:v.how,amountMinor:x,businessKey:once.key,externalRef:isCash?undefined:((v.ref??"").trim()||undefined),receivedMinor:isCash?minor(v.got):undefined}});
   once.answered(res);if(!res.ok)return moneyRefusal(w,res,(v.ref??"").trim());
   // Money is said to be received only when the payment is confirmed: the operator can refuse it, or not have answered yet.
   if(str(res.data.status)==="FAILED")return w("The operator refused this payment. Nothing was taken.");
   if(WAITING_FOR_OPERATOR.includes(str(res.data.status))){setOpen(null);done(w("Not confirmed yet: ask the operator again."),str(res.data.paymentId)||undefined,true);return "keep";}
   if(once.again){setOpen(null);done(w(PAID_ONCE),str(res.data.paymentId)||undefined);return "keep";}
   done(w("Saved"),str(res.data.paymentId)||undefined);return "";
  }}};
 // Without the account for deposits the service refuses the entry: said here before any money is taken, and saving is off.
 const noDeposits=useAccountMissing("PATIENT_DEPOSITS");
 const deposit:Act={id:"dep2",label:w("Take a deposit"),icon:<PiggyBank aria-hidden="true"/>,disabled:!accountId?w("This bill is not linked to a patient account yet, so a deposit cannot be recorded on it."):undefined,
  form:{title:w("Take a deposit"),ok:w("Record and print"),info:noDeposits??noWay,disabled:noDeposits??noWay,icon:<Printer aria-hidden="true"/>,
   fields:[{k:"amt",label:w("Deposit"),type:"money"},{k:"how",label:w("Way to pay"),type:"select",options:tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)})),def:usual||undefined},{k:"ref",label:w("Transaction number (not for cash)"),type:"text",optional:true}],
   run:async v=>{const t=tenders.active.find(x=>str(x.code)===v.how);const cash=str(t?.kind)==="CASH";const x=minor(v.amt);if(x===null||x<=0)return w("Fill in:")+" "+w("Deposit");
    if(cash&&!shift)return shiftRead?w("Open a shift first"):noShift;if(!cash&&refShort(v.ref))return refShort(v.ref);
    const once=moneyIntent(["deposit",accountId,v.how,x,cash?"":v.ref.trim()]);
    const res=await call<{deposit?:Row}>("POST",`folios/${accountId}/deposits`,{body:{amountMinor:x,tenderCode:v.how,externalRef:cash?undefined:v.ref.trim(),businessKey:once.key}});
    once.answered(res);if(!res.ok)return moneyRefusal(w,res,v.ref?.trim());folio.reload();
    if(once.again){setOpen(null);done(w(COUNTED_ONCE));return "keep";}done(w("Saved"));
    const depId=str(res.data.deposit?.depositId);if(depId)void pr.print("print/deposits/"+depId,w("Deposit receipt")).then(e=>{if(e)done(w("The deposit is saved, but its receipt was not printed.")+" "+refusal(w,e));});return "";}}};
 // A deposit still held can be taken off this very bill; the service checks what is held and what is owed.
 const useDep=depositToBillAct({w,money:f.money,digits,can:flow.can,deposits:heldDeposits(folio.data),issue:billOf,
  // A row without an invoice (an outpatient bill before any money is taken) is offered too: the invoice is issued by the same press.
  bills:toIssue?(due>0&&accountId?[{toIssue:true,invoiceId:rowOf(r),patientDueMinor:due,currency:cur}]:[]):dueBills(folio.data).filter(x=>str(x.invoiceId)===str(r.invoiceId)),done:()=>{folio.reload();reload();}});
 const disc:Act={id:"disc",label:w("Discount"),icon:<Percent aria-hidden="true"/>,
  disabled:!accountId?w("This bill is not linked to a patient account yet, so a discount cannot be asked for on it."):flow.can("m19:capture")?(toIssue?undefined:w("This bill is already issued: a discount is asked for before that. Billing can correct it with a credit note.")):w("Your job does not capture charges."),
  form:{title:w("Ask for a discount"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
   fields:[{k:"amt",label:w("Discount amount"),type:"money"},{k:"rc",label:w("Reason"),type:"select",options:reasons.map(r=>({v:r.code,l:lang==="fr"?r.fr:r.en}))},{k:"why",label:w("What supports it"),type:"area"}],
   run:async v=>{const x=minor(v.amt);if(x===null||x<=0)return w("Fill in:")+" "+w("Discount amount");
    const res=await call("POST",`accounts/${accountId}/discount-requests`,{body:{discountMinor:x,basisRef:v.why.trim(),...(v.rc?{reasonCode:v.rc}:{})}});
    if(!res.ok)return refusal(w,res.code);discReq.reload();done(w("Saved"));return "";}}};
 const cred:Act={id:"cred",label:w("Credit or exemption"),icon:<HeartHandshake aria-hidden="true"/>,
  disabled:!accountId?w("This bill is not linked to a patient account yet, so credit or exemption cannot be asked for on it."):!flow.can("m19:coverage_request")?w("Your job does not ask for credit or exemption."):coverKinds.length?undefined:w("This hospital accepts neither credit nor exemption."),
  form:{title:w("Credit or exemption"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
   info:w("A supervisor decides. You cannot approve your own request.")+" "+w("It covers this account only. A patient with another open account needs a request for each."),
   onChange:(key,v)=>{if(key==="t")setCredKind(v);},
   fields:[{k:"t",label:w("Kind"),type:"select",options:coverKinds.map(k=>({v:k,l:w(k==="CREDIT"?"Credit (pay later)":"Exemption (not to pay)")})),def:coverKinds[0]},
    ...(askCover&&coverKind==="CREDIT"?[{k:"lim",label:w("Limit"),type:"money" as const}]:[]),
    {k:"basis",label:w("Reason and what supports it"),type:"area" as const},...(askCover?[{k:"to",label:w("Valid until"),type:"date" as const}]:[])],
   run:async v=>{let lim:number|undefined;
    if(v.t==="CREDIT"){const m=askCover?minor(v.lim??""):due;if(m===null||m<=0)return w("Fill in:")+" "+w("Limit");lim=m;}
    if(askCover&&!v.to)return w("Fill in:")+" "+w("Valid until");
    // One hour less than the whole days, so a small clock difference never passes the policy's longest period.
    const until=askCover?new Date(facilityInstant(v.to,"23:59")??v.to+"T23:59:59"):new Date(Date.now()+coverDays*86400000-3600000);
    // The end is counted from the press: the first one is kept until the service answers, so pressing again after a lost answer is the same request.
    const intent=JSON.stringify([accountId,v.t,lim,v.basis.trim(),askCover?v.to:""]);
    const res=await call("POST",`accounts/${accountId}/coverages`,{body:coverAsked.of(intent,()=>({kind:v.t,limitMinor:lim,basisRef:v.basis.trim(),validUntil:until.toISOString()}))});
    coverAsked.settle(intent,res.status);
    if(!res.ok)return refusal(w,res.code);covReq.reload();done(w("Saved"));return "";}}};
 const verify:Act={id:"verify",label:w("Check a payment"),icon:<Search aria-hidden="true"/>,form:{title:w("Check a mobile money payment"),ok:w("Look up"),icon:<Search aria-hidden="true"/>,
  info:w("Looks in the receipts already recorded, so one transaction is never used twice."),fields:[{k:"ref",label:w("Transaction number"),type:"text"}],
  run:async v=>{const no=v.ref.trim(),same=(p:Row)=>str(p.externalRef).trim().toUpperCase()===no.toUpperCase();
   // Payments of every state and deposits: a number still waiting at the operator is used too. "Not used" is said only when both answered.
   const [res,dep]=await Promise.all([search<Row[]>("payments",{q:no,limit:200}),search<{items?:Row[]}>("deposits",{q:no,limit:200})]);
   if(!res.ok)return refusal(w,res.code);if(!dep.ok)return refusal(w,dep.code);
   const hit=listOf(res.data).find(same),held=listOf(dep.data).find(same);
   done(hit?w("Already used on")+" "+(receiptNo(hit.receiptNumber)||str(hit.paymentId).slice(0,8)):held?w("Already used on")+" "+receiptNo(held.receiptNumber,true):w("Not used on any receipt"));return "keep";}}};
 return <>
  <Who n={name} sub={[isCounterSale(r)?w("Counter sale"):"",str(r.customerPhone),str(r.mrn)||str(r.invoiceNumber),visitOf(r)?w(visitOf(r)):""].filter(Boolean).join(" · ")}/>
  {r.emergency===true&&<Note tone="urg" icon={<Siren aria-hidden="true"/>}>{w("Emergency: care does not wait for payment.")}</Note>}
  {r.insuranceChecked===true&&<Note tone="ok" icon={<ShieldCheck aria-hidden="true"/>}>{w("Insurance card checked at reception.")}</Note>}
  <Amount label={w("Balance to pay")}><span className={belowZero(due)}>{f.money(due,cur)}</span></Amount>
  {groups.map(([k,v])=><div key={k} className="cx-group"><span>{CAT_ICON[k]} {w(k)}</span><b>{f.money(groups.length>1?v:lines.length?lineSum("netMinor")+discount:d.totalMinor??due,cur)}</b></div>)}
  {lines.map(l=><div key={str(l.lineNo)||str(l.chargeId)} className="cx-line"><span>{str(l.description)}{numv(l.quantity)>1?" × "+numv(l.quantity):""}</span><b>{f.money(numv(l.netMinor)+numv(l.discountMinor),cur)}</b></div>)}
  {tax>0&&<div className="cx-line"><span>{w("Tax")}</span><b>{f.money(tax,cur)}</b></div>}
  {numv(d.payerAllocatedMinor)>0&&<div className="cx-line"><span>{w("Insurance pays")}</span><b>− {f.money(d.payerAllocatedMinor,cur)}</b></div>}
  {discount>0&&<div className="cx-line"><span>{w("Approved discount")}</span><b>− {f.money(discount,cur)}</b></div>}
  {/* Shown without the drawn minus: a deposit is not taken off this balance until it is applied to a bill. */}
  {held>0&&<div className="cx-line"><span>{w("Deposits held")}</span><b>{f.money(held,cur)}</b></div>}
  {numv(d.totalMinor)>due&&<div className="cx-line"><span>{w("Already paid")}</span><b>− {f.money(numv(d.totalMinor)-numv(d.payerAllocatedMinor)-due,cur)}</b></div>}
  {covered.map(x=><Note key={str(x.coverageId)} tone="ok" icon={<HeartHandshake aria-hidden="true"/>}>{w(str(x.kind)==="CREDIT"?"Credit approved: the patient goes on and pays later.":"Exemption approved: the patient goes on without paying.")} {w("Valid until")}: {f.day(x.validUntil)}</Note>)}
  {waiting.map((x,i)=><Note key={i} tone="warn" icon={<Clock aria-hidden="true"/>}>{x}</Note>)}
  {!shift&&shiftRead&&<><Note tone="warn" icon={<Lock aria-hidden="true"/>}>{w("Your shift is closed.")}</Note><Btn kind="p" label={w("My shift")} icon={<Clock aria-hidden="true"/>} onClick={()=>flow.go("S07")}/></>}
  {/* The cashier sees at once that the same patient owes something else, and goes on to it with one press. */}
  {others.map(x=><Fragment key={rowOf(x)}><Note tone="warn" icon={<Coins aria-hidden="true"/>}>{w("This patient has another bill:")} {f.money(x.patientDueMinor,x.currency)}{catsOf(x).length?" ("+catsOf(x).map(c=>w(c[0])).join(", ")+")":""}</Note>
   <Btn label={w("Open the other bill")} icon={<Banknote aria-hidden="true"/>} onClick={()=>openBill(x)}/></Fragment>)}
  {/* A deposit, a discount and credit belong to a patient's account: the service refuses them on a counter sale. */}
  <Actions items={isCounterSale(r)?[pay,verify]:[pay,useDep,deposit,disc,cred,verify]} open={open} setOpen={setOpen} onDone={m=>done(m)}/>
  {pr.node}
 </>;
}
/** A charge captured by the hospital's own services at the approved tariff, ready for the cashier although nobody posted it. The consultation fee
 * comes on its own draft, a charge typed by a person carries no service identifier, and a charge with a discount still waiting is not collected
 * yet: the same rule as the service's READY. */
export const readyCharge=(c:Row)=>str(c.status)==="CALCULATED"&&str(c.sourceKind)!=="TRIAGE_ARRIVAL"&&/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(str(c.sourceRef))&&str(c.discountRequestStatus)!=="PENDING";
/** Said when the same payment had been sent before without an answer: the service gave back the one it had recorded. */
export const COUNTED_ONCE="Recorded. It had been sent before without an answer: it is counted once.";
/** Shown in the form before the button is pressed, when this very payment was sent before and no answer came. */
const MAY_BE_RECORDED="This payment may already be recorded. Press the button: it is counted once, and its receipt opens.";
/** Said when the service answered such a payment. The next one is a new payment. */
const PAID_ONCE="Recorded, and counted once: it had been sent before without an answer. Only if the patient pays again, take a new payment.";
/** The refusal of a step that moves money. Without an answer nobody knows whether it was recorded, so the cashier is never told that it was refused. */
export function moneyRefusal(w:(s:string)=>string,r:{code:string;kind:string;status:number},number?:string){
 if(r.kind==="unavailable"||r.kind==="offline"&&r.code!=="offline")return w("No answer. The payment may be recorded: press the same button again, do not start again.");
 return refusal(w,r.code,number);
}
/** The service's refusal, in the drawn words where the drawing has them. `number`: the transaction number that was typed, named when it is refused. */
export function refusal(w:(s:string)=>string,code:string,number?:string){
 if(number&&(code==="external_ref_reused"||code==="m19_external_ref_reused"))return w("That transaction number was already used")+": "+number;
 // The service adds the role to the code (posting_account_not_configured:SUPPLIER_PAYABLE).
 if(code.startsWith("posting_account_not_configured"))return w("A posting account is not set yet. The finance manager sets it in Billing setup, under System accounts.");
 const m:Record<string,string>={shift_not_open:"Open a shift first. A drawer already handed over takes no more money.",no_open_shift:"Open a shift first. A drawer already handed over takes no more money.",
  open_shift_required:"Open a shift first. A drawer already handed over takes no more money.",amount_exceeds_balance:"The amount cannot be more than the balance",
  billing_answer_lost:"We do not know yet whether it was saved. Press again: it will not be recorded twice.",billing_unavailable:"The billing service is not answering",idempotency_collision:"This was already sent with other details. Look in Receipts before you take money again.",
  config_name_in_use:"This name or code is already used in this list.",invalid_state:"A colleague has just changed this entry. Open the list again.",
  amount_exceeds_due:"The amount cannot be more than the balance",external_ref_reused:"That transaction number was already used",duplicate_external_ref:"That transaction number was already used",
  shift_already_open:"You already have an open shift.",variance_reason_required:"The expected cash has changed. Count again, or give the reason for the difference.",
  stale_version:"A colleague has just changed this entry. Open the list again.",m19_refund_exceeds_payment:"The amount cannot be more than what is left of this payment.",
  shift_currency_mismatch:"Your open shift is in another currency. Nothing was changed.",
  bills_of_several_patients:"These bills are not all of one patient. Nothing was taken.",bills_in_several_currencies:"These bills are in more than one currency. Nothing was taken.",
  tender_taken_bill_by_bill:"This way to pay is confirmed by the operator: open each bill to take it.",invoice_not_issued:"This bill has just changed. Check the new amount, then take the payment.",
  m19_external_ref_reused:"That transaction number was already used",
  maker_checker_violation:"You cannot approve your own request",payment_already_verified:"Another person already checked this",deposit_already_verified:"Another person already checked this",
  payment_marked_not_received:"This payment was marked as not received",payment_has_refund:"This payment already has a refund",deposit_already_used:"This deposit was already used on a bill or given back",
  verification_not_applicable:"Cash is not checked on a statement",settlement_amount_mismatch:"The insurer's amount cannot be placed on this patient's bills",
  journal_belongs_to_document:"This entry belongs to another document. Correct it there: refund the payment, give the deposit back or cancel the bill.",
  m19_journal_reversal_other_document:"This entry belongs to another document. Correct it there: refund the payment, give the deposit back or cancel the bill.",
  journal_reversal_same_person:"You posted this entry. Another person must reverse it.",m19_journal_reversal_same_person:"You posted this entry. Another person must reverse it.",
  journal_already_reversed:"This entry is already reversed.",reversal_cannot_be_reversed:"A reversing entry cannot be reversed. Post a new entry.",
  visit_already_has_account:"This visit already has another account",visit_link_not_allowed:"This account is closed or already has its visit",
  gateway_not_configured:"The system is not connected to the operator, so it cannot ask",
  shift_close_needs_second_person:"Another person counts the money and closes the shift.",
  cash_exceeds_drawer:"Your drawer does not hold that much cash.",cash_exceeds_book:"The cash book does not hold that much cash.",
  cash_in_open_drawer:"Part of this cash is still in an open drawer. Close that shift first, or move less.",
  transfer_money_accounts_only:"Choose two money accounts: cash, bank or mobile money.",m19_transfer_money_accounts_only:"Choose two money accounts: cash, bank or mobile money.",
  drawer_holds_cash_only:"A drawer holds only cash. Choose the cash account.",m19_transfer_drawer_holds_cash:"A drawer holds only cash. Choose the cash account.",
  m19_transfer_drawer_not_open:"Open a shift first. A drawer already handed over takes no more money.",m19_expense_drawer_not_open:"Open a shift first. A drawer already handed over takes no more money.",
  m19_expense_cash_names_drawer:"Cash for a bill is paid from your own open shift.",
  cancellation_needs_request:"A second person must agree. Use Request cancellation.",m19_needs_second_person:"A second person must agree to this. Open the page again and send it for approval.",
  correction_already_requested:"This is already waiting for a second person.",allocation_exceeds_balance:"The amount cannot be more than the balance",credit_note_exceeds_balance:"The amount cannot be more than the balance",
  share_not_agreed:"This is not the share agreed with the insurer. Bill the agreed share, or ask the billing officer, who can bill another one with a reason.",
  share_reason_required:"This is not the share agreed with the insurer. Write the reason for the different share.",
  forbidden:"You do not have permission",self_approval:"You cannot approve your own request",offline:"No connection",
  // Owner decision 21 December 2026: the finance manager's money buttons are hospital settings; the service names the one switched off.
  finance_manager_bill_off:"The hospital has switched off New bill for the finance manager",finance_manager_reconcile_off:"The hospital has switched off reconciliation for the finance manager",
  finance_manager_propose_off:"The hospital has switched off Propose new for the finance manager",finance_manager_settings_off:"The hospital has switched off Change settings for the finance manager",cashier_settings_off:"A cashier does not change the billing settings here. Ask the billing officer."};
 const said=m[code]??refusalWords(code);
 return w(said??"The billing service refused this")+(said?"":" ("+code+")");
}

const UUID_RE=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
/** The category a direct payment opens with: the consultation, the usual advance of an outpatient. The cashier changes it when it is another one. */
const DIRECT_CAT_USUAL="CONSULTATION";
const DIRECT_CATS:[string,string][]=[["CONSULTATION","Consultation"],["LAB_TEST","Laboratory"],["IMAGING","Imaging"],["DISPENSE","Pharmacy"],["PROCEDURE","Procedures"],["BED","Ward"],["THEATRE","Theatre"],["MATERNITY","Maternity"],["OTHER","Other"]];

/** The drawn parts under the desk list (EXTRA and INSIGHT["Cashier desk"]): new-since note, Discharge clearance, Other payment, then the two charts. */
function DeskExtras({noPrice,rows,reading,allRead,shiftOpen,shiftRead,settleRow,done}:{/** What no price covers yet. */noPrice:Row[];rows:Row[];/** The list has not been read yet: nothing is called empty. */reading:boolean;allRead:boolean;shiftOpen:boolean;shiftRead:boolean;settleRow:(account:string,row:string)=>void;done:(m:string)=>void}){
 const w=useW();const opt=useOptionLabel();const f=useFmt();const flow=useBillingFlow();const {digits,currencyName,lang}=useBilling();const [open,setOpen]=useState<string|null>(null);const [busy,setBusy]=useState("");const tenders=useTenders();const curs=listOf(useGet<Row[]>("config/currencies").data).filter(x=>str(x.status)==="ACTIVE");
 // "Common charge": the hospital's charge codes, searched on the service while typing (a price list has about 1,800 lines). The rows found are kept
 // for the one chosen; its price in force is read then.
 const foundCodes=useRef(new Map<string,Row>());const lastPick=useRef("");
 const findCharge=async(q:string)=>{const r=await call<Paged<Row>>("GET","config/charge-codes/page",{query:{q:q||undefined,status:"ACTIVE",limit:50}});if(!r.ok)return null;
  for(const x of r.data.items)foundCodes.current.set(str(x.code),x);
  return {total:r.data.total,options:r.data.items.map(x=>({v:str(x.code),l:str(x.code)+" "+itemName({description:str(x.description),descriptionFr:str(x.description_fr)},lang)}))};};
 const [manPreset,setManPreset]=useState("");const [manDesc,setManDesc]=useState("");const [manAmt,setManAmt]=useState("");const [manCur,setManCur]=useState("");
 // Direct payment: the patient is found by name, phone number or the short record number.
 const finder=usePatientFind();const pick=finder.pick;
 // Every patient in a bed now, as drawn: a settled one shows Paid.
 const debt=useGet<{items?:Row[]}>("worklists/patient-debt",{kind:"INPATIENTS",limit:200},[rows.map(r=>str(r.accountId)+numv(r.patientDueMinor)).join()]);
 useAutoRefresh(debt.reload); // a discharge the ward has just signed appears by itself
 const beds=listOf(debt.data);
 const names=usePatientNames(beds.filter(a=>!a.patientName).map(a=>str(a.patientRef)));
 // "Bill and settle", as drawn: opens the payment of that account on the desk. The bill itself is made when the money is taken, so nothing is
 // drafted here that nobody could pay.
 const settle=async(a:Row)=>{const id=str(a.accountId);setBusy(id);const r=await call<{items?:Row[]}>("GET","worklists/unpaid",{query:{account:id}});setBusy("");
  if(!r.ok){done(refusal(w,r.code));return;}
  const bills=listOf(r.data).filter(x=>numv(x.patientDueMinor)>0),bill=bills.find(x=>str(x.billState)==="TO_ISSUE")??bills[0];
  if(!bill){done(w("Nothing to collect yet: billing posts the charges first."));return;}
  settleRow(id,rowOf(bill));};
 // Ready to confirm, as Take payment is: cash until another way is chosen, the exact money unless the cashier types what was given, and the category as the description when none is written.
 const usualWay=str((tenders.active.find(x=>str(x.kind)==="CASH")??(tenders.active.length===1?tenders.active[0]:undefined))?.code)||undefined;
 // A direct payment is kept as a deposit: it needs the same account.
 const refShort=useReferenceShort(w("Enter the transaction number"));const noDeposits=useAccountMissing("PATIENT_DEPOSITS");const noWay=noWayToPay(tenders)?w(noWayToPay(tenders)!):undefined;
 const direct:Act={id:"direct",label:w("Direct payment"),icon:<Banknote aria-hidden="true"/>,disabled:flow.can("m19:cashier")?undefined:w("Your job does not take money at a till."),
  form:{title:w("Direct payment (no invoice)"),ok:w("Record payment"),disabled:noDeposits??noWay,info:noDeposits??noWay??w("Money received before any invoice exists. It is recorded as an advance on the patient's account and applied to a bill later."),
   onChange:(key,v)=>{if(key==="p"){finder.search(v);return;}if(key!=="pre")return;setManPreset(v);lastPick.current=v;const cc=foundCodes.current.get(v);if(!cc)return;setManDesc(str(cc.description)||v);setManAmt("");
    const ccCur=str(cc.currency);if(ccCur)setManCur(ccCur);void call<Paged<PriceItem>>("GET","price-list",{query:{chargeCode:v,currency:ccCur||manCur||undefined,inForce:"true",limit:1}}).then(r=>{
     // Another item chosen while the price was read: the late answer is dropped.
     const tp=r.ok&&lastPick.current===v?r.data.items[0]:undefined;if(!tp)return;const dd=decimalsFor(digits,tp.currency);if(dd!==null)setManAmt(minorToMajorInput(tp.unitPriceMinor,dd));});},
   fields:[...finder.fields,{k:"pre",label:w("Common charge"),type:"find",find:findCharge,optional:true},{k:"cat",label:w("Category"),type:"select",options:DIRECT_CATS.map(([code,label])=>({v:code,l:w(label)})),def:DIRECT_CAT_USUAL},
    {k:"d",label:w("Description"),type:"text",def:manDesc||undefined,optional:true},{k:"cur",label:w("Currency"),type:"select",options:curs.map(x=>({v:str(x.code),l:str(x.code)})),def:manCur||(curs.length===1?str(curs[0].code):undefined)},{k:"amt",label:w("Amount"),type:"money",def:manAmt||undefined},{k:"how",label:w("Way to pay"),type:"select",options:tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)})),def:usualWay},
    {k:"got",label:w("Cash received"),type:"money",optional:true},{k:"ref",label:w("Reference"),type:"text",optional:true}],
   live:()=>finder.note,
   run:async v=>{const patientRef=UUID_RE.test(v.p.trim())?v.p.trim():str(v[pick]);if(!UUID_RE.test(patientRef))return w("Choose the patient from the list");
    const dec=decimalsFor(digits,v.cur);const amt=toMinor(v.amt,dec);if(!amt.ok||amt.minor<=0)return w("Fill in:")+" "+w("Amount");
    const tt=tenders.active.find(x=>str(x.code)===v.how);const cash=str(tt?.kind)==="CASH";
    if(cash){if(!shiftOpen)return w(shiftRead?"Open a shift first":READS.shiftUnread[0]);const g=toMinor((v.got??"").trim()||v.amt,dec);if(!g.ok||g.minor<amt.minor)return w("Not enough cash");}
    else if(refShort(v.ref))return refShort(v.ref);
    const got=cash?toMinor((v.got??"").trim()||v.amt,dec):null;
    const once=moneyIntent(["direct",patientRef,v.cur,v.how,amt.minor,cash?"":(v.ref??"").trim()]);
    const res=await call<Row>("POST","payments/manual",{body:{patientRef,businessKey:once.key,currency:v.cur,amountMinor:amt.minor,tenderCode:v.how,
     chargeCode:v.pre||undefined,sourceKind:v.cat,description:(v.d??"").trim()||w(DIRECT_CATS.find(c=>c[0]===v.cat)?.[1]??"Other"),receivedMinor:got?.ok?got.minor:undefined,
     externalRef:cash?undefined:(v.ref??"").trim()||undefined}});
    once.answered(res);if(!res.ok)return moneyRefusal(w,res,(v.ref??"").trim());setManPreset("");setManDesc("");setManAmt("");setManCur("");finder.clear();
    if(once.again){setOpen(null);done(w(COUNTED_ONCE));return "keep";}done(w("Saved"));return "";}}};
 const cats=Object.entries(rows.reduce<Record<string,number>>((m,r)=>{for(const [c,v] of owedByCat(r)){const k=w(c);m[k]=(m[k]??0)+v;}return m;},{})).sort((a,b)=>b[1]-a[1]);
 const visits=Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=visitOf(r);if(k)m[w(k)]=(m[w(k)]??0)+numv(r.patientDueMinor);return m;},{}));
 const cur=str(rows[0]?.currency);
 return <>
  {flow.newQueueIds.length>0&&<Note tone="warn" icon={<Bell aria-hidden="true"/>}>{w("New since you last looked:")} {flow.newQueueIds.length} {w("patients sent to pay.")} <Btn label={w("Mark seen")} icon={<Eye aria-hidden="true"/>} onClick={()=>flow.ackQueueAlerts()}/></Note>}
  <Card title={w("Discharge clearance")}>{beds.length?<table className="list-rows cx-tb"><caption className="sr">{w("Discharge clearance")}</caption>
   <thead><tr>{["Patient","Ward and bed","Not yet billed (4181)","Billed, due (4111)","Outstanding",""].map(h=><th key={h} scope="col">{h?w(h):<span className="sr">{w("Action")}</span>}</th>)}</tr></thead>
   <tbody>{beds.map(a=>{const st=dischargeStatus(a,lang);const out=numv(a.outstandingDebtMinor??numv(a.unbilledWipMinor)+numv(a.billedDueMinor));
    // A missing price holds the discharge although nothing can be paid: said also before the discharge is signed, with the services.
    const unpriced=a.dischargeState==="CHARGES_TO_BE_PRICED",lacking=unpriced?missingFor(noPrice,a.patientRef,opt):[];return <tr key={str(a.accountId)}>
    <td data-l={w("Patient")}><Who n={str(a.patientName)||names(a.patientRef)}/></td><td data-l={w("Ward and bed")}>{str(a.bedCode)?<BedMark/>:null}{[str(a.wardCode),str(a.bedCode)].filter(Boolean).join(" · ")||"—"}</td>
    <td data-l={w("Not yet billed (4181)")}>{f.money(numv(a.unbilledWipMinor)+numv(a.draftedMinor),a.currency)}</td><td data-l={w("Billed, due (4111)")}>{f.money(a.billedDueMinor,a.currency)}</td><td data-l={w("Outstanding")}><b>{f.money(out,a.currency)}</b>{st&&(st.signed||st.done&&out>0||a.dischargeState==="DISPUTED"||unpriced)&&<><br/><small>{st.text}{unpriced&&lacking.length>0&&<> · {w("Without a price:")} {lacking.join(", ")}</>}</small></>}</td>
    {/* The same answer as the ward: the bed is freed when this row is settled. */}
    <td>{out>0&&!(st?.done&&a.dischargeState!=="RELEASED")?<Btn kind="p" label={w("Bill and settle")} icon={<Banknote aria-hidden="true"/>} disabled={busy===str(a.accountId)} reason={w("Working…")} onClick={()=>void settle(a)}/>:st&&!st.done?<Badge s="Waiting"/>:<Badge s="Paid"/>}</td></tr>;})}</tbody></table>
   :<p style={{color:"var(--muted)"}}>{debt.failure?w(readFailed(debt.failure)):debt.data?w("Nothing to show."):w("Loading…")}</p>}</Card>
  <Card title={w("Other payment")}><Actions items={[direct]} open={open} setOpen={setOpen} onDone={done}/></Card>
  <Grid2 insight>
   <Chart title={w("To collect, by category")} sub={w("Money still owed")}><HBars rows={allRead?cats:[]} fmt={n=>f.money(n,cur)} none={reading?w("Loading…"):allRead?w("Nothing yet"):w("Read every page of the list to add it up.")}/></Chart>
   <Chart title={w("Who is waiting")} sub={w("By kind of visit")}><Donut rows={allRead?visits:[]} label={w("Waiting by visit")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur?currencyName(cur):""} none={reading?w("Loading…"):!allRead?w("Read every page of the list to add it up."):rows.length?w("Not available yet: the bill list does not give the kind of visit."):w("Nothing yet")}/></Chart>
  </Grid2>
 </>;
}
