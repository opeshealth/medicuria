/** The fixed list of addresses for the records of the former system. Anything else gives null. */
export const FORMER_KINDS=["VISIT","ADMISSION","DIAGNOSIS","NOTE","VITALS","LABORATORY","IMAGING","PRESCRIPTION","DISPENSING","TREATMENT","PROCEDURE","BIRTH","RELATIVE","PROFILE"] as const;
export type FormerKind=typeof FORMER_KINDS[number];
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/,DAY=/^\d{4}-\d{2}-\d{2}$/;
const AFTER=/^\d{4}-\d{2}-\d{2}T[0-9:.]{5,18}Z_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const BASE="/api/v1/clinical/former-records/";
export function upstream(segments:readonly string[],search:URLSearchParams):string|null{
 const [first,patient,kind]=segments,register=first==="laboratory"&&segments.length===1;
 if(!register&&!(first==="patients"&&UUID.test(patient??"")&&(segments.length===2||segments.length===3&&FORMER_KINDS.some(k=>k.toLowerCase()===kind))))return null;
 const allowed=register?["from","to","after"]:segments.length===3?["after"]:[],out=new URLSearchParams();
 for(const [k,v] of search){
  if(!allowed.includes(k)||out.has(k)||!(k==="after"?AFTER:DAY).test(v))return null;
  out.set(k,v);
 }
 if(register&&!(out.has("from")&&out.has("to")))return null;
 const q=out.toString();
 return BASE+segments.join("/")+(q?"?"+q:"");
}
