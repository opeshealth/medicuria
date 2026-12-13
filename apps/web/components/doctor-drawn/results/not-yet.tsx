"use client";
/**
 * Drawn doctor actions that have no hospital service yet (owner order 14 December 2026: every drawn control is on).
 * - NotYet: the drawn button, enabled. Pressing it runs the step on screen and says plainly that nothing was saved.
 * - NotYetForm: the drawn side form (title, fields, one main button). Every field works; the final step never claims a save.
 * No invented records: fields start empty; the patient field, where drawn, shows the patient on screen, read-only.
 */
import {useEffect,useId,useState,type ReactNode} from "react";
import {Check,Save,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";

export type NyLang="en"|"fr";
export const NOT_CONNECTED={
 en:"Not connected to the hospital system yet: nothing was saved.",
 fr:"Pas encore relié au système de l'hôpital : rien n'a été enregistré.",
} as const;
export const NOT_CONNECTED_LIST={
 en:"Not connected to the hospital system yet: there is nothing to show.",
 fr:"Pas encore relié au système de l'hôpital : rien à afficher.",
} as const;

/** The page language (the shell sets <html lang>). */
export function pageLang():NyLang{
 return typeof document!=="undefined"&&document.documentElement.lang.toLowerCase().startsWith("fr")?"fr":"en";
}

const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const notice={height:"auto",whiteSpace:"normal",padding:8,marginTop:8,display:"block"} as const;

/** The drawn button, on. `why` stays as the screen-reader note on what is not connected; pressing it shows the notice. */
export function NotYet({icon:I,label,why,className,onPress}:{icon?:LucideIcon;label:ReactNode;why?:string;className?:string;onPress?:()=>void}){
 const id=useId();
 const [said,setSaid]=useState("");
 return <><button type="button" className={cx(d.sm,className)} aria-describedby={why?id:undefined} data-not-connected-action
  onClick={()=>{if(onPress){onPress();return;}setSaid(NOT_CONNECTED[pageLang()]);}}>{I&&<I aria-hidden="true"/>}{label}</button>
  {why&&<span id={id} className="visually-hidden">{why}</span>}
  {said&&<span className={cx(d.pill,d.warn)} role="status" data-not-connected style={notice}>{said}</span>}</>;
}

export type NyField={label:string;kind?:"text"|"date"|"time"|"area"|"number"|"select"|"pin"|"check";options?:string[];required?:boolean};
export type NyForm={title:string;fields:NyField[];submit:string;second?:string;intro?:string;check?:(values:string[])=>string};

const W={en:{close:"Close",patient:"Patient",choose:"Choose",need:"Fill in: {x}"},fr:{close:"Fermer",patient:"Patient",choose:"Choisir",need:"À remplir : {x}"}};

/** The drawn side form. `patient` is the name on screen (read-only), or null where the drawing has no patient field. */
export function NotYetForm({open,form,patient,lang,onClose,width}:{open:boolean;form:NyForm;patient:string|null;lang:NyLang;onClose:()=>void;width?:number}){
 const ids=useId(),w=W[lang];
 const [vals,setVals]=useState<string[]>([]),[said,setSaid]=useState(""),[need,setNeed]=useState("");
 useEffect(()=>{if(open){setVals(form.fields.map(()=>""));setSaid("");setNeed("");}},[open,form]);
 const submit=()=>{
  const miss=form.fields.find((f,i)=>f.required&&!(vals[i]??"").trim());
  if(miss){setNeed(w.need.replace("{x}",miss.label));return;}
  const why=form.check?.(vals)??"";if(why){setNeed(why);return;}
  setNeed("");setSaid(NOT_CONNECTED[lang]);
 };
 return <DrawnSidePanel open={open} title={form.title} closeLabel={w.close} onClose={onClose} width={width}>
  <form onSubmit={e=>{e.preventDefault();submit();}} noValidate data-not-connected-form>
   {form.intro&&<p style={{marginBottom:12}}>{form.intro}</p>}
   {patient!==null&&<><label className={d.label} htmlFor={ids+"p"}>{w.patient}</label><input id={ids+"p"} className={d.in} value={patient} readOnly style={{marginBottom:12}}/></>}
   {form.fields.map((f,i)=>{const id=ids+"f"+i,v=vals[i]??"",set=(x:string)=>setVals(s=>{const n=[...s];n[i]=x;return n;});
    if(f.kind==="check")return <div key={f.label} style={{marginBottom:12}}><label htmlFor={id} style={{display:"flex",gap:8,alignItems:"center",minHeight:44}}>
     <input id={id} type="checkbox" checked={v==="yes"} onChange={e=>set(e.target.checked?"yes":"")} required={f.required} style={{width:20,height:20}}/>{f.label}</label></div>;
    return <div key={f.label} style={{marginBottom:12}}><label className={d.label} htmlFor={id}>{f.label}</label>
     {f.kind==="area"?<textarea id={id} className={d.in} style={{minHeight:80}} maxLength={4000} value={v} onChange={e=>set(e.target.value)} required={f.required}/>
      :f.kind==="select"?<select id={id} className={d.in} value={v} onChange={e=>set(e.target.value)} required={f.required}><option value="">{w.choose}</option>{(f.options??[]).map(o=><option key={o} value={o}>{o}</option>)}</select>
      :f.kind==="pin"?<input id={id} className={d.in} type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={v} onChange={e=>set(e.target.value)} required={f.required}/>
      :<input id={id} className={d.in} type={f.kind==="number"?"text":f.kind??"text"} inputMode={f.kind==="number"?"numeric":undefined} maxLength={512} value={v} onChange={e=>set(e.target.value)} required={f.required}/>}</div>;})}
   {need&&<p className={cx(d.pill,d.warn)} role="alert" style={notice}>{need}</p>}
   <span style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="submit" className={cx(d.sm,d.p)} disabled={!!said}><Check aria-hidden="true"/>{form.submit}</button>
    {form.second&&<button type="button" className={d.sm} disabled={!!said} onClick={()=>setSaid(NOT_CONNECTED[lang])}><Save aria-hidden="true"/>{form.second}</button>}</span>
   {said&&<p className={cx(d.pill,d.warn)} role="status" data-not-connected style={notice}>{said}</p>}
  </form>
 </DrawnSidePanel>;
}
