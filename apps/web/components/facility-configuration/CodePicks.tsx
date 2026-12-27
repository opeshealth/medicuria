"use client";
/** Boxes of a row whose code comes from the hospital's own lists: a department, a ward, a service, or a diagnosis that is searched. */
import {useEffect,useState} from "react";
import type {Choice} from "../../lib/facility-configuration/setting-rows";
import {pickOptions} from "../../lib/facility-configuration/setting-rows";
import {useIcd10} from "../consultation/use-icd10";
import styles from "./setting-editors.module.css";
type Locale="en"|"fr";
const TEXT={
 en:{choose:"Choose…",other:"Another code…",every:"Every patient",search:"Search by name or code",reading:"Searching…",none:"No diagnosis matches these words.",failed:"The diagnosis list could not be searched.",more:"More diagnoses match: add a word."},
 fr:{choose:"Choisir…",other:"Un autre code…",every:"Tous les patients",search:"Chercher par nom ou par code",reading:"Recherche…",none:"Aucun diagnostic ne correspond à ces mots.",failed:"La recherche dans la liste des diagnostics a échoué.",more:"D’autres diagnostics correspondent : ajoutez un mot."}};
/** Not a code any list can hold: it only opens the box in which a code is typed. */
const OTHER=" other";
/** The short common list is not offered here: it would look like the hospital's own. */
const NONE:[]=[];
type Pick={label:string;value:string;options:Choice[];locale:Locale;fixed?:boolean;bars?:RegExp;max?:number;onChange:(v:string)=>void};
/** The list, and "another code" for what is not in it: a value in force that left the list stays, shown by its code. */
export function PickBox({label,value,options,locale,fixed,bars,max,onChange}:Pick){
 const t=TEXT[locale],[typing,setTyping]=useState(false);
 return <label className={styles.cell} data-wide><span>{label}</span>
  <select value={typing?OTHER:value} disabled={fixed} onChange={e=>{const v=e.target.value;setTyping(v===OTHER);if(v!==OTHER)onChange(v);}}>
   <option value="">{t.choose}</option>{pickOptions(options,value).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}<option value={OTHER}>{t.other}</option></select>
  {typing&&<input value={value} maxLength={max} autoComplete="off" spellCheck={false} aria-label={label+": "+t.other} onChange={e=>onChange(bars?e.target.value.replace(bars,""):e.target.value)}/>}</label>;
}
/** The hospital's diagnosis list holds thousands of codes, so it is searched. Without a list of its own the code is typed, as before. */
export function DiagnosisBox({label,value,locale,onChange}:{label:string;value:string;locale:Locale;onChange:(v:string)=>void}){
 const t=TEXT[locale],{source,rows,more,find}=useIcd10(NONE),[words,setWords]=useState("");
 // The name of the code in force is looked up once, so that the row does not open with a bare code.
 const [first]=useState(()=>/^ICD-10:(.+)$/.exec(value)?.[1]??"");
 useEffect(()=>{find(words||first);},[find,words,first]);
 const found=Array.isArray(rows)?rows.map(r=>({value:"ICD-10:"+r.code,label:r.code+" · "+(locale==="fr"?r.fr:r.en)})):[];
 const options=[{value:"*",label:t.every},...(words||value==="ICD-10:"+first?found:[])];
 const asked=words.trim().length>=2,note=!asked?"":rows==="reading"?t.reading:rows==="failed"?t.failed:!found.length?t.none:more?t.more:"";
 return <div className={styles.cell} data-wide>
  <PickBox label={label} value={value} options={options} locale={locale} onChange={onChange}/>
  {source==="full"&&<><input type="search" value={words} autoComplete="off" placeholder={t.search} aria-label={label+": "+t.search} onChange={e=>setWords(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}/><small role="status">{note}</small></>}
 </div>;
}
