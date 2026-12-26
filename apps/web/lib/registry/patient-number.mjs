// The hospital patient number (SPH-0000123), the one place that knows how a page shows it and finds a patient by it.
// The number is given by the registry when a patient is registered (clinical service, V1380). It is never made here and never the first characters of
// the internal reference. The registry sends it with the patient's name to the people who may see the patient: what no reply gave is not shown.
// It is a hospital record number, not the national Health ID.

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMBER=/^[A-Z0-9]{1,6}-\d{5,18}$/;
const MAX=5000;
/** Patient reference -> number, in this page's memory only: never in storage, never on the server, emptied when the session ends. */
const known=new Map();
export function forgetPatientNumbers(){known.clear();}
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")window.addEventListener("medicuria:session-reset",forgetPatientNumbers);

/**
 * Keeps the numbers a reply carries, wherever they stand in it: patientId with patientNumber (or recordNumber), and pairs such as
 * motherPatientId with motherPatientNumber. A reply without numbers changes nothing.
 */
export function rememberPatientNumbers(reply){
 if(typeof window==="undefined")return;
 const visit=(v,depth)=>{
  if(!v||typeof v!=="object"||depth>5)return;
  if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return;}
  for(const [key,value] of Object.entries(v)){
   if(value&&typeof value==="object"){visit(value,depth+1);continue;}
   if(!/patientId$/i.test(key)||typeof value!=="string"||!UUID.test(value))continue;
   const number=v[key.slice(0,-2)+"Number"]??(key==="patientId"?v.recordNumber:undefined);
   if(typeof number!=="string"||!NUMBER.test(number))continue;
   known.set(value.toLowerCase(),number);
   if(known.size>MAX)known.delete(known.keys().next().value);
  }
 };
 visit(reply,0);
}
/** The patient's hospital number, or "" when this person has not been given it. */
export function patientNumber(patientId){return typeof patientId==="string"?known.get(patientId.toLowerCase())??"":"";}
/** The number for a list, a banner or a paper: a dash when it is not known, never a piece of the internal reference. */
export function shownPatientNumber(patientId){return patientNumber(patientId)||"—";}

/** A short code for things that are not patients (a request, a dose, a bill): the first eight characters of their reference. */
export function shortCode(id){return typeof id==="string"?id.slice(0,8).toUpperCase():"";}

/** One spelling of a number, so sph 123, SPH123 and SPH-0000123 are the same. "" when the text is not a whole number with its prefix. */
function spelling(text){
 const m=/^([A-Z0-9]{1,6})-0*(\d{1,18})$|^([A-Z]{1,6})0*(\d{1,18})$/.exec(String(text??"").toUpperCase().replace(/[\u2010-\u2015\u2212]/g,"-").replace(/\s+/g,""));
 return m?(m[1]??m[3])+"|"+(m[2]??m[4]):"";
}
/**
 * What to ask the registry when the words typed or scanned are a patient number, else null. Digits alone are a number when they are too short for a
 * telephone or start with the zeros of a number (123, 0000123); the registry reads the words, the zeros and the dash do not matter.
 */
export function patientNumberSearch(raw){
 const words=String(raw??"").trim().replace(/\s+/g," ");
 if(!words||words.length>40)return null;
 if(/^\d+$/.test(words))return /[1-9]/.test(words)&&/^(\d{1,5}|0\d{5,6}|00\d{4,8})$/.test(words)?{patientNumber:words}:null;
 // The eight characters printed on papers made before the numbers: still searched as such.
 if(/^[0-9a-f]{8}$/i.test(words))return null;
 return /^(?=[a-z0-9]*[a-z])[a-z0-9]{1,6} ?[-\u2010-\u2015\u2212] ?\d{1,18}$/i.test(words)||/^[a-z]{1,6} ?\d{1,18}$/i.test(words)?{patientNumber:words}:null;
}
/** The patient a scanned or typed whole number stands for, among the patients this page has read; null when it is none of them. */
export function patientOfNumber(raw){
 const wanted=spelling(raw);
 if(!wanted)return null;
 const found=[...known].filter(([,number])=>spelling(number)===wanted);
 return found.length===1?found[0][0]:null;
}
/** True when both texts are the same whole patient number, however it is spelled. */
export function samePatientNumber(a,b){const x=spelling(a);return x!==""&&x===spelling(b);}
/** True when the text is a whole patient number with its prefix, whoever it belongs to. */
export function isPatientNumber(raw){return spelling(raw)!=="";}
