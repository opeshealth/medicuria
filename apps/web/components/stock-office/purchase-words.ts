/**
 * Pure parts of the purchase records (supplier, order, delivery, invoice): the words and the state of a payment, and the record addresses.
 * Unit tested in purchase-records.test.mjs. Nothing here decides a rule.
 */
type Row=Record<string,unknown>;
type Pair=[en:string,fr:string];
const text=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const figure=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&/^-?\d+(\.\d+)?$/.test(v.trim())?Number(v):null;

/** How a supplier was paid, as the service names it. */
export const PAY_WAYS:Record<string,Pair>={BANK_TRANSFER:["Bank transfer","Virement bancaire"],CHEQUE:["Cheque","Chèque"],CASH:["Cash","Espèces"],MOBILE_MONEY:["Mobile money","Mobile money"]};
export const payWay=(v:unknown,fr:boolean)=>PAY_WAYS[text(v)]?.[fr?1:0]??"—";
/** Refusals of a payment or a delivery date, with what to do. */
export const REFUSED:Record<string,Pair>={
 supplier_payment_needs_match:["This invoice is not matched with its order and its delivery yet. Match it first.","Cette facture n’est pas encore rapprochée de sa commande et de sa livraison. Rapprochez-la d’abord."],
 supplier_payment_same_person:["Another person must record this payment: you recorded the invoice, asked for the goods or received them.","Une autre personne doit enregistrer ce paiement : vous avez saisi la facture, demandé ou reçu les articles."],
 supplier_payment_goods_refused:["Goods of this order were refused. No more is paid than the accepted goods are worth, until the replacement is accepted.","Des marchandises de cette commande ont été refusées. On ne paie pas plus que la valeur des marchandises acceptées, jusqu’à l’acceptation du remplacement."],
 supplier_payment_exceeds_balance:["This is more than what is still to pay on this invoice.","C’est plus que le reste à payer sur cette facture."],
 supplier_payment_ref_taken:["A payment already has this reference.","Un paiement porte déjà cette référence."],
 supplier_invoice_not_found:["This invoice was not found.","Cette facture est introuvable."],
 capability_denied:["Your job does not include this step.","Votre poste ne comprend pas cette étape."],
 order_closed:["This order is closed.","Cette commande est close."],
 delivery_date_before_order:["The delivery cannot be before the day of the order.","La livraison ne peut pas précéder le jour de la commande."],
 delivery_date_change_reason_required:["Give the reason for the change.","Indiquez le motif du changement."],
};
export type PaidState={paid:number|null;left:number|null;key:"PAID"|"PART"|"UNPAID"|""};
/** What is paid on an invoice, from the two figures the service sends. A figure that was not sent claims nothing. */
export function paidState(r:Row):PaidState{
 const amount=figure(r.amountMinor),paid=figure(r.paidMinor);
 if(amount===null||paid===null)return {paid,left:null,key:""};
 const left=amount-paid;
 return {paid,left,key:left<=0?"PAID":paid>0?"PART":"UNPAID"};
}
const PAID:Record<string,Pair>={PAID:["Paid","Payée"],PART:["Part paid","Payée en partie"],UNPAID:["Not paid","Non payée"]};
export const paidWord=(s:PaidState,fr:boolean)=>PAID[s.key]?.[fr?1:0]??"—";
export const paidTone=(s:PaidState):"done"|"waiting"|"urgent"|"info"=>s.key==="PAID"?"done":s.key==="PART"?"waiting":s.key==="UNPAID"?"urgent":"info";

/** A credit note that was received lowers what the supplier is owed, not the figures of one invoice: said beside "Still to pay", so nobody pays too much. */
export const creditWords=(returns:Row[]|null|undefined,fr:boolean)=>(returns??[]).some(r=>text(r.creditState)==="RECEIVED")
 ?fr?"Un avoir a été reçu : il n’est pas déduit ici. Voyez le solde du fournisseur avant de payer.":"A credit note was received: it is not taken off here. See the balance of the supplier before you pay.":undefined;
const STOPPED:Record<string,Pair>={ORDER_CANCEL:["Cancelled","Annulé"],ORDER_REJECTION:["Refused","Refusé"]};
/** An order that was cancelled or refused, in words; empty for any other. Its record keeps the state "ordered": only the decision says it. */
export const stoppedWord=(o:Row|null|undefined,fr:boolean)=>STOPPED[text(o?.decision)]?.[fr?1:0]??"";
/** The steps of an order that no longer fit it (forms of drawing 7): it is approved or refused once, and cancelled only while no goods have come. */
export function orderOmit(o:Row|null|undefined):string[]{
 const decided=text(o?.decision),came=!!text(o?.firstReceivedAt)||/^(RECEIVED|MATCHED|CLOSED)$/.test(text(o?.status)||text(o?.state));
 return [...(decided?["pook","pono"]:[]),...(came||STOPPED[decided]?["pocancel"]:[])];
}
/** An order that still waits for goods: sent, not received in full, and not cancelled or refused. */
export const stillComing=(o:Row)=>text(o.status)==="ORDERED"&&!stoppedWord(o,false);
const same=(a:unknown,b:string)=>text(a).toLowerCase()===b.toLowerCase();
/** The rows of one supplier, out of a list of all of them. */
export const ofSupplier=(rows:Row[],id:string,key="supplierRef")=>rows.filter(r=>same(r[key],id));

/** One person's view of the supplier's papers: the registration, then every confirmed change over it, newest last. */
export function supplierFacts(forms:Row[]):{facts:Record<string,string>;recordedBy:string;signedBy:string}{
 const facts:Record<string,string>={};let recordedBy="",signedBy="";
 const mine=forms.filter(f=>text(f.kind)==="SUPPLIER_REGISTRATION"||(text(f.kind)==="SUPPLIER_EDIT"&&/^(SIGNED|RECORDED)$/.test(text(f.state))))
  .sort((a,b)=>text(a.recordedAt).localeCompare(text(b.recordedAt)));
 for(const f of mine){
  let said:Row={};try{said=typeof f.fields==="string"?JSON.parse(f.fields) as Row:(f.fields??{}) as Row;}catch{/* an unreadable form adds nothing */}
  for(const [k,v] of Object.entries(said)){const x=text(v).trim();if(x)facts[k]=x;}
  if(text(f.kind)==="SUPPLIER_REGISTRATION"){recordedBy=text(f.recordedBy);signedBy=text(f.signedBy);}
 }
 return {facts,recordedBy,signedBy};
}
/** What a change of the supplier's details that still waits for its confirmation would write, or null when none waits. */
export function supplierChangeWaiting(forms:Row[]):{to:Record<string,string>;by:string}|null{
 const f=forms.find(x=>text(x.kind)==="SUPPLIER_EDIT"&&text(x.state)==="PENDING");if(!f)return null;
 let said:Row={};try{said=typeof f.fields==="string"?JSON.parse(f.fields) as Row:(f.fields??{}) as Row;}catch{/* unreadable: the change is still said to wait */}
 return {to:Object.fromEntries(Object.entries(said).map(([k,v])=>[k,text(v).trim()]).filter(([,v])=>v)),by:text(f.recordedBy)};
}

const e=encodeURIComponent;
/** The page of every purchase record, in one place. */
export const recordHref={
 supplier:(id:unknown)=>"/workforce/procurement/suppliers/"+e(text(id)),
 statement:(id:unknown)=>"/workforce/procurement/suppliers/"+e(text(id))+"/statement",
 order:(id:unknown)=>"/workforce/procurement/purchase-orders/"+e(text(id)),
 /** The invoice stands on the page of its order: the order has one. */
 invoice:(id:unknown)=>"/workforce/procurement/purchase-orders/"+e(text(id))+"#invoice",
 quotation:(id:unknown)=>"/workforce/procurement/quotations/"+e(text(id)),
 receipt:(id:unknown,ref:unknown)=>"/workforce/stores/receiving-queue/"+e(text(id))+"/"+e(text(ref)),
 item:(id:unknown)=>"/workforce/stores/items/"+e(text(id)),
 batch:(lot:unknown)=>"/workforce/stores/batch-trace/"+e(text(lot)),
 complaint:(id:unknown)=>"/workforce/stores/quality-complaints/"+e(text(id)),
};
