/**
 * "Mark sent": the purchase order of an approved requisition goes to the supplier (ORDER step of the buying service, right m21:order).
 * Pure parts, unit tested: the order number and the plain reason of a refusal.
 */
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
