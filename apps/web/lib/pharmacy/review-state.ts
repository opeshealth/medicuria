/** Whether a prescription on Medication Review still waits for a pharmacist's decision. */
type Row=Record<string,unknown>;
const at=(v:unknown)=>Date.parse(String(v??""))||0;
/**
 * A decision counts only for what the pharmacist could see that day. A later allergy, a new version from the doctor, another supply to check, a stop,
 * or the doctor's answer to the question all need a new decision.
 */
export function reviewWaits(r:Row):boolean{
 if(!r.reviewDecision||r.stopRequested===true||r.allergyAfterOrder===true)return true;
 if(r.reviewDecision==="ASK"&&r.questionStatus==="REPLIED")return true;
 const decided=at(r.reviewDecidedAt);
 return decided<at(r.updatedAt)||decided<at(r.latestDispenseAt);
}
/** What the pharmacy cancelled or closed is no longer reviewed, whatever is recorded for the patient later. */
export const reviewClosed=(r:Row):boolean=>r.waiting===false&&!!r.notSuppliedReason&&r.stopRequested!==true;
