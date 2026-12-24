"use client";
// The reporting period of a statistics screen: a preset, or two dates. At most 366 days.
import {DateInput} from "../ui/DateInput";
import {MAX_DAYS,PRESETS,presetRange,rangeError} from "./periods";
import type {Preset,Range} from "./periods";
import {an,periodWords,styles,useStat} from "./ui";
import type {Key} from "./i18n";

export type PeriodChoice={preset:Preset;from:string;to:string};
/** The period a choice stands for, or null while it cannot be used (today not known yet, a date missing, the dates in the wrong order, too long). */
export function chosenRange(choice:PeriodChoice,today:string):Range|null{
 if(choice.preset!=="custom")return presetRange(choice.preset,today);
 const r={from:choice.from,to:choice.to};
 return rangeError(r)?null:r;
}

/** Day, week, month or an own period, on the hospital's calendar. */
export function PeriodPicker({id,value,onChange}:{id:string;value:PeriodChoice;onChange:(next:PeriodChoice)=>void}){
 const {t,today}=useStat();
 const range=chosenRange(value,today);
 const custom=value.preset==="custom";
 const problem=custom&&(value.from||value.to)?rangeError({from:value.from,to:value.to}):null;
 const pick=(preset:Preset)=>{
  // Custom starts from the dates on screen, so the user edits a period instead of typing one from nothing.
  if(preset==="custom"&&range)onChange({preset,from:range.from,to:range.to});
  else onChange({...value,preset});
 };
 const invalid=problem?true:undefined,described=problem?id+"-error":undefined;
 // The period is said by the screen's own live region with its figures; the line below is not a second one.
 return <div className={styles.period}>
  <div className={an.filters}>
   <div className={`${an.field} ${styles.fieldBody}`}>
    <label htmlFor={id+"-preset"}>{t("period.label")}</label>
    <select id={id+"-preset"} className={an.input} value={value.preset} onChange={e=>pick(e.target.value as Preset)}>
     {PRESETS.map(p=><option key={p} value={p}>{t(("period."+p) as Key)}</option>)}
    </select>
   </div>
  </div>
  {custom&&<fieldset className={styles.dates}>
   <legend className="visually-hidden">{t("period.custom")}</legend>
   <div className={`${an.field} ${styles.fieldBody}`}>
    <label htmlFor={id+"-from"}>{t("period.from")}</label>
    <DateInput id={id+"-from"} type="date" className={an.input} value={value.from} max={value.to||today||undefined} aria-invalid={invalid} aria-describedby={described}
     onChange={e=>onChange({...value,from:e.target.value})}/>
   </div>
   <div className={`${an.field} ${styles.fieldBody}`}>
    <label htmlFor={id+"-to"}>{t("period.to")}</label>
    <DateInput id={id+"-to"} type="date" className={an.input} value={value.to} min={value.from||undefined} max={today||undefined} aria-invalid={invalid} aria-describedby={described}
     onChange={e=>onChange({...value,to:e.target.value})}/>
   </div>
  </fieldset>}
  {problem&&<p id={id+"-error"} className="field-error" role="alert">{t(problem==="long"?"period.tooLong":problem==="order"?"period.order":"period.incomplete",{n:MAX_DAYS})}</p>}
  {range&&<p className={styles.helper}>{t("period.showing",{period:periodWords(range.from,range.to)})}</p>}
 </div>;
}
