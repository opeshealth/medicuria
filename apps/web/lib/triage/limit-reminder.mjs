import {VITAL_FIELDS} from "../triage-vitals.mjs";
/**
 * Which readings are outside the hospital's own critical limits. No limit is known here: they are all read from the hospital's settings, and a
 * reading without a limit for exactly its code and unit is never judged. A half-typed or impossible number is left out.
 */
/** The limits for this age: for a code and unit the one entered for the age, else the one for every age; when the age is unknown and only limits by age exist, all of them. As the service (CriticalLimits.forAge). */
export function limitsForAge(limits,months){
 const by=new Map();for(const l of limits){const k=l.code+"|"+l.unit;by.set(k,[...(by.get(k)??[]),l]);}
 return [...by.values()].flatMap(same=>{
  const every=same.filter(l=>typeof l.ageFromMonths!=="number"),aged=typeof months==="number"?same.filter(l=>typeof l.ageFromMonths==="number"&&months>=l.ageFromMonths&&months<l.ageToMonths):[];
  return aged.length?aged:every.length?every:typeof months==="number"?[]:same;
 });
}
/** @param {{code:string,unit:string,lower:string|null,upper:string|null,ageFromMonths?:number|null,ageToMonths?:number|null}[]} all @param {{code:string,unit:string,value:string}[]} readings @param {number|null} [months] */
export function outsideLimits(all,readings,months=null){
 const limits=limitsForAge(all,months);
 return readings.filter(r=>{
  const n=Number(String(r.value??"").trim().replace(",","."));
  const f=VITAL_FIELDS.find(x=>x.code===r.code||(x.code==="SPO2"&&r.code.startsWith("SPO2_")));
  if(!String(r.value??"").trim()||!Number.isFinite(n)||(f&&(n<f.min||n>f.max)))return false;
  return limits.some(l=>(l.code===r.code||(l.code==="SPO2"&&r.code.startsWith("SPO2_")))&&l.unit===r.unit&&((l.lower!==null&&n<Number(l.lower))||(l.upper!==null&&n>Number(l.upper))));
 });
}
export const LIMIT_REMINDER_TEXT=Object.freeze({
 en:{outside:"Outside the hospital's limits: {l}",act:"Signing also alerts the doctor on duty. Do not wait for it: press Escalate now or call the doctor.",
  none:"Critical limits are not set, so signing alerts nobody. When a value worries you, press Escalate now or call the doctor.",
  inside:"Within the hospital's critical limits, signing alerts nobody. When a value worries you, press Escalate now or call the doctor.",
  unread:"The hospital's limits could not be read. When a value worries you, press Escalate now or call the doctor.",
  button:"Escalate now",busy:"Sending…",done:"Escalated. The doctor on duty is being told. If nobody comes, call the doctor.",failed:"It is not confirmed that the doctor was told. Call the doctor now.",reason:"Escalated by the nurse at triage"},
 fr:{outside:"Hors des limites de l’hôpital : {l}",act:"La signature alerte aussi le médecin de garde. N’attendez pas : appuyez sur Escalader maintenant ou appelez le médecin.",
  none:"Les limites critiques ne sont pas définies : la signature n’alerte personne. Si une valeur vous inquiète, appuyez sur Escalader maintenant ou appelez le médecin.",
  inside:"Dans les limites critiques de l’hôpital, la signature n’alerte personne. Si une valeur vous inquiète, appuyez sur Escalader maintenant ou appelez le médecin.",
  unread:"Les limites de l’hôpital n’ont pas pu être lues. Si une valeur vous inquiète, appuyez sur Escalader maintenant ou appelez le médecin.",
  button:"Escalader maintenant",busy:"Envoi…",done:"Escalade envoyée. Le médecin de garde est en cours d’information. Si personne ne vient, appelez le médecin.",failed:"Rien ne confirme que le médecin a été prévenu. Appelez le médecin maintenant.",reason:"Escalade par l’infirmier ou l’infirmière au triage"}
});
