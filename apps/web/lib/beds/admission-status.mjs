/**
 * Admission status from the bed placement reads of a patient's open stays. A stay with a bed (200) means admitted; a stay without
 * one (404) does not; any other failure makes the answer unknown rather than "not admitted".
 */
export function admissionFrom(reads){
 for(const r of reads??[]){
  if(r&&r.ok&&r.data&&typeof r.data.ward==="string"&&typeof r.data.bed==="string")
   return {phase:"admitted",ward:r.data.ward,bed:r.data.bed,assignedAt:typeof r.data.assignedAt==="string"?r.data.assignedAt:null};
 }
 if((reads??[]).some(r=>!r||(!r.ok&&r.status!==404)))return {phase:"failed"};
 return {phase:"none"};
}
