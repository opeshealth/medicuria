"use client";
/** Values found by the page search that a form in another tab saves (the hospital profile, the clinical review rules): each leads to its form. */
import {ArrowRight} from "lucide-react";
import type {Setting} from "../../../lib/facility-configuration/facility-settings";
import {formInOwnTab} from "../../../lib/facility-configuration/office-forms";
import {type Locale,type SectionKey} from "../text";
import {words} from "./parts";
import {formStyles as styles} from "./forms/governed";

export function FoundInForms({found,locale,go}:{found:Setting[];locale:Locale;go:(section:SectionKey,area?:string)=>void}){
 const tr=words(locale);
 return found.length===0?null:<ul className={styles.lines}>{found.map(s=>{
  const to=formInOwnTab(s)!,name=locale==="fr"?s.labelFr:s.labelEn;
  return <li key={s.key} className={styles.version} data-setting-key={s.key}><strong>{name}</strong>
   <div className={styles.buttons}><button type="button" className="button-secondary" aria-label={tr("Open the form","Ouvrir le formulaire")+": "+name} onClick={()=>go(to.section as SectionKey,to.area)}><ArrowRight aria-hidden="true"/>{tr("Open the form","Ouvrir le formulaire")}</button></div></li>;})}</ul>;
}
