"use client";
/**
 * The drawing's own building blocks (15-administration-it.html: head, card, kv, pill, empty, timeline, bars, form dialog) as React, emitting
 * the drawing's class names inside <Dw15>. Nothing here decides or fetches anything.
 */
import {SavedNotice,type Notice} from "../../ui/SavedNotice";
import {DateInput} from "../../ui/DateInput";
import {PhoneInput} from "../../ui/PhoneInput";
import {useEffect,useId,useRef,type KeyboardEvent,type ReactNode} from "react";
import {CircleAlert,Lock,Loader,WifiOff,Ban,LogIn,TriangleAlert} from "lucide-react";
import {icon} from "./icons";
import css from "./admin-it.module.css";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import {L2,fieldLabel,optionPairs,stateLook,stateWord,type Lang,type LogLine} from "../../../lib/identity-and-access/admin-it/model";
import {useFacilityProfile} from "../../../lib/facility-profile";
import type {FieldDef} from "../../../lib/identity-and-access/admin-it/spec-types";
import {stateWord as serverWord} from "../../reliability/state-words";
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec";
import type {Phase} from "./useAdminData";

export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
export function Ico({name,className}:{name:string;className?:string}){const I=icon(name);return <I aria-hidden="true" className={cx(css.ico,className)}/>;}

export function Btn({label,icon:name,onClick,primary,disabled,title,haspopup,describedBy,type="button",expanded,controls}:{expanded?:boolean;controls?:string;label:string;icon:string;onClick?:()=>void;primary?:boolean;disabled?:boolean;title?:string;haspopup?:boolean;describedBy?:string;type?:"button"|"submit"}){
 return <button type={type} className={(primary?"button-primary":"button-secondary")+" b"} onClick={onClick} disabled={disabled} title={title} aria-haspopup={haspopup?"dialog":undefined} aria-describedby={describedBy} aria-expanded={expanded} aria-controls={controls}><Ico name={name}/><span>{label}</span></button>;
}
export function Head({icon:name,title,sub,acts,id}:{icon:string;title:string;sub?:string;acts?:ReactNode;id?:string}){
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Ico name={name}/></span><div><h1 id={id}>{title}</h1>{sub&&<p>{sub}</p>}</div></div>{acts&&<div className="cx-acts">{acts}</div>}</div>;
}
/** Which rows of how many are on the screen, and the way to the others. Nothing is drawn while everything fits on one page. */
export function Pages({at,total,go,lang}:{at:{page:number;pages:number;from:number;to:number};total:number;go:(page:number)=>void;lang:Lang}){
 if(at.pages<2)return null;
 const fr=lang==="fr";
 return <div className="cx-bar"><Btn label={fr?"Précédent":"Previous"} icon="chevron-left" disabled={at.page===0} onClick={()=>go(at.page-1)}/>
  <span role="status">{fr?`${at.from} à ${at.to} sur ${total}`:`${at.from} to ${at.to} of ${total}`}</span>
  <Btn label={fr?"Suivant":"Next"} icon="chevron-right" disabled={at.page+1>=at.pages} onClick={()=>go(at.page+1)}/></div>;
}
export function Card({title,children,extra}:{title:string;children:ReactNode;extra?:ReactNode}){
 return <div className="cx-card"><div className="ch"><h2>{title}</h2>{extra}</div>{children}</div>;
}
export function Kv({rows,missing}:{rows:[string,ReactNode][];missing:string}){
 return <dl className="cx-kv">{rows.map(([k,v],i)=><div key={i} style={{display:"contents"}}><dt>{k}</dt><dd>{v===""||v==null?missing:v}</dd></div>)}</dl>;
}
export function Pill({code,lang}:{code:string;lang:Lang}){
 const look=stateLook(code);
 const known=Boolean(SPEC.st[code]);
 return <span className={cx("pill",look.tone==="off"?css.off:look.tone)}>{known?(lang==="fr"?look.fr:look.en):serverWord(lang,code)}</span>;
}
export const stateText=(code:string,lang:Lang)=>SPEC.st[code]?stateWord(code,lang):serverWord(lang,code);
export function Empty({text,icon:name="circle-check"}:{text:string;icon?:string}){return <div className="cx-empty" role="status"><Ico name={name}/><b>{text}</b></div>;}
export function Timeline({lines,empty}:{lines:LogLine[];empty:string}){
 if(!lines.length)return <Empty text={empty}/>;
 return <ul className="tl">{[...lines].reverse().map((l,i)=><li key={i}><b>{l.what}</b><small>{[l.at,l.by].filter(Boolean).join(" · ")}</small>{l.note&&<span>{l.note}</span>}</li>)}</ul>;
}
export function Bars({items,empty}:{items:[string,number][];empty:string}){
 const m=Math.max(1,...items.map(x=>x[1]));
 if(!items.length)return <Empty text={empty}/>;
 return <div className="bars">{items.map(([l,v])=><div key={l}><span>{l}</span><i><em style={{width:100*v/m+"%"}}/></i><b>{v}</b></div>)}</div>;
}
/** The line that says a part is drawn but not connected, with the reason. Never hidden, never replaced by sample values. */
export function NotConnected({lang,text,why}:{lang:Lang;text:string;why?:string}){
 const t=TEXT[lang];
 return <div className={css.nc} role="note"><TriangleAlert aria-hidden="true"/><div><b>{t.notConnected}</b><span>{text}</span>{why&&<span>{t.notConnectedWhy}{why}</span>}</div></div>;
}
/** A list that could not be read says so in words; it is never shown as empty. */
export function PhaseMessage({phase,lang,onRetry,bare,holder}:{phase:Exclude<Phase,"ready"|"none">;lang:Lang;onRetry?:()=>void;bare?:boolean;/** Who may read this list, when the service refuses it to this person. */holder?:string|null}){
 const t=TEXT[lang];
 const m=phase==="loading"?[Loader,t.loading,""]:phase==="offline"?[WifiOff,t.offline,t.offlineNote]:phase==="signin"?[LogIn,t.signedOut,t.signedOutNote]:phase==="forbidden"?[Ban,t.denied,holder?(lang==="fr"?"Votre poste ne lit pas cette liste. Demandez à : ":"Your job does not read this list. Ask: ")+holder+".":t.deniedNote]:phase==="off"?[Lock,lang==="fr"?"Pas activé":"Not switched on",lang==="fr"?"Cette rubrique n’est pas activée pour cet hôpital. Adressez-vous à l’administrateur informatique.":"This area is not switched on for this hospital. Ask the IT administrator."]:[CircleAlert,t.failed,t.failedNote];
 const Icon=m[0] as typeof Loader;
 const inner=<div className={css.state} role={phase==="loading"?"status":"alert"}><Icon aria-hidden="true"/><b>{m[1] as string}</b>{m[2]&&<span>{m[2] as string}</span>}
  {onRetry&&phase!=="loading"&&phase!=="signin"&&phase!=="forbidden"&&phase!=="off"&&<button type="button" className="button-secondary b" onClick={onRetry}><Ico name="refresh"/><span>{t.retry}</span></button>}</div>;
 return bare?inner:<div className="cx-card">{inner}</div>;
}

/** The drawing's dialog (#veil > #box): focus goes in, Tab stays inside, Escape and the shaded area close it, focus returns to the button that opened it. */
export function Dialog({title,onClose,children,closeLabel}:{title:string;onClose:()=>void;children:ReactNode;closeLabel:string}){
 const box=useRef<HTMLDivElement>(null);const id=useId();
 useEffect(()=>{
  const before=document.activeElement as HTMLElement|null;
  const first=box.current?.querySelector<HTMLElement>("input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled)")??box.current?.querySelector<HTMLElement>("button");
  first?.focus();
  return()=>before?.focus?.();
 },[]);
 const key=(e:KeyboardEvent)=>{
  if(e.key==="Escape"){e.stopPropagation();onClose();return;}
  if(e.key!=="Tab"||!box.current)return;
  const f=[...box.current.querySelectorAll<HTMLElement>("a[href],button:not(:disabled),input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled)")];
  if(!f.length)return;
  const a=f[0],z=f[f.length-1];
  if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}
  else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}
 };
 return <div id="veil" style={{display:"block",zIndex:70}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div id="box" ref={box} role="dialog" aria-modal="true" aria-labelledby={id} onKeyDown={key}>
   <div className="ch"><h2 id={id}>{title}</h2><Btn label={closeLabel} icon="x" onClick={onClose}/></div>
   {children}
  </div></div>;
}

export type FormValues=Record<string,string|boolean|File|null|undefined>;
/** One field as the drawing draws it: a label above its control, a star when it is required. */
export function Field({f,lang,value,onChange,disabled,invalid,errorId}:{f:FieldDef;lang:Lang;value:FormValues[string];onChange:(v:string|boolean|File|null)=>void;disabled?:boolean;invalid?:boolean;errorId?:string}){
 const currency=(useFacilityProfile() as {values?:{defaultCurrency?:string|null}}).values?.defaultCurrency;
 const label=fieldLabel(f,lang,currency);
 const common={name:f.k,disabled,"aria-required":f.req||undefined,"aria-invalid":invalid||undefined,"aria-describedby":invalid?errorId:undefined};
 if(f.type==="check")return <label className="chk"><input type="checkbox" name={f.k} checked={value===true} disabled={disabled} onChange={e=>onChange(e.target.checked)}/> {label}</label>;
 const star=f.req?" *":"";
 if(f.type==="select")return <label><span>{label}{star}</span><select {...common} value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}>
  <option value="">—</option>{optionPairs(f,lang).map(([k,x])=><option key={k} value={k}>{x}</option>)}</select></label>;
 if(f.type==="area")return <label><span>{label}{star}</span><textarea {...common} rows={3} value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}/></label>;
 if(f.type==="file")return <label><span>{label}{star}</span><input {...common} type="file" onChange={e=>onChange(e.target.files?.[0]??null)}/></label>;
 if(f.type==="tel")return <label><span>{label}{star}</span><PhoneInput disabled={disabled} aria-required={f.req||undefined} aria-invalid={invalid||undefined} aria-describedby={invalid?errorId:undefined} lang={lang} value={typeof value==="string"?value:""} onValueChange={onChange}/></label>;
 const type=f.type==="number"?"number":f.type==="date"?"date":f.type==="time"?"time":"text";
 return <label><span>{label}{star}</span><DateInput {...common} type={type} min={f.type==="number"?0:undefined} inputMode={f.type==="number"?"numeric":undefined} autoComplete="off" value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}/></label>;
}
export const showOption=(f:FieldDef,v:string,lang:Lang)=>f.type==="select"?L2(v,lang):v;

export function Toast({notice}:{notice:Notice}){return <SavedNotice notice={notice} id="toast"/>;}
