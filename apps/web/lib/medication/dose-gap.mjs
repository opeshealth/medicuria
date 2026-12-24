/** The time between the new time of a missed dose and the dose that follows it, in words. The doctor decides; this only says it clearly. */
export const GAP_REASON_MAX=300;
/** Whole minutes from the new time to the next dose, rounded down; null when there is no next dose, no valid time, or the new time is not before it. */
export function gapMinutes(newTime,nextDoseAt){
 const from=Date.parse(newTime??""),to=Date.parse(nextDoseAt??"");
 return Number.isFinite(from)&&Number.isFinite(to)&&to>from?Math.floor((to-from)/60000):null;
}
export function gapWords(minutes,fr){
 const h=Math.floor(minutes/60),m=minutes%60,hours=h+(fr?(h>1?" heures":" heure"):(h===1?" hour":" hours")),mins=m+(fr?(m>1?" minutes":" minute"):(m===1?" minute":" minutes"));
 return h===0?mins:m===0?hours:hours+(fr?" et ":" and ")+mins;
}
export const gapReasonReady=reason=>{const n=String(reason??"").trim().length;return n>=2&&n<=GAP_REASON_MAX;};
