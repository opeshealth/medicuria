"use client";
/**
 * The allergy question of the two triage cards (first triage and "Triage again"): the note in the patient banner, which follows what the nurse answers,
 * and the search shown for "Other", over the same published lists as the doctor's allergy form.
 */
import {TriangleAlert} from "lucide-react";
import type {AllergyState} from "../dashboards/kit";
import {SubstancePicker,type Substance} from "../allergies/SubstancePicker";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {allergyNote,substanceName} from "../../lib/triage/allergy-answer.mjs";
import s from "./nurse-triage.module.css";

export const NO_SUBSTANCE:Substance={system:"",code:"",display:"",text:""};
type Words={allergy:string;noAllergy:string;penicillin:string;otherAllergy:string};
/** The answer in words, for the triage note and the message about the allergy record. */
export const allergyWordsOf=(answer:string,other:Substance,t:Words):string=>answer==="none"?t.noAllergy:answer==="penicillin"?t.penicillin:substanceName(other)||t.otherAllergy;

/** What the banner says about allergies: the record, and what the nurse has just answered. */
export function AllergyNote({record,answer,other,t,lang}:{record:AllergyState;answer:string;other:Substance;t:Words;lang:"en"|"fr"}){
 const note=allergyNote(record,answer,answer==="penicillin"?t.penicillin:answer==="other"?substanceName(other):""),pill=s.pill+" "+s.mt8;
 return <>
  {note.has?<div className={pill} data-tone="urg" data-allergy-note="has"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",note.has)}</div>:null}
  {note.none?<div className={pill} data-tone="rou" data-allergy-note="none"><TriangleAlert aria-hidden="true"/>{t.noAllergy}</div>:null}
  {note.gap?<div className={pill} data-tone="warn" data-allergy-note="gap"><TriangleAlert aria-hidden="true"/>{allergyGapWords(record.status==="unknown"?record.why:undefined,lang)}</div>:null}
 </>;
}
/** "Other": which allergy. Enter in the search never signs the triage. */
export function OtherAllergy({id,lang,value,onChange}:{id:string;lang:"en"|"fr";value:Substance;onChange:(next:Substance)=>void}){
 return <div data-other-allergy="" onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault();}}><SubstancePicker id={id} lang={lang} value={value} onChange={onChange}/></div>;
}
