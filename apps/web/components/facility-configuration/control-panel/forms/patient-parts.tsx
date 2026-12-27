"use client";
/** What the forms of the patient, reception and clinical settings share: the save with its answers in words, the reason, a list of named entries and ticks. */
import {Plus,Trash2} from "lucide-react";
import {useRef,useState} from "react";
import {bff} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";
import type {Setting} from "../../../../lib/facility-configuration/facility-settings";
import {REASONS,say,type CodeRow,type RowKind} from "../../../../lib/facility-configuration/patient-forms";
import {CheckField,Field,StateMessage,useInFrontClose} from "../../../dashboards/kit";
import {words} from "../parts";
import type {Locale} from "../../text";
import styles from "./PatientForms.module.css";

export {styles as formStyles};
/** What every form of the control panel is given. onSaved(true): the change waits for a second person. */
export type FormProps={s:Setting;locale:Locale;onSaved:(waits:boolean)=>void};
export type Answer={ok:boolean;status:number;error?:string};
/** The answer of a service in words; empty when it was done. */
export function refusedWords(r:Answer,locale:Locale):string{
 const tr=words(locale);
 return r.ok?"":r.error==="offline"?tr("You are offline. Nothing was sent.","Vous êtes hors ligne. Rien n’a été envoyé."):r.status===401?tr("Sign in again. Nothing was saved.","Reconnectez-vous. Rien n’a été enregistré.")
  :r.status===403?tr("Your job may not make this change.","Votre poste ne permet pas ce changement."):r.status===409?tr("Somebody else changed this meanwhile. The present values were read again: check them and save again.","Quelqu’un a changé cette valeur entre-temps. Les valeurs actuelles ont été relues : vérifiez-les et enregistrez à nouveau.")
  :r.status===400||r.status===422?tr("The service did not accept these values. Check them.","Le service n’a pas accepté ces valeurs. Vérifiez-les."):tr("Not confirmed. Press the button again: the same change is never made twice.","Non confirmé. Appuyez à nouveau : le même changement n’est jamais fait deux fois.");
}
export const savedWords=(locale:Locale)=>words(locale)("Saved. It applies from now.","Enregistré. Le changement s’applique dès maintenant.");
/** Sends one change. The same change keeps its command until the service answers, so a retry after a lost answer is not done twice. */
export function useSend(){
 const kept=useRef({content:"",id:""}),{markSaved}=useInFrontClose();
 const [busy,setBusy]=useState(false);
 const send=async(content:string,run:(command:string)=>Promise<Answer>):Promise<Answer>=>{
  if(kept.current.content!==content)kept.current={content,id:uuidV4()};
  setBusy(true);
  try{
   const r=await run(kept.current.id);
   if(r.ok||r.status>=400&&r.status<500&&r.status!==401)kept.current={content:"",id:""};
   if(r.ok)markSaved();
   return r;
  }finally{setBusy(false);}
 };
 return {busy,send};
}
/** A change of the patient registry's settings. */
export const registry=(route:string,body:Record<string,unknown>,command:string)=>bff<unknown>("registry","POST",route,{body,idempotencyKey:command}) as Promise<Answer>;

export function ReasonField({value,onChange,locale}:{value:string;onChange:(v:string)=>void;locale:Locale}){
 const tr=words(locale);
 return <Field lang={locale} label={tr("Reason for the change","Motif du changement")} required><select value={value} onChange={e=>onChange(e.target.value)}><option value="">{tr("Choose","Choisir")}</option>{REASONS.map(r=><option key={r.code} value={r.code}>{say(r.name,locale)}</option>)}</select></Field>;
}
/** The five answers of a read, said in five different ways. */
export function Reading({state,locale,retry}:{state:"loading"|"denied"|"failed";locale:Locale;retry:()=>void}){
 const tr=words(locale);
 return state==="loading"?<StateMessage kind="loading" lang={locale} message={tr("Reading the present values","Lecture des valeurs actuelles")}/>
  :state==="denied"?<StateMessage kind="denied" lang={locale} message={tr("Your job may not see these values.","Votre poste ne permet pas de voir ces valeurs.")}/>
  :typeof navigator!=="undefined"&&navigator.onLine===false?<StateMessage kind="unavailable" lang={locale} message={tr("You are offline. The present values cannot be read now.","Vous êtes hors ligne. Les valeurs actuelles ne peuvent pas être lues.")} onRetry={retry}/>
  :<StateMessage kind="error" lang={locale} message={tr("The present values could not be read.","Les valeurs actuelles n’ont pas pu être lues.")} onRetry={retry}/>;
}
/** Several answers of which any number may be ticked. */
export function Ticks({legend,options,chosen,onChange,locale}:{legend:string;options:[string,[string,string]][];chosen:string[];onChange:(next:string[])=>void;locale:Locale}){
 return <fieldset className={styles.ticks}><legend>{legend}</legend>{options.map(([code,name])=><CheckField key={code} lang={locale} label={say(name,locale)} checked={chosen.includes(code)}
  onChange={on=>onChange(options.map(([c])=>c).filter(c=>c===code?on:chosen.includes(c)))}/>)}</fieldset>;
}
/** A list whose entries have a name in both languages. The code behind an entry is kept, and made from the name for a new one. */
export function CodeRows({rows,kind,bad,onChange,locale}:{rows:CodeRow[];kind:RowKind;/** Number of the entry that is not right. */bad:number|null;onChange:(rows:CodeRow[])=>void;locale:Locale}){
 const tr=words(locale),edit=(i:number,patch:Partial<CodeRow>)=>onChange(rows.map((r,n)=>n===i?{...r,...patch}:r)),time=kind==="time";
 return <>
  <ol className={styles.list}>{rows.map((r,i)=><li key={i} className={styles.entry} data-columns={time?3:undefined} data-bad={bad===i+1||undefined}>
   {time&&<Field lang={locale} label={tr("Time","Heure")} required><input inputMode="numeric" placeholder="07:00" maxLength={5} autoComplete="off" value={r.code} onChange={e=>edit(i,{code:e.target.value})}/></Field>}
   <Field lang={locale} label={tr("English","Anglais")} required><input lang="en" maxLength={80} autoComplete="off" value={r.en} onChange={e=>edit(i,{en:e.target.value})}/></Field>
   <Field lang={locale} label={tr("French","Français")} required><input lang="fr" maxLength={80} autoComplete="off" value={r.fr} onChange={e=>edit(i,{fr:e.target.value})}/></Field>
   <button type="button" className="button-secondary" aria-label={tr("Remove","Retirer")+": "+(say([r.en,r.fr],locale)||i+1)} onClick={()=>onChange(rows.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{tr("Remove","Retirer")}</button>
  </li>)}</ol>
  <div className={styles.row}><button type="button" className="button-secondary" onClick={()=>onChange([...rows,{code:"",en:"",fr:"",fresh:true}])}><Plus aria-hidden="true"/>{tr("Add an entry","Ajouter une entrée")}</button></div>
 </>;
}
/** What is wrong with a list, in words. */
export const listWords=(bad:number,locale:Locale)=>words(locale)(bad?`Entry ${bad} needs a name in both languages, 80 letters at most, and may not stand twice.`:"The list needs at least one entry and may not be longer than the service keeps.",
 bad?`L’entrée ${bad} demande un nom dans les deux langues, 80 lettres au plus, et ne peut pas figurer deux fois.`:"La liste demande au moins une entrée et ne peut pas dépasser ce que le service garde.");
