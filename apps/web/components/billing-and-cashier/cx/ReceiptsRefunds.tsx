"use client";
/**
 * Receipts & refunds, as drawn (PAGES["Receipts & refunds"]): the receipts list (Receipt, Patient, Category, How, Amount, State) and,
 * for the chosen one, the receipt itself, then its steps: Ask for a refund (amount, why) -> a supervisor decides on Approvals (never the
 * person who asked: the service refuses it) -> Pay back (reference) -> Print credit note / cash pay-out slip. Receipts are never edited.
 */
import {useState} from "react";
import {Banknote,Checks,FileMinus,FileText,Printer,Receipt,Send,Undo2} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {useBilling,useBillingFlow} from "../ui";
import type {PrintedDoc} from "../PrintPreview";
import {Actions,Btn,Chart,Donut,Grid2,HBars,Head,List,Page,Row,useToast,Badge,Who} from "./Kit";
import type {Act,Col} from "./Kit";
import {isToday,listOf,numv,str,useFmt,useGet,useTenders} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {Preview} from "./Preview";
import {frenchWords} from "./words-fr-number";
import {useW} from "./words";

/** The drawn receipt state of a payment, from its refunds: Paid, Refund requested, Refund approved, Refunded. */
export function receiptState(p:R,refunds:R[]){
 const r=refunds.find(x=>str(x.paymentId)===str(p.paymentId)&&str(x.status)!=="REJECTED");
 if(str(p.status)==="REVERSED"||str(p.status)==="CANCELLED")return "Cancelled";
 if(!r)return "Paid";
 return str(r.status)==="REQUESTED"?"Refund requested":str(r.status)==="APPROVED"?"Refund approved":str(r.status)==="SETTLED"?"Refunded":"Paid";
}

export function ReceiptsRefunds(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const tenders=useTenders();const toast=useToast();
 const [tick,setTick]=useState(0);
 const pays=useGet<R[]>("payments",{status:"CONFIRMED"},[tick]);
 const refunds=useGet<R[]>("refunds",undefined,[tick]);
 const [sel,setSel]=useState<string|null>(flow.carry.paymentId??null);const [open,setOpen]=useState<string|null>(null);
 const rows=listOf(pays.data);const rf=listOf(refunds.data);
 const cols:Col<R>[]=[
  {t:w("Receipt"),f:p=><><b>{str(p.receiptNumber)||"—"}</b><small>{f.day(p.createdAt)} {f.time(p.createdAt)}</small></>,sort:p=>str(p.receiptNumber)},
  {t:w("Patient"),f:p=>str(p.patientName)?<Who n={str(p.patientName)}/>:"—",sort:p=>str(p.patientName)},
  {t:w("Category"),f:p=>"—"},
  {t:w("How"),f:p=><>{tenders.name(p.tenderCode)}{p.verified===false&&<small>{w("Not yet checked")}</small>}</>,sort:p=>str(p.tenderCode)},
  {t:w("Amount"),num:true,f:p=><b>{f.money(p.amountMinor,p.currency)}</b>,sort:p=>numv(p.amountMinor)},
  {t:w("State"),f:p=><Badge s={receiptState(p,rf)}/>}];
 return <Page>
  <Head icon={<Receipt/>} title={w("Receipts & refunds")} sub={w("Receipts are never edited or deleted. A mistake is cancelled or refunded by a second person.")}/>
  {pays.failure&&<div role="alert" className="cx-note urg">{w("The billing service is not answering")}</div>}
  <List label={w("Receipts & refunds")} rows={rows} cols={cols} rowKey={p=>str(p.paymentId)} search={p=>str(p.receiptNumber)+" "+str(p.externalRef)+" "+str(p.patientName)}
   chips={[{key:"Consultation",label:w("Consultation")},{key:"Laboratory",label:w("Laboratory")},{key:"Imaging",label:w("Imaging")},{key:"Pharmacy",label:w("Pharmacy")},{key:"Procedures",label:w("Procedures")},{key:"Ward",label:w("Ward")},{key:"Theatre",label:w("Theatre")},{key:"Maternity",label:w("Maternity")}]}
   chipOf={()=>[]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} empty={w("No receipts")}
   panel={p=><ReceiptPanel key={str(p.paymentId)} p={p} refund={rf.find(x=>str(x.paymentId)===str(p.paymentId)&&str(x.status)!=="REJECTED")} state={receiptState(p,rf)} open={open} setOpen={setOpen}
    done={m=>{setTick(x=>x+1);toast.show(m);}}/>}/>
  <ReceiptCharts rows={rows}/>
  {toast.node}
 </Page>;
}
/** INSIGHT["Receipts & refunds"]: today's receipts by way of paying; by category waits for the service category on a payment. */
function ReceiptCharts({rows}:{rows:R[]}){
 const w=useW();const f=useFmt();const tenders=useTenders();
 const today=rows.filter(p=>isToday(p.createdAt));const cur=str(today[0]?.currency);
 const ways=Object.entries(today.filter(p=>str(p.currency)===cur).reduce<Record<string,number>>((m,p)=>{const k=tenders.name(p.tenderCode);m[k]=(m[k]??0)+numv(p.amountMinor);return m;},{}));
 return <Grid2 insight><Chart title={w("By way of paying")} sub={w("Today")}><Donut rows={ways} label={w("Receipts by way of paying")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart>
  <Chart title={w("By category")} sub={w("What was paid for")}><HBars rows={[]} fmt={String} none={w("Not available yet: payments do not carry the service they paid for.")}/></Chart></Grid2>;
}

function ReceiptPanel({p,refund,state,open,setOpen,done}:{p:R;refund?:R;state:string;open:string|null;setOpen:(x:string|null)=>void;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const {digits,lang,currencyName}=useBilling();const flow=useBillingFlow();const tenders=useTenders();
 const rec=useGet<R>("payments/"+str(p.paymentId)+"/receipt");const r=rec.data??{};
 const [doc,setDoc]=useState<{d:PrintedDoc;title:string}|null>(null);const [err,setErr]=useState("");
 const cur=str(p.currency);const dec=decimalsFor(digits,cur);
 const print=async(path:string,title:string)=>{setErr("");const res=await call<PrintedDoc>("POST",path,{body:{locale:lang}});if(!res.ok){setErr(refusal(w,res.code));return;}setDoc({d:res.data,title});};
 const ask:Act={id:"refund",label:w("Ask for a refund"),icon:<Undo2 aria-hidden="true"/>,disabled:flow.can("m19:refund_request")?undefined:w("Your job does not ask for refunds."),
  form:{title:w("Ask for a refund"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
   fields:[{k:"amt",label:w("Amount to give back"),type:"money"},{k:"why",label:w("Why"),type:"select",options:["Service cancelled","Charged too much","Medicine returned","Other"].map(x=>({v:x,l:w(x)}))}],
   run:async v=>{const m=toMinor(v.amt,dec);if(!m.ok||m.minor<=0||m.minor>numv(p.amountMinor))return w("No more than the payment");
    const res=await call("POST","payments/"+str(p.paymentId)+"/refunds",{body:{amountMinor:m.minor,reason:w(v.why)}});if(!res.ok)return refusal(w,res.code);done(w("Saved"));return "";}}};
 const settle:Act={id:"settle",label:w("Pay back"),icon:<Banknote aria-hidden="true"/>,kind:"p",disabled:flow.can("m19:cashier")?undefined:w("Your job does not pay money out."),
  form:{title:w("Pay back an approved refund"),ok:w("Record refund paid"),info:w("Give the money, then record how it left the hospital."),
   fields:[{k:"how",label:w("Given back by"),type:"select",options:tenders.active.map(x=>({v:str(x.code),l:tenders.name(x.code)})),optional:true,disabled:w("Not recorded yet: the billing service keeps only the reference of a paid refund.")},
    {k:"ref",label:w("Reference or signed slip number"),type:"text"}],
   run:async v=>{if(!refund)return w("The billing service is not answering");const res=await call("POST","refunds/"+str(refund.refundId)+"/settle",{body:{settlementRef:v.ref.trim()}});if(!res.ok)return refusal(w,res.code);done(w("Saved"));return "";}}};
 const words=dec===null?"":frenchWords(Math.round(numv(r.amountMinor??p.amountMinor)/Math.pow(10,dec)));
 const fp=useFacilityProfile();const hospital=fp.values.hospitalName??"";
 return <>
  <div className="rsheet cx-receipt">
   <header className="cx-brand">{fp.values.sealBase64&&fp.values.sealMediaType?<img src={`data:${fp.values.sealMediaType};base64,${fp.values.sealBase64}`} width={56} height={56} alt=""/>:null}
    <div><b>{hospital.toUpperCase()}</b>{fp.values.address&&<span>{fp.values.address}</span>}{fp.values.phone&&<span>Tél. {fp.values.phone}</span>}</div></header>
   <div className="cx-doc"><b>REÇU DE CAISSE · RECEIPT</b><span>N° {str(r.receiptNumber??p.receiptNumber)}<br/>{f.day(r.issuedAt??p.createdAt)} {f.time(r.issuedAt??p.createdAt)}</span></div>
   <div className="cx-meta"><span>Patient</span><b>{str(p.patientName)||"—"}</b><span>Mode de paiement</span><b>{tenders.name(r.tenderCode??p.tenderCode)}{str(p.externalRef)?" · "+str(p.externalRef):""}</b><span>Facture · Invoice</span><b>{str(r.invoiceNumber)||"—"}</b></div>
   <div className="cx-total"><span>TOTAL PAYÉ · PAID ({cur})</span><b>{f.bare(r.amountMinor??p.amountMinor,cur)}</b></div>
   {words&&<p className="cx-words">Arrêté à la somme de <b>{words} {currencyName(cur)||cur}</b>. {numv(r.changeMinor)>0?"Monnaie rendue : "+f.money(r.changeMinor,cur)+". ":""}{numv(r.balanceAfterMinor)>0?"Paiement partiel. ":""}</p>}
   {r.balanceAfterMinor!==undefined&&<p className="cx-words">Solde restant · Balance after payment: <b>{f.money(r.balanceAfterMinor,cur)}</b></p>}
   <p className="c"><small>Conservez ce reçu · Keep this receipt. Merci.</small></p>
   {state!=="Paid"&&<div className="stamp">{w(state)}</div>}
  </div>
  <Actions items={[state==="Paid"&&ask,state==="Refund approved"&&settle]} open={open} setOpen={setOpen} onDone={done}/>
  <Row>
   <Btn label={w("Print copy (marked DUPLICATE)")} icon={<Printer aria-hidden="true"/>} onClick={()=>void print("payments/"+str(p.paymentId)+"/receipt/print",w("Payment receipt"))}/>
   {state==="Refunded"&&refund&&<><Btn label={w("Print credit note")} icon={<FileMinus aria-hidden="true"/>} onClick={()=>void print("print/credit-notes/"+str(refund.refundId),w("Credit note and refund"))}/>
    <Btn label={w("Print cash pay-out slip")} icon={<FileText aria-hidden="true"/>} onClick={()=>void print("print/cash-authorizations/"+str(refund.refundId),w("Cash payment authorization"))}/></>}
   {numv(r.balanceAfterMinor)>0&&<Btn label={w("Print part-payment slip")} icon={<FileText aria-hidden="true"/>} onClick={()=>void print("print/advance-acknowledgments/"+str(p.paymentId),w("Advance acknowledgment"))}/>}
   {p.verified===false&&flow.can("m19:shift_approve")&&<Btn label={w("Supervisor: payment checked")} icon={<Checks aria-hidden="true"/>} onClick={()=>void call("POST","payments/"+str(p.paymentId)+"/verification",{body:{evidenceRef:str(p.externalRef)}}).then(x=>x.ok?done(w("Saved")):setErr(refusal(w,x.code)))}/>}
  </Row>
  {err&&<div role="alert" className="cx-note urg">{err}</div>}
  <Preview doc={doc?.d??null} title={doc?.title??""} onClose={()=>setDoc(null)}/>
 </>;
}
