/**
 * Fewer presses at the pharmacy counter: what may open or be filled in by itself. Pure, so it is unit tested.
 * Nothing here decides for the person: the identity check, the ticks, the witness and every reason are always given by hand.
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>v==null?"":String(v);
/** The same prescription line in the list read again after the stock was reserved, when it is ready to be handed over; otherwise nothing opens. */
export function readyNow(rows:unknown,orderRef:string,productCode:string,stageOf:(r:Row)=>string):Row|undefined{
 return Array.isArray(rows)?(rows as Row[]).find(r=>s(r.orderRef).toLowerCase()===orderRef.toLowerCase()&&s(r.productCode)===productCode&&!r.stopRequested&&!s(r.orderStopId)&&s(r.holdStatus)!=="ACTIVE"&&stageOf(r)==="Ready to hand over"):undefined;
}
/**
 * Who receives: what the person chose, else what the medication service says for certain: the ward nurse of an admitted patient, the patient of an
 * outpatient. When it does not know, or for a controlled or witnessed medicine, nothing is chosen: a guess would be a false hand-over record.
 */
export const receiverOf=(chosen:string|null,ordinary:boolean,admitted:unknown)=>chosen??(!ordinary?"":admitted===true?"Ward nurse":admitted===false?"The patient":"");
/**
 * The boxes a reserved prescription gives: its own supply and, for a quantity taken from several batches, the other supplies of the same prescription
 * that are ready, exactly those the hand-over sends. A witnessed supply is always alone. Empty until it is certain: a part of the quantity is never shown as all of it.
 */
export function boxesToGive(own:Row|null,parts:unknown,orderRef:string):Row[]{
 if(!own)return [];
 if(s(own.status)!=="AUTHORIZED"||own.witnessRequired===true)return [own];
 if(!Array.isArray(parts))return [];
 const id=s(own.dispenseId).toLowerCase();
 return [...(parts as Row[]).filter(x=>s(x.status)==="AUTHORIZED"&&s(x.orderRef).toLowerCase()===orderRef.toLowerCase()&&s(x.dispenseId).toLowerCase()!==id&&x.witnessRequired!==true&&x.stopRequested!==true),own];
}
/** The problem of one supply that still waits for a decision. */
export function openProblemOf(rows:Row[],dispenseId:string,stopOnly:boolean):Row|undefined{
 return rows.find(x=>s(x.status)!=="RESOLVED"&&s(x.dispenseId).toLowerCase()===dispenseId.toLowerCase()&&(!stopOnly||s(x.kind)==="STOP_REQUESTED"));
}
/** The reason of a delivery nobody has to choose: the only one there is; for a supplier's delivery the hospital's supplier reason. */
export const deliveryReason=(reasons:string[]|null|undefined,fromStores:boolean)=>reasons?.length===1?reasons[0]:!fromStores&&reasons?.includes("SUPPLIER_DELIVERY")?"SUPPLIER_DELIVERY":"";
/**
 * The allergies of a prescription still to give did not come with the list (the clinical service was too slow or did not answer). It is said, and never
 * shown as "none known". Preparing the medicine reads them again.
 */
export const allergyNotRead=(r:Row)=>r.waiting!==false&&!["HAS_ALLERGIES","NO_KNOWN_ALLERGIES","NOT_ASSESSED"].includes(s(r.allergyState));
/**
 * A released medicine is stopped by itself when another prescription, an allergy or another safety fact of the patient is written before the hand-over
 * (clinical-core V063). The prescription itself is then still in force: nobody asked to stop it, and the page must not say that the doctor did.
 */
export const stoppedByChange=(r:Row)=>r.stopRequested===true&&!s(r.orderStopId)&&s(r.status)==="ACTIVE"&&s(r.sourceStatus)==="AUTHORIZED";
/** What a problem says about itself, when it is words. A stop carries a small record instead, which would be shown as "[object Object]". */
export const factText=(v:unknown)=>typeof v==="string"?v:"";
