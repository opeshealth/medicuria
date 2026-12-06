"use client";
import {PatientPicker} from "../shared-pickers/pickers";
import {Field} from "../dashboards/kit";

const TEXT={
 en:{patient:"Patient",other:"Patient list not available to you, or the subject is not on it",reference:"Subject reference",hint:"Copy it from the source record."},
 fr:{patient:"Patient",other:"La liste des patients ne vous est pas accessible, ou le sujet n’y figure pas",reference:"Référence du sujet",hint:"Copiez-la depuis le dossier source."}
} as const;

/** The data subject of a privacy or audit form: a patient picked from the registry, with the typed reference only as the fallback. */
export function SubjectPicker({id,value,onChange,lang,error,label}:{id:string;value:string;onChange:(subject:string)=>void;lang:"en"|"fr";error?:string|null;label?:string}){
 const t=TEXT[lang];
 return <div className="field field-wide">
  <PatientPicker id={id} value={value} onChange={onChange} lang={lang} label={label??t.patient} includeMerged/>
  <details><summary>{t.other}</summary>
   <Field label={t.reference} lang={lang} hint={t.hint}><input value={value} autoComplete="off" spellCheck={false} onChange={e=>onChange(e.target.value.trim())}/></Field>
  </details>
  {error&&<span className="field-error" role="alert">{error}</span>}
 </div>;
}
