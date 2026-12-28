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
import type {FieldDef,FormAbout,Lang,Values} from "./types";
import {wordsFor} from "./words";
import css from "./register.module.css";

export type FormSpec={
 title:string;intro?:string;fields:readonly FieldDef[];initial?:Values;reason?:boolean;reasonLabel?:string;confirm?:boolean;
 submit:string;/** Why the submit cannot work yet; the form still opens. */off?:string|null;second?:boolean;/** The second person is the hospital's choice. */secondMaybe?:boolean;
 /** Facts to decide on, shown above the fields. */notes?:readonly string[];
 /** Why the step cannot be sent now (or that its facts are still being read). */stop?:string|null;
 /** A caution that does not stop the step. */warn?:string|null;
 /** What the chosen answers mean, said while the form is filled in. */about?:FormAbout;
 /** Returns a message to show in the form, or null when the step was accepted. */
 run:(values:Values)=>Promise<string|null>;
};
/** The hospital's own patient search; the chosen patient travels in the form like any other field. */
function PatientField({name,lang,label}:{name:string;lang:Lang;label:string}){
 const id=useId(),[patient,setPatient]=useState("");
 return <><PatientCombobox id={id} value={patient} onChange={setPatient} lang={lang} label={label}/><input type="hidden" name={name} value={patient}/></>;
}
const initOf=(f:FieldDef,form:FormSpec)=>form.initial?.[f.k]??(typeof f.init==="function"?f.init():f.init)??"";
const pickOpt=(o:readonly [string,string],lang:Lang)=>lang==="fr"?o[1]:o[0];

/** The answers of the form. Boxes ticked under one question are one answer, separated by commas. */
function answers(el:HTMLFormElement,fields:readonly FieldDef[]):Values{
 const fd=new FormData(el),v:Values={};
 fd.forEach((val,k)=>{if(typeof val==="string")v[k]=val;});
 for(const f of fields)if(f.type==="ticks")v[f.k]=fd.getAll(f.k).filter(x=>typeof x==="string").join(",");
 return v;
}

/** The form of a register step. It checks the fields and gives the focus back when it closes. */
export function FormDialog({form,lang,onClose}:{form:FormSpec;lang:Lang;onClose:()=>void}){
 const w=wordsFor(lang),box=useRef<HTMLDivElement>(null),errId=useId();
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [now,setNow]=useState<Values>(()=>Object.fromEntries(form.fields.map(f=>[f.k,initOf(f,form)])));
 const about=form.about?.(now,lang);
 useEffect(()=>{
  const before=document.activeElement as HTMLElement|null;
  box.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,textarea,button[type=submit]")?.focus();
  return()=>before?.focus?.();
 },[]);
 const key=(e:React.KeyboardEvent)=>{
  if(e.key==="Escape"){e.stopPropagation();onClose();return;}
  if(e.key!=="Tab")return;
  const f=[...(box.current?.querySelectorAll<HTMLElement>("input:not([disabled]):not([type=hidden]),select,textarea,summary,button:not([disabled])")??[])].filter(x=>x.offsetParent!==null);   // not the closed "More details"
  if(!f.length)return;
  const first=f[0],last=f[f.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
 };
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(busy||form.off||form.stop)return;
  const v=answers(e.currentTarget,form.fields);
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
 return <div id="veil" style={{display:"block",zIndex:"var(--layer-modal)"/* above the bar at the top, which hid the title and Close */}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div id="box" role="dialog" aria-modal="true" aria-label={form.title} ref={box} onKeyDown={key}>
   <form className="cx-form" noValidate onSubmit={submit} onChange={form.about?e=>setNow(answers(e.currentTarget,form.fields)):undefined}>
    <div className="ch"><h2>{form.title}</h2>
     <button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{w.close}</span></button></div>
    {form.intro&&<p className="fnote">{form.intro}</p>}
    {form.second&&<p className="fnote">{form.secondMaybe?w.secondMaybe:w.secondPerson}</p>}
    {form.off&&<p className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{form.off}</span></p>}
    {form.notes?.map(n=><p key={n} className="fnote">{n}</p>)}
    <div role="status">{about?.notes.map(n=><p key={n} className="fnote"><b>{n}</b></p>)}
     {[form.warn,about?.warn].filter(Boolean).map(n=><p key={n} className="cx-note warn"><b>{n}</b></p>)}</div>
    {form.stop&&<p className="cx-note warn" role="status"><span>{form.stop}</span></p>}
    {(()=>{const one=(f:FieldDef)=>{
     const label=lang==="fr"?f.fr:f.en,name=f.k,init=initOf(f,form);
     // One possible answer is not a question: it is said, and sent, without a list to open.
     if(f.type==="select"&&f.req&&!f.ask&&f.opts.length===1&&(!init||init===(f.vals?.[0]??f.opts[0][0])))return <p key={f.k} className="fnote">{label}: <b>{pickOpt(f.opts[0],lang)}</b><input type="hidden" name={name} value={f.vals?.[0]??f.opts[0][0]}/></p>;
     if(f.type==="check")return <label key={f.k} className="chk"><input type="checkbox" name={name}/> {label}</label>;
     if(f.type==="ticks")return <fieldset key={f.k} className={css.ticks}><legend>{label}{f.req?" *":""}</legend>
      {f.opts.map((o,i)=>{const val=f.vals?.[i]??o[0];return <label key={val} className="chk"><input type="checkbox" name={name} value={val} defaultChecked={init.split(",").includes(val)}/> {pickOpt(o,lang)}</label>;})}</fieldset>;
     if(f.type==="patient")return <PatientField key={f.k} name={name} lang={lang} label={label+(f.req?" *":"")}/>;
     return <label key={f.k}><span>{label}{f.req?" *":""}</span>
      {f.type==="select"?<><select name={name} defaultValue={init}><option value="">-</option>{f.opts.map((o,i)=><option key={f.vals?.[i]??o[0]} value={f.vals?.[i]??o[0]}>{pickOpt(o,lang)}</option>)}</select>{f.req&&!f.opts.length&&<small className="fnote">{f.none?(lang==="fr"?f.none[1]:f.none[0]):lang==="fr"?"Rien à choisir pour le moment.":"Nothing to choose yet."}</small>}</>
       :f.type==="area"?<textarea name={name} rows={3} defaultValue={init}/>
       :f.type==="file"?<input type="file" name={name}/>
       :<DateInput name={name} type={f.type==="number"?"number":f.type==="date"?"date":f.type==="time"?"time":"text"} min={f.type==="number"?0:undefined} defaultValue={init}/>}
     </label>;
    };
    const later=form.fields.filter(f=>f.later&&!f.req);
    return <>{form.fields.filter(f=>!later.includes(f)).map(one)}{later.length>0&&<details className={css.later}><summary>{w.moreDetails}</summary>{later.map(one)}</details>}</>;})()}
    {form.reason&&<label><span>{(form.reasonLabel??w.reasonOrNote)+" *"}</span><textarea name="why" rows={3}/></label>}
    {form.confirm&&<label className="chk"><input type="checkbox" name="ok"/> {w.checked}</label>}
    <p id="ferr" role="alert" aria-live="assertive" data-for={errId}>{error}</p>
    <button type="submit" className="button-primary b wide" disabled={!!form.off||!!form.stop||busy} aria-busy={busy||undefined}><Check aria-hidden="true"/><span>{form.submit}</span></button>
   </form>
  </div>
 </div>;
}
