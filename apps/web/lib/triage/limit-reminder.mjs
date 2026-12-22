import {VITAL_FIELDS} from "../triage-vitals.mjs";
/**
 * Which readings are outside the hospital's own critical limits. No limit is known here: they are all read from the hospital's settings, and a
 * reading without a limit for exactly its code and unit is never judged. A half-typed or impossible number is left out.
 */
/** @param {{code:string,unit:string,lower:string|null,upper:string|null}[]} limits @param {{code:string,unit:string,value:string}[]} readings */
export function outsideLimits(limits,readings){
 return readings.filter(r=>{
  const n=Number(String(r.value??"").trim().replace(",","."));
  const f=VITAL_FIELDS.find(x=>x.code===r.code||(x.code==="SPO2"&&r.code.startsWith("SPO2_")));
  if(!String(r.value??"").trim()||!Number.isFinite(n)||(f&&(n<f.min||n>f.max)))return false;
  return limits.some(l=>l.code===r.code&&l.unit===r.unit&&((l.lower!==null&&n<Number(l.lower))||(l.upper!==null&&n>Number(l.upper))));
 });
}
export const LIMIT_REMINDER_TEXT=Object.freeze({
 en:{outside:"Outside the hospital's limits: {l}",act:"Signing does not alert the doctor. Press Escalate now or call the doctor.",
  none:"The system does not judge these values. When a value worries you, press Escalate now or call the doctor.",
  inside:"Signing does not alert the doctor. When a value worries you, press Escalate now or call the doctor.",
  unread:"The hospital's limits could not be read. When a value worries you, press Escalate now or call the doctor.",
  button:"Escalate now",busy:"Sending…",done:"Escalated. The doctor on duty is being told. If nobody comes, call the doctor.",failed:"It is not confirmed that the doctor was told. Call the doctor now.",reason:"Escalated by the nurse at triage"},
 fr:{outside:"Hors des limites de l’hôpital : {l}",act:"La signature n’alerte pas le médecin. Appuyez sur Escalader maintenant ou appelez le médecin.",
  none:"Le système ne juge pas ces valeurs. Si une valeur vous inquiète, appuyez sur Escalader maintenant ou appelez le médecin.",
  inside:"La signature n’alerte pas le médecin. Si une valeur vous inquiète, appuyez sur Escalader maintenant ou appelez le médecin.",
  unread:"Les limites de l’hôpital n’ont pas pu être lues. Si une valeur vous inquiète, appuyez sur Escalader maintenant ou appelez le médecin.",
  button:"Escalader maintenant",busy:"Envoi…",done:"Escalade envoyée. Le médecin de garde est en cours d’information. Si personne ne vient, appelez le médecin.",failed:"Rien ne confirme que le médecin a été prévenu. Appelez le médecin maintenant.",reason:"Escalade par l’infirmier ou l’infirmière au triage"}
});
