/** M13 settings: the exact body pharmacy-core ConfigService.validate accepts; null when out of bounds. Shared by the M13-S03 form and its tests. */
export const PHARMACY_SETTING_KINDS=["PRODUCT_CONTROL","MOVEMENT_REASONS","RECIPIENT_CHECKS","PREPARATION_CHECKS","RELEASE_TIMING","COUNT_REASONS","STATISTICS","DISPENSING"] as const;
/** Keys of kind DISPENSING: the give-less rules, and which medicines need a second, different person (controlled ones, or all; never none). */
export const DISPENSING_KEYS=["SECOND_CHECK_SCOPE","PARTIAL_REASON_REQUIRED","PARTIAL_REASONS"] as const;
/** The drawing's count reason codes (5-pharmacy.html REASONS), shown on the count screen until the hospital sets its own COUNT_REASONS list under pharmacy settings. Labels in English and French. */
export const COUNT_REASON_FALLBACK:[string,string,string][]=[
 ["COUNT_VARIANCE","Count variance","Écart de comptage"],["DAMAGED","Damaged","Endommagé"],["EXPIRED_WRITE_OFF","Expired write-off","Sortie pour péremption"],
 ["LOST","Lost","Perdu"],["FOUND","Found","Retrouvé"],["DATA_CORRECTION","Data correction","Correction de données"]];
/** Keys of kind STATISTICS (V008): two hospital lists, and the hours after which a dispense counts as stuck in release (default 24) or a stock movement request as waiting too long (default 168). */
export const STATISTICS_KEYS=["TRACER_MEDICINES","LOSS_REASONS","RELEASE_WAIT_HOURS","MOVEMENT_WAIT_HOURS"] as const;
export type PharmacySettingKind=(typeof PHARMACY_SETTING_KINDS)[number];
export const CODE=/^[A-Z0-9_]{2,64}$/;
export function pharmacySettingBody(kind:PharmacySettingKind,f:Record<string,string>):Record<string,unknown>|null{
 if(kind==="RELEASE_TIMING"){
  const a=Number(f.unconfirmed),b=Number(f.escalation);
  return Number.isInteger(a)&&a>=1&&a<=604800&&Number.isInteger(b)&&b>=1&&b<=604800?{unconfirmedExceptionSeconds:a,escalationSeconds:b}:null;
 }
 if(kind==="STATISTICS"&&(f.key==="RELEASE_WAIT_HOURS"||f.key==="MOVEMENT_WAIT_HOURS")){
  const h=Number(f.hours);
  return Number.isInteger(h)&&h>=1&&h<=720?{hours:h}:null;
 }
 if(kind==="STATISTICS"){
  const list=(f.codes??"").split(",").map(x=>x.trim()).filter(Boolean);
  return list.length>=1&&list.length<=200&&new Set(list).size===list.length&&list.every(c=>CODE.test(c))?{codes:list}:null;
 }
 if(kind==="DISPENSING"&&(f.key||"SECOND_CHECK_SCOPE")==="SECOND_CHECK_SCOPE")return {codes:[f.scope==="ALL"?"ALL":"CONTROLLED"]};
 if(kind==="DISPENSING"&&f.key==="PARTIAL_REASON_REQUIRED")return {required:f.required!=="false"};
 if(kind==="PRODUCT_CONTROL"){
  const q=(f.maxQty??"").trim(),u=(f.unit??"").trim();
  return /^\d{1,9}(\.\d{1,4})?$/.test(q)&&Number(q)>0&&u.length>0&&u.length<=20?{controlled:f.controlled==="true",witnessRequired:f.witness==="true",maxDispenseQuantity:q,unit:u}:null;
 }
 const codes=(f.codes??"").split(",").map(x=>x.trim()).filter(Boolean);
 return codes.length>=1&&codes.length<=64&&codes.every(c=>CODE.test(c))?{codes}:null;
}
