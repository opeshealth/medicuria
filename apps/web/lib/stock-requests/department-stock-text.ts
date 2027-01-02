/**
 * Words of the "Department stock" page in English and French, and the two small rules of its form that the server also checks.
 * Plain TypeScript without React, so the node tests read it.
 */
export type ByHand="USED"|"RETURNED"|"EXPIRED"|"ADJUSTED";
type Kind="RECEIVED"|"CORRECTED"|ByHand;
type Words={title:string;sub:(unit:string)=>string;ask:string;askMedicine:string;heldTitle:string;bookTitle:string;bookOf:(name:string)=>string;wholeBook:string;
 nothingHeld:string;nothingLow:string;emptyBook:string;show:string;low:string;none:string;enough:string;article:string;holding:string;par:string;state:string;actions:string;
 supply:string;medicine:string;record:string;itsBook:string;amount:(n:number,unit:string|null)=>string;recordTitle:(name:string)=>string;holds:(n:number,unit:string|null)=>string;
 what:string;howMany:string;counted:string;note:string;noteRequired:string;countFirst:string;save:string;cancel:string;saved:(name:string,after:number,unit:string|null)=>string;storesTold:string;storesNotTold:string;
 whenCol:string;change:string;after:string;by:string;earlier:string;byHand:Record<ByHand,string>;kinds:Record<Kind,string>;
 toCount:string;toCountNote:(n:number)=>string;reorder:string;levels:string;levelsTitle:(name:string)=>string;reorderHelp:string;perUnit:(unit:string|null)=>string;doseUnit:string;
 perUnitHelp:string;bothOrNone:string;saveLevels:string;levelsSaved:(name:string)=>string;dose:(patient:string|null,ward:string|null)=>string;
 doseCorrected:(patient:string|null)=>string;missing:(n:number,unit:string|null)=>string};
const amount=(n:number,unit:string|null)=>unit?`${n} ${unit}`:String(n);
export const DEPARTMENT_STOCK_TEXT:Record<"en"|"fr",Words>={
 en:{title:"Department stock",sub:unit=>`${unit} · what the department holds, and its stock book`,ask:"Request for the department",askMedicine:"Request medicines",
  heldTitle:"What the department holds",bookTitle:"Stock book",bookOf:name=>`Stock book of ${name}`,wholeBook:"Whole stock book",
  nothingHeld:"The department holds nothing yet. What it asks the stores for appears here once the delivery is confirmed as received.",
  nothingLow:"Nothing is low.",emptyBook:"No line in the stock book yet.",show:"Show",low:"Low",none:"None left",enough:"In stock",
  article:"Article",holding:"Held",par:"Par level",state:"State",actions:"Actions",supply:"Supply",medicine:"Medicine",record:"Record",itsBook:"History",amount,
  recordTitle:name=>`Record for ${name}`,holds:(n,unit)=>`The stock book holds ${amount(n,unit)}.`,what:"What happened",howMany:"How many",counted:"Quantity counted",
  note:"Note",noteRequired:"Note (needed: say why, 5 characters or more)",countFirst:"This is more than the stock book holds. Count the article first (Counted), then record it.",
  save:"Save in the stock book",cancel:"Back",saved:(name,after,unit)=>`Saved. ${name}: ${amount(after,unit)} held now.`,
  storesTold:"The return waits in the stores’ list of returns until the storekeeper receives the goods.",
  storesNotTold:"The stores were not told by this line. Tell the stores or the pharmacy yourself, and hand the goods over.",
  whenCol:"When",change:"Change",after:"Held after",by:"By",earlier:"Show earlier lines",
  byHand:{USED:"Used",RETURNED:"Sent back to the stores",EXPIRED:"Expired or damaged, thrown away",ADJUSTED:"Counted"},
  kinds:{RECEIVED:"Received",USED:"Used",RETURNED:"Sent back",EXPIRED:"Expired",ADJUSTED:"Counted",CORRECTED:"Dose corrected"},
  toCount:"To count",toCountNote:n=>n===1?"1 article is to count: doses given took more than the stock book held. Count it and record the figure (Record, then Counted).":
   `${n} articles are to count: doses given took more than the stock book held. Count them and record the figures (Record, then Counted).`,
  reorder:"Reorder level",levels:"Levels",levelsTitle:name=>`Levels for ${name}`,
  reorderHelp:"Reorder level: at or under this quantity the article shows as low (empty: no level)",
  perUnit:unit=>`One ${unit||"unit"} holds`,doseUnit:"of the dose unit (for example mg)",
  perUnitHelp:"A dose given takes one unit from the stock. Fill in these two so that it takes the right number: with 500 and mg, a dose of 1000 mg takes two.",
  bothOrNone:"Fill in both, or leave both empty.",saveLevels:"Save the levels",levelsSaved:name=>`Saved. Levels of ${name}.`,
  dose:(patient,ward)=>"Dose given"+(patient?` · patient ${patient}`:"")+(ward?` · ward ${ward}`:""),
  doseCorrected:patient=>"Dose corrected by the nurse"+(patient?` · patient ${patient}`:""),
  missing:(n,unit)=>`${amount(n,unit)} not in the stock book`},
 fr:{title:"Stock du service",sub:unit=>`${unit} · ce que le service détient, et son livre de stock`,ask:"Demande pour le service",askMedicine:"Demander des médicaments",
  heldTitle:"Ce que le service détient",bookTitle:"Livre de stock",bookOf:name=>`Livre de stock de ${name}`,wholeBook:"Tout le livre de stock",
  nothingHeld:"Le service ne détient encore rien. Ce qu’il demande au magasin apparaît ici dès que la livraison est confirmée comme reçue.",
  nothingLow:"Rien n’est bas.",emptyBook:"Aucune ligne dans le livre de stock pour l’instant.",show:"Afficher",low:"Bas",none:"Épuisé",enough:"En stock",
  article:"Article",holding:"Détenu",par:"Niveau de dotation",state:"État",actions:"Actions",supply:"Fourniture",medicine:"Médicament",record:"Enregistrer",itsBook:"Historique",amount,
  recordTitle:name=>`Enregistrer pour ${name}`,holds:(n,unit)=>`Le livre de stock contient ${amount(n,unit)}.`,what:"Ce qui s’est passé",howMany:"Combien",counted:"Quantité comptée",
  note:"Note",noteRequired:"Note (nécessaire : dites pourquoi, 5 caractères ou plus)",countFirst:"C’est plus que ce que contient le livre de stock. Comptez d’abord l’article (Compté), puis enregistrez.",
  save:"Enregistrer dans le livre de stock",cancel:"Retour",saved:(name,after,unit)=>`Enregistré. ${name} : ${amount(after,unit)} détenu maintenant.`,
  storesTold:"Le retour attend dans la liste des retours du magasin jusqu’à ce que le magasinier reçoive les articles.",
  storesNotTold:"Cette ligne n’a pas prévenu le magasin. Prévenez vous-même le magasin ou la pharmacie, et remettez les articles.",
  whenCol:"Quand",change:"Variation",after:"Détenu ensuite",by:"Par",earlier:"Afficher les lignes précédentes",
  byHand:{USED:"Utilisé",RETURNED:"Renvoyé au magasin",EXPIRED:"Périmé ou abîmé, jeté",ADJUSTED:"Compté"},
  kinds:{RECEIVED:"Reçu",USED:"Utilisé",RETURNED:"Renvoyé",EXPIRED:"Périmé",ADJUSTED:"Compté",CORRECTED:"Dose corrigée"},
  toCount:"À compter",toCountNote:n=>n===1?"1 article est à compter : les doses administrées ont pris plus que ce que contenait le livre de stock. Comptez-le et enregistrez le chiffre (Enregistrer, puis Compté).":
   `${n} articles sont à compter : les doses administrées ont pris plus que ce que contenait le livre de stock. Comptez-les et enregistrez les chiffres (Enregistrer, puis Compté).`,
  reorder:"Seuil de commande",levels:"Seuils",levelsTitle:name=>`Seuils pour ${name}`,
  reorderHelp:"Seuil de commande : à cette quantité ou en dessous, l’article est affiché comme bas (vide : aucun seuil)",
  perUnit:unit=>`Un(e) ${unit||"unité"} contient`,doseUnit:"de l’unité de dose (par exemple mg)",
  perUnitHelp:"Une dose administrée prend une unité du stock. Remplissez ces deux champs pour qu’elle prenne le bon nombre : avec 500 et mg, une dose de 1000 mg en prend deux.",
  bothOrNone:"Remplissez les deux, ou laissez les deux vides.",saveLevels:"Enregistrer les seuils",levelsSaved:name=>`Enregistré. Seuils de ${name}.`,
  dose:(patient,ward)=>"Dose administrée"+(patient?` · patient ${patient}`:"")+(ward?` · unité ${ward}`:""),
  doseCorrected:patient=>"Dose corrigée par l’infirmier(ère)"+(patient?` · patient ${patient}`:""),
  missing:(n,unit)=>`${amount(n,unit)} absent du livre de stock`},
};
/** The change of a line with its sign: a delivery reads +10, a use −3 (a real minus sign), a count without difference 0. */
export const changeText=(quantity:number)=>quantity>0?"+"+quantity:quantity<0?"\u2212"+Math.abs(quantity):"0";
/** The server asks for a note when something is sent back or thrown away, and when a count changes the figure; a use needs none. */
export const noteNeeded=(kind:ByHand,quantity:number,held:number)=>kind==="RETURNED"||kind==="EXPIRED"||(kind==="ADJUSTED"&&quantity!==held);
