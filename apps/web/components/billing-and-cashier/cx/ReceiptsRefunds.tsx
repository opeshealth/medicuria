"use client";
/**
 * Receipts & refunds, as drawn (PAGES["Receipts & refunds"]): the receipts list (Receipt, Patient, Category, How, Amount, State) and,
 * for the chosen one, the receipt itself, then its steps: Ask for a refund (amount, why) -> a supervisor decides on Approvals (never the
 * person who asked: the service refuses it) -> Pay back (reference) -> Print credit note / cash pay-out slip. Receipts are never edited.
 * A deposit (or a direct payment kept as an advance) is a receipt of this list too, as drawn: category Deposit, its own deposit receipt, and the
 * same refund steps through the deposit routes; what it still holds can be used on a bill of the same account.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import qrcode from "qrcode-generator";
import {Banknote,Clock,FileMinus,FileText,PiggyBank,Printer,ReceiptText,Search,Send,Undo2} from "./icons";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {call} from "../../../lib/billing-and-cashier/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {minorToMajorInput} from "../../../lib/billing-and-cashier/format";
import {journalItems,journalLines} from "../../../lib/billing-and-cashier/journal";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {useBilling,useBillingFlow} from "../ui";
import {Actions,Btn,Card,Line,Note,Chart,Donut,Grid2,HBars,Head,List,Page,Row,useToast,Badge,Who} from "./Kit";
import type {Act,Col} from "./Kit";
import {mainTotals,totalsOf} from "../../../lib/billing-and-cashier/totals";
import {CAT_ICON,CATS,listOf,numv,receiptNo,shareByCategory,str,useFmt,useGet,usePaged,useSeek,useStaffName,useTenders} from "./data";
import type {Cat,Row as R} from "./data";
import {RecordLink} from "../../record-detail/RecordDetail";
import {recordPath} from "../../record-detail/detail-routes.mjs";
import {givenBack,oneList,receiptState} from "../../../lib/billing-and-cashier/receipt-state";
import {moneyRefusal,refusal} from "./CashierDesk";
import {checkPaymentActs} from "./CheckPayment";
import {DepositUses,askDepositRefundAct,depositToBillAct,dueBills,payDepositRefundAct} from "./Deposits";
import {Brand,Items} from "./Paper";
import {publicOrigin,readPublicOrigin} from "../../print/print-release";
import {usePrint} from "./Preview";
import {frenchWords} from "./words-fr-number";
import {ReadFailed} from "./ReadFailed";
import {isCounterSale,saleCustomer} from "../../../lib/billing-and-cashier/counter-sale";
import {useW} from "./words";

/** The drawn state of a deposit receipt: its refund that is under way, Refunded once everything was given back, otherwise Paid. */
function depositState(d:R,refunds:R[]){
 const r=openDepositRefund(d,refunds);if(r)return str(r.status)==="APPROVED"?"Refund approved":"Refund requested";
 return numv(d.amountMinor)>0&&numv(d.refundedMinor)>=numv(d.amountMinor)?"Refunded":"Paid";
}
/** The one refund of a deposit still under way (the service allows one at a time). */
const openDepositRefund=(d:R,refunds:R[])=>refunds.find(x=>str(x.depositId)===str(d.depositId)&&["REQUESTED","APPROVED"].includes(str(x.status)));

/** What a receipt paid for, by drawn category: its amount shared over the categories of the bill it paid; empty when the read gives none. */
const catsOf=(p:R):[Cat,number][]=>shareByCategory(p.categories,numv(p.amountMinor));

export function ReceiptsRefunds(){
 const {lang}=useBilling();const w=useW();const f=useFmt();const flow=useBillingFlow();const tenders=useTenders();const toast=useToast();
 const [tick,setTick]=useState(0);
 const pays=usePaged("payments",{status:"CONFIRMED"},[tick],200);
 // A receipt of any day and any state is found by its number, the transaction number or the patient.
 const paySeek=useSeek("payments",[tick]),depSeek=useSeek("deposits",[tick]);
 // Payments sent to the operator that have no answer yet are in this list too, so the cashier can ask again; they are never counted as received.
 const unknown=useGet<R[]>("payments",{status:"UNKNOWN_PENDING_LOOKUP"},[tick]);const sent=useGet<R[]>("payments",{status:"INITIATED"},[tick]);
 const refunds=useGet<R[]>("refunds",undefined,[tick]);
 const deps=usePaged("deposits",{},[tick],200);const depRefunds=useGet<R[]>("deposit-refunds",undefined,[tick]);const drf=listOf(depRefunds.data);
 const [sel,setSel]=useState<string|null>(flow.carry.paymentId??null);const printed=useRef(!flow.carry.print);const [open,setOpen]=useState<string|null>(null);
 // Payments and deposits in one list, newest first; a deposit row is marked, and its key can never be a payment's.
 const keyOf=(p:R)=>str(p.paymentId),asRow=(d:R)=>({...d,isDeposit:true,paymentId:"DEP-"+str(d.depositId),createdAt:d.issuedAt}) as R;
 const read=oneList(keyOf,listOf(unknown.data),listOf(sent.data),pays.items,deps.items.map(asRow));const found=[...paySeek.items,...depSeek.items.map(asRow)],foundKeys=new Set(found.map(keyOf));
 const rows=oneList(keyOf,read,found).sort((x,y)=>Date.parse(str(y.createdAt))-Date.parse(str(x.createdAt)));
 const both=(a:{has:boolean;load:()=>void;busy?:boolean},b:{has:boolean;load:()=>void;busy?:boolean})=>({has:a.has||b.has,load:()=>{if(a.has)a.load();if(b.has)b.load();},busy:a.busy||b.busy});
 const stateOf=(p:R)=>p.isDeposit===true?depositState(p,drf):receiptState(p,rf);
 const rf=listOf(refunds.data);
 // The registry is asked only for the rows the billing service sent without a name.
 const names=usePatientNames(rows.filter(p=>!p.patientName&&!isCounterSale(p)).map(p=>str(p.patientRef)));
 const nameOf=(p:R)=>saleCustomer(p,lang)||str(p.patientName)||(p.patientRef?names(p.patientRef):"");
 const cols:Col<R>[]=[
  {t:w("Receipt"),f:p=><><b>{receiptNo(p.receiptNumber,p.isDeposit===true)||"—"}</b><small>{f.day(p.createdAt)} {f.time(p.createdAt)}</small></>,sort:p=>numv(p.receiptNumber)},
  {t:w("Patient"),f:p=>nameOf(p)?<Who n={nameOf(p)}/>:"—",sort:nameOf},
  {t:w("Category"),f:p=>{if(p.isDeposit===true)return <span className="cx-cat"><PiggyBank aria-hidden="true"/>{w("Deposit")}</span>;const k=catsOf(p);return k.length?<>{k.map(([c])=><span key={c} className="cx-cat">{CAT_ICON[c]}{w(c)}</span>)}</>:"—";}},
  {t:w("How"),f:p=><>{tenders.name(p.tenderCode)}{p.verified===false&&<small>{w("Not yet checked")}</small>}</>,sort:p=>str(p.tenderCode)},
  {t:w("Amount"),num:true,f:p=><b>{f.money(p.amountMinor,p.currency)}</b>,sort:p=>numv(p.amountMinor)},
  {t:w("State"),f:p=><Badge s={stateOf(p)}/>}];
 return <Page>
  <Head icon={<ReceiptText/>} title={w("Receipts & refunds")} sub={w("Receipts are never edited or deleted. A mistake is cancelled or refunded by a second person.")}/>
  <ReadFailed failure={pays.failure} reload={pays.reload}/>
  {(deps.failure||depRefunds.failure)&&<Note tone="warn">{w("The deposits could not be read, so they are missing from this list.")}</Note>}
  <List label={w("Receipts & refunds")} rows={rows} total={pays.more.has||deps.more.has?undefined:read.length} more={both(pays.more,deps.more)}
   seek={{onQ:q=>{paySeek.onQ(q);depSeek.onQ(q);},q:paySeek.q||depSeek.q,hit:p=>foundKeys.has(keyOf(p)),busy:paySeek.busy||depSeek.busy,failed:!!paySeek.failure||!!depSeek.failure,more:both(paySeek.more,depSeek.more)}} cols={cols} rowKey={p=>str(p.paymentId)} search={p=>str(p.receiptNumber)+" "+receiptNo(p.receiptNumber,p.isDeposit===true)+" "+str(p.externalRef)+" "+nameOf(p)}
   /* Drawn chips end at Maternity. Deposit and Refund approved join them only while the list holds such a receipt, so the cashier still finds it. */
   chips={[...CATS.filter(k=>k!=="Other"),...(rows.some(p=>p.isDeposit===true)?["Deposit"]:[]),...(rows.some(p=>stateOf(p)==="Refund approved")?["Refund approved"]:[]),...(rows.some(p=>stateOf(p)==="Waiting")?["Waiting"]:[])].map(k=>({key:k,label:w(k)}))} chipIcons={{...CAT_ICON,Deposit:<PiggyBank aria-hidden="true"/>,"Refund approved":<Undo2 aria-hidden="true"/>,Waiting:<Clock aria-hidden="true"/>}}
   chipOf={p=>[...(p.isDeposit===true?["Deposit"]:catsOf(p).map(c=>c[0])),...(["Refund approved","Waiting"].includes(stateOf(p))?[stateOf(p)]:[])]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} empty={w("No receipts")}
   panel={p=>p.isDeposit===true?<DepositPanel key={str(p.paymentId)} d={p} name={nameOf(p)} refund={openDepositRefund(p,drf)} state={stateOf(p)} open={open} setOpen={setOpen} done={m=>{setTick(x=>x+1);toast.show(m);}}/>:stateOf(p)==="Waiting"?<WaitingPanel key={"W"+str(p.paymentId)} p={p} name={nameOf(p)} done={m=>{setTick(x=>x+1);toast.show(m);}}/>:<ReceiptPanel key={str(p.paymentId)} p={p} name={nameOf(p)} back={givenBack(p,rf)} printNow={()=>{const now=!printed.current&&str(p.paymentId)===flow.carry.paymentId;if(now)printed.current=true;return now;}} state={receiptState(p,rf)} open={open} setOpen={setOpen}
    done={m=>{setTick(x=>x+1);toast.show(m);}}/>}/>
  <CancelledServices tick={tick} done={m=>{setTick(x=>x+1);toast.show(m);}} fail={toast.fail}/>
  <ReceiptCharts rows={read.filter(p=>stateOf(p)!=="Waiting")} tick={tick}/>
  {toast.node}
 </Page>;
}
/** Services a department cancelled after their bill was issued: the paid ones are sent for refund in one press, the others wait for a credit note on the invoice. */
function CancelledServices({tick,done,fail}:{tick:number;done:(m:string)=>void;fail:(m:string)=>void}){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const [busy,setBusy]=useState("");
 const list=useGet<{items?:R[]}>("worklists/cancelled-services",{limit:50},[tick]);const rows=listOf(list.data?.items);
 const names=usePatientNames(rows.filter(r=>!r.patientName&&!isCounterSale(r)).map(r=>str(r.patientRef)).filter(Boolean));
 if(list.failure)return <Note tone="warn">{w("The cancelled services could not be read.")}</Note>;
 if(!rows.length)return null;
 const ask=async(r:R)=>{setBusy(str(r.sourceRef));const x=await call("POST","payments/"+str(r.paymentId)+"/refunds",{body:{amountMinor:numv(r.amountMinor),reason:w("Service cancelled"),correctBill:true}});setBusy("");
  if(x.ok)done(w("Saved"));else fail(refusal(w,x.code));};
 return <Card title={w("Cancelled services to put right")}>
  <table className="list-rows cx-tb"><caption className="sr">{w("Cancelled services to put right")}</caption>
   <thead><tr><th scope="col">{w("Patient")}</th><th scope="col">{w("Item")}</th><th scope="col">{w("Invoice")}</th><th scope="col">{w("Amount")}</th><th scope="col">{w("When")}</th><th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
   <tbody>{rows.map(r=><tr key={str(r.sourceKind)+str(r.sourceRef)}><td data-l={w("Patient")}><Who n={str(r.patientName)||(isCounterSale(r)?w("Counter sale"):names(r.patientRef))}/></td><td data-l={w("Item")}>{str(r.description)||"—"}</td><td data-l={w("Invoice")}>{str(r.invoiceNumber)||"—"}</td>
    <td data-l={w("Amount")}><b>{f.money(r.amountMinor,r.currency)}</b></td><td data-l={w("When")}>{f.day(r.cancelledAt)} {f.time(r.cancelledAt)}</td>
    <td>{r.refundOpen===true?w("Refund requested"):r.paymentId?<Btn label={w("Ask for a refund")} kind="p" icon={<Undo2 aria-hidden="true"/>} disabled={!flow.can("m19:refund_request")||busy!==""} reason={busy?undefined:w("Your job does not ask for refunds.")} onClick={()=>void ask(r)}/>:w("Make a credit note on the invoice")}</td></tr>)}</tbody></table>
 </Card>;
}
/** INSIGHT["Receipts & refunds"]: today's receipts by way of paying, and by category when the payment read gives what was paid for. */
function ReceiptCharts({rows,tick}:{rows:R[];tick:number}){
 const {currencyName}=useBilling();const w=useW();const f=useFmt();const tenders=useTenders();
 // The payments of today come added up from the service; the list above stops at 200. Deposits are receipts too.
 const totals=mainTotals(totalsOf(useGet<unknown>("payments/totals",{days:1},[tick]).data));
 const cur=totals?.currency??"";
 const today:R[]=[...(totals?.byTender??[]),...(totals?.depositsByTender??[])].map(x=>({tenderCode:x.tenderCode,amountMinor:x.amountMinor}));
 const ways=Object.entries(today.reduce<Record<string,number>>((m,p)=>{const k=tenders.name(p.tenderCode);m[k]=(m[k]??0)+numv(p.amountMinor);return m;},{}));
 const cats=Object.entries(rows.filter(p=>!cur||str(p.currency)===cur).reduce<Record<string,number>>((m,p)=>{for(const [c,v] of catsOf(p))m[w(c)]=(m[w(c)]??0)+v;return m;},{})).sort((a,b)=>b[1]-a[1]);
 const catCur=cur||str(rows[0]?.currency);
 return <Grid2 insight><Chart title={w("By way of paying")} sub={w("Today")}><Donut rows={ways} label={w("Receipts by way of paying")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={currencyName(cur)} none={w("Nothing yet")}/></Chart>
  <Chart title={w("By category")} sub={w("What was paid for")}><HBars rows={cats} fmt={n=>f.money(n,catCur)} none={w("Not available yet: payments do not carry the service they paid for.")}/></Chart></Grid2>;
}

/** The drawn QR code of the receipt: the address of the document check with this receipt's number ("RC-" says it is a receipt, "DEP-" a deposit, not an invoice). */
function ReceiptQr({no,kind="RC"}:{no:string;kind?:"RC"|"DEP"}){
 const [site,setSite]=useState("");useEffect(()=>{let live=true;void readPublicOrigin().then(()=>{if(live)setSite(publicOrigin());});return ()=>{live=false;};},[]);
 const src=useMemo(()=>{if(!site)return "";try{const q=qrcode(0,"M");q.addData(site+"/verify?doc="+kind+"-"+encodeURIComponent(no));q.make();return q.createDataURL(4,8);}catch{return "";}},[no,kind,site]);
 return src?<img src={src} width={84} height={84} alt={"QR "+kind+"-"+no}/>:null;
}

/** The chosen deposit: its receipt as drawn, what is used, given back and still held, then its steps. */
function DepositPanel({d,name,refund,state,open,setOpen,done}:{d:R;name:string;refund?:R;state:string;open:string|null;setOpen:(x:string|null)=>void;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits,currencyName}=useBilling();const flow=useBillingFlow();const tenders=useTenders();const pr=usePrint();const [err,setErr]=useState("");
 const cur=str(d.currency).trim();const dec=decimalsFor(digits,cur);const no=str(d.receiptNumber);const id=str(d.depositId);
 const folio=useGet<R>(d.accountId?"folios/"+str(d.accountId):null).data;
 const jr=useGet<unknown>("ledger/journals",{kind:"DEPOSIT",sourceId:id});const entry=journalItems(jr.data).flatMap(j=>journalLines(j.lines));
 const words=dec===null?"":frenchWords(Math.round(numv(d.amountMinor)/Math.pow(10,dec)));const left=numv(d.availableMinor);
 const inWords=cur==="XAF"||cur==="XOF"?"francs CFA":currencyName(cur)||cur;
 const common={w,money:f.money,digits,can:flow.can,done:()=>undefined};
 return <>
  <div className="rsheet cx-receipt">
   <Brand title="REÇU DE CAUTION · DEPOSIT RECEIPT" no={receiptNo(no,true)} at={f.day(d.issuedAt)+" "+f.time(d.issuedAt)}/>
   <div className="cx-meta"><span>Patient</span><b>{name||"—"}</b><span>Mode de paiement</span><b>{tenders.name(d.tenderCode)}{str(d.externalRef)?" · "+str(d.externalRef):""}</b></div>
   <div className="cx-total"><span>TOTAL PAYÉ · PAID ({cur})</span><b>{f.bare(d.amountMinor,cur)}</b></div>
   {words&&<p className="cx-words">Arrêté à la somme de <b>{words} {inWords}</b>.</p>}
   {entry.length>0&&<table className="cx-items acc"><thead><tr><th>Écriture SYSCOHADA</th><th className="n">Débit</th><th className="n">Crédit</th></tr></thead>
    <tbody>{entry.map((l,k)=><tr key={k}><td>{l.accountCode}</td><td className="n">{l.debitMinor?f.bare(l.debitMinor,cur):""}</td><td className="n">{l.creditMinor?f.bare(l.creditMinor,cur):""}</td></tr>)}</tbody></table>}
   <div className="cx-foot">{no&&<ReceiptQr no={no} kind="DEP"/>}<div><small>Scannez pour vérifier · Scan to verify</small><div className="sign">Cachet et signature</div></div></div>
   {state!=="Paid"&&<div className="stamp">{w(state)}</div>}
  </div>
  {numv(d.appliedMinor)>0&&<><Line a={w("Used on bills")} b={f.money(d.appliedMinor,cur)}/><DepositUses w={w} money={f.money} can={flow.can} depositId={id} done={()=>done(w("The deposit is off the bill and free again."))}/></>}
  {numv(d.refundedMinor)>0&&<Line a={w("Refunded")} b={f.money(d.refundedMinor,cur)}/>}
  {refund&&<Line a={w(state)} b={f.money(refund.amountMinor,cur)}/>}
  <Line a={w("Left of the deposit")} b={f.money(left,cur)} t/>
  <Actions items={[state==="Refund approved"&&!!refund&&payDepositRefundAct({...common,refund,slip:str(tenders.active.find(x=>str(x.code)===str(d.tenderCode))?.kind)==="CASH"&&no?receiptNo(no,true):undefined}),left>0&&depositToBillAct({...common,deposits:[d],bills:dueBills(folio)}),!refund&&left>0&&askDepositRefundAct({...common,deposit:d}),...(d.verified===false&&d.receivedByMe!==true&&left>0&&flow.can("m19:payment_verify")?checkPaymentActs({checkId:id,deposit:true,externalRef:d.externalRef},w,true):[])]} open={open} setOpen={setOpen} onDone={done}/>
  {d.verified===false&&<Note tone="warn">{w("Not yet checked")}</Note>}
  <Row><Btn label={w("Print deposit receipt")} icon={<Printer aria-hidden="true"/>} onClick={()=>{setErr("");void pr.print("print/deposits/"+id,w("Deposit receipt")).then(e=>{if(e)setErr(refusal(w,e));});}}/></Row>
  {err&&<div role="alert" className="cx-note urg">{err}</div>}
  {pr.node}
 </>;
}

/** A payment the operator has not confirmed: what was sent, and the one step there is, asking the operator again. It never charges the patient a second time. */
function WaitingPanel({p,name,done}:{p:R;name:string;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const tenders=useTenders();const [busy,setBusy]=useState(false);const [err,setErr]=useState("");
 const may=flow.can("m19:cashier");
 const ask=async()=>{setErr("");setBusy(true);const r=await call<R>("POST","payments/"+str(p.paymentId)+"/lookup");setBusy(false);
  if(!r.ok){setErr(refusal(w,r.code));return;}
  const s=str(r.data.status);
  if(s==="CONFIRMED")done(w("Payment confirmed. The receipt can be printed."));
  else if(s==="FAILED")done(w("The operator says it was not paid. Take the payment again."));
  else setErr(w("The operator has no answer yet. Ask again in a few minutes."));};
 return <>
  <Who n={name||w("Patient")} sub={tenders.name(p.tenderCode)+" · "+f.day(p.createdAt)+" "+f.time(p.createdAt)}/>
  <Line a={w("Amount")} b={f.money(p.amountMinor,p.currency)} t/>
  {str(p.externalRef)&&<Line a={w("Transaction number")} b={str(p.externalRef)}/>}
  <Note tone="warn">{w("The operator has not confirmed this payment. Do not take it a second time: ask the operator again.")}</Note>
  <Row><Btn kind="p" label={busy?w("Working…"):w("Ask the operator again")} icon={<Search aria-hidden="true"/>} disabled={busy||!may} reason={busy?undefined:w("Your job does not take payments.")} onClick={()=>void ask()}/></Row>
  {err&&<div role="alert" className="cx-note urg">{err}</div>}
 </>;
}

/** One receipt with the bill it paid and its journal entry in the ledger. */
function ReceiptPanel({p,name,back,printNow,state,open,setOpen,done}:{p:R;name:string;/** True once, for the payment just taken at the desk. */printNow:()=>boolean;back:ReturnType<typeof givenBack>;state:string;open:string|null;setOpen:(x:string|null)=>void;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits,currencyName}=useBilling();const flow=useBillingFlow();const tenders=useTenders();
 const refund=back.open??back.last;
 const rec=useGet<R>("payments/"+str(p.paymentId)+"/receipt");const r=rec.data??{};const dir=useStaffDirectory();const staffName=useStaffName();
 // The items are those of the bill this receipt paid; the entry is the payment's own journal in the ledger.
 const inv=useGet<R>(p.invoiceId?"invoices/"+str(p.invoiceId):null);const lines=listOf(inv.data?.lines);
 const jr=useGet<unknown>("ledger/journals",{kind:"PAYMENT",sourceId:str(p.paymentId)});const entry=journalItems(jr.data).flatMap(j=>journalLines(j.lines));
 const coa=listOf(useGet<R[]>("config/ledger-accounts").data);const acct=(code:string)=>[code,str(coa.find(a=>str(a.code)===code)?.name)].filter(Boolean).join(" ");
 const pr=usePrint();const [err,setErr]=useState("");
 const cur=str(p.currency);const dec=decimalsFor(digits,cur);
 const print=async(path:string,title:string)=>{setErr("");const e=await pr.print(path,title);if(e)setErr(refusal(w,e));};
 // The first print is the original; only the next ones carry DUPLICATE.
 const copies=useGet<R[]>("print/documents",{sourceId:str(p.paymentId)});const again=listOf(copies.data).some(x=>str(x.docCode)==="P11");
 const printReceipt=async()=>{await print("payments/"+str(p.paymentId)+"/receipt/print",w("Payment receipt"));copies.reload();};
 useEffect(()=>{if(printNow())void printReceipt();},[]); // eslint-disable-line react-hooks/exhaustive-deps
 const ask:Act={id:"refund",label:w("Ask for a refund"),icon:<Undo2 aria-hidden="true"/>,disabled:flow.can("m19:refund_request")?undefined:w("Your job does not ask for refunds."),
  form:{title:w("Ask for a refund"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,info:w("For a cancelled service, a wrong amount or a returned medicine, the bill goes down by the same amount when the money is given back."),
   fields:[{k:"amt",label:w("Amount to give back"),type:"money",def:dec===null?undefined:minorToMajorInput(back.left,dec)},{k:"why",label:w("Why"),type:"select",options:["Service cancelled","Charged too much","Medicine returned","Other"].map(x=>({v:x,l:w(x)}))}],
   run:async v=>{const m=toMinor(v.amt,dec);if(!m.ok||m.minor<=0||m.minor>back.left)return w("No more than")+" "+f.money(back.left,cur);
    const res=await call("POST","payments/"+str(p.paymentId)+"/refunds",{body:{amountMinor:m.minor,reason:w(v.why),correctBill:v.why!=="Other"}});if(!res.ok)return refusal(w,res.code);done(w("Saved"));return "";}}};
 // Money goes back the way it came (the service books it so): the way is shown, not asked. Cash is named by its receipt, ready to confirm; another way needs its own number.
 const paidCash=str(tenders.active.find(x=>str(x.code)===str(p.tenderCode))?.kind)==="CASH";
 const settle:Act={id:"settle",label:w("Pay back"),icon:<Banknote aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:cashier")?undefined:w("Your job does not pay money out."),
  form:{title:w("Pay back an approved refund"),ok:w("Record refund paid"),info:w("Give the money, then record how it left the hospital."),
   fields:[{k:"how",label:w("Given back by"),type:"select",options:tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)})),def:str(p.tenderCode)||undefined,optional:true,disabled:w("Money is given back the way it was paid.")},
    {k:"ref",label:w("Reference or signed slip number"),type:"text",def:paidCash&&p.receiptNumber!=null?receiptNo(p.receiptNumber):undefined}],
   run:async v=>{if(!refund)return w("The billing service is not answering");const res=await call("POST","refunds/"+str(refund.refundId)+"/settle",{body:{settlementRef:v.ref.trim()}});if(!res.ok)return moneyRefusal(w,res);done(w("Saved"));return "";}}};
 const words=dec===null?"":frenchWords(Math.round(numv(r.amountMinor??p.amountMinor)/Math.pow(10,dec)));
 const no=str(r.receiptNumber??p.receiptNumber);
 // The amount in words names the franc in full, as drawn; any other currency keeps the hospital's own name for it.
 const inWords=cur==="XAF"||cur==="XOF"?"francs CFA":currencyName(cur)||cur;
 const taxed=lines.some(l=>numv(l.taxMinor)>0);
 return <>
  <div className="rsheet cx-receipt">
   <Brand title="REÇU DE CAISSE · RECEIPT" no={receiptNo(no)} at={f.day(r.issuedAt??p.createdAt)+" "+f.time(r.issuedAt??p.createdAt)}/>
   <div className="cx-meta"><span>{isCounterSale(p)?"Client · Customer":"Patient"}</span><b>{name||"—"}</b><span>Mode de paiement</span><b>{tenders.name(r.tenderCode??p.tenderCode)}{str(p.externalRef)?" · "+str(p.externalRef):""}</b><span>Caissier · Cashier</span><b>{staffName(r.issuedBy)||dir.find(str(r.issuedBy))?.displayName?.trim()||"—"}</b></div>
   {lines.length>0&&<Items rows={lines.map(l=>({key:str(l.lineNo),n:str(l.description),q:numv(l.quantity),p:f.bare(l.unitPriceMinor,cur),amt:f.bare(numv(l.netMinor)+numv(l.taxMinor),cur)}))}/>}
   <div className="cx-total"><span>TOTAL PAYÉ · PAID ({cur})</span><b>{f.bare(r.amountMinor??p.amountMinor,cur)}</b></div>
   {words&&<p className="cx-words">Arrêté à la somme de <b>{words} {inWords}</b>. {numv(r.changeMinor)>0?"Monnaie rendue : "+f.money(r.changeMinor,cur)+". ":""}{numv(r.balanceAfterMinor)>0?"Paiement partiel. ":""}{lines.length>0&&!taxed?"TVA : exonérée (soins médicaux).":""}</p>}
   {r.balanceAfterMinor!==undefined&&<p className="cx-words">Solde restant · Balance after payment: <b>{f.money(r.balanceAfterMinor,cur)}</b></p>}
   {entry.length>0&&<table className="cx-items acc"><thead><tr><th>Écriture SYSCOHADA</th><th className="n">Débit</th><th className="n">Crédit</th></tr></thead>
    <tbody>{entry.map((l,k)=><tr key={k}><td>{acct(l.accountCode)}</td><td className="n">{l.debitMinor?f.bare(l.debitMinor,cur):""}</td><td className="n">{l.creditMinor?f.bare(l.creditMinor,cur):""}</td></tr>)}
     <tr className="g"><th>Total</th><th className="n">{f.bare(entry.reduce((s,l)=>s+l.debitMinor,0),cur)}</th><th className="n">{f.bare(entry.reduce((s,l)=>s+l.creditMinor,0),cur)}</th></tr></tbody></table>}
   <div className="cx-foot">{no&&<ReceiptQr no={no}/>}<div><small>Scannez pour vérifier · Scan to verify</small><div className="sign">Cachet et signature</div></div></div>
   <p className="c"><small>Conservez ce reçu · Keep this receipt. Merci.</small></p>
   {state!=="Paid"&&<div className="stamp">{w(state)}</div>}
  </div>
  {back.back>0&&<Line a={w("Refunded")} b={f.money(back.back,cur)}/>}
  <Actions items={[(state==="Paid"||state==="Partly refunded")&&back.left>0&&ask,state==="Refund approved"&&settle,...(state==="Paid"&&p.verified===false&&flow.can("m19:payment_verify")?checkPaymentActs({checkId:p.paymentId,externalRef:p.externalRef},w,true):[])]} open={open} setOpen={setOpen} onDone={done}/>
  <Row>
   <Btn label={again?w("Print copy (marked DUPLICATE)"):w("Print receipt")} icon={<Printer aria-hidden="true"/>} onClick={()=>void printReceipt()}/>
   {(state==="Refunded"||state==="Partly refunded")&&back.last&&<><Btn label={w("Print credit note")} icon={<FileMinus aria-hidden="true"/>} onClick={()=>void print("print/credit-notes/"+str(back.last?.refundId),w("Credit note and refund"))}/>
    <Btn label={w("Print cash pay-out slip")} icon={<FileText aria-hidden="true"/>} onClick={()=>void print("print/cash-authorizations/"+str(back.last?.refundId),w("Cash payment authorization"))}/></>}
   {/* The slip is signed when the money is handed over, so it prints as soon as the refund is approved (the service makes it for an approved cash refund). */}
   {state==="Refund approved"&&refund&&paidCash&&<Btn label={w("Print cash pay-out slip")} icon={<FileText aria-hidden="true"/>} onClick={()=>void print("print/cash-authorizations/"+str(refund.refundId),w("Cash payment authorization"))}/>}
   {numv(r.balanceAfterMinor)>0&&<Btn label={w("Print part-payment slip")} icon={<FileText aria-hidden="true"/>} onClick={()=>void print("print/advance-acknowledgments/"+str(p.paymentId),w("Advance acknowledgment"))}/>}
   <RecordLink href={recordPath("payment",str(p.paymentId))} label={w("Open record")}/>
  </Row>
  {err&&<div role="alert" className="cx-note urg">{err}</div>}
  {pr.node}
 </>;
}
