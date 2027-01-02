"use client";
/**
 * One vital sign of the triage card: the drawn field, and under it the two answers a value alone cannot give. "Not measurable" replaces the
 * value with a reason (recorded as MEASUREMENT_DECLINED; a value is never invented). "Confirm this value" is offered when a reading lies
 * outside the typing-error range, so a true but extreme value (a pulse of 0) can be recorded once somebody says it is right.
 */
import {Ban,Check,PenLine,type LucideIcon} from "lucide-react";
import {NOT_MEASURED,VITAL_FIELDS,canConfirm,impossible} from "../../lib/triage-vitals.mjs";
import s from "./nurse-triage.module.css";

type Lang="en"|"fr";
export const VITAL_FIELD_TEXT={
 en:{not:"Not measurable",type:"Enter a value",why:"{l}: why not measured",choose:"Choose the reason",eWhy:"Say why {l} was not measured",confirm:"Confirm this value",confirmed:"Value confirmed",eConfirm:"{l} is unusual. Correct it, or press Confirm this value if it is right.",eImpossible:"{l}: no living person can have {v}. Correct the value, or press Not measurable."},
 fr:{not:"Non mesurable",type:"Saisir une valeur",why:"{l} : pourquoi non mesuré",choose:"Choisissez le motif",eWhy:"Indiquez pourquoi {l} n’a pas été mesuré",confirm:"Confirmer cette valeur",confirmed:"Valeur confirmée",eConfirm:"{l} est inhabituel. Corrigez, ou appuyez sur Confirmer cette valeur si elle est juste.",eImpossible:"{l} : aucune personne vivante ne peut avoir {v}. Corrigez la valeur, ou appuyez sur Non mesurable."}
} as const;
/** The card's field ids and the keys of lib/triage-vitals. */
export const VITAL_KEY:Record<string,string>={t:"temperature",sys:"systolic",dia:"diastolic",hr:"heartRate",rr:"respRate",o2:"spo2",wt:"weight"};
/** Per field id: "" while the reason is still to be chosen, else its code. Absent when the sign is measured. */
export type NotMeasured=Partial<Record<string,string>>;
/** The MEASUREMENT_DECLINED arguments for the signs that were not measured, with the reason in the reader's words. */
export function declinedSteps(why:NotMeasured,lang:Lang):{text:string;rationale:string}[]{
 return Object.entries(why).flatMap(([id,code])=>{
  const f=VITAL_FIELDS.find(x=>x.key===VITAL_KEY[id]),r=NOT_MEASURED.find(x=>x.why===code);
  return f&&r?[{text:f.code,rationale:r[lang]}]:[];
 });
}
/** The first thing to put right about the vital signs, as "field:words"; "" when nothing is. */
export function vitalProblem(ids:readonly {id:string;label:string}[],form:Record<string,string>,why:NotMeasured,sure:readonly string[],lang:Lang,enter:string,wrong:string):string{
 const w=VITAL_FIELD_TEXT[lang];
 for(const {id,label} of ids){
  if(why[id]!==undefined){if(!why[id])return id+":"+w.eWhy.replace("{l}",label);continue;}
  const raw=(form[id]??"").trim();
  if(!raw)return id+":"+enter.replace("{l}",label);
  if(Number.isNaN(Number(raw.replace(",","."))))return id+":"+wrong.replace("{l}",label);
  // A value no body can have is refused outright: it is never offered for confirmation (T1).
  if(impossible(VITAL_KEY[id],raw))return id+":"+w.eImpossible.replace("{l}",label).replace("{v}",raw);
  if(canConfirm(VITAL_KEY[id],raw)&&!sure.includes(id))return id+":"+w.eConfirm.replace("{l}",label);
 }
 return "";
}
/**
 * One vital sign: a value, or the reason it was not measured. A value outside the usual range asks the nurse to confirm it, so a typing error is
 * caught.
 */
export function VitalField({prefix,id,label,icon:Icon,value,onValue,why,onWhy,sure,onSure,invalid,lang}:{prefix:string;id:string;label:string;icon:LucideIcon;value:string;onValue:(v:string)=>void;
 /** undefined: measured. */why:string|undefined;onWhy:(v:string|undefined)=>void;sure:boolean;onSure:()=>void;invalid:boolean;lang:Lang}){
 const w=VITAL_FIELD_TEXT[lang],at=prefix+"-"+id,not=why!==undefined;
 return <div className={s.field} data-vital={id}>
  <label className={s.label} htmlFor={at}><Icon aria-hidden="true"/>{not?w.why.replace("{l}",label):label}</label>
  {not?<select className={s.in} id={at} value={why} onChange={e=>onWhy(e.target.value)} aria-invalid={invalid||undefined} aria-describedby={invalid?prefix+"-said":undefined} data-not-measured={id}>
    <option value="">{w.choose}</option>{NOT_MEASURED.map(r=><option key={r.why} value={r.why}>{r[lang]}</option>)}</select>
   :<input className={s.in} id={at} autoComplete="off" inputMode="decimal" value={value} onChange={e=>onValue(e.target.value)} aria-invalid={invalid||undefined} aria-describedby={invalid?prefix+"-said":undefined}/>}
  <div>
  {!not&&canConfirm(VITAL_KEY[id],value)?<button type="button" className={s.under} aria-pressed={sure} disabled={sure} onClick={onSure} data-confirm-value={id}><Check aria-hidden="true"/>{sure?w.confirmed:w.confirm}<span className={s.sr}> {label}</span></button>:null}
  <button type="button" className={s.under} onClick={()=>onWhy(not?undefined:"")} data-not-measurable={id}>{not?<PenLine aria-hidden="true"/>:<Ban aria-hidden="true"/>}{not?w.type:w.not}<span className={s.sr}> {label}</span></button>
  </div>
 </div>;
}
