/** M13 settings: the exact body pharmacy-core ConfigService.validate accepts; null when out of bounds. Shared by the M13-S03 form and its tests. */
export const PHARMACY_SETTING_KINDS=["PRODUCT_CONTROL","MOVEMENT_REASONS","RECIPIENT_CHECKS","PREPARATION_CHECKS","RELEASE_TIMING"] as const;
export type PharmacySettingKind=(typeof PHARMACY_SETTING_KINDS)[number];
export const CODE=/^[A-Z0-9_]{2,64}$/;
export function pharmacySettingBody(kind:PharmacySettingKind,f:Record<string,string>):Record<string,unknown>|null{
 if(kind==="RELEASE_TIMING"){
  const a=Number(f.unconfirmed),b=Number(f.escalation);
  return Number.isInteger(a)&&a>=1&&a<=604800&&Number.isInteger(b)&&b>=1&&b<=604800?{unconfirmedExceptionSeconds:a,escalationSeconds:b}:null;
 }
 if(kind==="PRODUCT_CONTROL"){
  const q=(f.maxQty??"").trim(),u=(f.unit??"").trim();
  return /^\d{1,9}(\.\d{1,4})?$/.test(q)&&Number(q)>0&&u.length>0&&u.length<=20?{controlled:f.controlled==="true",witnessRequired:f.witness==="true",maxDispenseQuantity:q,unit:u}:null;
 }
 const codes=(f.codes??"").split(",").map(x=>x.trim()).filter(Boolean);
 return codes.length>=1&&codes.length<=64&&codes.every(c=>CODE.test(c))?{codes}:null;
}
