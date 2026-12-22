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
   if(!b||!requiredAnalytes.length)return null;
   // The drawn catalogue details are optional; one that is given must be well formed (the service refuses the rest). Nothing is defaulted.
   const extra:Record<string,unknown>={};
   if(v("sectionCode"))extra.sectionCode=v("sectionCode");
   if(v("readyInMinutes")){const m=Number(v("readyInMinutes"));if(!Number.isInteger(m)||m<1||m>525600)return null;extra.readyInMinutes=m;}
   if(v("containerText")){if(v("containerText").length>80)return null;extra.containerText=v("containerText");}
   if(v("volumeMl")){const ml=Number(v("volumeMl"));if(!/^\d{1,4}(\.\d{1,3})?$/.test(v("volumeMl"))||!(ml>0)||ml>1000)return null;extra.volumeMl=v("volumeMl");}
   if(v("collectionNote")){if(v("collectionNote").length>400)return null;extra.collectionNote=v("collectionNote");}
   return {...b,requiredAnalytes,...extra,sourceRef};
  }
  case "REFERENCE_INTERVAL":case "CRITICAL_LIMIT":{
   const b=take(["testCode","analyteCode","unit"]);
   // A decimal comma, as French is typed, becomes the point the service reads; anything that is not a number is refused here.
   const bounds=Object.fromEntries(["lowerBound","upperBound"].filter(k=>v(k)).map(k=>[k,v(k).replace(",",".")]));
   if(!Object.values(bounds).every(x=>/^-?\d{1,18}(\.\d{1,12})?$/.test(x))||bounds.lowerBound&&bounds.upperBound&&Number(bounds.lowerBound)>Number(bounds.upperBound))return null;
   return b&&Object.keys(bounds).length?{...b,...bounds,sourceRef}:null;
  }
  case "REJECTION_REASON":{const b=take(["reasonCode","display"]);return b?{...b,sourceRef}:null;}
  case "ESCALATION_TIMER":{
   const seconds=Number(v("timerSeconds")),escalateToRoleCode=v("escalateToRoleCode");
   return Number.isInteger(seconds)&&seconds>0&&escalateToRoleCode?{timerSeconds:seconds,escalateToRoleCode,sourceRef}:null;
  }
 }
}
