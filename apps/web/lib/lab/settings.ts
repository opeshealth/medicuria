/** M11 settings proposals: the closed body the laboratory service accepts for each kind. Returns null when a required value is missing. No value is defaulted. */
export const LAB_SETTING_KINDS=["TEST","REFERENCE_INTERVAL","CRITICAL_LIMIT","REJECTION_REASON","ESCALATION_TIMER"] as const;
export type LabSettingKind=(typeof LAB_SETTING_KINDS)[number];
export function labSettingBody(kind:LabSettingKind,form:Record<string,string>):Record<string,unknown>|null{
 const v=(k:string)=>(form[k]??"").trim();
 const take=(keys:string[])=>keys.every(k=>v(k))?Object.fromEntries(keys.map(k=>[k,v(k)])):null;
 const sourceRef=v("sourceRef");
 if(!sourceRef||sourceRef.length>300)return null;
 switch(kind){
  case "TEST":{
   const b=take(["testCode","display","terminologySystem","terminologyCode","specimenTypeCode"]);
   const requiredAnalytes=v("requiredAnalytes").split(",").map(x=>x.trim()).filter(Boolean);
   return b&&requiredAnalytes.length?{...b,requiredAnalytes,sourceRef}:null;
  }
  case "REFERENCE_INTERVAL":case "CRITICAL_LIMIT":{
   const b=take(["testCode","analyteCode","unit"]);
   const bounds=Object.fromEntries(["lowerBound","upperBound"].filter(k=>v(k)).map(k=>[k,v(k)]));
   return b&&Object.keys(bounds).length?{...b,...bounds,sourceRef}:null;
  }
  case "REJECTION_REASON":{const b=take(["reasonCode","display"]);return b?{...b,sourceRef}:null;}
  case "ESCALATION_TIMER":{
   const seconds=Number(v("timerSeconds")),escalateToRoleCode=v("escalateToRoleCode");
   return Number.isInteger(seconds)&&seconds>0&&escalateToRoleCode?{timerSeconds:seconds,escalateToRoleCode,sourceRef}:null;
  }
 }
}
