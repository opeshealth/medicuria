/** The codes the billing service writes on its stored copies (ways to pay, states, kinds of account), in words for a paper. */
const WORDS:Record<string,[en:string,fr:string]>={
 CASH:["Cash","Espèces"],CARD:["Card","Carte"],MOBILE_MONEY:["Mobile money","Mobile money"],MTN_MOBILE_MONEY:["MTN Mobile Money","MTN Mobile Money"],MTN_MOMO:["MTN Mobile Money","MTN Mobile Money"],ORANGE_MONEY:["Orange Money","Orange Money"],
 BANK_TRANSFER:["Bank transfer","Virement bancaire"],CHEQUE:["Cheque","Chèque"],OTHER:["Other","Autre"],
 DRAFT:["Draft","Brouillon"],CALCULATED:["Calculated","Calculé"],OPEN:["Open","Ouvert"],ACTIVE:["Active","Actif"],POSTED:["Posted","Enregistré"],INVOICED:["Invoiced","Facturé"],ISSUED:["Issued","Émise"],SETTLED:["Settled","Réglé"],PAID:["Paid","Payé"],
 PARTIALLY_PAID:["Partly paid","Payé en partie"],PARTIAL:["Partly paid","Payé en partie"],CONFIRMED:["Confirmed","Confirmé"],PENDING:["Waiting","En attente"],REQUESTED:["Requested","Demandé"],SUBMITTED:["Submitted","Envoyé"],APPROVED:["Approved","Approuvé"],
 REJECTED:["Rejected","Refusé"],CANCELLED:["Cancelled","Annulé"],VOIDED:["Cancelled","Annulé"],REVERSED:["Reversed","Contrepassé"],REFUNDED:["Refunded","Remboursé"],CLOSED:["Closed","Clôturé"],EXPIRED:["Expired","Expiré"],FAILED:["Failed","Échoué"],
 ASSET:["Asset","Actif"],LIABILITY:["Liability","Passif"],EQUITY:["Equity","Capitaux propres"],REVENUE:["Revenue","Produit"],INCOME:["Income","Produit"],EXPENSE:["Expense","Charge"]};
/** Anything that is not a code is given back as it is. A code of the hospital's own list that is not known here is written as plain words. */
export function codeInWords(value:string,lang:"en"|"fr"|"both"):string{
 if(!/^[A-Z][A-Z0-9_]*$/.test(value))return value;
 const known=WORDS[value];
 if(!known)return /_/.test(value)?value.charAt(0)+value.slice(1).toLowerCase().replace(/_+/g," "):value;
 const [en,fr]=known;
 return lang==="en"?en:lang==="fr"||en===fr?fr:fr+" · "+en;
}
