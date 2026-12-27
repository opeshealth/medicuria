"use client";
/** What the dialogs of the versioned rules share: reading, sending once, the lists of words, and the versions that wait for a second person. */
import {Archive,Check,Plus,RefreshCw,Trash2,TriangleAlert,X} from "lucide-react";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {csrf} from "../../../../lib/facility-configuration/api";
import type {Setting} from "../../../../lib/facility-configuration/facility-settings";
import {codeOf,type Named} from "../../../../lib/facility-configuration/medicine-settings";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {clientIntents,requestIntent} from "../../../../lib/uuid";
import {Field,StateMessage,useConfirmDialog,useInFrontConfirm,type InFrontQuestion} from "../../../dashboards/kit";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
import {words} from "../parts";
import type {Locale} from "../../text";
import styles from "./governed.module.css";

export {styles as formStyles};
export type FormProps={s:Setting;locale:Locale;/** The change was sent or decided: the page reads the setting again. */onSaved:()=>void};
export type Answer<T>={ok:true;data:T}|{ok:false;status:number;code:string};

async function ask<T>(path:string,init:RequestInit):Promise<Answer<T>&{status:number}>{
 try{
  const r=await fetch(path,{credentials:"same-origin",cache:"no-store",...init});
  const d=await r.json().catch(()=>null) as (T&{code?:unknown;error?:unknown})|null;
  if(r.ok&&d!==null)return {ok:true,data:d,status:r.status};
  return {ok:false,status:r.ok?503:r.status,code:String(d?.code??d?.error??"request_failed")};
 }catch{return {ok:false,status:0,code:typeof navigator!=="undefined"&&navigator.onLine===false?"offline":"request_failed"};}
}
/** One command per change: the same change sent again after a lost answer carries the same number, so it is never made twice. */
export async function send(path:string,body:Record<string,unknown>,command=false):Promise<Answer<Record<string,unknown>>>{
 const intent=requestIntent("POST",path,body),id=clientIntents.id(intent);
 const r=await ask<Record<string,unknown>>(path,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":id,"x-synq-ops-csrf":csrf()},body:JSON.stringify(command?{commandId:id,...body}:body)});
 clientIntents.settle(intent,r.status);
 return r;
}
/** Reads one address; undefined while it is read. */
export function useRead<T>(path:string){
 const [answer,setAnswer]=useState<Answer<T>|undefined>(undefined);
 const load=useCallback(async()=>setAnswer(await ask<T>(path,{headers:{Accept:"application/json"}})),[path]);
 useEffect(()=>{void load();},[load]);
 return {answer,load};
}
/** Being read, refused, offline or failed: four different messages, and never "nothing here". */
export function Unread({answer,locale,retry}:{answer:Answer<unknown>|undefined;locale:Locale;retry:()=>void}){
 const tr=words(locale);
 if(!answer)return <StateMessage kind="loading" message={tr("Reading the values in force…","Lecture des valeurs en vigueur…")}/>;
 if(answer.ok)return null;
 if(answer.status===401||answer.status===403)return <StateMessage kind="denied" message={tr("Your job may not see this setting.","Votre poste ne permet pas de voir ce paramètre.")}/>;
 return <StateMessage kind={answer.code==="offline"?"unavailable":"error"} message={answer.code==="offline"?tr("You are offline. Nothing can be read or changed now.","Vous êtes hors ligne. Rien ne peut être lu ni modifié pour le moment."):tr("The values could not be read. Nothing can be changed until they are.","Les valeurs n’ont pas pu être lues. Rien ne peut être modifié d’ici là.")}
  action={<button type="button" className="button-secondary" onClick={retry}><RefreshCw aria-hidden="true"/>{tr("Try again","Réessayer")}</button>}/>;
}
/** Asks a second time, inside the open dialog when there is one. */
export function useSure(locale:Locale){
 const {ask:modal,dialog}=useConfirmDialog(locale),inside=useInFrontConfirm();
 return {sure:(q:InFrontQuestion)=>inside?inside(q):modal(q),dialog};
}
/** Sends a change or a decision and says what came of it. */
export function useSend(locale:Locale,after:()=>void){
 const tr=words(locale);
 const [busy,setBusy]=useState(false),[done,setDone]=useState(""),[error,setError]=useState("");
 const run=async(said:string,...args:Parameters<typeof send>)=>{
  if(busy)return false;
  setBusy(true);setDone("");setError("");
  const r=await send(...args);
  setBusy(false);
  if(r.ok){setDone(said);after();return true;}
  setError(r.status===0?tr("The answer was lost. Send it again: it will not be made twice.","La réponse s’est perdue. Renvoyez : rien ne sera fait deux fois."):serverMessage(r.code,locale));
  return false;
 };
 return {busy,done,error,setError,run};
}
export function Warn({children}:{children:ReactNode}){return <p className={styles.warn} role="alert"><TriangleAlert aria-hidden="true"/><span>{children}</span></p>;}

/** The box for the document or the decision behind a change. */
export function SourceField({locale,value,onChange,error}:{locale:Locale;value:string;onChange:(v:string)=>void;error?:boolean}){
 const tr=words(locale);
 return <Field lang={locale} label={tr("Decision or document behind this change","Décision ou document à l’origine du changement")} required wide error={error?tr("Write at least 6 characters.","Écrivez au moins 6 caractères."):null}
  hint={tr("For example: Medicines committee 12 December 2026","Par exemple : comité du médicament du 12 décembre 2026")}><input value={value} maxLength={120} autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>;
}
/** Ticks for a short list of known values. A value kept by the service that has no words here stays, under its own name. */
export function Ticks({legend,options,value,onChange,locale}:{legend:string;options:Record<string,[string,string]>;value:string[];onChange:(v:string[])=>void;locale:Locale}){
 const tr=words(locale),all=[...new Set([...Object.keys(options),...value])];
 return <fieldset className="form-section"><legend>{legend}</legend>{all.map(k=><div key={k} className="field-check"><label><input type="checkbox" checked={value.includes(k)} onChange={e=>onChange(e.target.checked?all.filter(x=>x===k||value.includes(x)):value.filter(x=>x!==k))}/><span>{options[k]?tr(...options[k]):k}</span></label></div>)}</fieldset>;
}
/** A list of short entries written in words; the service keeps a short name made from them. exact: the entry is a place code and is kept as typed. */
export function Entries({legend,note,value,onChange,say,locale,exact=false,max=40}:{legend:string;note?:string;value:string[];onChange:(v:string[])=>void;say:(code:string)=>string;locale:Locale;exact?:boolean;max?:number}){
 const tr=words(locale),[typed,setTyped]=useState("");
 const code=exact?typed.trim().toUpperCase().slice(0,max):codeOf(typed,max);
 const add=()=>{if(code&&!value.includes(code))onChange([...value,code]);setTyped("");};
 return <fieldset className="form-section"><legend>{legend}</legend>{note&&<p className="form-note">{note}</p>}
  {value.length?<ul className={styles.lines}>{value.map(c=><li key={c} className={styles.buttons}><span>{say(c)}</span>
   <button type="button" className="button-secondary" aria-label={tr("Remove","Retirer")+": "+say(c)} onClick={()=>onChange(value.filter(x=>x!==c))}><Trash2 aria-hidden="true"/>{tr("Remove","Retirer")}</button></li>)}</ul>:<p className={styles.note}>{tr("The list is empty.","La liste est vide.")}</p>}
  <Field lang={locale} label={tr("New entry","Nouvelle ligne")}><input value={typed} maxLength={max} autoComplete="off" onChange={e=>setTyped(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add();}}}/></Field>
  <div className={styles.buttons}><button type="button" className="button-secondary" disabled={!code} onClick={add}><Plus aria-hidden="true"/>{tr("Add to the list","Ajouter à la liste")}</button></div>
 </fieldset>;
}
/** Lines with a name in both languages, and what the caller adds to each line. */
export function NamedLines<T extends Named>({legend,note,rows,onChange,blank,extra,locale}:{legend:string;note?:string;rows:T[];onChange:(rows:T[])=>void;blank:T;extra?:(row:T,set:(change:Partial<T>)=>void)=>ReactNode;locale:Locale}){
 const tr=words(locale),set=(i:number)=>(change:Partial<T>)=>onChange(rows.map((r,at)=>at===i?{...r,...change}:r));
 return <fieldset className="form-section"><legend>{legend}</legend>{note&&<p className="form-note">{note}</p>}
  <ul className={styles.lines}>{rows.map((r,i)=><li key={i} className={styles.line}>
   <label>{tr("In English","En anglais")}<input value={r.en} placeholder={r.en?undefined:r.code} maxLength={120} autoComplete="off" onChange={e=>set(i)({en:e.target.value} as Partial<T>)}/></label>
   <label>{tr("In French","En français")}<input value={r.fr} placeholder={r.fr?undefined:r.code} maxLength={120} autoComplete="off" onChange={e=>set(i)({fr:e.target.value} as Partial<T>)}/></label>
   {extra?.(r,set(i))}
   <button type="button" className="button-secondary" aria-label={tr("Remove","Retirer")+": "+((locale==="fr"?r.fr:r.en)||r.code||String(i+1))} onClick={()=>onChange(rows.filter((_,at)=>at!==i))}><Trash2 aria-hidden="true"/>{tr("Remove","Retirer")}</button>
  </li>)}</ul>
  <div className={styles.buttons}><button type="button" className="button-secondary" onClick={()=>onChange([...rows,blank])}><Plus aria-hidden="true"/>{tr("Add a line","Ajouter une ligne")}</button></div>
 </fieldset>;
}

export type Version={id:string;state:"waiting"|"inForce";by?:string|null;/** Known to be the reader's own proposal. */mine?:boolean;/** The hospital lets its author approve this one. */onePerson?:boolean;source?:string;lines:string[];/** Its content is not on the page, so no decision is offered. */unread?:boolean};
/** What is in force and what waits. The person who decides reads the content first; nobody decides on their own proposal, and the service refuses it too. */
export function Versions({versions,locale,busy,standard,approve,refuse,retire,retireWarning}:{versions:Version[];locale:Locale;busy:boolean;/** What applies while no version is in force. */standard:string;
 approve?:(id:string)=>Promise<unknown>;refuse?:(id:string,why:string)=>Promise<unknown>;/** Takes the version in force out of use. */retire?:(id:string)=>Promise<unknown>;retireWarning?:string}){
 const tr=words(locale),staff=useStaffNames(),{sure,dialog}=useSure(locale);
 const [why,setWhy]=useState<Record<string,string>>({});
 const inForce=versions.filter(v=>v.state==="inForce"),waiting=versions.filter(v=>v.state==="waiting");
 const said=(v:Version)=><>{v.source&&<p className={styles.note}>{tr("Decision or document","Décision ou document")}: {v.source}</p>}{v.by&&<p className={styles.note}>{tr("Proposed by","Proposé par")}: {v.mine?tr("you","vous"):staffName(staff,v.by,locale)}</p>}<ul>{v.lines.map((l,i)=><li key={i}>{l}</li>)}</ul></>;
 return <div className={styles.stack}>
  <h3 className={styles.title}>{tr("In force now","En vigueur")}</h3>
  {inForce.length?inForce.map(v=><div key={v.id} className={styles.version}>{said(v)}{retire&&<div className={styles.buttons}><button type="button" className="button-secondary" disabled={busy}
    onClick={()=>void sure({title:tr("Take this out of use?","Retirer de l’usage ?"),message:retireWarning??standard,confirmLabel:tr("Take out of use","Retirer"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}).then(ok=>{if(ok)void retire(v.id);})}><Archive aria-hidden="true"/>{tr("Take out of use","Retirer de l’usage")}</button></div>}</div>):<p className={styles.note}>{standard}</p>}
  {waiting.length>0&&<><h3 className={styles.title}>{waiting.every(v=>v.onePerson)?tr("Waiting for approval","En attente d’approbation"):tr("Waiting for a second person","En attente d’une seconde personne")}</h3>
   {waiting.map(v=><div key={v.id} className={styles.version}>{said(v)}
    {v.mine?<p className={styles.note}>{tr("You proposed this. Another person decides.","Vous l’avez proposé. Une autre personne décide.")}</p>:approve&&!v.unread&&<>
     {refuse&&<Field lang={locale} label={tr("Reason, if you refuse","Motif, si vous refusez")}><input value={why[v.id]??""} maxLength={300} autoComplete="off" onChange={e=>setWhy({...why,[v.id]:e.target.value})}/></Field>}
     <div className={styles.buttons}><button type="button" className="button-secondary" disabled={busy} onClick={()=>void sure({title:tr("Put this in force?","Mettre en vigueur ?"),message:v.lines.join(". ").slice(0,600),confirmLabel:tr("Approve","Approuver"),cancelLabel:tr("Cancel","Annuler")}).then(ok=>{if(ok)void approve(v.id);})}><Check aria-hidden="true"/>{tr("Approve","Approuver")}</button>
      {refuse&&<button type="button" className="button-secondary" disabled={busy||(why[v.id]??"").trim().length<3} onClick={()=>void refuse(v.id,(why[v.id]??"").trim())}><X aria-hidden="true"/>{tr("Refuse","Refuser")}</button>}</div></>}
   </div>)}</>}
  {dialog}
 </div>;
}
/** What was done or refused, read aloud. */
export function Outcome({done,error}:{done:string;error:string}){
 return <div aria-live="polite">{done&&<p className={styles.done} role="status">{done}</p>}{error&&<Warn>{error}</Warn>}</div>;
}
