/**
 * "Mark sent": the purchase order of an approved requisition goes to the supplier (ORDER step of the buying service, right m21:order).
 * Pure parts, unit tested: the order number and the plain reason of a refusal.
 */
import {amountText} from "../../lib/currency-names.ts";
/** The order number: the hospital's day and the first eight characters of the requisition, so the same requisition never gets two on one day. */
export const orderNumber=(itemId:string,today:string)=>`PO-${today.replace(/\D/g,"").slice(0,8)}-${itemId.slice(0,8).toUpperCase()}`;
/** Shown with an order whose department has no budget (setting order_needs_budget off): it went out and counts against nothing. */
export const NO_BUDGET:[string,string]=["No budget was set for this department: the order is not counted against one.","Aucun budget n’était fixé pour ce service : la commande n’est décomptée d’aucun."];
/** Refusals of the step, with what to do: the service keeps every rule. */
export const SENT_REFUSAL:Record<string,[string,string]>={
 supplier_not_chosen:["No supplier is chosen yet. Choose a quotation first.","Aucun fournisseur n’est encore choisi. Choisissez d’abord un devis."],
 supplier_not_qualified:["This supplier is not approved. It must be approved first.","Ce fournisseur n’est pas agréé. Il doit d’abord l’être."],
 quotation_mismatch:["The chosen quotation has another total than the approved request, or it is out of date. Choose the quotation with the approved total, or make a new request at the quoted price.","Le devis choisi a un autre total que la demande approuvée, ou il n’est plus valable. Choisissez le devis au total approuvé, ou faites une nouvelle demande au prix du devis."],
 insufficient_quotations:["The hospital asks for more quotations before an order is sent. Add the missing ones.","L’hôpital demande plus de devis avant l’envoi d’une commande. Ajoutez ceux qui manquent."],
 requisition_total_mismatch:["The lines do not add up to the amount of the request.","Le total des lignes ne correspond pas au montant de la demande."],
 budget_not_provisioned:["This cost centre has no budget yet.","Ce centre de coût n’a pas encore de budget."],
 budget_exceeded:["The budget left is not enough for this order.","Le budget restant ne suffit pas pour cette commande."],
 governed_code_required:["The buying codes (for example the payment terms) are not filled in. Use the existing buying screen.","Les codes d’achat (par exemple les conditions de paiement) manquent. Utilisez l’écran achats existant."],
 capability_denied:["Your job does not send orders.","Votre poste n’envoie pas les commandes."],
 permission_denied:["Your job does not send orders.","Votre poste n’envoie pas les commandes."],
};
/** One quotation, and the purchase request it answers, as the buying service sends them. */
export type QuoteLike={supplier_ref?:string;amount_minor?:number|string;currency?:string;expired?:boolean};
export type AskedFor={status?:string;fields?:{amountMinor?:unknown;currency?:unknown;supplierRef?:unknown}}|null;
const whole=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&/^\d+$/.test(v.trim())?Number(v):null;
/** The amount of the request, or null when it cannot be read. */
export const askedAmount=(r:AskedFor):number|null=>whole(r?.fields?.amountMinor);
/**
 * Whether the order can follow this quotation, by the rule the service applies at "Mark sent" (ProcurementGuards.requireQuotationIfCollected):
 * same amount and currency as the request, still valid, and of the supplier the request names, if it names one. "" = it can; null = not known
 * here (the request could not be read, or its order has gone out), so the service alone decides.
 */
export function whyNotOrdered(q:QuoteLike,r:AskedFor):""|"amount"|"expired"|"supplier"|null{
 const asked=askedAmount(r),quoted=whole(q.amount_minor),coin=String(r?.fields?.currency??"").trim();
 if(asked===null||quoted===null||!coin||!["DRAFT","SUBMITTED","APPROVED"].includes(String(r?.status)))return null;
 if(q.expired===true)return "expired";
 const named=r?.fields?.supplierRef;
 if(named&&String(named).toLowerCase()!==String(q.supplier_ref??"").toLowerCase())return "supplier";
 return quoted===asked&&String(q.currency??"").trim()===coin?"":"amount";
}
/** The same in words, beside the quotation. Empty when nothing is known. */
export function quoteWords(q:QuoteLike,r:AskedFor,fr:boolean):string{
 const why=whyNotOrdered(q,r);if(why===null)return "";
 if(why==="")return fr?"Peut être commandé":"Can be ordered";
 if(why==="expired")return fr?"Ne peut pas être commandé : devis expiré":"Cannot be ordered: out of date";
 if(why==="supplier")return fr?"Ne peut pas être commandé : la demande nomme un autre fournisseur":"Cannot be ordered: the request names another supplier";
 const coin=String(r?.fields?.currency??"").trim(),approved=r?.status==="APPROVED",gap=whole(q.amount_minor)!-askedAmount(r)!;
 if(String(q.currency??"").trim()!==coin)return fr?"Ne peut pas être commandé : autre devise que la demande":"Cannot be ordered: another currency than the request";
 const by=amountText(Math.abs(gap),coin,fr?"fr":"en");
 return fr?`Ne peut pas être commandé : ${by} de ${gap>0?"plus":"moins"} que le montant ${approved?"approuvé":"demandé"}`
  :`Cannot be ordered: ${by} ${gap>0?"above":"below"} the ${approved?"approved":"requested"} amount`;
}
