import {uuidV4} from "./uuid.ts";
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
 {key:"weight",code:"BODY_WEIGHT",unit:"kg",min:0.3,max:400,step:0.1},
 {key:"height",code:"BODY_HEIGHT",unit:"cm",min:20,max:250,step:0.1},
 {key:"oxygenFlow",code:"OXYGEN_FLOW_RATE",unit:"L/min",min:0.1,max:70,step:0.1}
]);
/** Arithmetic only, for display: kg / m². Null unless both measurements are plausible numbers. Never stored or scored. */
export function bodyMassIndex(weight,height){
 const read=(raw,key)=>{const f=VITAL_FIELDS.find(x=>x.key===key),s=String(raw??"").trim();if(!NUM.test(s))return null;const n=Number(s.replace(",","."));return n>=f.min&&n<=f.max?n:null;};
 const w=read(weight,"weight"),h=read(height,"height");
 return w===null||h===null?null:Math.round(w/(h/100)**2*10)/10;
}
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

/** Returns {errors:{key:code}, observations:[...]} . Error codes: range, integer, number, pair, oxygen, flow, time, arrival, empty. */
/** The signs whose value may lie outside the typing-error range when the person confirms it: a patient in arrest has a pulse of 0. */
export const CONFIRMABLE=Object.freeze(["systolic","diastolic","heartRate","respRate","spo2","temperature"]);
/**
 * The readings no living person can have (launch test T1: a temperature of 55 was recorded once "confirmed"). Limits of the body and of the
 * instruments, the same in every hospital, so not settings; the service refuses the same figures (PossibleVitals.java). Between these limits
 * and the typing-error range a value is unusual and can be confirmed: a pulse of 0 in an arrest, a temperature of 26 after a night outside,
 * a newborn in distress who breathes 96 times a minute.
 */
/** @type {Readonly<Record<string,{min:number,max:number}>>} */
export const POSSIBLE=Object.freeze({temperature:{min:20,max:45},systolic:{min:0,max:300},diastolic:{min:0,max:200},heartRate:{min:0,max:300},respRate:{min:0,max:150},spo2:{min:0,max:100}});
/** Whether a typed vital sign is a number no living person can have. An empty or unreadable entry is not judged here. */
export function impossible(key,raw){
 const p=POSSIBLE[key],s=String(raw??"").trim().replace(",",".");
 if(!p||!s)return false;
 const n=Number(s);
 return Number.isFinite(n)&&(n<p.min||n>p.max);
}
/** Whether "Confirm this value" is offered: a whole reading outside the typing-error range that a living person can still have. */
export function canConfirm(key,raw){
 const f=VITAL_FIELDS.find(x=>x.key===key),s=String(raw??"").trim();
 if(!f||!CONFIRMABLE.includes(key)||!NUM.test(s))return false;
 const n=Number(s.replace(",","."));
 return (f.step!==1||Number.isInteger(n))&&(n<f.min||n>f.max)&&!impossible(key,s);
}
/** Why a sign was not measured: the reason is stored in words with the triage (MEASUREMENT_DECLINED); a value is never invented. */
export const NOT_MEASURED=Object.freeze([
 {why:"UNOBTAINABLE",en:"No reading obtained, patient too ill",fr:"Aucune mesure obtenue, patient trop malade"},
 {why:"EQUIPMENT",en:"Equipment missing or not working",fr:"Matériel absent ou en panne"},
 {why:"RESTLESS",en:"Patient restless or crying",fr:"Patient agité ou en pleurs"},
 {why:"REFUSED",en:"Patient refused",fr:"Refus du patient"},
]);
/**
 * confirmed: field keys whose unusual value the person confirmed; notMeasured: field keys recorded as not measurable (so one blood pressure
 * figure may stand alone).
 * @param {Record<string,string>} form @param {Date} [now] @param {() => string} [makeId] @param {string|null} [arrivedAt]
 * @param {{confirmed?:readonly string[],notMeasured?:readonly string[]}} [opts]
 */
export function buildObservations(form,now=new Date(),makeId=()=>uuidV4(),arrivedAt=null,opts={}){
 const confirmed=opts.confirmed??[],notMeasured=opts.notMeasured??[];
 const errors={};const obs=[];
 let takenAt;
 if(!form.takenAt||!String(form.takenAt).trim())takenAt=now.toISOString();
 else{const d=new Date(form.takenAt);if(!Number.isFinite(d.getTime())||d.getTime()>now.getTime()+60000)errors.takenAt="time";else takenAt=d.toISOString();}
 // The server refuses a measurement taken before arrival. The time input has minute precision, so the arrival minute itself counts as arrival.
 const arrived=arrivedAt?Date.parse(arrivedAt):NaN;
 // The service keeps the arrival to the microsecond and this browser reads milliseconds: a cut-off arrival time would lie before the arrival and be
 // refused, so the arrival is then sent exactly as the service wrote it.
 if(takenAt&&Number.isFinite(arrived)&&Date.parse(takenAt)<=arrived){
  if(Date.parse(takenAt)>=Math.floor(arrived/60000)*60000)takenAt=/\.\d{4,}Z$/.test(arrivedAt)?arrivedAt:new Date(arrived).toISOString();else errors.takenAt="arrival";
 }
 const values={};
 for(const f of VITAL_FIELDS){
  const raw=String(form[f.key]??"").trim();
  if(!raw)continue;
  if(!NUM.test(raw)){errors[f.key]="number";continue;}
  const n=Number(raw.replace(",","."));
  if(f.step===1&&!Number.isInteger(n)){errors[f.key]="integer";continue;}
  if((n<f.min||n>f.max)&&!(confirmed.includes(f.key)&&canConfirm(f.key,raw))){errors[f.key]="range";continue;}
  values[f.key]=n;
 }
 const hasSys=String(form.systolic??"").trim()!=="",hasDia=String(form.diastolic??"").trim()!=="";
 if(hasSys!==hasDia&&!notMeasured.includes(hasSys?"diastolic":"systolic"))errors[hasSys?"diastolic":"systolic"]="pair";
 else if(values.systolic!==undefined&&values.diastolic!==undefined&&values.diastolic>=values.systolic&&!(values.systolic===0&&values.diastolic===0))errors.diastolic="pair";
 if(String(form.spo2??"").trim()&&!OXYGEN.includes(form.oxygen))errors.oxygen="oxygen";
 if(String(form.oxygenFlow??"").trim()&&form.oxygen!=="SUPPLEMENTAL_OXYGEN")errors.oxygenFlow="flow";
 if(form.avpu&&!AVPU.includes(form.avpu))errors.avpu="range";
 if(Object.keys(errors).length)return {errors,observations:[]};
 for(const f of VITAL_FIELDS){
  if(values[f.key]===undefined)continue;
  const code=f.key==="spo2"?(form.oxygen==="ROOM_AIR"?"SPO2_ROOM_AIR":"SPO2_ON_OXYGEN"):f.code;
  obs.push({id:makeId(),code,value:String(values[f.key]),unit:f.unit,takenAt});
 }
 if(form.avpu)obs.push({id:makeId(),code:"AVPU",value:form.avpu,unit:"AVPU",takenAt});
 if(!obs.length&&!notMeasured.length)return {errors:{form:"empty"},observations:[]};
 return {errors:{},observations:obs};
}
