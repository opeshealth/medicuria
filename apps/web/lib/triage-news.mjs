import {calculateNews2} from "../components/dashboards/kit/clinical-scores.ts";
/**
 * NEWS2 from the vital signs recorded at triage, the same way for the nurse and for the doctor. It is a guide shown with the standard
 * Royal College of Physicians response; it never sets a priority or moves a patient by itself. A clinician decides.
 * Owner decision 2026-12-12: an emergency or urgent score must prompt the nurse to escalate at once, and the doctor must see the score.
 *
 * Input: the latest reading of each code, as {code,value} (value a number or a numeric string; AVPU a letter).
 * Returns null when no scored sign was recorded, otherwise {total, band, extreme, response, points}:
 *  - response "emergency": total 7 or more (emergency response)
 *  - response "urgent": total 5 or 6, or any single sign scoring 3 (urgent response)
 *  - response "ward": total 1 to 4 (assessment by a registered nurse)
 *  - response "routine": total 0
 *  - points: the NEWS2 points of each recorded code, so each value can be marked where it is shown.
 */
const AVPU=new Set(["A","C","V","P","U"]);
const number=v=>{if(typeof v==="number")return Number.isFinite(v)?v:null;const s=String(v??"").trim().replace(",",".");return /^-?\d+(?:\.\d+)?$/.test(s)?Number(s):null;};
const SINGLE={RESPIRATORY_RATE:"respiratoryRate",HEART_RATE:"heartRate",BP_SYSTOLIC:"systolicBp",BODY_TEMPERATURE:"temperatureC",SPO2:"spo2",SPO2_ROOM_AIR:"spo2",SPO2_ON_OXYGEN:"spo2"};

/** The NEWS2 points of one reading on its own; 0 for a sign NEWS2 does not score or a value that is not a number. */
export function newsPointsOf(code,value){
 if(code==="AVPU")return AVPU.has(String(value))?calculateNews2({avpu:String(value)}).total:0;
 const key=SINGLE[code],n=number(value);
 if(!key||n===null)return 0;
 return calculateNews2({[key]:n}).total;
}

/** The sign a code belongs to: room-air and on-oxygen saturation are one sign. */
export function newsSign(code){return SINGLE[code]==="spo2"?"SPO2":code;}

/** One reading per sign: the newest by time taken, or the later one in the list when a time is missing. */
function newestPerSign(rows){
 const at=r=>{const t=Date.parse(r?.takenAt);return Number.isFinite(t)?t:-Infinity;};
 const kept=new Map();
 for(const r of rows){const k=newsSign(r.code),old=kept.get(k);if(!old||at(r)>=at(old))kept.set(k,r);}
 return [...kept.values()];
}

/** NEWS2 is made for adults: the Royal College of Physicians excludes under-16s and pregnancy. An age that is not recorded does not exclude it. */
export const NEWS_FROM_AGE=16;
export const newsApplies=who=>!(who?.pregnant===true||Number.isInteger(who?.age)&&who.age<NEWS_FROM_AGE);
export const NEWS_NOT_FOR=Object.freeze({en:"NEWS2 does not apply under 16 years or in pregnancy. Judge the readings yourself.",fr:"NEWS2 ne s’applique pas avant 16 ans ni pendant la grossesse. Jugez les mesures vous-même."});
/** A pregnancy is asked of women and girls from 12 to 55 years, as on the triage card. */
export const pregnancyAsked=who=>/^f/i.test(who?.sex??"")&&Number.isInteger(who?.age)&&who.age>=12&&who.age<=55;
const PREGNANT_LINE=/(^|\n)(?:Pregnant|Enceinte) ?: *(Not known|Ne sait pas|Yes|Oui|Non|No)\b[^\n]*/i;
/** The answer in a triage note ("Pregnant: Yes" / "Enceinte : Oui"): "yes", "no", "unknown", or "" when it was not asked. */
export function pregnancyInNote(note){const m=PREGNANT_LINE.exec(String(note??""));return !m?"":/^(yes|oui)$/i.test(m[2])?"yes":/^(no|non)$/i.test(m[2])?"no":"unknown";}
/** The note with this answer: replaced where it stands, added at the end otherwise. */
export function noteWithPregnancy(note,answer,lang){
 const words={yes:["Yes","Oui"],no:["No","Non"],unknown:["Not known","Ne sait pas"]}[answer],text=String(note??"");
 if(!words||pregnancyInNote(text)===answer)return text;
 const line=lang==="fr"?"Enceinte : "+words[1]:"Pregnant: "+words[0];
 return PREGNANT_LINE.test(text)?text.replace(PREGNANT_LINE,(_,start)=>start+line):text?text+"\n"+line:line;
}
/** @param who {age, pregnant} when known: no score is given to a patient NEWS2 is not made for. */
export function triageNews(readings,who){
 if(!newsApplies(who))return null;
 const rows=newestPerSign(Array.isArray(readings)?readings.filter(r=>r&&typeof r.code==="string"):[]);
 const input={},points={};
 for(const r of rows){
  const p=newsPointsOf(r.code,r.value);
  if(r.code==="AVPU"&&AVPU.has(String(r.value)))input.avpu=String(r.value);
  else if(SINGLE[r.code]&&number(r.value)!==null){
   input[SINGLE[r.code]]=number(r.value);
   if(r.code==="SPO2_ON_OXYGEN")input.onSupplementalOxygen=true;
  }else continue;
  points[r.code]=p;
 }
 if(Object.keys(points).length===0)return null;
 const news=calculateNews2(input);
 const response=news.total>=7?"emergency":news.total>=5||news.hasExtremeSingleParameter?"urgent":news.total>=1?"ward":"routine";
 return {total:news.total,band:news.band,extreme:news.hasExtremeSingleParameter,response,points};
}

/** Words for each response, English and French, for the nurse's prompt and the doctor's view. */
export const NEWS_RESPONSE=Object.freeze({
 emergency:{en:"Emergency: NEWS2 of 7 or more. Escalate now and have the patient seen at once.",fr:"Urgence : NEWS2 de 7 ou plus. Escaladez maintenant et faites voir le patient immédiatement."},
 urgent:{en:"Urgent: NEWS2 of 5 or 6, or one sign in the danger range. Escalate and have a doctor review now.",fr:"Urgent : NEWS2 de 5 ou 6, ou un signe en zone de danger. Escaladez et faites examiner par un médecin maintenant."},
 ward:{en:"Low risk: NEWS2 of 1 to 4. Keep observing; reassess if anything changes.",fr:"Risque faible : NEWS2 de 1 à 4. Poursuivez la surveillance ; réévaluez au moindre changement."},
 routine:{en:"No early-warning points.",fr:"Aucun point d’alerte précoce."}
});
