"use client";
/**
 * The drawing's own building blocks (head, card, kpis, table, pill, bars, timeline, empty, crumb, key/value, tiles, drawer forms, "Not connected" line)
 * as React, emitting the drawing's class names so its scoped sheet (styles/drawn/<n>-<name>.css, wrapped in .dw-<n>) applies as drawn.
 * The caller imports that sheet BEFORE this file so the overrides in dw.module.css win. Data and every command come from the screens; nothing
 * here invents a figure. A screen with no service says so ("Not connected", with the reason) and its action is disabled; it never shows a sample.
 */
import {DateInput} from "../../ui/DateInput";
import {WordIcon} from "../../ui/WordIcon";
import {createContext,useContext,useEffect,useId,useRef,useState,type ComponentType,type CSSProperties,type FormEvent,type ReactNode} from "react";
import type {LucideIcon} from "lucide-react";
import {CircleCheck,Info,Undo2,X,Check} from "lucide-react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {CriticalAlerts} from "../kit";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {tooLong} from "../../../lib/clinical/kept-text.mjs";
import m from "./dw.module.css";

export const dwm=m;
export type PillTone="crit"|"urg"|"warn"|"ok"|"rou"|"off";
export type Lang="en"|"fr";

/** Language and document opener shared by every drawn screen of one workspace. `doc` opens the letterhead preview (Print preview first, then On screen). */
export const DwCtx=createContext<{L:Lang;doc:(title:string,node:ReactNode)=>void}>({L:"en",doc:()=>{}});
export const useDw=()=>useContext(DwCtx);
/** The drawing writes every word twice, English then French. */
export const useTr=()=>{const {L}=useDw();return (en:string,fr:string)=>L==="fr"?fr:en;};

/** The wrapper of a drawn screen: dw-<n> carries the drawing's tokens and every rule. `home` puts the hospital seal behind the screen (facility setting). */
export function Dw({wrap:W,home,children,attrs}:{/** Dw10 or Dw12, imported by the page before this file so its sheet comes first. */wrap:ComponentType<{children:ReactNode;className?:string}>;home?:boolean;children:ReactNode;attrs?:Record<string,string>}){
 const fp=useFacilityProfile();
 const seal=home&&fp?.values?.sealBase64&&fp.values.sealMediaType?`url(data:${fp.values.sealMediaType};base64,${fp.values.sealBase64})`:null;
 return <W className={m.root}><div className={seal?m.glass:undefined} data-seal-home={seal?"":undefined} style={seal?{"--hospital-seal":seal} as CSSProperties:undefined} {...attrs}>{children}</div></W>;
}
export const Head=({icon:I,title,sub,children}:{icon:LucideIcon;title:string;sub:ReactNode;children?:ReactNode})=>
 <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1>{title}</h1><p>{sub}</p></div></div><div className="cx-acts">{children}</div></div>;
export const Card=({title,extra,id,children}:{title?:ReactNode;extra?:ReactNode;id?:string;children:ReactNode})=>
 <div className="cx-card" role="region" id={title?undefined:id} aria-labelledby={title&&id?id:undefined}>{title&&<div className="ch"><h2 id={id}>{title}</h2>{extra}</div>}{children}</div>;
export type Kpi={label:string;value:ReactNode;icon:LucideIcon;tone?:"ok"|"warn"|"urg"|"off";hint?:string;go?:()=>void};
export const Kpis=({items}:{items:Kpi[]})=><div className="cx-kpis">{items.map(k=>{
 const body=<><span><k.icon aria-hidden="true"/></span><div><small>{k.label}</small><b>{k.value}</b>{k.hint&&<small>{k.hint}</small>}</div></>;
 return k.go?<button key={k.label} type="button" className={"cx-kpi"+(k.tone?" "+k.tone:"")} onClick={k.go}>{body}</button>:<div key={k.label} className={"cx-kpi"+(k.tone?" "+k.tone:"")}>{body}</div>;})}</div>;
export const Pill=({tone="rou",icon:I,children}:{tone?:PillTone;icon?:LucideIcon;children:ReactNode})=><span className={"pill "+tone}>{I&&<I aria-hidden="true"/>}{children}</span>;
export const Empty=({children}:{children:ReactNode})=><div className="cx-empty" role="status"><CircleCheck aria-hidden="true"/><b>{children}</b></div>;
export const Bars=({items,empty,fmt}:{items:[string,number][];empty:string;fmt?:(v:number)=>string})=>{
 const max=Math.max(1,...items.map(x=>x[1]));
 return items.length?<div className="bars">{items.map(([l,v])=><div key={l}><span>{l}</span><i><em style={{width:100*v/max+"%"}}/></i><b>{fmt?fmt(v):v}</b></div>)}</div>:<Empty>{empty}</Empty>;
};
export const Timeline=({items,empty}:{items:{key:string;what:string;meta:string;note?:string}[];empty:string})=>items.length
 ?<ul className="tl">{items.map(l=><li key={l.key}><b>{l.what}</b><small>{l.meta}</small>{l.note&&<span>{l.note}</span>}</li>)}</ul>:<Empty>{empty}</Empty>;
/** The drawing's list table: .cx-tb > table.list-rows, each cell wrapped in a div with its heading in data-l (and data-label for the app's phone stacking). */
export function Table({cols,rows,urgent}:{cols:string[];rows:{key:string;cells:ReactNode[];urgent?:boolean}[];urgent?:boolean}){
 return <div className="cx-tb"><table className="list-rows"><thead><tr>{cols.map((c,i)=><th key={i} scope="col">{c||<span className={m.sr}>{" "}</span>}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.key} data-urgent={r.urgent||undefined}>{r.cells.map((c,i)=><td key={i} data-l={cols[i]} data-label={cols[i]} data-primary={i===0?"":undefined}><div>{c}</div></td>)}</tr>)}</tbody></table></div>;
}
/** A table that has no rows because nothing is connected: its drawn column headings stay, the single row says why. */
export function NcTable({cols,why}:{cols:string[];why:string}){
 return <div className="cx-tb"><table className="list-rows"><thead><tr>{cols.map((c,i)=><th key={i} scope="col">{c||<span className={m.sr}>{" "}</span>}</th>)}</tr></thead>
  <tbody><tr><td colSpan={cols.length} data-label="" className={m.ncCell}><div>{why}</div></td></tr></tbody></table></div>;
}
export const Chips=({items,value,onChange,label}:{items:{id:string;label:string;n:number|string}[];value:string;onChange:(id:string)=>void;label:string})=>
 <div className="cx-chips" role="group" aria-label={label}>{items.map(c=><button key={c.id} type="button" aria-pressed={value===c.id} onClick={()=>onChange(c.id)}>{c.label}<em>{c.n}</em></button>)}</div>;
export const Tabs=({items,value,onChange,label}:{items:{id:string;label:string;icon:LucideIcon;note?:string}[];value:string;onChange:(id:string)=>void;label:string})=>
 <div className="cx-tabs" role="tablist" aria-label={label}>{items.map(t=><button key={t.id} type="button" role="tab" className={m.tab} aria-selected={value===t.id} onClick={()=>onChange(t.id)}><t.icon aria-hidden="true"/>{t.label}{t.note&&<span className={m.tabNote}>{" · "+t.note}</span>}</button>)}</div>;

/* ---------- more of the drawing's own pieces ---------- */
export const Crumb=({items,current}:{items:{label:string;go:()=>void}[];current:string})=>
 <p className="crumb">{items.map(i=><span key={i.label}><button type="button" className="lnk" onClick={i.go}>{i.label}</button> / </span>)}{current}</p>;
export const Kv=({rows}:{rows:[string,ReactNode][]})=><dl className="cx-kv">{rows.map(([k,v])=><div key={k} className={m.kvRow}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
export const Fnote=({children}:{children:ReactNode})=><p className="fnote">{children}</p>;
export const Row=({children}:{children:ReactNode})=><div className="cx-row">{children}</div>;
export const Grid=({n,children}:{n:2|3;children:ReactNode})=><div className={"grid"+n}>{children}</div>;
export const ListTools=({children}:{children:ReactNode})=><div className="listtools">{children}</div>;
export const Stack=({children}:{children:ReactNode})=><div className="stack">{children}</div>;
export const Due=({children,action}:{children:ReactNode;action?:ReactNode})=><div className="due"><div>{children}</div>{action}</div>;
export const Banner=({icon:I,title,children,action}:{icon:LucideIcon;title:string;children?:ReactNode;action?:ReactNode})=>
 <div className="tbb" role="status"><I aria-hidden="true"/><b>{title}</b>{children&&<span>{children}</span>}{action}</div>;
export const Tile=({icon:I,title,lines,tone,onClick}:{icon:LucideIcon;title:string;lines:string[];tone?:"od";onClick?:()=>void})=>{
 const body=<><I aria-hidden="true"/><b>{title}</b>{lines.map(l=><small key={l}>{l}</small>)}</>;
 return onClick?<button type="button" className={"tile"+(tone?" "+tone:"")} onClick={onClick}>{body}</button>:<div className={"tile"+(tone?" "+tone:"")}>{body}</div>;
};
export const Tiles=({children}:{children:ReactNode})=><div className="tiles">{children}</div>;
/** Urgent banners: the platform's one CriticalAlert, kept inside its box (the scoped sheet's `*{padding:0}` reset would otherwise squash it). */
export const Alerts=({label,children}:{label:string;children:ReactNode})=><div className={m.alerts}><CriticalAlerts label={label}>{children}</CriticalAlerts></div>;

/** A button in the drawing's two kinds. A disabled one says why in its title and to a screen reader. */
export function Btn({icon:I,label,onClick,primary,why,href,type="button",disabled}:{icon?:LucideIcon;label:string;onClick?:()=>void;primary?:boolean;why?:string;href?:string;type?:"button"|"submit";disabled?:boolean}){
 const cls=(primary?"button-primary":"button-secondary")+" b";
 const id=useId();
 if(href&&!why)return <Link className={cls} href={href}>{I&&<I aria-hidden="true"/>}<span>{label}</span></Link>;
 return <><button type={type} className={cls} onClick={onClick} disabled={!!why||disabled} title={why} aria-describedby={why?id:undefined}>{I&&<I aria-hidden="true"/>}<span>{label}</span></button>{why&&<span id={id} className={m.sr}>{why}</span>}</>;
}

/** The one "Not connected" line of a screen with no service: what is missing and why nothing can be shown or saved. */
export function NotConnected({why,title}:{why:string;title?:string}){
 const tr=useTr();
 return <p className={m.nc} role="status"><Info aria-hidden="true"/><span><b>{title??tr("Not connected","Non relié")}.</b> {why}</span></p>;
}

/* ---------- dialogs and forms (drawn #veil > #box) ---------- */
function useDialog(onClose:()=>void){
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const prev=document.activeElement as HTMLElement|null;
  const el=box.current;
  (el?.querySelector<HTMLElement>("input,select,textarea")??el?.querySelector<HTMLElement>("button"))?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==="Escape"){e.stopPropagation();onClose();return;}
   if(e.key!=="Tab"||!el)return;
   const f=[...el.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])")];
   if(!f.length)return;
   const first=f[0],last=f[f.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  };
  document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("keydown",key);prev?.focus?.();};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return box;
}
export function Drawer({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const tr=useTr();const box=useDialog(onClose);
 return <div id="veil" style={{display:"block",zIndex:"var(--layer-modal)"/* above the bar at the top, which hid the title and Close */}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div id="box" className="page cx" role="dialog" aria-modal="true" aria-label={title} ref={box}>
   <div className="ch"><h2>{title}</h2><button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{tr("Close","Fermer")}</span></button></div>
   {children}
  </div></div>;
}

export type Field={k:string;label:string;type?:"text"|"number"|"textarea"|"select"|"date"|"time"|"file"|"checkbox";req?:boolean;options?:[string,string][];value?:string;min?:number|string;max?:number|string;
 /** The longest text the service accepts: the box stops there, so nothing typed is refused for its length. */len?:number;
 /** The most characters the service keeps: a longer text is refused with a sentence and stays in the form, never cut. */keep?:number};
export type FormSpec={title:string;fields:Field[];submit:string;intro?:string;
 /** Present when no service can save this form: its fields show as drawn, are read only, and the submit button is disabled. */
 off?:string;
 /** Saves the values; returns an error sentence, or nothing when saved. Present only for a connected form. */
 run?:(v:Record<string,string>)=>Promise<string|void>|string|void;
 /** An existing screen that does the same work, offered when the form here cannot. */
 link?:{href:string;label:string};
 /** Extra words under the fields (for example a count). */
 note?:ReactNode};
/** The line that stays on the page after a form closed itself, naming the form that was saved. */
export function SavedLine({title}:{title:string}){
 const tr=useTr();
 return <p className={m.msg} data-tone="good" role="status"><Check aria-hidden="true" width={14} height={14}/> {title+tr(": saved"," : enregistré")}</p>;
}
/** A drawn form dialog: required fields marked *, the drawn "Fill in: ..." refusal, one command per open dialog.
 * Once saved it closes itself; a refusal keeps it open with everything that was typed. onSaved is the place to say on the page that it was saved. */
export function FormDrawer({spec,onClose,onSaved}:{spec:FormSpec;onClose:()=>void;onSaved?:()=>void}){
 const tr=useTr();
 // Only what was typed is kept; the rest comes from the form, so a list or a proposed value that is read late still reaches the open form.
 const [typed,setTyped]=useState<Record<string,string>>({});
 const v:Record<string,string>=Object.fromEntries(spec.fields.map(f=>[f.k,typed[f.k]??f.value??""]));
 const [err,setErr]=useState(""),[busy,setBusy]=useState(false);
 // Closed by hand while the answer was on its way: the late answer must not close a form that was opened since.
 const shown=useRef(true);useEffect(()=>{shown.current=true;return()=>{shown.current=false;};},[]);
 const set=(k:string,x:string)=>setTyped(p=>({...p,[k]:x}));
 const off=!!spec.off||!spec.run;
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  if(off||busy)return;
  const miss=spec.fields.find(f=>f.req&&f.type!=="checkbox"&&!(v[f.k]??"").trim());
  if(miss){setErr(tr("Fill in: ","Renseignez : ")+miss.label);return;}
  for(const f of spec.fields){const x=(v[f.k]??"").trim();if(f.keep&&x.length>f.keep){setErr(tr(tooLong("en",f.label,x,f.keep),tooLong("fr",f.label,x,f.keep)));document.getElementById("f-"+f.k)?.focus();return;}}
  setBusy(true);setErr("");
  const bad=await spec.run!(v);
  setBusy(false);
  if(bad){setErr(bad);return;}
  if(!shown.current)return;
  onSaved?.();onClose();
 };
 return <Drawer title={spec.title} onClose={onClose}>
  <form className="cx-form" noValidate onSubmit={submit}>
   {spec.intro&&<p className="fnote">{spec.intro}</p>}
   {off&&<NotConnected why={spec.off??""}/>}
   {spec.fields.map(f=>{
    const id="f-"+f.k;
    const common={id,name:f.k,disabled:off,"aria-required":f.req||undefined};
    return f.type==="checkbox"
     ?<label key={f.k} className="chk"><input type="checkbox" {...common} checked={v[f.k]==="1"} onChange={e=>set(f.k,e.target.checked?"1":"")}/> {f.label}</label>
     :<label key={f.k} htmlFor={id}><span><WordIcon words={f.label}/>{f.label}{f.req?" *":""}</span>
      {f.type==="textarea"?<textarea {...common} rows={3} maxLength={f.len} value={v[f.k]} onChange={e=>set(f.k,e.target.value)}/>
       :f.type==="select"?<select {...common} value={v[f.k]} onChange={e=>set(f.k,e.target.value)}><option value="">—</option>{(f.options??[]).map(([a,b])=><option key={a} value={a}>{b}</option>)}</select>
       :f.type==="file"?<input {...common} type="file" onChange={e=>set(f.k,e.target.files?.[0]?.name??"")}/>
       :<DateInput {...common} type={f.type??"text"} min={f.min} max={f.max} maxLength={f.len} inputMode={f.type==="number"?"numeric":undefined} value={v[f.k]} onChange={e=>set(f.k,e.target.value)}/>}
     </label>;
   })}
   {spec.note}
   {spec.link&&<Row><Link className="button-secondary b" href={spec.link.href}><span>{spec.link.label}</span></Link></Row>}
   <p id="ferr" role="alert">{err}</p>
   <button type="submit" className="button-primary b wide" disabled={off||busy} title={off?spec.off:undefined}><Check aria-hidden="true"/><span>{spec.submit}</span></button>
  </form></Drawer>;
}

/** The screen-level state of one open drawer, so a screen can open any form with one call. */
export function useForms(){
 const [spec,setSpec]=useState<FormSpec|null>(null);
 const [bump,setBump]=useState(0),[last,setLast]=useState("");
 return {open:(s:FormSpec|null)=>{setLast("");setSpec(s);},
  /** The same form again, when a list it offers has been read since it was opened; what was typed stays. Does nothing when that form is not open. */
  refresh:(s:FormSpec)=>setSpec(p=>p&&p.title===s.title?s:p),
  node:spec?<FormDrawer key={spec.title} spec={spec} onClose={()=>setSpec(null)} onSaved={()=>{setBump(n=>n+1);setLast(spec.title);}}/>:last?<SavedLine title={last}/>:null,saved:bump,close:()=>setSpec(null)};
}

/** The drawn settings page (.su-*): section menu, rows with their explanation and control, and the reason/approval bar. Read only unless the caller connects a save. */
export type SetRow={k:string;label:string;help?:string;type:"number"|"text"|"toggle"|"chips"|"lock"|"info"|"select";unit?:string;value?:string|number|boolean|string[];info?:ReactNode;options?:[string,string][]};
export type SetSection={id:string;name:string;icon:LucideIcon;desc?:string;rows:SetRow[]};
export function SetupPage({title,sub,icon:I,sections,at,onAt,off,acts,children,bar=true}:{title:string;sub:string;icon:LucideIcon;sections:SetSection[];at:string;onAt:(id:string)=>void;off:string;/** Buttons of the page's heading. */acts?:ReactNode;children?:ReactNode;/** false: a page that saves its changes elsewhere draws no bar that can never be used. */bar?:boolean}){
 const tr=useTr();
 const sec=sections.find(s=>s.id===at)??sections[0];
 const ctl=(r:SetRow)=>{
  const lab=r.label;
  if(r.type==="lock")return <span className="su-lock"><Info aria-hidden="true"/>{tr("Always on","Toujours actif")}</span>;
  if(r.type==="info")return <div>{r.info}</div>;
  if(r.type==="toggle")return <label className="su-sw"><input type="checkbox" checked={!!r.value} disabled aria-label={lab} readOnly/><span/><em>{r.value?tr("Yes","Oui"):tr("No","Non")}</em></label>;
  if(r.type==="chips")return <div className="su-chips">{(r.value as string[]??[]).map(x=><span key={x}>{x}</span>)}</div>;
  if(r.type==="select")return <select disabled aria-label={lab} value={String(r.value??"")}>{(r.options??[]).map(([a,b])=><option key={a} value={a}>{b}</option>)}</select>;
  return <div className="su-in"><DateInput type={r.type} value={r.value==null?"":String(r.value)} disabled aria-label={lab} readOnly/>{r.unit&&<b>{r.unit}</b>}</div>;
 };
 return <>
  <Head icon={I} title={title} sub={sub}>{acts}</Head>
  {children}
  <div className="su"><nav className="su-nav" aria-label={tr("Settings sections","Sections")}>{sections.map(s=><button key={s.id} type="button" aria-current={s===sec} onClick={()=>onAt(s.id)}><s.icon aria-hidden="true"/><span>{s.name}</span></button>)}</nav>
   <div className="su-body"><section className="cx-card su-panel"><header><h2>{sec.name}</h2>{sec.desc&&<p>{sec.desc}</p>}</header>
    <p className="su-note"><Info aria-hidden="true"/>{off}</p>
    {sec.rows.map(r=><div key={r.k} className={"su-row"+(r.type==="chips"?" wide_":"")}><div><b>{r.label}</b>{r.help&&<small>{r.help}</small>}</div>{ctl(r)}</div>)}
   </section>
   {bar&&<div className="su-bar"><span>{tr("No unsaved change","Aucun changement")}</span>
    <input placeholder={tr("Reason for the change","Motif du changement")} aria-label={tr("Reason","Motif")} disabled/>
    <Btn icon={Undo2} label={tr("Discard","Annuler")} why={off}/><Btn primary icon={Check} label={tr("Send for approval","Envoyer pour approbation")} why={off}/></div>}
   </div></div></>;
}

/** A table on a printed sheet (the letterhead sheet styles plain th/td). Empty rows print one dash row, as drawn. */
export function DocTable({head,rows}:{head:string[];rows:ReactNode[][]}){
 return <table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>):<tr><td colSpan={head.length}>{"\u2014"}</td></tr>}</tbody></table>;
}

/**
 * The address is the one source of the screen: a sidebar item opens `?view=<id>` and the workspace follows it. Reads useSearchParams and also listens
 * to the shell's `medicuria:navigation-change` event and to back/forward, so a sidebar click updates the page without a reload. `navigate` pushes a
 * new address (never replaceState) and announces it.
 */
export function useAddress(){
 const sp=useSearchParams();
 const [qs,setQs]=useState(()=>sp.toString());
 useEffect(()=>{setQs(sp.toString());},[sp]);
 useEffect(()=>{
  const sync=()=>setQs(fullAddress().search.replace(/^\?/,""));
  window.addEventListener("medicuria:navigation-change",sync);window.addEventListener("popstate",sync);
  sync();
  return()=>{window.removeEventListener("medicuria:navigation-change",sync);window.removeEventListener("popstate",sync);};
 },[]);
 const params=new URLSearchParams(qs);
 const navigate=(next:Record<string,string|null>,keep=false)=>{
  const u=new URL(fullAddress().href);
  if(!keep)u.search="";
  for(const [k,v] of Object.entries(next)){if(v===null||v==="")u.searchParams.delete(k);else u.searchParams.set(k,v);}
  window.history.pushState(null,"",u.pathname+u.search);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
  window.scrollTo({top:0});
 };
 return {params,navigate};
}