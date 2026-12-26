/**
 * An unpaid inpatient's discharge waits for the cashier (owner decision, 22 December 2026). One set of words for the ward, the doctor, the cashier,
 * the finance manager and the director, so nobody reads a different story. Pure functions: the services decide, these only say it.
 */
const pick=(pair,lang)=>pair[lang==="fr"?1:0];
/** What billing answers about a stay (M19 clearance/encounters, and dischargeState of worklists/patient-debt). */
const BILLING={
 PAID:["Paid","Payé"],
 NO_CHARGE:["Nothing owed","Rien à payer"],
 INSURED:["Covered by the insurer","Pris en charge par l’assurance"],
 CREDIT:["Credit approved","Crédit accordé"],
 EXEMPT:["Exempted from payment","Exonéré"],
 RELEASED:["Released by management, still owed","Sortie accordée par la direction, somme toujours due"],
 UNPAID:["Not paid","Non payé"],
 PARTIAL:["Partly paid","Payé en partie"],
 DISPUTED:["Bill in dispute","Facture contestée"],
 CHARGES_TO_BE_PRICED:["Price missing","Prix manquant"],
 UNVERIFIED_ELECTRONIC:["Payment still to be checked","Paiement encore à vérifier"],
};
export function billingStateWords(state,lang){
 return typeof state==="string"&&Object.hasOwn(BILLING,state)?pick(BILLING[state],lang):pick(["Not settled","Non réglé"],lang);
}
/** Nothing is left to pay, but a service has no price: the cashier cannot end this wait, so the words say who can. */
const NO_PRICE=["A service has no price yet: the finance manager sets it, or hospital management releases the patient","Un service n’a pas encore de prix : le responsable financier le fixe, ou la direction accorde la sortie"];
export const isDischargeWait=code=>code==="waiting_for_cashier"||code==="billing_not_answering";

/** The wait beside a stay of the ward's list; null when there is nothing to say (cleared, no bed to free, a death, the rule switched off). */
export function stayPaymentWords(payment,lang){
 if(!payment||typeof payment!=="object")return null;
 if(payment.state==="WAITING_FOR_CASHIER"&&payment.billingState==="CHARGES_TO_BE_PRICED")return pick(NO_PRICE,lang);
 if(payment.state==="WAITING_FOR_CASHIER")return pick(["Waiting for the cashier","En attente de la caisse"],lang)+" · "+billingStateWords(payment.billingState,lang);
 // Never "unpaid": nobody knows.
 if(payment.state==="BILLING_NOT_ANSWERING")return pick(["Billing is not answering","La facturation ne répond pas"],lang);
 return null;
}
/** The state of a row of the "Discharge clearance" card; null when the service did not send it. */
export function dischargeStatus(row,lang){
 if(typeof row?.dischargeCleared!=="boolean")return null;
 const signed=typeof row.dischargeSignedAt==="string"&&row.dischargeSignedAt!=="",done=row.dischargeCleared;
 if(done)return {done,signed,text:row.dischargeState==="UNVERIFIED_ELECTRONIC"?pick(BILLING.PAID,lang):billingStateWords(row.dischargeState,lang)};
 if(row.dischargeState==="CHARGES_TO_BE_PRICED")return {done,signed,text:(signed?pick(["Discharge signed","Sortie signée"],lang)+" · ":"")+pick(NO_PRICE,lang)};
 return {done,signed,text:(signed?pick(["Discharge signed, waiting for the cashier","Sortie signée, en attente de la caisse"],lang)+" · ":"")+billingStateWords(row.dischargeState,lang)};
}
/** The recorded ground to free the bed without the cashier; null while the reason is too short (3 to 500 characters). */
export function withoutPayment(basis,reason){
 const why=String(reason??"").replace(/\s+/g," ").trim().slice(0,500);
 return why.length<3?null:{basis,reason:why};
}
