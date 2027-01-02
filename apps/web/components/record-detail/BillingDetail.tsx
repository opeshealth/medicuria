"use client";
/**
 * One invoice and one payment, read through /api/billing-and-cashier/proxy. Amounts are whole minor units from the billing service and are shown
 * with the decimal places of the hospital's own currency list; when those are not known the amount is shown in minor units with
 * the currency code, never rounded or guessed. Issuing, cancelling, refunds and printing stay on the existing billing screens.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {badgeTone,belowZero} from "../../lib/status-colours";
import {Dw1} from "../drawn/Dw1";
import {useCallback,useMemo} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "./drawn-kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {decimalsFor,decimalsFromCurrencyList} from "../../lib/billing-and-cashier/amount";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {isCounterSale,saleCustomer} from "../../lib/billing-and-cashier/counter-sale";
import {useCurrencyName} from "../../lib/billing-and-cashier/currency-name";
import {recordPath} from "./detail-routes.mjs";
import {Facts,RecordLink,RecordPage,RecordPatient,Related,readJson,rows,s,useDetailText,usePart,useRecord,useWhen,useWho,type Row} from "./RecordDetail";

/** Who bought at the counter, where the patient stands on any other bill. */
function Customer({row}:{row:Row}){
 const {lang}=useDetailText();
 return <Facts facts={[{label:lang==="fr"?"Client":"Customer",value:saleCustomer(row,lang)},...(s(row.customerPhone)?[{label:lang==="fr"?"Téléphone":"Phone",value:s(row.customerPhone)}]:[])]}/>;
}
const TEXT={
 en:{invoice:"Invoice",payment:"Payment",number:"Invoice no.",currency:"Currency",subtotal:"Subtotal",tax:"Tax",total:"Total",paid:"Paid by the patient",payerAllocated:"Allocated to payers",
  payerSettled:"Settled by payers",due:"Due from the patient",dispute:"Open dispute",draftedBy:"Drafted by",issuedBy:"Issued by",issued:"Issued",settled:"Settled",
  lines:"Invoice lines",line:"Line",description:"Description",quantity:"Quantity",unitPrice:"Unit price",discount:"Discount",net:"Net",noLines:"This invoice has no line.",
  allocations:"Payer allocations",payer:"Payer",noAllocations:"No payer allocation.",payments:"Payments",tender:"Payment method",amount:"Amount",receipt:"Receipt no.",noPayments:"No payment recorded.",
  openPayment:"Open payment",received:"Received",change:"Change given",balanceAfter:"Balance after",receiptIssued:"Receipt issued",receiptBy:"Receipt issued by",recorded:"Recorded",
  failure:"Failure reason",openInvoice:"Open invoice",receiptTitle:"Receipt"},
 fr:{invoice:"Facture",payment:"Paiement",number:"N° de facture",currency:"Devise",subtotal:"Sous-total",tax:"Taxe",total:"Total",paid:"Payé par le patient",payerAllocated:"Attribué aux payeurs",
  payerSettled:"Réglé par les payeurs",due:"Reste dû par le patient",dispute:"Contestation ouverte",draftedBy:"Préparée par",issuedBy:"Émise par",issued:"Émise",settled:"Soldée",
  lines:"Lignes de facture",line:"Ligne",description:"Libellé",quantity:"Quantité",unitPrice:"Prix unitaire",discount:"Remise",net:"Net",noLines:"Cette facture n’a aucune ligne.",
  allocations:"Attributions aux payeurs",payer:"Payeur",noAllocations:"Aucune attribution à un payeur.",payments:"Paiements",tender:"Mode de paiement",amount:"Montant",receipt:"N° de reçu",noPayments:"Aucun paiement enregistré.",
  openPayment:"Ouvrir le paiement",received:"Reçu",change:"Monnaie rendue",balanceAfter:"Solde après paiement",receiptIssued:"Reçu émis",receiptBy:"Reçu émis par",recorded:"Enregistré",
  failure:"Motif de l’échec",openInvoice:"Ouvrir la facture",receiptTitle:"Reçu"},
};
const billing=(route:string)=>"/api/billing-and-cashier/proxy/"+route;

/** Money in the currency's own decimal places from the hospital's currency list. */
function useMoney(currency:unknown){
 const {lang}=useDetailText();
 const list=usePart(true,useCallback(()=>readJson<Row[]>(billing("config/currencies")),[]));
 const name=useCurrencyName(lang)(s(currency));
 const digits=useMemo(()=>decimalsFor(list.kind==="ready"?decimalsFromCurrencyList(list.data):{},s(currency)),[list,currency]);
 return useCallback((minor:unknown)=>{
  if(minor==null||minor==="")return "";
  return digits===null?s(minor)+" "+name+(lang==="fr"?" (unités mineures)":" (minor units)"):formatMinor(minor as number|string,digits,name,lang);
 },[digits,name,lang]);
}

/** One invoice: lines, amounts, payments and history. Read only. */
export function InvoiceDetail({invoiceId}:{invoiceId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>(billing("invoices/"+id));
  return r.ok&&s(r.data.invoiceId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(invoiceId,load);
 const i=state.kind==="ready"?state.data:null;
 const money=useMoney(i?.currency);
 const lines=rows(i?.lines),allocations=rows(i?.allocations),payments=rows(i?.payments);
 return <RecordPage kind="invoice" wrap={Dw1} title={x.invoice} lead={i&&s(i.invoiceNumber)?x.number+" "+s(i.invoiceNumber):undefined} state={state} onRetry={()=>void reload()}>
  {i&&<>
   {/* A counter sale has a customer and no patient: its reference is the sale. */}
   {isCounterSale(i)?<Customer row={i}/>:<RecordPatient patientId={i.patientRef}/>}
   <Facts facts={[
    {label:d.status,value:<Badge tone={i.status==="SETTLED"?"good":i.status==="CANCELLED"?undefined:"info"}>{stateLabel(i.status,lang)}</Badge>},
    {label:x.number,value:s(i.invoiceNumber)},
    {label:x.currency,value:s(i.currency)},
    {label:x.subtotal,value:money(i.subtotalMinor)},
    {label:x.tax,value:money(i.taxMinor)},
    {label:x.total,value:money(i.totalMinor)},
    {label:x.paid,value:money(i.paidMinor)},
    {label:x.payerAllocated,value:money(i.payerAllocatedMinor)},
    {label:x.payerSettled,value:money(i.payerSettledMinor)},
    {label:x.due,value:money(i.patientDueMinor)},
    {label:x.dispute,value:i.disputeOpen?<Badge tone="warning">{d.yes}</Badge>:d.no},
    {label:x.draftedBy,value:i.draftedBy?who(i.draftedBy):""},
    {label:x.issuedBy,value:i.issuedBy?who(i.issuedBy):""},
    {label:x.issued,value:i.issuedAt?when(i.issuedAt):""},
    {label:x.settled,value:i.settledAt?when(i.settledAt):""},
   ]}/>
   <Panel title={x.lines}>
    {lines.length?<WorklistTable caption={x.lines} rows={lines} rowKey={l=>s(l.lineNo)} columns={[
     {key:"line",label:x.line,numeric:true,render:l=>s(l.lineNo)},
     {key:"desc",label:x.description,render:l=>s(l.description)||"—"},
     {key:"qty",label:x.quantity,numeric:true,render:l=>s(l.quantity)},
     {key:"unit",label:x.unitPrice,numeric:true,render:l=>money(l.unitPriceMinor)},
     {key:"discount",label:x.discount,numeric:true,render:l=>money(l.discountMinor)},
     {key:"tax",label:x.tax,numeric:true,render:l=>money(l.taxMinor)},
     {key:"net",label:x.net,numeric:true,render:l=>money(l.netMinor)}]}/>
     :<StateMessage kind="empty" message={x.noLines} lang={lang}/>}
   </Panel>
   <Panel title={x.allocations}>
    {allocations.length?<WorklistTable caption={x.allocations} rows={allocations} rowKey={a=>s(a.allocationId)} columns={[
     {key:"payer",label:x.payer,render:a=>s(a.payerRef)||"—"},
     {key:"amount",label:x.amount,numeric:true,render:a=>money(a.amountMinor)},
     {key:"status",label:d.status,render:a=>stateLabel(a.status,lang)}]}/>
     :<StateMessage kind="empty" message={x.noAllocations} lang={lang}/>}
   </Panel>
   <Panel title={x.payments}>
    {payments.length?<WorklistTable caption={x.payments} rows={payments} rowKey={p=>s(p.paymentId)} columns={[
     {key:"receipt",label:x.receipt,render:p=>s(p.receiptNumber)||"—"},
     {key:"tender",label:x.tender,render:p=>stateLabel(p.tenderCode,lang)},
     {key:"amount",label:x.amount,numeric:true,render:p=>money(p.amountMinor)},
     {key:"status",label:d.status,render:p=>stateLabel(p.status,lang)},
     {key:"open",label:d.openRecord,render:p=><RecordLink href={recordPath("payment",s(p.paymentId))} label={x.openPayment}/>}]}/>
     :<StateMessage kind="empty" message={x.noPayments} lang={lang}/>}
   </Panel>
   <Related links={[{href:screenPath("M19-S03"),label:screenLabel("M19-S03",lang)},{href:screenPath("M19-S05"),label:screenLabel("M19-S05",lang)}]}/>
  </>}
 </RecordPage>;
}

/** One payment with its invoice and receipt. The receipt is read only when the payment has a receipt number. */
export function PaymentDetail({paymentId}:{paymentId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>(billing("payments/"+id));
  return r.ok&&s(r.data.paymentId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(paymentId,load);
 const p=state.kind==="ready"?state.data:null;
 const invoiceId=s(p?.invoiceId).toLowerCase();
 const invoiceHref=recordPath("invoice",invoiceId);
 const invoice=usePart(!!invoiceHref,useCallback(()=>readJson<Row>(billing("invoices/"+invoiceId)),[invoiceId]));
 const receipt=usePart(!!p&&!!s(p.receiptNumber),useCallback(()=>readJson<Row>(billing("payments/"+paymentId+"/receipt")),[paymentId]));
 const inv=invoice.kind==="ready"?invoice.data:null;
 const money=useMoney(inv?.currency);
 const rc=receipt.kind==="ready"?receipt.data:null;
 return <RecordPage kind="payment" wrap={Dw1} title={x.payment} lead={p&&s(p.receiptNumber)?x.receipt+" "+s(p.receiptNumber):undefined} state={state} onRetry={()=>void reload()}>
  {p&&<>
   {inv&&(isCounterSale(inv)?<Customer row={inv}/>:<RecordPatient patientId={inv.patientRef}/>)}
   <Facts facts={[
    {label:d.status,value:<Badge tone={badgeTone(p.status)}>{stateLabel(p.status,lang)}</Badge>},
    {label:x.amount,value:inv?money(p.amountMinor):s(p.amountMinor)},
    {label:x.received,value:p.receivedMinor==null?"":inv?money(p.receivedMinor):s(p.receivedMinor)},
    {label:x.tender,value:stateLabel(p.tenderCode,lang)},
    {label:x.receipt,value:s(p.receiptNumber)},
    {label:x.number,value:s(inv?.invoiceNumber)},
    {label:x.recorded,value:when(p.createdAt)},
    {label:x.failure,value:p.failureCode?stateLabel(p.failureCode,lang):"",hidden:!p.failureCode},
   ]}/>
   {s(p.receiptNumber)&&(rc?<Facts title={x.receiptTitle} facts={[
     {label:x.receipt,value:s(rc.receiptNumber)},
     {label:x.amount,value:inv?money(rc.amountMinor):s(rc.amountMinor)},
     {label:x.change,value:rc.changeMinor==null?"":inv?money(rc.changeMinor):s(rc.changeMinor)},
     {label:x.balanceAfter,value:rc.balanceAfterMinor==null?"":<span className={belowZero(rc.balanceAfterMinor)}>{inv?money(rc.balanceAfterMinor):s(rc.balanceAfterMinor)}</span>},
     {label:x.receiptIssued,value:when(rc.issuedAt)},
     {label:x.receiptBy,value:rc.issuedBy?who(rc.issuedBy):""},
    ]}/>:<Panel title={x.receiptTitle}>
     {receipt.kind==="failed"?<StateMessage kind="unavailable" message={d.sectionFailed} lang={lang}/>:<StateMessage kind="loading" message={d.loading} lang={lang}/>}
    </Panel>)}
   <Related links={[...(invoiceHref?[{href:invoiceHref,label:x.openInvoice}]:[]),{href:screenPath("M19-S05"),label:screenLabel("M19-S05",lang)}]}/>
  </>}
 </RecordPage>;
}
