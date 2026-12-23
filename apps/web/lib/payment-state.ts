/**
 * How a department's list says whether an ordered service is paid. One set of words for the laboratory, imaging and the pharmacy. The state comes from
 * billing (payment-states of M19) through the service that owns the list; nothing is worked out here and no amount is shown.
 */
export type PaymentKind="paid"|"unpaid"|"price"|"later"|"unknown";
/** The part of the row that says it: billing's word, and whether this patient is treated before paying (admitted, emergency, urgent order). */
export type PaymentFacts={paymentState?:unknown;paysLater?:unknown};
const SETTLED=["PAID","INSURED","EXEMPT","NOTHING_DUE"];
/** Null when the row carries nothing about payment (a finished one, or a service of an earlier release). */
export function paymentKind(r:PaymentFacts):PaymentKind|null{
 const state=typeof r.paymentState==="string"?r.paymentState:"";
 if(!state)return null;
 if(SETTLED.includes(state))return "paid";
 if(r.paysLater===true)return "later";
 if(state==="UNKNOWN")return "unknown";
 return state==="NO_PRICE"||state==="NOT_CHARGED"?"price":"unpaid";
}
/** What is still to do, for "Paid · not dispensed" and the same line of the other departments. */
export const NOT_DONE={pharmacy:["not dispensed","non remis"],lab:["not done yet","pas encore fait"],imaging:["not done yet","pas encore fait"]} as const;
export type PaymentPlace=keyof typeof NOT_DONE;
const WORDS:Record<Exclude<PaymentKind,"paid">,[string,string]>={unpaid:["Not paid","Non payé"],price:["No price yet","Pas encore de prix"],later:["Pays later","Paie plus tard"],unknown:["To be paid","À payer"]};
/** The words of the tag. {@code done}: the service was given already, so only "Paid" is left to say. */
export function paymentWords(r:PaymentFacts,place:PaymentPlace,fr:boolean,done=false):string{
 const k=paymentKind(r),i=fr?1:0;
 if(!k)return "—";
 if(k!=="paid"){const part=r.paymentState==="PART_PAID"&&k==="unpaid";return part?(fr?"Payé en partie":"Part paid"):WORDS[k][i];}
 const first=r.paymentState==="INSURED"?(fr?"Assurance":"Insured"):r.paymentState==="EXEMPT"?(fr?"Pris en charge":"Covered"):(fr?"Payé":"Paid");
 return done?first:first+" · "+NOT_DONE[place][i];
}
/** The two filters every list has. */
export const paymentFilters=(place:PaymentPlace,fr:boolean):{key:"pay:paid"|"pay:unpaid";text:string}[]=>[
 {key:"pay:paid",text:(fr?"Payé · ":"Paid · ")+NOT_DONE[place][fr?1:0]},{key:"pay:unpaid",text:fr?"Non payé":"Not paid"}];
/** The filter a row belongs to; "not paid" holds everything the cashier must still settle or price. */
export function paymentFilterOf(r:PaymentFacts):"pay:paid"|"pay:unpaid"|null{
 const k=paymentKind(r);return k==="paid"?"pay:paid":k==="unpaid"||k==="price"?"pay:unpaid":null;
}
/** Procedure, blood and ambulance: the field offered after a refusal, for the person who goes on without payment. */
export const UNPAID_WHY:readonly [string,string]=["Go on unpaid: write the reason","Continuer sans paiement : écrivez le motif"];
/** What every service that waits for its payment says: where the patient goes now. */
export const PAYMENT_REFUSALS:Record<string,[string,string]>={
 payment_required:["Waiting for payment: send the patient to the cashier.","En attente du paiement : envoyez le patient à la caisse."],
 payment_price_missing:["Waiting for the bill, or no price yet: try again in a minute, or ask the cashier.","En attente de la facture, ou pas encore de prix : réessayez dans une minute, ou demandez à la caisse."]};
/** True for the words above, also behind a lead-in: a form shows them as a notice, because waiting for the cashier is not a fault. */
export const isPaymentWait=(text:string):boolean=>Object.values(PAYMENT_REFUSALS).some(pair=>pair.some(words=>text.includes(words)));
