"use client";
/**
 * Second set of building blocks of the drawn work pages (13-theatre.html and 14-wards-maternity.html), next to DrawnWork.tsx: the greeting hero,
 * crumb, profile head with tabs, key/value list, timeline, the drawn form and its dialog, and the list card with chips, search and sort.
 * They emit the drawings' own class names (.hero .greet .crumb .profile .ptabs .cx-kv .tl .cx-form #veil #box) and decide nothing.
 * A form whose step has no service yet keeps its drawn fields, shows them disabled and says why on one line (never a fake save).
 */
import {DateInput} from "../ui/DateInput";
import {PhoneInput} from "../ui/PhoneInput";
import {WordIcon} from "../ui/WordIcon";
import Link from "next/link";
import {useEffect,useId,useRef,useState,type FormEvent,type ReactNode} from "react";
import {Check,X} from "lucide-react";
import {Chips,SearchBox,cx,type Chip,type Icon} from "./DrawnWork";
import {tooLong} from "../../lib/clinical/kept-text.mjs";
import {numberUnread} from "../../lib/typed-amount";

export type L="en"|"fr";
export const pick=(lang:L,en:string,fr:string)=>lang==="fr"?fr:en;

/** Welcome block and the three drawn big buttons (.hero > .greet + .b). */
export function Hero({welcome,name,role,children}:{welcome:string;name?:string;role?:ReactNode;children:ReactNode}){
  return <div className="hero"><div className="greet"><span>{welcome}</span>{name?<b>{name}</b>:null}{role?<span>{role}</span>:null}</div>{children}</div>;
}
/** The drawn big hero button: opens a page, or is shown disabled with its reason. */
export function HeroLink({href,icon:I,label,primary,off}:{href?:string;icon:Icon;label:string;primary?:boolean;off?:string}){
  const cls=cx(primary?"button-primary":"button-secondary","b");
  if(!href||off)return <button type="button" className={cls} disabled title={off} aria-description={off}><I aria-hidden="true"/><span>{label}</span></button>;
  return <Link className={cls} href={href}><I aria-hidden="true"/><span>{label}</span></Link>;
}
export const Stack=({children}:{children:ReactNode})=><div className="stack">{children}</div>;
export const Grid2=({children}:{children:ReactNode})=><div className="grid2">{children}</div>;
export const Grid3=({children}:{children:ReactNode})=><div className="grid3">{children}</div>;
export const Crumb=({label,here,href}:{label:string;here:string;href:string})=><p className="crumb"><Link className="lnk" href={href}>{label}</Link> / {here}</p>;
/** A "due" row: bold line, small line, action (needs-attention lists). */
export function DueRow({title,sub,action}:{title:ReactNode;sub?:ReactNode;action?:ReactNode}){
  return <div className="due"><div><b>{title}</b>{sub?<small>{sub}</small>:null}</div>{action}</div>;
}
export function Kv({rows}:{rows:[string,ReactNode][]}){
  return <dl className="cx-kv">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
export type TlItem={key:string;title:ReactNode;sub?:ReactNode;note?:ReactNode};
export function Timeline({items,empty}:{items:TlItem[];empty:ReactNode}){
  if(!items.length)return <>{empty}</>;
  return <ul className="tl">{items.map(i=><li key={i.key}><b>{i.title}</b>{i.sub?<small>{i.sub}</small>:null}{i.note?<span>{i.note}</span>:null}</li>)}</ul>;
}
/** The patient head of a record page: photo block with initials, name, lines, pills. */
export function Profile({initials,name,line,children}:{initials:string;name:ReactNode;line?:ReactNode;children?:ReactNode}){
  return <div className="cx-card profile"><span className="photo" aria-hidden="true">{initials}</span><div className="who360"><h1>{name}</h1>{line?<p>{line}</p>:null}{children}</div></div>;
}
export type PTab={key:string;label:string;icon?:Icon};
/** Underlined record tabs (.ptabs): arrow keys move between them, the selected one is announced. */
export function PTabs({tabs,active,onChange,label}:{tabs:PTab[];active:string;onChange:(k:string)=>void;label:string}){
  const ref=useRef<HTMLDivElement>(null);
  const move=(e:React.KeyboardEvent,i:number)=>{
    if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;
    const n=(i+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;onChange(tabs[n].key);
    requestAnimationFrame(()=>ref.current?.querySelectorAll<HTMLButtonElement>("button")[n]?.focus());
  };
  return <div className="ptabs" role="tablist" aria-label={label} ref={ref}>{tabs.map((t,i)=><button key={t.key} type="button" role="tab" aria-selected={active===t.key} tabIndex={active===t.key?0:-1} onKeyDown={e=>move(e,i)} onClick={()=>onChange(t.key)}>{t.icon&&<t.icon aria-hidden="true"/>}<span>{t.label}</span></button>)}</div>;
}
/** The "Not connected" line and its reason. */
export function NotConnected({lang,why}:{lang:L;why:string}){
  return <p className="fnote" role="status">{pick(lang,"Not connected: ","Non connecté : ")+why}</p>;
}

export type FieldSpec={name:string;label:string;type?:"text"|"tel"|"number"|"date"|"time"|"select"|"textarea"|"checkbox"|"file";required?:boolean;options?:[string,string][];/** Options that are shown and cannot be chosen now; the words of the option say why. */off?:string[];value?:string;hint?:string;min?:number;max?:number;
 /** The most characters the service keeps: a longer text is refused with a sentence and stays in the form, never cut. */keep?:number};
/** A telephone field: the one phone box, with the hospital's dialling code. The form still reads the value by its name. */
function TelField({name,value,lang,disabled}:{name:string;value?:string;lang:"en"|"fr";disabled?:boolean}){
 const [v,setV]=useState(value??"");
 return <PhoneInput name={name} lang={lang} value={v} onValueChange={setV} disabled={disabled} maxLength={40}/>;
}
export type FormProps={title:string;intro?:string;fields:FieldSpec[];ok:string;close:string;lang:L;
  /** Submit handler: returns an error line, or null when saved. Absent when the step has no service yet. */
  onSubmit?:(values:Record<string,string>)=>Promise<string|null>|string|null;
  /** Why the form cannot be saved yet (no service): the fields stay, disabled. */
  notConnected?:string;onClose:()=>void;
  /** Something to know before saving, above the fields. It never holds the form. */
  notice?:ReactNode};

/** Drawn dialog: the sheet over the page (#veil > #box), closes on Escape, keeps the focus inside, returns it on close. The wide one is never wider than the screen. */
export function DrawnDialog({label,onClose,children,wide}:{label:string;onClose:()=>void;children:ReactNode;wide?:boolean}){
  const box=useRef<HTMLDivElement>(null);
  const id=useId();
  useEffect(()=>{
    const before=document.activeElement as HTMLElement|null;
    const first=box.current?.querySelector<HTMLElement>("input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])");
    (first??box.current)?.focus();
    const key=(e:KeyboardEvent)=>{
      // A question asked over this sheet has its own keys: Escape answers the question and leaves the sheet, with what was typed, open.
      const over=(e.target as Element|null)?.closest?.("dialog");if(over&&!over.contains(box.current))return;
      if(e.key==="Escape"){e.stopPropagation();onClose();return;}
      if(e.key!=="Tab"||!box.current)return;
      const f=[...box.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])")].filter(x=>x.offsetParent!==null);
      if(!f.length)return;
      const a=f[0],z=f[f.length-1];
      if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}
      else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}
    };
    document.addEventListener("keydown",key,true);
    return()=>{document.removeEventListener("keydown",key,true);before?.focus?.();};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  return <div id="veil" style={{display:"block",zIndex:"var(--layer-modal)"/* above the bar at the top, which hid the title and Close */}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div id="box" ref={box} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} style={wide?{maxWidth:"min(980px,100%)"}:undefined}><span id={id} className="visually-hidden">{label}</span>{children}</div>
  </div>;
}

/** One drawn form (.cx-form): labels over controls, required stars, one error line, one submit. */
export function DrawnForm(p:FormProps){
  const [err,setErr]=useState("");const [busy,setBusy]=useState(false);
  const off=!p.onSubmit||!!p.notConnected;
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();if(off||busy)return;
    const f=e.currentTarget;const v:Record<string,string>={};
    for(const x of p.fields){
      const el=f.elements.namedItem(x.name) as HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement|null;
      v[x.name]=el?(x.type==="checkbox"?((el as HTMLInputElement).checked?"1":""):x.type==="file"?((el as HTMLInputElement).files?.[0]?.name??""):String(el.value).trim()):"";
      // The browser gives an empty value for a number it cannot read ("5.000.000"): said here, never saved as if nothing was written.
      if(x.type==="number"&&el?.validity?.badInput){setErr(numberUnread(p.lang,x.label));el.focus();return;}
      if(x.required&&!v[x.name]){setErr(pick(p.lang,"Fill in: ","Renseignez : ")+x.label);return;}
      const long=x.keep?tooLong(p.lang,x.label,v[x.name],x.keep):"";if(long){setErr(long);el?.focus();return;}
    }
    setBusy(true);setErr("");
    try{const r=await p.onSubmit!(v);if(r)setErr(r);}finally{setBusy(false);}
  };
  return <form className="cx-form" noValidate onSubmit={submit}>
    <div className="ch"><h2>{p.title}</h2><button type="button" className="button-secondary b" onClick={p.onClose}><X aria-hidden="true"/><span>{p.close}</span></button></div>
    {p.intro?<p className="fnote">{p.intro}</p>:null}
    {p.notice}
    {p.fields.map(f=>{
      const star=f.required?" *":"";const dis={disabled:off};
      if(f.type==="checkbox")return <label key={f.name} className="chk"><input type="checkbox" name={f.name} defaultChecked={f.value==="1"||f.value==="true"} {...dis}/> {f.label}</label>;
      return <label key={f.name}><span><WordIcon words={f.label}/>{f.label+star}</span>
        {f.type==="select"?<select name={f.name} defaultValue={f.value??""} {...dis}><option value="">-</option>{f.options?.map(([k,l])=><option key={k} value={k} disabled={f.off?.includes(k)}>{l}</option>)}</select>
         :f.type==="textarea"?<textarea name={f.name} rows={3} defaultValue={f.value} {...dis}/>
         :f.type==="tel"?<TelField name={f.name} value={f.value} lang={p.lang==="fr"?"fr":"en"} {...dis}/>
         :<DateInput name={f.name} type={f.type??"text"} defaultValue={f.value} min={f.min} max={f.max} {...dis}/>}
        {f.hint?<small>{f.hint}</small>:null}</label>;
    })}
    {p.notConnected?<NotConnected lang={p.lang} why={p.notConnected}/>:null}
    <p role="alert" aria-live="polite">{err}</p>
    <button type="submit" className="button-primary b wide" disabled={off||busy} title={p.notConnected} aria-description={p.notConnected}><Check aria-hidden="true"/><span>{p.ok}</span></button>
  </form>;
}
export function FormDialog(p:FormProps){return <DrawnDialog label={p.title} onClose={p.onClose}><DrawnForm {...p}/></DrawnDialog>;}

/** Confirmation sheet in the drawing's dialog (retire a rule, authorise a discharge). */
export function ConfirmSheet({title,body,ok,close,onOk,onClose,busy,off}:{title:string;body:string;ok:string;close:string;onOk:()=>void;onClose:()=>void;busy?:boolean;off?:string}){
  return <DrawnDialog label={title} onClose={onClose}>
    <div className="ch"><h2>{title}</h2></div><p>{body}</p>{off?<p className="fnote" role="status">{off}</p>:null}
    <div className="cx-row end"><button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{close}</span></button>
      <button type="button" className="button-primary b" onClick={onOk} disabled={busy||!!off} title={off}><Check aria-hidden="true"/><span>{ok}</span></button></div>
  </DrawnDialog>;
}

/** The drawn list card: status chips, search, sort, count, then the table, with its Export and Print list tools underneath. */
export function ListShell({chips,chip,onChip,query,onQuery,sort,onSort,shown,total,labels,children,tools,disabled,chipsLabel}:{
  chips?:Chip[];chip?:string;onChip?:(k:string)=>void;query:string;onQuery:(v:string)=>void;sort:"listed"|"name";onSort:(v:"listed"|"name")=>void;
  shown:number;total:number;labels:{search:string;sort:string;asListed:string;byName:string};children:ReactNode;tools?:ReactNode;disabled?:boolean;chipsLabel:string}){
  return <><div className="cx-card">
    {chips&&chips.length>0&&<Chips label={chipsLabel} items={chips} active={chip??"all"} onChange={onChip??(()=>undefined)} disabled={disabled}/>}
    <div className="cx-bar fil">
      <SearchBox value={query} onChange={onQuery} label={labels.search} disabled={disabled}/>
      <label className="fsel">{labels.sort}<select value={sort} onChange={e=>onSort(e.target.value as "listed"|"name")} disabled={disabled}><option value="listed">{labels.asListed}</option><option value="name">{labels.byName}</option></select></label>
      <span className="cx-count" role="status">{shown} / {total}</span>
    </div>
    {children}
  </div>{tools&&<div className="listtools">{tools}</div>}</>;
}
