/**
 * The usual range of a vital sign for the patient's age, for the "outside the normal range" line of the triage cards. Nothing here is a critical limit
 * and nothing stops a signature by itself.
 *  - 13 years and over: the adult range of the approved drawing; 2 to 12 years: its child range.
 *  - Under 2 years the drawing has no range for pulse and blood pressure. The pulse follows the reference card of the WHO Emergency Unit Form (100 to 160 in
 *    the first year, 90 to 150 from 1 to 3 years). For blood pressure that card gives only a lowest value, so no range is claimed: the triage card says so.
 *  - All of these are standard values, to be confirmed by the medical director (setting vitalRanges). Sources: the module page of triage.
 *  - Breathing under 5 years: the fast-breathing cut-offs of the WHO IMCI chart booklet (60 a minute under 2 months, 50 from 2 to 11 months, 40 from
 *    12 months to 5 years). Temperature and oxygen saturation keep the drawing's range at every age.
 *  - A range the hospital entered (setting vitalRanges, "SIGN:fromMonths:toMonths:low:high") comes before all of these.
 *  - Pregnancy: the drawing has no range, so none is claimed. The hospital's own line ("SIGN:PREGNANT:low:high") is used when it entered one; otherwise a
 *    reading outside the adult range is still named, with the words that this range is not made for pregnancy, and the nurse decides.
 */
import {hospitalDay} from "../facility-format.ts";

const CHILD_FROM=24,ADULT_FROM=156;
const ADULT={TEMP:[36,37.9],BPS:[100,139],BPD:[60,89],HR:[60,100],RR:[12,20],SPO2:[95,100]};
const CHILD={TEMP:[36,37.9],BPS:[90,120],BPD:[55,80],HR:[70,120],RR:[18,30],SPO2:[95,100]};
const INFANT_HR=[100,160],TODDLER_HR=[90,150];
const SIGN={t:"TEMP",sys:"BPS",dia:"BPD",hr:"HR",rr:"RR",o2:"SPO2"};
/** Age in whole months at the hospital's date: from the birth date, else from the age in years; null when neither is recorded. */
export function ageInMonths(who,now=new Date()){
 const born=typeof who?.dob==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(who.dob)?who.dob.split("-").map(Number):null;
 if(born){
  const day=hospitalDay(now).split("-").map(Number),m=(day[0]-born[0])*12+day[1]-born[1]-(day[2]<born[2]?1:0);
  return m>=0?m:null;
 }
 return Number.isInteger(who?.age)&&who.age>=0?who.age*12:null;
}
/** The hospital's own line for this sign and age, or null. */
function own(lines,sign,months){
 for(const line of Array.isArray(lines)?lines:[]){
  const [s,from,to,low,high]=String(line).split(":");
  if(from==="PREGNANT")continue;
  if(s===sign&&months>=Number(from)&&months<Number(to)&&Number.isFinite(Number(low))&&Number.isFinite(Number(high)))return [Number(low),Number(high)];
 }
 return null;
}
/** The hospital's own line for this sign in pregnancy, or null. */
function ownPregnant(lines,sign){
 for(const line of Array.isArray(lines)?lines:[]){
  const [s,who,low,high]=String(line).split(":");
  if(s===sign&&who==="PREGNANT"&&Number.isFinite(Number(low))&&Number.isFinite(Number(high)))return [Number(low),Number(high)];
 }
 return null;
}
/** [low, high] for a field of the card (t, sys, dia, hr, rr, o2); null: no range is set for this age. An age that is not recorded reads as adult, as drawn. */
export function usualRange(id,months,lines=[]){
 const sign=SIGN[id];if(!sign)return null;
 const m=months??ADULT_FROM,set=own(lines,sign,m);
 if(set)return set;
 if(m>=ADULT_FROM)return ADULT[sign];
 if(sign==="RR"&&m<60)return [m>=CHILD_FROM?CHILD.RR[0]:0,m<2?59:m<12?49:39];
 if(sign==="HR"&&m<CHILD_FROM)return m<12?INFANT_HR:TODDLER_HR;
 if(m>=CHILD_FROM||sign==="TEMP"||sign==="SPO2")return CHILD[sign];
 return null;
}
const number=v=>{const s=String(v??"").trim().replace(",",".");return /^\d+(\.\d+)?$/.test(s)?Number(s):null;};
/**
 * The fields whose typed value lies outside its range, and those with a value but no range for the age. For a pregnant patient notMade names those of
 * the outside fields that were compared with a range not made for pregnancy: they warn, and do not decide the priority.
 */
export function judgeVitals(form,months,lines=[],pregnant=false){
 const outside=[],unset=[],notMade=[];
 for(const id of Object.keys(SIGN)){
  const n=number(form?.[id]);if(n===null)continue;
  const set=pregnant?ownPregnant(lines,SIGN[id]):null,r=set??usualRange(id,months,lines);
  if(!r)unset.push(id);else if(n<r[0]||n>r[1]){outside.push(id);if(pregnant&&!set)notMade.push(id);}
 }
 return pregnant?{outside,unset,notMade}:{outside,unset};
}
export const NOT_FOR_PREGNANCY=Object.freeze({
 en:"No range for pregnancy is set in this hospital. {l}: compared with the range of adults who are not pregnant. Judge these yourself.",
 fr:"Aucune plage pour la grossesse n’est définie dans cet hôpital. {l} : comparé à la plage de l’adulte hors grossesse. Jugez-les vous-même."});
/** Asked once before a routine priority is kept with such a reading. */
export const PREGNANT_ROUTINE=Object.freeze({
 en:"{l}: outside the range of adults who are not pregnant. If the priority is right, press the button again to keep it.",
 fr:"{l} : hors de la plage de l’adulte hors grossesse. Si la priorité est juste, appuyez de nouveau pour la garder."});
export const NO_RANGE=Object.freeze({en:"No normal range is set for this age: {l}. Judge these yourself.",fr:"Aucune plage normale n’est définie pour cet âge : {l}. Jugez-les vous-même."});
/** Blood glucose is stored in mmol/L; the hospital says what its meters show. 1 mmol/L = 18.016 mg/dL = 0.18016 g/L (glucose, 180.16 g/mol). */
export const GLUCOSE_UNITS=Object.freeze({MMOL_L:{word:"mmol/L",per:1},G_L:{word:"g/L",per:0.18016},MG_DL:{word:"mg/dL",per:18.016}});
/** What was typed in the hospital's unit, as mmol/L with two decimals; the text unchanged when it is not a number. */
export function glucoseToMmol(value,unit){
 const n=number(value),u=GLUCOSE_UNITS[unit]??GLUCOSE_UNITS.MMOL_L;
 return n===null||u.per===1?String(value??""):String(Math.round(n/u.per*100)/100);
}
