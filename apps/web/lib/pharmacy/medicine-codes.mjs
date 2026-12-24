/**
 * Finds the batches of a medicine. A batch keeps the code it was saved with; the pharmacy service says which codes name the same medicine
 * (`medicineCodes`) and, when the saved code names more than one, the medicines it could be (`medicineCandidates`). The rule is the service's; nothing is decided here.
 */
const up=v=>v===null||v===undefined?"":String(v).toUpperCase();
/** Every code certain to name the medicine of this batch. An older service that sends no list: the saved code alone. */
export function batchCodes(batch){
 const all=Array.isArray(batch?.medicineCodes)?batch.medicineCodes.map(up).filter(Boolean):[];
 const own=up(batch?.productCode);
 return own&&!all.includes(own)?[own,...all]:all;
}
export function isBatchOf(batch,code){const c=up(code);return c!==""&&batchCodes(batch).includes(c);}
/** The saved code of this batch could mean this medicine or another one. */
export function mayBeBatchOf(batch,code){const c=up(code);return c!==""&&Array.isArray(batch?.medicineCandidates)&&batch.medicineCandidates.map(up).includes(c);}
/** One key for all batches of one medicine, whatever code each was saved with. */
export function medicineKey(batch){return [...batchCodes(batch)].sort().join("|");}
