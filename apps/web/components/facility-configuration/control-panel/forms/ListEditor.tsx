"use client";
/** A list kept by a service, shown in a dialog: find a line, add one, change one, end one, and decide what waits for a second person. */
import {Archive,Check,Pencil,Plus,RefreshCw,Send,X} from "lucide-react";
import {useContext,useEffect,useId,useRef,useState,type ReactNode} from "react";
import {refusedWords,type FormField,type Line,type LineState,type Option} from "../../../../lib/facility-configuration/money-lists";
import {CheckField,Field,FormActions,FormSection,RequiredNote,StateMessage} from "../../../dashboards/kit";
import {InFrontContext} from "../../../dashboards/kit/in-front-context";
import {DateInput} from "../../../ui/DateInput";
import type {Locale} from "../../text";
import {Chips,Pill,styles as panel,words} from "../parts";
import {Outcome,Unread,formStyles,send,useSure,type Answer} from "./governed";
import styles from "./ListEditor.module.css";

type Values=Record<string,string>;
export type Step={path:string;body:Record<string,unknown>;command?:boolean};
export type Show=LineState;
/** What a decision does: the requests to send, in order, the words that ask before it and those said after it. why: the service wants a reason. */
export type Decision={steps:(line:Line,why:string)=>Step[];ask:string;why?:boolean;said?:string};
type Finder={label:string;hint?:string;load:(q:string)=>Promise<Answer<Option[]>>};

/** Waits until the typing stops, so that one word is one search. */
export function useSettled(text:string){
 const [settled,setSettled]=useState(text);
 useEffect(()=>{const id=setTimeout(()=>setSettled(text),300);return ()=>clearTimeout(id);},[text]);
 return settled;
}
const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

/** Finds one item in a long list kept by the service: a few letters, then a choice among what matches. */
function Find({finder,label,locale,error,onChange}:{finder:Finder;label:string;locale:Locale;error:string|null;onChange:(v:string)=>void}){
 const tr=words(locale),[q,setQ]=useState(""),[picked,setPicked]=useState(""),[found,setFound]=useState<Answer<Option[]>|undefined>(undefined);
 const word=useSettled(q),load=useRef(finder.load);load.current=finder.load;
 useEffect(()=>{let live=true;setFound(undefined);void load.current(word.trim()).then(r=>{if(live)setFound(r);});return ()=>{live=false;};},[word]);
 const choose=(v:string)=>{setPicked(v);onChange(v);};
 const none=!found?tr("Searching…","Recherche…"):!found.ok?tr("The list could not be read. Type again to retry.","La liste n’a pas pu être lue. Saisissez à nouveau pour réessayer."):found.data.length===0?tr("Nothing matches.","Aucun résultat."):tr("Choose…","Choisir…");
 return <><Field lang={locale} label={finder.label} hint={finder.hint}><input type="search" value={q} maxLength={80} autoComplete="off" onChange={e=>{setQ(e.target.value);choose("");}}/></Field>
  <Field lang={locale} label={label} required error={error}><select value={picked} onChange={e=>choose(e.target.value)}><option value="">{none}</option>{found?.ok&&found.data.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></Field></>;
}

export function ListEditor({locale,answer,retry,lines,counts,show,onShow,onSearch,more,fields,start,make,addLabel,formNote,canAdd=true,change,approve,refuse,end,sent,finder,tools,note,onDone}:{
 locale:Locale;/** The read behind the lines; undefined while it is read. */answer:Answer<unknown>|undefined;retry:()=>void;lines:Line[];counts?:Partial<Record<Show,number>>;show:Show;onShow:(s:Show)=>void;
 /** The service searches; without it the lines read are searched here. */onSearch?:(q:string)=>void;more?:()=>void;
 fields:FormField[];/** What an empty form opens with. */start:Values;/** The request, or the first field to correct. */make:(v:Values)=>Step|{bad:string};addLabel:string;formNote?:string;canAdd?:boolean;
 /** Lines whose values can be changed, and the word of that button. */change?:{when:(l:Line)=>boolean;label:string};
 approve?:Decision;refuse?:Decision;end?:Decision&{label:string};/** What is said once a form is accepted. */sent:string;finder?:Finder;tools?:ReactNode;note?:string;onDone:()=>void;
}){
 const tr=words(locale),{sure,dialog}=useSure(locale),front=useContext(InFrontContext),reasonId=useId();
 const [q,setQ]=useState(""),[form,setForm]=useState<{line:Line|null}|null>(null),[v,setV]=useState<Values>(start),[bad,setBad]=useState("");
 const [asked,setAsked]=useState<{id:string;d:Decision;label:string;said:string;tone:"primary"|"danger"}|null>(null),[why,setWhy]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState(""),[error,setError]=useState("");
 const box=useRef<HTMLDivElement>(null),tell=useRef(onSearch);tell.current=onSearch;
 const word=useSettled(q);
 useEffect(()=>{tell.current?.(word.trim());},[word]);
 const open=(line:Line|null)=>{setForm({line});setV({...start,...line?.values});setBad("");setDone("");setError("");setAsked(null);};
 const opened=form!==null;
 useEffect(()=>{if(opened)box.current?.querySelector<HTMLElement>("input:not(:disabled),select:not(:disabled)")?.focus();},[opened]);
 const shut=()=>{setForm(null);front.markSaved();requestAnimationFrame(()=>box.current?.querySelector<HTMLElement>("button")?.focus());};
 // Requests go one after the other; the first refusal stops the rest and is said in words.
 const run=async(steps:Step[],said:string)=>{
  setBusy(true);setDone("");setError("");
  for(const s of steps){const r=await send(s.path,s.body,s.command);if(!r.ok){setBusy(false);setError(refusedWords(r.status===0||r.status>=500&&r.code==="request_failed"?"request_failed":r.code,locale));if(s!==steps[0])onDone();return false;}}
  setBusy(false);setDone(said);onDone();return true;
 };
 const save=async()=>{
  const step=make(v);
  if("bad" in step){setBad(step.bad);requestAnimationFrame(()=>box.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());return;}
  setBad("");if(await run([step],sent)){shut();if(approve)onShow("wait");}
 };
 const decide=async(d:Decision,line:Line,confirm:string,said:string,tone:"primary"|"danger",reason="")=>{
  if(await sure({title:confirm+tr("?"," ?"),message:line.name+" — "+line.note+". "+d.ask,confirmLabel:confirm,cancelLabel:tr("Cancel","Annuler"),tone})&&await run(d.steps(line,reason),said)){setAsked(null);setWhy("");front.markSaved();}
 };
 // A decision that needs a reason opens its box on the line first.
 const press=(l:Line,d:Decision,label:string,said:string,tone:"primary"|"danger")=>{
  if(!d.why){void decide(d,l,label,d.said??said,tone);return;}
  setWhy("");setAsked({id:l.id,d,label,said:d.said??said,tone});requestAnimationFrame(()=>document.getElementById(reasonId)?.focus());
 };
 if(form)return <div ref={box} className={formStyles.stack}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!busy)void save();}}>
   {formNote&&<p className={formStyles.note}>{formNote}</p>}
   <RequiredNote lang={locale}/>
   <FormSection legend={form.line?.name??addLabel} columns={2}>
    {fields.filter(f=>!(form.line&&f.names)).map(f=>{
     const set=(x:string)=>{setV(old=>({...old,[f.name]:x}));if(bad===f.name)setBad("");},wrong=bad===f.name?(f.type==="select"||f.type==="find"?tr("Choose one from the list.","Choisissez dans la liste."):tr("Check this value.","Vérifiez cette valeur.")+(f.hint?" "+f.hint:"")):null;
     if(f.type==="tick")return <CheckField key={f.name} lang={locale} label={f.label} checked={v[f.name]==="1"} onChange={x=>set(x?"1":"")}/>;
     if(f.type==="find")return finder?<Find key={f.name} finder={finder} label={f.label} locale={locale} error={wrong} onChange={set}/>:null;
     return <Field key={f.name} lang={locale} label={f.label} required={!f.optional} optional={f.optional} hint={f.type==="select"&&!f.options?.length?tr("Nothing is approved for this list yet.","Rien n’est encore approuvé pour cette liste."):f.hint} error={wrong}>
      {f.type==="select"?<select value={v[f.name]??""} onChange={e=>set(e.target.value)}><option value="">{f.optional?tr("None","Aucun"):tr("Choose…","Choisir…")}</option>{f.options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
       :f.type==="date"?<DateInput type="date" value={v[f.name]??""} onChange={e=>set(e.target.value)}/>
       :<input value={v[f.name]??""} inputMode={f.type==="number"?"numeric":undefined} maxLength={f.max??12} autoComplete="off" onChange={e=>set(e.target.value)}/>}
     </Field>;})}
   </FormSection>
   <Outcome done="" error={error}/>
   <FormActions primary={tr("Save","Enregistrer")} icon={<Send aria-hidden="true"/>} busy={busy} secondary={<button type="button" className="button-secondary" disabled={busy} onClick={shut}><X aria-hidden="true"/>{tr("Back to the list","Retour à la liste")}</button>}/>
  </form>
 </div>;
 const seen=lines.filter(l=>onSearch||(l.state===show&&plain(l.name+" "+l.note).includes(plain(q.trim())))),many=(s:Show)=>counts?counts[s]??0:lines.filter(l=>l.state===s).length;
 const states:{id:Show;name:string}[]=[{id:"on",name:tr("In use","Utilisés")},{id:"wait",name:tr("Waiting for approval","En attente d’approbation")},{id:"off",name:tr("Ended or refused","Terminés ou refusés")}];
 return <div ref={box} className={formStyles.stack}>
  {note&&<p className={formStyles.note}>{note}</p>}
  <div className={styles.tools}>
   {canAdd&&<div className={formStyles.buttons}><button type="button" className="button-primary" onClick={()=>open(null)}><Plus aria-hidden="true"/>{addLabel}</button></div>}
   {tools}
   <Field lang={locale} label={tr("Search the list","Rechercher dans la liste")}><input type="search" value={q} maxLength={80} autoComplete="off" onChange={e=>setQ(e.target.value)}/></Field>
   <Chips label={tr("Lines shown","Lignes affichées")} value={show} onChange={onShow} choices={states.filter(s=>s.id==="on"||s.id===show||many(s.id)>0||(s.id==="wait"&&approve)).map(s=>({...s,count:answer?.ok?many(s.id):undefined}))}/>
  </div>
  <Outcome done={done} error={error}/>
  {!answer?.ok?<Unread answer={answer} locale={locale} retry={retry}/>
   :seen.length===0?<StateMessage kind="empty" message={q.trim()?tr("Nothing matches your search.","Aucun résultat pour cette recherche."):show==="wait"?tr("Nothing waits for approval.","Rien n’attend d’approbation."):tr("Nothing in this list yet.","Cette liste est vide.")}/>
   :<ul className={panel.rows}>{seen.map(l=><li key={l.id} className={panel.row}>
     <div className={panel.what}><h4 className={styles.name}>{l.name}</h4><p>{l.note}</p>
      {asked?.id===l.id&&<Field lang={locale} label={tr("Reason","Motif")+" ("+asked.label+")"} required><input id={reasonId} value={why} maxLength={240} autoComplete="off" onChange={e=>setWhy(e.target.value)}/></Field>}</div>
     <div className={styles.side}>
      <Pill tone={l.state==="on"?"ok":l.state==="wait"?"warn":"off"}>{l.state==="on"?tr("In use","Utilisé"):l.state==="wait"?tr("Waiting","En attente"):tr("Ended","Terminé")}</Pill>
      {l.state==="wait"&&l.mine&&<span className={formStyles.note}>{tr("You proposed this. Another person decides.","Vous l’avez proposé. Une autre personne décide.")}</span>}
      {l.state==="wait"&&!l.mine&&asked?.id!==l.id&&<>{approve&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>press(l,approve,tr("Approve","Approuver"),tr("Approved. It is in use.","Approuvé. C’est en vigueur."),"primary")}><Check aria-hidden="true"/>{tr("Approve","Approuver")}</button>}
       {refuse&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>press(l,refuse,tr("Refuse","Refuser"),tr("Refused.","Refusé."),"danger")}><X aria-hidden="true"/>{tr("Refuse","Refuser")}</button>}</>}
      {asked?.id===l.id&&<><button type="button" className={asked.tone==="danger"?"button-danger":"button-primary"} disabled={busy||why.trim().length<3} onClick={()=>void decide(asked.d,l,asked.label,asked.said,asked.tone,why.trim())}><Check aria-hidden="true"/>{asked.label}</button>
       <button type="button" className="button-secondary" disabled={busy} onClick={()=>{setAsked(null);front.markSaved();}}><X aria-hidden="true"/>{tr("Cancel","Annuler")}</button></>}
      {change?.when(l)&&asked?.id!==l.id&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>open(l)}><Pencil aria-hidden="true"/>{change.label}</button>}
      {end&&l.state==="on"&&asked?.id!==l.id&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>press(l,end,end.label,tr("Done.","C’est fait."),"danger")}><Archive aria-hidden="true"/>{end.label}</button>}
     </div></li>)}</ul>}
  {more&&answer?.ok&&<div className={formStyles.buttons}><button type="button" className="button-secondary" onClick={more}><RefreshCw aria-hidden="true"/>{tr("Show more","Afficher la suite")}</button></div>}
  {dialog}
 </div>;
}
