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
 COUNT_VARIANCE:["Count variance","Écart d’inventaire"],OPENING_BALANCE:["Opening stock","Stock d’ouverture"],DAMAGE:["Damaged","Endommagé"],LOSS:["Loss","Perte"],LOST:["Lost","Perdu"],FOUND:["Found","Retrouvé"],DATA_CORRECTION:["Data correction","Correction de données"],EXPIRED_WRITE_OFF:["Expired, written off","Périmé, sorti du stock"],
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
/**
 * The day of a record in words, on the hospital's clock (dayAt = facilityDayOf of lib/facility-profile). A plain day (YYYY-MM-DD) is never moved.
 * The order and receipt papers send their moment without a time zone (ProcurementService, server clock in world time): it is read as world time.
 */
export function stockDay(v:unknown,lang:Lang,dayAt:(at:string)=>string|null):string{
 const s=typeof v==="string"?v.trim():"";if(!s)return "—";
 let day=s.slice(0,10);
 if(s.length>10){
  const at=s.replace(" ","T").replace(/([+-]\d{2})$/,"$1:00"),full=/(?:Z|[+-]\d{2}:?\d{2})$/.test(at)?at:at+"Z";
  if(!Number.isNaN(new Date(full).getTime()))day=dayAt(full)??day;
 }
 const d=new Date(day+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number.isNaN(d.getTime()))return day;
 return new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(d);
}
type Fact=Record<string,unknown>;
const batchOf=(r:Fact)=>[r.itemId??r.sku,r.lot,r.bin].map(x=>String(x??"")).join("|");
/**
 * Every batch on the shelf for "Batches and expiry": all balances (office/batch-reconciliation), which of them are held or recalled
 * (office/held-batches) and which are expired or expire within the hospital's warning days (reports/expiry, days from the setting).
 * status: EXPIRED, EXPIRING or AVAILABLE; hold: RECALLED, QUARANTINE or "".
 */
export function shelfBatches(balances:Fact[],held:Fact[],expiring:Fact[],today:string):Fact[]{
 const kept=new Map(held.map(r=>[batchOf(r),r] as const)),ends=new Map(expiring.map(r=>[batchOf(r),r] as const));
 return balances.filter(r=>Number(r.onShelf)>0).map(r=>{
  const end=ends.get(batchOf(r)),expiry=typeof r.expiryDate==="string"?r.expiryDate.slice(0,10):"";
  const days=expiry?Math.round((Date.parse(expiry)-Date.parse(today))/864e5):NaN;
  return {...r,...end,onHand:Number(r.onShelf),status:end?.status??"AVAILABLE",hold:kept.get(batchOf(r))?.recalled===true?"RECALLED":Number(r.held)>0?"QUARANTINE":"",daysToExpiry:Number.isFinite(days)?days:null};
 });
}
/** The drawn chips of a batch: 1 expired, 2 expiring, 3 quarantine, 4 recalled, 5 available (something is left to use). */
export function batchChips(r:Fact):number[]{
 const at=r.status==="EXPIRED"?[1]:r.status==="EXPIRING"?[2]:[];
 if(r.hold==="RECALLED")at.push(4);if(r.hold==="QUARANTINE")at.push(3);
 if(r.status!=="EXPIRED"&&r.hold!=="RECALLED"&&Number(r.onHand)>Number(r.held??0))at.push(5);
 return at;
}
/** Where a supplier invoice stands: WAITING, MATCHED or DIFFERENCE, as the service decided it. */
export const matchStateOf=(r:Fact):string=>String(r.matchState??r.matchstate??"");
/** The drawn chips of an invoice: 1 to match, 2 matched, 3 does not match. The service compares the amounts with the hospital's tolerance: they are not compared again here. */
export const invoiceChips=(r:Fact):number[]=>[matchStateOf(r)==="MATCHED"?2:matchStateOf(r)==="DIFFERENCE"?3:1];
/**
 * A purchase is stored under a title the service writes in English ("Requisition: Gloves +2", "Reorder: 3 item(s) below reorder level").
 * Its fixed words are said in the reader's language; the name of the item stays as written. Any other title is left as it is.
 */
export function purchaseTitle(v:unknown,lang:"en"|"fr"):string{
 const s=typeof v==="string"?v:"";
 const low=/^Reorder: (\d+) item\(s\) below reorder level$/.exec(s);
 if(low){const n=Number(low[1]);return lang==="fr"?`Réapprovisionnement : ${n} article${n>1?"s":""} sous le seuil de commande`:`Reorder: ${n} item${n===1?"":"s"} below reorder level`;}
 return lang==="fr"?s.replace(/^Requisition: /,"Demande d’achat : "):s;
}
