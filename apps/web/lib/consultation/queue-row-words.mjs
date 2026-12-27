import {SEX_WORDS} from "../registry/sex-words.mjs";
/**
 * Words of one row of the doctor's patient queue, as the owner's approved drawing writes them (2-doctor.html, 13 December 2026).
 * Display only: every value comes from the queue read (clinical-core); nothing is decided here.
 */

/**
 * The waiting time in parts, so a cell can keep each part on one line and wrap between parts, never inside one:
 * under an hour "28 min"; under a day "2 h 15 min" (the minutes left out when there are none); a day or more "5 d" (French "5 j").
 * A missing or impossible value gives no parts (the row shows a dash).
 * @param {number|null|undefined} minutes
 * @param {"en"|"fr"} [lang]
 * @returns {{value:number,unit:string}[]}
 */
export function waitParts(minutes,lang="en"){
 if(!Number.isInteger(minutes)||minutes<0)return [];
 if(minutes<60)return [{value:minutes,unit:"min"}];
 if(minutes<24*60){const h=Math.floor(minutes/60),m=minutes%60;return m?[{value:h,unit:"h"},{value:m,unit:"min"}]:[{value:h,unit:"h"}];}
 return [{value:Math.floor(minutes/(24*60)),unit:lang==="fr"?"j":"d"}];
}

/** The same waiting time as one phrase, for a sentence or a screen reader: "2 h 15 min", "5 d". */
export function waitPhrase(minutes,lang="en"){
 return waitParts(minutes,lang).map(p=>p.value+" "+p.unit).join(" ");
}

/**
 * An age in words, for every page that names a patient: months under two years, as the pharmacy writes them (ageWords in pharmacy/dose-line.mjs), else years;
 * "(est.)" when nobody knows the birth date. "" when no age is known. ageMonths is given only for a birth date less than 24 months ago.
 * @param {{ageYears?:number|null,ageMonths?:number|null,ageEstimated?:boolean}|null|undefined} is
 * @param {"en"|"fr"} [lang]
 */
export function ageLine(is,lang="en"){
 const fr=lang==="fr",m=is?.ageMonths,y=is?.ageYears;
 if(Number.isInteger(m)&&m>=0&&m<24)return m+" "+(fr?"mois":m===1?"month":"months");
 if(!Number.isInteger(y)||y<0)return "";
 return y+" "+(fr?(y===1?"an":"ans"):(y===1?"year":"years"))+(is.ageEstimated===true?(fr?" (estimé)":" (est.)"):"");
}
/** The same for a patient read from the registry (PatientIdentity of the shared pickers, whose years are called age). */
export const identityAge=(who,lang="en")=>who&&!who.loading?ageLine({ageYears:who.age,ageMonths:who.ageMonths,ageEstimated:who.ageEstimated},lang):"";
const SEX=SEX_WORDS;
/**
 * The line under the patient's name, drawn "Female · 34 years": the sex, then the age, then the day's queue number when the
 * server sends one (the number the doctor calls; owner flow 2026-12-09). Each part is left out when it was not sent; a sex other than
 * male or female is never shown (AGENTS.md 1).
 * @param {{administrativeSex?:string|null,ageYears?:number|null,ageMonths?:number|null,ageEstimated?:boolean,queueNumber?:number|string|null}|null|undefined} entry
 * @param {"en"|"fr"} [lang]
 */
export function rowFacts(entry,lang="en"){
 if(!entry||typeof entry!=="object")return "";
 const fr=lang==="fr",parts=[];
 const sex=typeof entry.administrativeSex==="string"?entry.administrativeSex.trim().toLowerCase():"";
 if(sex&&Object.hasOwn(SEX,sex))parts.push(SEX[sex][fr?1:0]);
 const age=ageLine(entry,lang);if(age)parts.push(age);
 const n=entry.queueNumber;
 const number=Number.isInteger(n)&&n>0?String(n):typeof n==="string"&&n.trim()?n.trim():null;
 if(number)parts.push((fr?"N° ":"No. ")+number);
 return parts.join(" · ");
}
