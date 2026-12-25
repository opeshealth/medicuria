/**
 * The words for the state, kind and movement codes of the stock and buying records, in the reader's language. The service sends codes
 * (IN_TRANSIT, SUPPLIER_DRAFT); staff read words. Pure, unit tested in stock-words.test.mjs. A code that is not in the list is shown in
 * plain letters, never hidden and never guessed.
 */
type Lang="en"|"fr";
const WORDS:Record<string,[string,string]>={
 // decisions and steps
 PENDING:["Waiting","En attente"],WAITING:["Waiting","En attente"],PENDING_APPROVAL:["Waiting for approval","En attente d’approbation"],REQUESTED:["Requested","Demandé"],
 DRAFT:["Draft","Brouillon"],SUBMITTED:["Waiting for approval","En attente d’approbation"],APPROVED:["Approved","Approuvé"],REJECTED:["Rejected","Rejeté"],REFUSED:["Refused","Refusé"],
 HEAD_APPROVAL:["With the head of department","Chez le chef de service"],PICKED:["Picked","Préparé"],ISSUED:["Issued","Servi"],PART_ISSUED:["Part issued","Servi en partie"],
 ORDERED:["Ordered","Commandé"],RECEIVED:["Received","Reçu"],MATCHED:["Matched","Rapproché"],CLOSED:["Closed","Clos"],CANCELLED:["Cancelled","Annulé"],COMPLETED:["Completed","Terminé"],
 REVIEWED:["Reviewed","Vérifié"],SIGNED:["Signed","Signé"],RECORDED:["Recorded","Enregistré"],OPEN:["Open","Ouvert"],RETURNED:["Returned","Rendu"],REPORTED:["Reported","Signalé"],
 BALANCED:["Balanced","Équilibré"],DIFFERENCE:["Difference","Écart"],ACTIVE:["Active","Actif"],RETIRED:["Retired","Retiré"],IN_TRANSIT:["In transit","En transit"],
 HELD:["Held","Bloqué"],RELEASED:["Released","Libéré"],QUARANTINE:["Quarantine","Quarantaine"],LOW:["Low stock","Stock bas"],BELOW_PAR:["Below par","Sous le niveau"],
 // loans, inspections, temperature
 LEND:["We lend","Nous prêtons"],BORROW:["We borrow","Nous empruntons"],CONSIGNMENT:["Consignment","Dépôt"],
 HOUSEKEEPING:["Housekeeping","Propreté"],PEST_CONTROL:["Pest control","Nuisibles"],TEMPERATURE_MAPPING:["Temperature mapping","Cartographie des températures"],GENERAL:["General","Général"],
 PASS:["Passed","Conforme"],ACTION_NEEDED:["Action needed","Action requise"],OK:["In range","Dans la plage"],EXCURSION:["Out of range","Hors plage"],OUT_OF_RANGE:["Out of range","Hors plage"],
 // disposal and returns
 RETURN_TO_SUPPLIER:["Return to supplier","Retour fournisseur"],INCINERATION:["Incineration","Incinération"],ENCAPSULATION:["Encapsulation","Encapsulation"],OTHER:["Other","Autre"],
 RESTOCK:["Put back in stock","Remis en stock"],DISPOSE:["Destroyed","Détruit"],SERVICEABLE:["Fit for use","Utilisable"],EXPIRED:["Expired","Périmé"],RECALLED:["Recalled","Rappelé"],
 OPENED_OR_USED:["Opened or used","Ouvert ou utilisé"],QUARANTINE_REVIEW:["Needs quarantine review","À examiner en quarantaine"],
 EXPECTED:["Waiting for credit","Avoir attendu"],REPLACED:["Replaced","Remplacé"],WAIVED:["Waived","Abandonné"],
 // goods received
 GOOD:["Good","Bon"],DAMAGED:["Damaged","Endommagé"],SHORT:["Short","Manquant"],
 // movements
 RECEIVE:["Received into stock","Entrée en stock"],RESERVE:["Set aside","Mis de côté"],ISSUE:["Issued","Sortie"],RELEASE:["Put back on the shelf","Remis en rayon"],RETURN:["Returned","Retour"],
 ADJUST:["Adjusted","Ajustement"],TRANSFER_OUT:["Transfer out","Transfert, départ"],TRANSFER_IN:["Transfer in","Transfert, arrivée"],
 RETURN_RESTOCKED:["Return put back in stock","Retour remis en stock"],RETURN_DISPOSED:["Return destroyed","Retour détruit"],
 INCREASE:["Added","Ajout"],DECREASE:["Removed","Retrait"],
 COUNT_VARIANCE:["Count variance","Écart d’inventaire"],DAMAGE:["Damaged","Endommagé"],LOSS:["Loss","Perte"],FOUND:["Found","Retrouvé"],EXPIRED_WRITE_OFF:["Expired, written off","Périmé, sorti du stock"],
 // suppliers, contracts, documents, urgency
 SUPPLIER_DRAFT:["Waiting for approval","En attente d’approbation"],SUPPLIER_QUALIFIED:["Approved","Approuvé"],SUPPLIER_SUSPENDED:["Suspended","Suspendu"],
 RUNNING:["Running","En cours"],ENDING_SOON:["Ending soon","Bientôt échu"],ENDED:["Ended","Terminé"],EXPIRING_SOON:["Expires soon","Expire bientôt"],VALID:["Valid","Valide"],
 ROUTINE:["Routine","Courant"],URGENT:["Urgent","Urgent"],EMERGENCY:["Emergency","Urgence"],
};
/** The word for a code; "—" when there is none. Text that is not a code (a name somebody typed) is given back unchanged. */
export function codeWord(code:unknown,lang:Lang):string{
 const c=typeof code==="string"?code.trim():"";if(!c)return "—";
 const known=WORDS[c];if(known)return known[lang==="fr"?1:0];
 if(!/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(c)||(!c.includes("_")&&c.length<4))return c;
 const l=c.replace(/_/g," ").toLowerCase();return l.charAt(0).toUpperCase()+l.slice(1);
}
/** The first date a delivery is due, whatever the list calls it: the service sends dueDeliveryOn. Empty when none was agreed. */
export function dueDay(r:Record<string,unknown>):string{
 for(const k of ["dueDeliveryOn","dueDate","dueOn"]){const v=r[k];if(typeof v==="string"&&v)return v;}
 return "";
}
/** "itemId|bin|lot" of a batch on the shelf, the value of the batch picker; "" while one of the three is missing. */
export const batchKey=(v:Record<string,unknown>):string=>{
 const [i,b,l]=[v.itemId,v.bin,v.lot].map(x=>typeof x==="string"?x:"");return i&&b&&l?[i,b,l].join("|"):"";
};
/** The picked batch as form values. A batch number may hold any sign but the bar, so only the first two bars divide. */
export function batchValues(key:string):{itemId:string;bin:string;lot:string}{
 const [itemId="",bin="",...lot]=key.split("|");return {itemId,bin,lot:lot.join("|")};
}
/** A transfer number nobody has to invent: the hospital's day and four signs of a fresh id. */
export const transferNumber=(today:string,id:string)=>`TR-${today.replace(/\D/g,"").slice(2,8)}-${id.replace(/-/g,"").slice(0,4).toUpperCase()}`;
/** What arrives on the shelf when packs are received: accepted × pieces per pack. null when nothing is counted or the pack size is unknown. */
export function piecesOnShelf(accepted:string|undefined,packFactor:unknown,inPacks:boolean):number|null{
 const f=Number(packFactor);
 return inPacks&&/^\d+$/.test((accepted??"").trim())&&Number.isFinite(f)&&f>0?Number(accepted)*f:null;
}
