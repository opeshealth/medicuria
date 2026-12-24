"use client";
/**
 * The drawn form dialog (#veil > #box > form.cx-form of the drawings): title and Close, an optional note, the fields, an alert line, and one
 * submit button across the width. It is rendered inside the scoped sheet of the drawing so the drawing's own rules draw it. A step that is not
 * connected still opens, so the form can be read; its submit is disabled and the reason is written in the form.
 */
import {DateInput} from "../../ui/DateInput";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {Check,X} from "lucide-react";
import {PatientCombobox} from "../../shared-pickers/pickers";
import type {FieldDef,Lang,Values} from "./types";
import {wordsFor} from "./words";

export type FormSpec={
 title:string;intro?:string;fields:readonly FieldDef[];initial?:Values;reason?:boolean;reasonLabel?:string;confirm?:boolean;
 submit:string;/** Why the submit cannot work yet; the form still opens. */off?:string|null;second?:boolean;
 /** Facts to decide on, shown above the fields. */notes?:readonly string[];
 /** Why the step cannot be sent now (or that its facts are still being read). */stop?:string|null;
 /** Returns a message to show in the form, or null when the step was accepted. */
 run:(values:Values)=>Promise<string|null>;
};
/** The hospital's own patient search; the chosen patient travels in the form like any other field. */
function PatientField({name,lang}:{name:string;lang:Lang}){
 const id=useId(),[patient,setPatient]=useState("");
 return <><PatientCombobox id={id} value={patient} onChange={setPatient} lang={lang}/><input type="hidden" name={name} value={patient}/></>;
}
const pickOpt=(o:readonly [string,string],lang:Lang)=>lang==="fr"?o[1]:o[0];

/** The form of a register step. It checks the fields and gives the focus back when it closes. */
export function FormDialog({form,lang,onClose}:{form:FormSpec;lang:Lang;onClose:()=>void}){
 const w=wordsFor(lang),box=useRef<HTMLDivElement>(null),errId=useId();
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const before=document.activeElement as HTMLElement|null;
  box.current?.querySelector<HTMLElement>("input,select,textarea,button[type=submit]")?.focus();
  return()=>before?.focus?.();
 },[]);
 const key=(e:React.KeyboardEvent)=>{
  if(e.key==="Escape"){e.stopPropagation();onClose();return;}
  if(e.key!=="Tab")return;
  const f=[...(box.current?.querySelectorAll<HTMLElement>("input:not([disabled]),select,textarea,button:not([disabled])")??[])];
  if(!f.length)return;
  const first=f[0],last=f[f.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
 };
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(busy||form.off||form.stop)return;
  const fd=new FormData(e.currentTarget),v:Values={};
  fd.forEach((val,k)=>{if(typeof val==="string")v[k]=val;});
  for(const f of form.fields){
   if(f.type==="file")continue;
   const val=(v[f.k]??"").trim();
   if(f.req&&!val)return setError(w.fillIn+(lang==="fr"?f.fr:f.en));
   if(f.type==="number"&&val&&!(Number(val)>=0))return setError(w.zeroOrMore);
  }
  if(form.reason&&!(v.why??"").trim())return setError(w.fillIn+(form.reasonLabel??w.reasonOrNote));
  if(form.confirm&&!v.ok)return setError(w.tick);
  setBusy(true);setError("");
  const message=await form.run(v);
  setBusy(false);
  if(message)setError(message);
 };
 return <div id="veil" style={{display:"block"}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div id="box" role="dialog" aria-modal="true" aria-label={form.title} ref={box} onKeyDown={key}>
   <form className="cx-form" noValidate onSubmit={submit}>
    <div className="ch"><h2>{form.title}</h2>
     <button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{w.close}</span></button></div>
    {form.intro&&<p className="fnote">{form.intro}</p>}
    {form.second&&<p className="fnote">{w.secondPerson}</p>}
    {form.off&&<p className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{form.off}</span></p>}
    {form.notes?.map(n=><p key={n} className="fnote">{n}</p>)}
    {form.stop&&<p className="cx-note warn" role="status"><span>{form.stop}</span></p>}
    {form.fields.map(f=>{
     const label=lang==="fr"?f.fr:f.en,name=f.k,init=form.initial?.[f.k]??"";
     if(f.type==="check")return <label key={f.k} className="chk"><input type="checkbox" name={name}/> {label}</label>;
     if(f.type==="patient")return <PatientField key={f.k} name={name} lang={lang}/>;
     return <label key={f.k}><span>{label}{f.req?" *":""}</span>
      {f.type==="select"?<select name={name} defaultValue={init}><option value="">-</option>{f.opts.map((o,i)=><option key={f.vals?.[i]??o[0]} value={f.vals?.[i]??o[0]}>{pickOpt(o,lang)}</option>)}</select>
       :f.type==="area"?<textarea name={name} rows={3} defaultValue={init}/>
       :f.type==="file"?<input type="file" name={name}/>
       :<DateInput name={name} type={f.type==="number"?"number":f.type==="date"?"date":f.type==="time"?"time":"text"} min={f.type==="number"?0:undefined} defaultValue={init}/>}
     </label>;
    })}
    {form.reason&&<label><span>{(form.reasonLabel??w.reasonOrNote)+" *"}</span><textarea name="why" rows={3}/></label>}
    {form.confirm&&<label className="chk"><input type="checkbox" name="ok"/> {w.checked}</label>}
    <p id="ferr" role="alert" aria-live="assertive" data-for={errId}>{error}</p>
    <button type="submit" className="button-primary b wide" disabled={!!form.off||!!form.stop||busy} aria-busy={busy||undefined}><Check aria-hidden="true"/><span>{form.submit}</span></button>
   </form>
  </div>
 </div>;
}
