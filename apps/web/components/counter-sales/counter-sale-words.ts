/**
 * Counter sale: every word of the page in English and French, and the sentence of each answer the pharmacy service can give. No React here, so the words
 * can be checked on their own. An answer this page does not know is said by the shared sentences (lib/clinical/server-message).
 */
import {pick,type Bi,type Lang} from "../../lib/pharmacy/counter-sale.ts";
import {isKnownServerCode,serverMessage} from "../../lib/clinical/server-message.ts";

export const WORDS={
 en:{title:"Counter sale",sub:"Medicines sold without a prescription. The bill goes to the cashier; hand over once it is paid",
  add:"New counter sale",refresh:"Refresh",search:"Search customer, phone, medicine or bill",day:"Day",today:"Today",allDays:"All days",all:"All",states:"Sales by state",
  reading:"Reading the counter sales…",unread:"The counter sales could not be read. This does not mean there are none.",none:"No counter sale yet",noneDay:"No counter sale on this day",noMatch:"No counter sale matches",
  off:"Counter sale is switched off at this hospital. It is switched on in the control panel, under Pharmacy.",refused:"Your job does not sell at the counter. The hospital picks the jobs in the control panel, under Pharmacy.",
  cols:["Customer","Medicines","Amount","Bill","State",""],walkIn:"Counter sale",
  handOver:"Hand over",cancel:"Cancel sale",slip:"Print slip",handed:"Handed over.",saved:"Saved. The bill is with the cashier.",cancelled:"Cancelled. The cashier no longer takes money for it.",
  until:(t:string)=>"Pay before "+t,of:(a:number,b:number)=>a+" of "+b,previous:"Previous",next:"Next",page:(a:number,b:number)=>"Page "+a+" of "+b,
  medicine:"Medicine",find:"Type the name or code of the medicine",medicines:"Medicines",looking:"Searching…",notFound:"No medicine that may be sold without a prescription matches. The pharmacist marks such medicines in Drug Information.",findFailed:"The medicines could not be searched. Type again to retry.",
  formCols:["Medicine","Available","Quantity",""],remove:"Remove",quantity:"Quantity",customer:"Customer",name:"Customer’s name",phone:"Customer’s phone",
  save:"Save and send to the cashier",keep:"Close",chooseFirst:"Choose at least one medicine.",
  quantityWrong:(m:string)=>"Type the quantity of "+m+": a whole number above zero.",nameFirst:"Type the customer’s name. The hospital asks for it.",tooMany:(m:string,n:string)=>"Only "+n+" of "+m+" is free in the stock.",overMost:(m:string,n:string)=>"At most "+n+" of "+m+" is sold at once without a prescription.",billWaiting:"The cashier’s service has not answered yet. The bill is made as soon as it answers.",partPaid:"Part paid",savedNoBill:"Saved, but the cashier’s service did not answer: there is no bill yet. Press Refresh in a moment; the same sale then gets its bill, never a second one.",
  cancelTitle:"Cancel this counter sale",cancelNote:"The bill is cancelled with it and nothing leaves the stock.",reason:"Reason",reasonShort:"Write the reason, in at least 5 characters.",doCancel:"Cancel the sale",askCancel:"Ask for cancellation",cancelAsked:"Cancellation asked",cancelAskedNote:"The cancellation is asked for. Another person decides; the sale stays open until then.",
  return:"Return",returnTitle:"Return of a counter sale",returnNote:"The medicine goes to quarantine, not back on the shelf. The cashier gives the money back.",cameBack:(n:string)=>n+" came back",returnCols:["Medicine","Sold","Already back","Comes back"],returnWrong:"Type how many come back: whole numbers, at most what the customer still has, and at least one medicine.",doReturn:"Record the return",returned:"Return recorded. The medicine is in quarantine; the cashier gives the money back.",billingSilent:"The cashier’s service does not answer, so the payments below may be out of date.",retry:"Try again",stockGone:(m:string)=>"There is no longer enough stock of "+m+" to hand over. The customer goes to the cashier, who pays back; the sale then closes by itself.",
  slipTitle:"Counter sale slip",slipCols:["Medicine","Quantity"],customerShort:"Customer",phoneShort:"Phone",bill:"Bill",amount:"Amount",state:"State",date:"Date",slipNote:"Pay at the cashier, then come back to the pharmacy with the receipt.",desktop:"This page is made for a computer screen."},
 fr:{title:"Vente au comptoir",sub:"Médicaments vendus sans ordonnance. La facture va à la caisse ; remettez une fois payée",
  add:"Nouvelle vente au comptoir",refresh:"Actualiser",search:"Chercher client, téléphone, médicament ou facture",day:"Jour",today:"Aujourd’hui",allDays:"Tous les jours",all:"Toutes",states:"Ventes par état",
  reading:"Lecture des ventes au comptoir…",unread:"Les ventes au comptoir n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a pas.",none:"Aucune vente au comptoir pour l’instant",noneDay:"Aucune vente au comptoir ce jour-là",noMatch:"Aucune vente au comptoir ne correspond",
  off:"La vente au comptoir est désactivée dans cet hôpital. Elle s’active dans le panneau de contrôle, sous Pharmacie.",refused:"Votre poste ne vend pas au comptoir. L’hôpital choisit les postes dans le panneau de contrôle, sous Pharmacie.",
  cols:["Client","Médicaments","Montant","Facture","État",""],walkIn:"Vente au comptoir",
  handOver:"Remettre",cancel:"Annuler la vente",slip:"Imprimer le bon",handed:"Remis.",saved:"Enregistré. La facture est à la caisse.",cancelled:"Annulée. La caisse n’encaisse plus rien pour elle.",
  until:(t:string)=>"À payer avant "+t,of:(a:number,b:number)=>a+" sur "+b,previous:"Précédent",next:"Suivant",page:(a:number,b:number)=>"Page "+a+" sur "+b,
  medicine:"Médicament",find:"Saisissez le nom ou le code du médicament",medicines:"Médicaments",looking:"Recherche…",notFound:"Aucun médicament vendable sans ordonnance ne correspond. Le pharmacien les désigne dans Information sur les médicaments.",findFailed:"La recherche de médicaments a échoué. Saisissez de nouveau pour réessayer.",
  formCols:["Médicament","Disponible","Quantité",""],remove:"Retirer",quantity:"Quantité",customer:"Client",name:"Nom du client",phone:"Téléphone du client",
  save:"Enregistrer et envoyer à la caisse",keep:"Fermer",chooseFirst:"Choisissez au moins un médicament.",
  quantityWrong:(m:string)=>"Saisissez la quantité de "+m+" : un nombre entier supérieur à zéro.",nameFirst:"Saisissez le nom du client. L’hôpital le demande.",tooMany:(m:string,n:string)=>"Il n’y a que "+n+" de "+m+" de libre en stock.",overMost:(m:string,n:string)=>"On vend au plus "+n+" de "+m+" à la fois sans ordonnance.",billWaiting:"Le service de la caisse n’a pas encore répondu. La facture est établie dès qu’il répond.",partPaid:"Payé en partie",savedNoBill:"Enregistré, mais le service de la caisse n’a pas répondu : il n’y a pas encore de facture. Appuyez sur Actualiser dans un moment ; la même vente reçoit alors sa facture, jamais une deuxième.",
  cancelTitle:"Annuler cette vente au comptoir",cancelNote:"La facture est annulée avec elle et rien ne sort du stock.",reason:"Motif",reasonShort:"Écrivez le motif, en 5 caractères au moins.",doCancel:"Annuler la vente",askCancel:"Demander l’annulation",cancelAsked:"Annulation demandée",cancelAskedNote:"L’annulation est demandée. Une autre personne décide ; la vente reste ouverte jusque-là.",
  return:"Retour",returnTitle:"Retour d’une vente au comptoir",returnNote:"Le médicament va en quarantaine, pas en rayon. La caisse rembourse le client.",cameBack:(n:string)=>n+" déjà rendu(s)",returnCols:["Médicament","Vendu","Déjà rendu","Rendu maintenant"],returnWrong:"Saisissez combien revient : des nombres entiers, au plus ce que le client a encore, et au moins un médicament.",doReturn:"Enregistrer le retour",returned:"Retour enregistré. Le médicament est en quarantaine ; la caisse rembourse le client.",billingSilent:"Le service de la caisse ne répond pas : les paiements ci-dessous peuvent ne pas être à jour.",retry:"Réessayer",stockGone:(m:string)=>"Il n’y a plus assez de stock de "+m+" pour la remise. Le client va à la caisse, qui le rembourse ; la vente se ferme ensuite d’elle-même.",
  slipTitle:"Bon de vente au comptoir",slipCols:["Médicament","Quantité"],customerShort:"Client",phoneShort:"Téléphone",bill:"Facture",amount:"Montant",state:"État",date:"Date",slipNote:"Payez à la caisse, puis revenez à la pharmacie avec le reçu.",desktop:"Cette page est faite pour un écran d’ordinateur."},
};

/** The answers of the pharmacy and billing services to a counter sale. {m} is the medicine the answer names, {n} the number it gives. */
export const SALE_ERRORS:Record<string,Bi>={
 permission_denied:["Your job may not do this step of a counter sale. The hospital picks the jobs in the control panel, under Pharmacy.","Votre poste ne peut pas faire cette étape d’une vente au comptoir. L’hôpital choisit les postes dans le panneau de contrôle, sous Pharmacie."],
 counter_sales_off:["Counter sale is switched off in the control panel, at the pharmacy or at billing. Nothing was sold.","La vente au comptoir est désactivée dans le panneau de contrôle, à la pharmacie ou à la facturation. Rien n’a été vendu."],
 counter_sale_price_missing:["No price is set for {m}. The billing office sets it in the price list; then sell it again. Nothing was sold.","Aucun prix n’est fixé pour {m}. Le bureau de facturation le fixe dans la liste des prix ; vendez ensuite de nouveau. Rien n’a été vendu."],
 counter_sale_mixed_currency:["The prices of these medicines are in different currencies. Make one sale for each currency.","Les prix de ces médicaments sont dans des monnaies différentes. Faites une vente par monnaie."],
 counter_sale_stock_missing:["There is not enough free stock of {m}: {n} left.","Il n’y a pas assez de stock libre de {m} : il en reste {n}."],
 counter_sale_too_many:["At most {n} of {m} is sold at once without a prescription.","On vend au plus {n} de {m} à la fois sans ordonnance."],
 counter_sale_medicine_twice:["{m} is in the sale twice. Keep one line and change its quantity.","{m} figure deux fois dans la vente. Gardez une ligne et changez sa quantité."],
 counter_sale_unit_required:["The pharmacy keeps this medicine in more than one unit. Choose it again with the unit.","La pharmacie garde ce médicament dans plusieurs unités. Choisissez-le de nouveau avec l’unité."],
 counter_sale_name_required:["Type the customer’s name. The hospital asks for it.","Saisissez le nom du client. L’hôpital le demande."],
 counter_sale_not_marked:["{m} is not marked as sold without a prescription.","{m} n’est pas désigné comme vendu sans ordonnance."],
 counter_sale_controlled:["{m} is a controlled medicine. It is never sold without a prescription.","{m} est un médicament contrôlé. Il n’est jamais vendu sans ordonnance."],
 counter_sale_not_paid:["The bill is not paid yet. Hand the medicine over after the cashier took the payment.","La facture n’est pas encore payée. Remettez le médicament après l’encaissement."],
 counter_sale_paid:["Money was already taken for this bill. The cashier gives it back first; the sale then closes by itself.","De l’argent a déjà été encaissé pour cette facture. La caisse le rembourse d’abord ; la vente se ferme ensuite d’elle-même."],
 counter_sale_already_handed_over:["This sale was already handed over.","Cette vente a déjà été remise."],
 counter_sale_closed:["This sale is already cancelled or expired.","Cette vente est déjà annulée ou expirée."],
 counter_sale_expired:["This sale was not paid in time. Make a new one.","Cette vente n’a pas été payée à temps. Faites-en une nouvelle."],
 counter_sale_id_in_use:["This sale already has another bill. Refresh the list.","Cette vente a déjà une autre facture. Actualisez la liste."],
 counter_sale_cancel_needs_second_person:["At this hospital, cancelling a sale takes two people. Ask for the cancellation and give the reason; another person decides. The sale stays open until then.","Dans cet hôpital, l’annulation d’une vente demande deux personnes. Demandez l’annulation en donnant le motif ; une autre personne décide. La vente reste ouverte jusque-là."],
 "not_picked:counter_sale_cancel_by":["Your job may not cancel the bill of a counter sale. The hospital picks the jobs in the control panel, under Billing.","Votre poste ne peut pas annuler la facture d’une vente au comptoir. L’hôpital choisit les postes dans le panneau de contrôle, sous Facturation."],
 counter_sale_billing_unavailable:["The cashier’s service did not answer. Nothing was changed. Try again in a moment.","Le service de la caisse n’a pas répondu. Rien n’a changé. Réessayez dans un moment."],
 counter_sale_billing_not_allowed:["Billing does not let your account make the bill of a counter sale. An administrator gives the right.","La facturation ne permet pas à votre compte d’établir la facture d’une vente au comptoir. Un administrateur donne le droit."],
 counter_sale_returns_off:["This hospital does not take back what was sold at the counter. It is a setting in the control panel, under Pharmacy.","Cet hôpital ne reprend pas ce qui a été vendu au comptoir. C’est un réglage du panneau de contrôle, sous Pharmacie."],
 counter_sale_not_handed_over:["This sale was not handed over, so nothing can come back. Cancel it instead.","Cette vente n’a pas été remise : rien ne peut revenir. Annulez-la plutôt."],
 counter_sale_return_too_late:["The time to bring this sale back is over: {n} days from the hand-over.","Le délai de retour de cette vente est dépassé : {n} jours après la remise."],
 counter_sale_return_too_much:["More of {m} than the customer still has: {n} may come back.","Plus de {m} que ce que le client a encore : {n} peuvent revenir."],
 quantity_not_whole:["A counter sale is in whole numbers.","Une vente au comptoir se fait en nombres entiers."],
 medicine_not_on_list:["{m} is not on the hospital’s approved medicines list.","{m} n’est pas dans la liste approuvée des médicaments de l’hôpital."],
 medicines_list_unavailable:["The medicines list could not be read. Nothing was changed. Try again.","La liste des médicaments n’a pas pu être lue. Rien n’a changé. Réessayez."],
 counter_sale_mark_unchanged:["The medicine already stands that way.","Le médicament est déjà dans cet état."],
 reason_required:["Write the reason.","Écrivez le motif."],
 facility_zone_not_configured:["The hospital’s time zone is not set. An administrator sets it in the control panel.","Le fuseau horaire de l’hôpital n’est pas réglé. Un administrateur le règle dans le panneau de contrôle."],
};
/** The sentence for a code: this page's own words, or the shared ones. The medicine and the number a refusal is about are named when they are known. */
export function saleError(code:string,lang:Lang,medicine="",number=""):string{
 if(!Object.hasOwn(SALE_ERRORS,code))return serverMessage(code,lang);
 return pick(SALE_ERRORS[code],lang).replaceAll("{m}",medicine||(lang==="fr"?"ce médicament":"this medicine")).replaceAll("{n}",number||"0").replace(/^./,c=>c.toUpperCase());
}
export const knownSaleError=(code:string)=>Object.hasOwn(SALE_ERRORS,code)||isKnownServerCode(code);
