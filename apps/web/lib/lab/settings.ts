/** M11 settings proposals: the closed body the laboratory service accepts for each kind. Returns null when a required value is missing. No clinical value is
 * defaulted; a test without a standard code is filed under the hospital's own code (LOCAL_CODE_SYSTEM), because the service and the database ask for one. */
export const LAB_SETTING_KINDS=["TEST","REFERENCE_INTERVAL","CRITICAL_LIMIT","REJECTION_REASON","ESCALATION_TIMER"] as const;
export type LabSettingKind=(typeof LAB_SETTING_KINDS)[number];
/** The code system of a test the hospital names itself: its terminology code is then its own test code. Never a LOINC code made up here. */
export const LOCAL_CODE_SYSTEM="urn:medicuria:hospital-local";
/** The sections of the owner's drawing (6-laboratory.html); a hospital may write another one. */
export const LAB_SECTIONS=["HEMATOLOGY","BIOCHEMISTRY","MICROBIOLOGY","PARASITOLOGY","SEROLOGY","URINALYSIS","BLOOD_BANK"] as const;
export const LAB_REQUIRED:Record<LabSettingKind,readonly string[]>={TEST:["testCode","display","specimenTypeCode","requiredAnalytes","sourceRef"],REFERENCE_INTERVAL:["testCode","analyteCode","unit","sourceRef"],
 CRITICAL_LIMIT:["testCode","analyteCode","unit","sourceRef"],REJECTION_REASON:["reasonCode","display","sourceRef"],ESCALATION_TIMER:["timerMin","escalateToRoleCode","sourceRef"]};
const CODE_SHAPE=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/,TERM_SHAPE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,SYSTEM_SHAPE=/^[A-Za-z0-9][A-Za-z0-9:/._-]{1,127}$/;
/** The fields of the form that stop a proposal: those left empty, and those the service would refuse as they are written. */
export function labSettingProblems(kind:LabSettingKind,form:Record<string,string>):{missing:string[];wrong:string[]}{
 const v=(k:string)=>(form[k]??"").trim(),wrong=new Set<string>();
 const missing=LAB_REQUIRED[kind].filter(k=>k==="requiredAnalytes"?!v(k).split(",").some(x=>x.trim()):!v(k));
 const shape=(k:string,ok:RegExp)=>{if(v(k)&&!ok.test(v(k)))wrong.add(k);};
 if(kind==="TEST"){
  shape("testCode",CODE_SHAPE);shape("specimenTypeCode",CODE_SHAPE);shape("sectionCode",CODE_SHAPE);shape("terminologySystem",SYSTEM_SHAPE);shape("terminologyCode",TERM_SHAPE);
  const lines=v("requiredAnalytes").split(",").map(x=>x.trim()).filter(Boolean);
  if(lines.some(x=>!CODE_SHAPE.test(x))||new Set(lines).size!==lines.length||lines.length>50)wrong.add("requiredAnalytes");
  // A standard code and its system go together; both empty means the hospital's own code.
  if(Boolean(v("terminologySystem"))!==Boolean(v("terminologyCode")))missing.push(v("terminologySystem")?"terminologyCode":"terminologySystem");
  // The test's own code stands in for the standard one, which may not hold a colon.
  if(!v("terminologyCode")&&v("testCode")&&!TERM_SHAPE.test(v("testCode")))wrong.add("testCode");
  if(v("readyInMinutes")&&!(/^\d+$/.test(v("readyInMinutes"))&&Number(v("readyInMinutes"))>=1&&Number(v("readyInMinutes"))<=525600))wrong.add("readyInMinutes");
  if(v("containerText").length>80)wrong.add("containerText");
  if(v("volumeMl")&&!(/^\d{1,4}(\.\d{1,3})?$/.test(v("volumeMl"))&&Number(v("volumeMl"))>0&&Number(v("volumeMl"))<=1000))wrong.add("volumeMl");
  if(v("collectionNote").length>400)wrong.add("collectionNote");
 }else if(kind==="REFERENCE_INTERVAL"||kind==="CRITICAL_LIMIT"){
  shape("testCode",CODE_SHAPE);shape("analyteCode",CODE_SHAPE);shape("unit",/^\S{1,64}$/);
  if(!v("lowerBound")&&!v("upperBound"))missing.push("lowerBound");
  for(const k of ["lowerBound","upperBound"])if(v(k)&&!/^-?\d{1,18}(\.\d{1,12})?$/.test(v(k).replace(",",".")))wrong.add(k);
  for(const k of ["ageFromDays","ageToDays"])if(v(k)&&!(/^\d{1,5}$/.test(v(k))&&Number(v(k))<=55000))wrong.add(k);
  if(!wrong.size&&v("ageFromDays")&&v("ageToDays")&&Number(v("ageFromDays"))>Number(v("ageToDays")))wrong.add("ageToDays");
  if(!wrong.size&&v("lowerBound")&&v("upperBound")&&Number(v("lowerBound").replace(",","."))>Number(v("upperBound").replace(",",".")))wrong.add("upperBound");
 }
 return {missing,wrong:[...wrong]};
}
/**
 * Builds the value of a laboratory setting from the form, or null when a field is missing or out of range. No value is proposed by the
 * page.
 */
export function labSettingBody(kind:LabSettingKind,form:Record<string,string>):Record<string,unknown>|null{
 const v=(k:string)=>(form[k]??"").trim();
 const take=(keys:string[])=>keys.every(k=>v(k))?Object.fromEntries(keys.map(k=>[k,v(k)])):null;
 const sourceRef=v("sourceRef");
 if(!sourceRef||sourceRef.length>300)return null;
 switch(kind){
  case "TEST":{
   const b=take(["testCode","display","specimenTypeCode"]);
   if(Boolean(v("terminologySystem"))!==Boolean(v("terminologyCode")))return null;
   const terminology={terminologySystem:v("terminologySystem")||LOCAL_CODE_SYSTEM,terminologyCode:v("terminologyCode")||v("testCode")};
   const requiredAnalytes=v("requiredAnalytes").split(",").map(x=>x.trim()).filter(Boolean);
   if(!b||!requiredAnalytes.length)return null;
   // The drawn catalogue details are optional; one that is given must be well formed (the service refuses the rest). Nothing is defaulted.
   const extra:Record<string,unknown>={};
   if(v("sectionCode"))extra.sectionCode=v("sectionCode");
   if(v("readyInMinutes")){const m=Number(v("readyInMinutes"));if(!Number.isInteger(m)||m<1||m>525600)return null;extra.readyInMinutes=m;}
   if(v("containerText")){if(v("containerText").length>80)return null;extra.containerText=v("containerText");}
   if(v("volumeMl")){const ml=Number(v("volumeMl"));if(!/^\d{1,4}(\.\d{1,3})?$/.test(v("volumeMl"))||!(ml>0)||ml>1000)return null;extra.volumeMl=v("volumeMl");}
   if(v("collectionNote")){if(v("collectionNote").length>400)return null;extra.collectionNote=v("collectionNote");}
   return {...b,...terminology,requiredAnalytes,...extra,sourceRef};
  }
  case "REFERENCE_INTERVAL":case "CRITICAL_LIMIT":{
   const b=take(["testCode","analyteCode","unit"]);
   // A decimal comma, as French is typed, becomes the point the service reads; anything that is not a number is refused here.
   const bounds=Object.fromEntries(["lowerBound","upperBound"].filter(k=>v(k)).map(k=>[k,v(k).replace(",",".")]));
   if(!Object.values(bounds).every(x=>/^-?\d{1,18}(\.\d{1,12})?$/.test(x))||bounds.lowerBound&&bounds.upperBound&&Number(bounds.lowerBound)>Number(bounds.upperBound))return null;
   // For one sex or one age band only; left empty, the row is for every patient.
   const who:Record<string,unknown>={};
   if(v("appliesToSex")){if(v("appliesToSex")!=="MALE"&&v("appliesToSex")!=="FEMALE")return null;who.appliesToSex=v("appliesToSex");}
   for(const k of ["ageFromDays","ageToDays"])if(v(k)){if(!/^\d{1,5}$/.test(v(k))||Number(v(k))>55000)return null;who[k]=Number(v(k));}
   if(who.ageFromDays!==undefined&&who.ageToDays!==undefined&&Number(who.ageFromDays)>Number(who.ageToDays))return null;
   // The value of a critical limit itself raises the alert ("or less", "or more"), only for a limit that is given.
   const own=kind==="CRITICAL_LIMIT"?Object.fromEntries([["includesLower",bounds.lowerBound],["includesUpper",bounds.upperBound]].filter(([k,x])=>x&&v(k as string)==="true").map(([k])=>[k,true])):{};
   return b&&Object.keys(bounds).length?{...b,...bounds,...who,...own,sourceRef}:null;
  }
  case "REJECTION_REASON":{const b=take(["reasonCode","display"]);return b?{...b,sourceRef}:null;}
  case "ESCALATION_TIMER":{
   const seconds=Number(v("timerSeconds")),escalateToRoleCode=v("escalateToRoleCode");
   return Number.isInteger(seconds)&&seconds>0&&escalateToRoleCode?{timerSeconds:seconds,escalateToRoleCode,sourceRef}:null;
  }
 }
}
