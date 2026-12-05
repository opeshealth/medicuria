/**
 * M03-S03 triage vital signs: field definitions, plausible-range checks and mapping to the existing OBSERVATION_RECORD
 * command shape {id,code,value,unit,takenAt}. Ranges only catch typing errors; they are not clinical thresholds and
 * nothing here scores or prioritises. The server remains the authority and re-validates every observation.
 */
export const VITAL_FIELDS=Object.freeze([
 {key:"systolic",code:"BP_SYSTOLIC",unit:"mmHg",min:40,max:300,step:1},
 {key:"diastolic",code:"BP_DIASTOLIC",unit:"mmHg",min:20,max:200,step:1},
 {key:"heartRate",code:"HEART_RATE",unit:"/min",min:20,max:300,step:1},
 {key:"respRate",code:"RESPIRATORY_RATE",unit:"/min",min:4,max:80,step:1},
 {key:"spo2",code:"SPO2",unit:"%",min:50,max:100,step:1},
 {key:"temperature",code:"BODY_TEMPERATURE",unit:"°C",min:30,max:45,step:0.1},
 {key:"gcs",code:"GCS_TOTAL",unit:"/15",min:3,max:15,step:1},
 {key:"pain",code:"PAIN_SCORE",unit:"/10",min:0,max:10,step:1},
 {key:"glucose",code:"BLOOD_GLUCOSE",unit:"mmol/L",min:0.5,max:50,step:0.1},
 {key:"weight",code:"BODY_WEIGHT",unit:"kg",min:0.3,max:400,step:0.1}
]);
export const AVPU=Object.freeze(["A","V","P","U"]);
export const OXYGEN=Object.freeze(["ROOM_AIR","SUPPLEMENTAL_OXYGEN"]);
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** Reads ?patient=&case= from a query string; returns null unless both are lowercase-normalised UUIDs. */
export function readDeepLink(search){
 let p;try{p=new URLSearchParams(String(search??""));}catch{return null;}
 const patientId=(p.get("patient")??"").trim().toLowerCase(),caseId=(p.get("case")??"").trim().toLowerCase();
 return UUID_RE.test(patientId)&&UUID_RE.test(caseId)?{patientId,caseId}:null;
}
const NUM=/^\d{1,3}(?:[.,]\d{1,2})?$/;

/** Returns {errors:{key:code}, observations:[...]} . Error codes: range, integer, number, pair, oxygen, time, empty. */
export function buildObservations(form,now=new Date(),makeId=()=>crypto.randomUUID()){
 const errors={};const obs=[];
 let takenAt;
 if(!form.takenAt||!String(form.takenAt).trim())takenAt=now.toISOString();
 else{const d=new Date(form.takenAt);if(!Number.isFinite(d.getTime())||d.getTime()>now.getTime()+60000)errors.takenAt="time";else takenAt=d.toISOString();}
 const values={};
 for(const f of VITAL_FIELDS){
  const raw=String(form[f.key]??"").trim();
  if(!raw)continue;
  if(!NUM.test(raw)){errors[f.key]="number";continue;}
  const n=Number(raw.replace(",","."));
  if(f.step===1&&!Number.isInteger(n)){errors[f.key]="integer";continue;}
  if(n<f.min||n>f.max){errors[f.key]="range";continue;}
  values[f.key]=n;
 }
 const hasSys=String(form.systolic??"").trim()!=="",hasDia=String(form.diastolic??"").trim()!=="";
 if(hasSys!==hasDia)errors[hasSys?"diastolic":"systolic"]="pair";
 else if(values.systolic!==undefined&&values.diastolic!==undefined&&values.diastolic>=values.systolic)errors.diastolic="pair";
 if(String(form.spo2??"").trim()&&!OXYGEN.includes(form.oxygen))errors.oxygen="oxygen";
 if(form.avpu&&!AVPU.includes(form.avpu))errors.avpu="range";
 if(Object.keys(errors).length)return {errors,observations:[]};
 for(const f of VITAL_FIELDS){
  if(values[f.key]===undefined)continue;
  const code=f.key==="spo2"?(form.oxygen==="ROOM_AIR"?"SPO2_ROOM_AIR":"SPO2_ON_OXYGEN"):f.code;
  obs.push({id:makeId(),code,value:String(values[f.key]),unit:f.unit,takenAt});
 }
 if(form.avpu)obs.push({id:makeId(),code:"AVPU",value:form.avpu,unit:"AVPU",takenAt});
 if(!obs.length)return {errors:{form:"empty"},observations:[]};
 return {errors:{},observations:obs};
}
