/** M13 settings: the exact body pharmacy-core ConfigService.validate accepts; null when out of bounds. Shared by the M13-S03 form and its tests. */
export const PHARMACY_SETTING_KINDS=["PRODUCT_CONTROL","MOVEMENT_REASONS","RECIPIENT_CHECKS","PREPARATION_CHECKS","RELEASE_TIMING","COUNT_REASONS","STATISTICS","DISPENSING"] as const;
/** Keys of kind DISPENSING: the give-less rules, and which medicines need a second, different person (controlled ones, or all; never none);
 * who is put on the Counselling page when stock is reserved, whether counselling must be done before the hand-over (default no), and how many minutes
 * apart the medicines of one patient may arrive and still share a prescription number (default 60; 0 gives each its own), and whether pharmacy
 * technicians may dispense (default yes; a pharmacist still decides on allergies, controlled medicines and changes of medicine); whether an outpatient pays before the hand-over (default yes). */
export const DISPENSING_KEYS=["SECOND_CHECK_SCOPE","PARTIAL_REASON_REQUIRED","PARTIAL_REASONS","COUNSELLING_REQUIRED_FOR","COUNSELLING_BLOCKS_HANDOVER","PRESCRIPTION_GROUP_MINUTES","MEDICINE_EXPIRY_WARNING_DAYS","TECHNICIAN_MAY_DISPENSE","MEDICINES_WAIT_FOR_PAYMENT",
 "SUBSTITUTION_SECOND_PERSON","RECIPIENT_NAME_REQUIRED","NOT_SUPPLIED_REASONS","RETURN_DEFAULT","QUARANTINE_PLACES"] as const;
/** The DISPENSING rules that hold exactly one known word; the first is the default. */
export const DISPENSING_CHOICES:Record<string,readonly string[]>={SUBSTITUTION_SECOND_PERSON:["NOT_APPROVED_SUBSTITUTE","ALWAYS","NEVER"],
 RECIPIENT_NAME_REQUIRED:["CONTROLLED","ALWAYS","NEVER"],RETURN_DEFAULT:["DESTROY","BACK_TO_STOCK"]};
/** Values of COUNSELLING_REQUIRED_FOR; NONE stands alone. */
export const COUNSELLING_CASES=["NEW_MEDICINE","CONTROLLED","NONE"] as const;
/** The drawing's count reason codes (5-pharmacy.html REASONS), shown on the count screen until the hospital sets its own COUNT_REASONS list under pharmacy settings. Labels in English and French. */
export const COUNT_REASON_FALLBACK:[string,string,string][]=[
 ["COUNT_VARIANCE","Count variance","Écart de comptage"],["DAMAGED","Damaged","Endommagé"],["EXPIRED_WRITE_OFF","Expired write-off","Sortie pour péremption"],
 ["LOST","Lost","Perdu"],["FOUND","Found","Retrouvé"],["DATA_CORRECTION","Data correction","Correction de données"]];
/** Keys of kind STATISTICS (V008): two hospital lists, and the hours after which a dispense counts as stuck in release (default 24) or a stock movement request as waiting too long (default 168). */
export const STATISTICS_KEYS=["TRACER_MEDICINES","LOSS_REASONS","RELEASE_WAIT_HOURS","MOVEMENT_WAIT_HOURS"] as const;
export type PharmacySettingKind=(typeof PHARMACY_SETTING_KINDS)[number];
export const CODE=/^[A-Z0-9_]{2,64}$/;
/** Builds the value of a pharmacy setting from the form, or null when it is out of range. A controlled medicine always needs a witness. */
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
 if(kind==="DISPENSING"&&(f.key==="PARTIAL_REASON_REQUIRED"||f.key==="TECHNICIAN_MAY_DISPENSE"||f.key==="MEDICINES_WAIT_FOR_PAYMENT"))return {required:f.required!=="false"};
 if(kind==="DISPENSING"&&f.key==="COUNSELLING_BLOCKS_HANDOVER")return {required:f.required==="true"};
 if(kind==="DISPENSING"&&f.key==="COUNSELLING_REQUIRED_FOR"){
  const list=[...new Set((f.codes??"NEW_MEDICINE,CONTROLLED").split(",").map(x=>x.trim()).filter(Boolean))];
  return list.length>=1&&list.every(c=>(COUNSELLING_CASES as readonly string[]).includes(c))&&(!list.includes("NONE")||list.length===1)?{codes:list}:null;
 }
 if(kind==="DISPENSING"&&f.key==="PRESCRIPTION_GROUP_MINUTES"){
  const n=(f.minutes??"60").trim();
  return /^\d{1,4}$/.test(n)&&Number(n)<=1440?{minutes:Number(n)}:null;
 }
 if(kind==="DISPENSING"&&f.key==="MEDICINE_EXPIRY_WARNING_DAYS"){
  const n=(f.days??"90").trim();
  return /^\d{1,3}$/.test(n)&&Number(n)>=1&&Number(n)<=730?{days:Number(n)}:null;
 }
 if(kind==="DISPENSING"&&DISPENSING_CHOICES[f.key]){
  const v=(f.codes??DISPENSING_CHOICES[f.key][0]).trim();return DISPENSING_CHOICES[f.key].includes(v)?{codes:[v]}:null;
 }
 if(kind==="PRODUCT_CONTROL"){
  const q=(f.maxQty??"").trim(),u=(f.unit??"").trim();
  return /^\d{1,9}(\.\d{1,4})?$/.test(q)&&Number(q)>0&&u.length>0&&u.length<=20?{controlled:f.controlled==="true",witnessRequired:f.controlled==="true"||f.witness==="true",maxDispenseQuantity:q,unit:u}:null;
 }
 const codes=(f.codes??"").split(",").map(x=>x.trim()).filter(Boolean);
 return codes.length>=1&&codes.length<=64&&codes.every(c=>CODE.test(c))?{codes}:null;
}
