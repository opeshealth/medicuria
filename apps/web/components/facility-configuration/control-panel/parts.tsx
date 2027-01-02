"use client";
/** The small parts every section of the control panel is built from (drawing 23): head, tile, state, measure, switch, choice chips and the "why" dialog. */
import {useState} from "react";
import type {ComponentType,ReactNode} from "react";
import {Lock} from "lucide-react";
import {InFrontDialog} from "../../dashboards/kit";
import type {Locale} from "../text";
import {sectionHelp} from "../../../lib/facility-configuration/setting-help";
import {Explain,FieldHelp} from "../Explain";
import styles from "./control-panel.module.css";

export {styles};
export type Icon=ComponentType<{"aria-hidden"?:boolean|"true";className?:string}>;
export type Tone="ok"|"warn"|"bad"|"info"|"off";
/** What each section is given: the language, and the way to another section (and an area of it), for "Open" buttons. */
export type PanelProps={locale:Locale;go:(section:string,area?:string)=>void};
/** Two languages in one place: tr("English","Français"). */
export const words=(locale:Locale)=>(en:string,fr:string)=>locale==="fr"?fr:en;

/** Title with its "?" (`about`: its words in setting-help.ts), one line and the buttons of a section. */
export function Head({title,note,about,locale,children}:{title:string;note?:string;about:string;locale:Locale;children?:ReactNode}){
 return <div className={styles.sh}><div><div className={styles.headline}><h2 id="m29-section-title">{title}</h2><Explain name={title} lead={sectionHelp(about,locale)} locale={locale}/></div>{note&&<p>{note}</p>}</div>{children}</div>;
}
/** A state in words; the colour only supports the word. */
export function Pill({tone,icon:I,children}:{tone:Tone;icon?:Icon;children:ReactNode}){
 return <span className={styles.pill+" "+styles[tone]}>{I&&<I aria-hidden="true"/>}{children}</span>;
}
const TEXT_TONE:Record<Tone,string>={ok:"tg",warn:"tw",bad:"tb",info:"tm",off:"tm"};
/** One figure of the overview; pressing it opens its section. value null: it could not be read, and the tile says so. */
export function Tile({icon:I,label,value,note,tone="off",onOpen,locale}:{icon:Icon;label:string;value:string|null|undefined;note?:string;tone?:Tone;onOpen?:()=>void;locale:Locale}){
 const tr=words(locale),body=<><span className={styles.tt}><I aria-hidden="true"/>{label}</span><b>{value===undefined?"…":value===null?"—":value}</b>
  <small className={styles[value===null?"tw":TEXT_TONE[tone]]}>{value===undefined?tr("Reading…","Lecture…"):value===null?tr("Could not be read","Lecture impossible"):note}</small></>;
 return onOpen?<button type="button" className={styles.tile} onClick={onOpen}>{body}</button>:<div className={styles.tile}>{body}</div>;
}
/** A share of a whole, as a bar with its words. */
export function Meter({icon:I,label,value,note,percent}:{icon:Icon;label:string;value:string|null;note?:string;percent:number|null}){
 return <div className={styles.card+" "+styles.gg}><h3><I aria-hidden="true"/>{label}</h3><b>{value??"—"}</b>
  {percent!==null&&<div className={styles.meter} aria-hidden="true"><i style={{width:Math.max(0,Math.min(100,percent))+"%"}}/></div>}{note&&<small className={styles.note}>{note}</small>}</div>;
}
/** `help`: the words of its "?" in form-help.ts, for a card that shows a rule. */
export function Card({icon:I,title,help,locale="en",children}:{icon?:Icon;title:string;help?:string;locale?:Locale;children:ReactNode}){
 return <section className={styles.card} aria-label={title}><div className={styles.cardHead}><h3>{I&&<I aria-hidden="true"/>}{title}</h3>{help&&<FieldHelp id={help} name={title} locale={locale}/>}</div>{children}</section>;
}
/** Which rows to show, each choice with its count. */
export function Chips<K extends string>({label,value,choices,onChange}:{label:string;value:K;choices:{id:K;name:string;count?:number}[];onChange:(id:K)=>void}){
 return <div className={styles.chips} role="group" aria-label={label}>{choices.map(c=><button key={c.id} type="button" className={styles.chip} aria-pressed={value===c.id} onClick={()=>onChange(c.id)}>{c.name}{c.count!==undefined&&<small>{c.count}</small>}</button>)}</div>;
}
/** On or off. locked: it cannot be switched, and the reason stands in its place. */
export function Switch({name,on,onChange,locale,disabled=false,locked}:{name:string;on:boolean;onChange:()=>void;locale:Locale;disabled?:boolean;locked?:string}){
 const tr=words(locale);
 if(locked)return <span className={styles.lock}><Lock aria-hidden="true"/>{locked}</span>;
 return <label className={styles.sw}><input type="checkbox" role="switch" aria-label={name} checked={on} disabled={disabled} onChange={onChange}/><i aria-hidden="true"/><span>{on?tr("On","Activé"):tr("Off","Désactivé")}</span></label>;
}
/** Asks before a serious step: what will happen, and why it is done. send answers with the refusal in words, or nothing when it was done. */
export function WhyDialog({open,title,locale,icon,children,min=5,danger=false,confirm,onClose,send}:{open:boolean;title:string;locale:Locale;icon?:ComponentType<Record<string,unknown>>;children?:ReactNode;/** Fewest letters of the reason; 0: no reason is asked. */min?:number;danger?:boolean;confirm:string;onClose:()=>void;send:(reason:string)=>Promise<string|void>}){
 const tr=words(locale);
 const [reason,setReason]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const close=()=>{if(busy)return;setReason("");setError("");onClose();};
 const submit=async()=>{
  const why=reason.replace(/\s+/g," ").trim();
  if(why.length<min){setError(tr(`Write the reason, in at least ${min} characters.`,`Écrivez le motif, en au moins ${min} caractères.`));return;}
  setBusy(true);setError("");
  const refused=await send(why);
  setBusy(false);
  if(refused)setError(refused);else{setReason("");onClose();}
 };
 return <InFrontDialog open={open} onClose={close} title={title} icon={icon as never} lang={locale}>
  <form className={styles.why} onSubmit={e=>{e.preventDefault();void submit();}}>
   {children}
   {min>0&&<label className={styles.fl}>{tr("Reason","Motif")}<textarea rows={2} maxLength={300} required value={reason} aria-invalid={!!error} aria-describedby={error?"cp-why-said":undefined} onChange={e=>setReason(e.target.value)}/></label>}
   <p id="cp-why-said" className={styles.err} role="alert">{error}</p>
   <div className={styles.whyRow}><button type="button" className="button-secondary" onClick={close}>{tr("Cancel","Annuler")}</button>
    <button type="submit" className={danger?"button-danger":"button-primary"} disabled={busy}>{busy?tr("One moment…","Un instant…"):confirm}</button></div>
  </form></InFrontDialog>;
}
